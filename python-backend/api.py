"""
Tavril Public API — FastAPI surface used by the mobile app and demos.
=======================================================================

Design goals
------------
* One process, no DB. Demo-state lives in an in-process ``AppState`` singleton
  built around the existing PDTC digital twin, the RAD Shapley engine, and
  either the real ``pk_engine`` (if Codex has landed it) or the fallback stub.
* Strict Pydantic v2 request/response models. Explicit ``response_model`` and
  ``status_code`` on every route.
* Async everywhere. Blocking CPU-bound work (EKF steps, PK ODEs, Shapley
  Monte Carlo) runs under ``asyncio.to_thread`` to keep the event loop free.
* CORS open for Expo (localhost:19006), the Next.js web demo (localhost:3000),
  and native app schemes (``expo://``, ``tavril://``).
* Sanitised errors. Stack traces never leave the process; a stable
  ``{code, message}`` envelope goes out.
* OpenAPI docs at ``/docs`` (default), ``/redoc``.

Not persisted: audit logs, long-term patient history, auth. This is a demo
API, not the production PHI surface. PHI-like fields live only in memory.
"""

from __future__ import annotations

import asyncio
import importlib
import logging
import os
import sys
import time
import uuid
from contextlib import asynccontextmanager
from dataclasses import asdict
from typing import Any, Literal

import numpy as np
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator
from starlette.exceptions import HTTPException as StarletteHTTPException

# ---------------------------------------------------------------------------
# Path bootstrap so `backend.*` and flat `pdtc`/`rad` imports both work
# regardless of whether uvicorn is launched from Tavril/ or backend/.
# ---------------------------------------------------------------------------
HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(HERE)
for p in (HERE, PROJECT_ROOT):
    if p not in sys.path:
        sys.path.insert(0, p)

# First-party (must come after sys.path setup)
from pdtc import PDTC, PDTCState, THETA_LABELS  # noqa: E402
from rad import rad_shapley  # noqa: E402
from framingham import Patient, full_report, risk  # noqa: E402
from demo_data.maya import get_maya, maya_framingham_inputs  # noqa: E402
from demo_scenarios import SCENARIOS  # noqa: E402

# PK engine: prefer the real one, fall back to the stub contract-compat.
try:
    from pk_engine import PKEngine, DoseEvent  # type: ignore  # noqa: E402

    def _have_real_pk() -> bool:
        return True
except Exception:  # pragma: no cover — exercised only when engine missing
    PKEngine = None  # type: ignore[assignment]
    DoseEvent = None  # type: ignore[assignment]

    def _have_real_pk() -> bool:
        return False


from stubs.pk_engine_stub import simulate_concentration, simulate_ddi  # noqa: E402


log = logging.getLogger("tavril.api")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")


# ---------------------------------------------------------------------------
# In-process application state
# ---------------------------------------------------------------------------

DRUGS_FOR_TWIN: list[str] = ["metformin", "lisinopril", "atorvastatin"]


class AppState:
    """Single source of truth for per-process demo state (thread-safe via asyncio.Lock)."""

    def __init__(self) -> None:
        self.pdtc = PDTC(DRUGS_FOR_TWIN)
        self.started_at = time.time()
        self.lock = asyncio.Lock()
        self.pk_engine: Any | None = None
        if _have_real_pk():
            try:
                self.pk_engine = PKEngine()
            except Exception as e:  # pragma: no cover — defensive
                log.warning("real PKEngine failed to init: %s — using stub", e)
                self.pk_engine = None

    def reset(self) -> None:
        self.pdtc = PDTC(DRUGS_FOR_TWIN)


# ---------------------------------------------------------------------------
# Lifespan
# ---------------------------------------------------------------------------

@asynccontextmanager
async def _lifespan(app: FastAPI):
    app.state.app_state = AppState()
    log.info("Tavril API up — pk_engine=%s", "real" if _have_real_pk() else "stub")
    yield
    log.info("Tavril API shutting down after %.1fs", time.time() - app.state.app_state.started_at)


def get_state(request: Request) -> AppState:
    """FastAPI dependency — returns the per-process AppState.

    Falls back to lazy initialisation if the lifespan never ran (e.g. under
    ``httpx.ASGITransport`` without a LifespanManager).
    """
    if not hasattr(request.app.state, "app_state"):
        request.app.state.app_state = AppState()
    return request.app.state.app_state  # type: ignore[return-value]


# ---------------------------------------------------------------------------
# Pydantic schemas — request / response
# ---------------------------------------------------------------------------


class _Base(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ErrorResponse(_Base):
    code: str
    message: str
    request_id: str


class HealthResponse(_Base):
    status: Literal["ok"] = "ok"
    version: str = "0.1.0"
    uptime_s: float
    pdtc: Literal["ok", "pending"] = "ok"
    rad: Literal["ok", "pending"] = "ok"
    pk_engine: Literal["ok", "pending"] = "ok"


class TwinStateResponse(_Base):
    drugs: list[str]
    concentrations_mg_l: dict[str, float]
    gut_amounts_mg: dict[str, float]
    theta: dict[str, float]
    theta_prior_sd: dict[str, float]
    n_observations: int
    p_trace: float = Field(..., description="Trace of covariance P — uncertainty scalar.")


class TwinResetResponse(_Base):
    reset: bool = True
    drugs: list[str]


class ObserveRequest(_Base):
    sensor_type: Literal[
        "cgm_mg_dL",
        "hrv_ms",
        "systolic_bp",
        "symptom_score",
        "plasma_metformin",
        "plasma_lisinopril",
        "plasma_atorvastatin",
    ]
    value: float
    timestamp: str | None = None


class ObserveResponse(_Base):
    n_observations: int
    p_trace_before: float
    p_trace_after: float
    innovation: float


class PredictRequest(_Base):
    minutes: float = Field(..., gt=0, le=24 * 60)
    dosing_mg: dict[str, float] = Field(default_factory=dict)

    @field_validator("dosing_mg")
    @classmethod
    def _known_drugs(cls, v: dict[str, float]) -> dict[str, float]:
        for k, val in v.items():
            if not isinstance(val, (int, float)) or val < 0:
                raise ValueError(f"dosing_mg[{k!r}] must be non-negative number")
        return v


class PredictResponse(_Base):
    minutes: float
    time_h: list[float]
    concentrations_mg_l: dict[str, list[float]]


class SimulateInteractionRequest(_Base):
    new_drug: str = Field(..., min_length=1, max_length=64)
    dose_mg: float = Field(..., gt=0, le=10_000)
    timing: Literal["now", "with_food", "bedtime"] = "now"
    active_meds: list[str] | None = None  # if None → Maya's chronic meds


class SimulateInteractionResponse(_Base):
    new_drug: str
    dose_mg: float
    aucr: float
    cmax_ratio: float
    curves: dict[str, Any]
    alerts: list[str]
    severity: Literal["low", "medium", "high"]
    engine: Literal["real", "stub"]


class MealItem(_Base):
    name: str = Field(..., min_length=1, max_length=80)
    grams: float = Field(..., gt=0, le=5_000)
    carbs_g: float = Field(0.0, ge=0, le=500)
    fat_g: float = Field(0.0, ge=0, le=500)
    protein_g: float = Field(0.0, ge=0, le=500)


class SimulateMealRequest(_Base):
    items: list[MealItem] = Field(..., min_length=1, max_length=20)
    timing_offset_min: int = Field(0, ge=-180, le=180)


class SimulateMealResponse(_Base):
    total_carbs_g: float
    total_cal: float
    projected_glucose_peak_mg_dl: float
    projected_glucose_peak_time_min: int
    interference_alerts: list[str]


class VoiceQueryRequest(_Base):
    transcript: str = Field(..., min_length=1, max_length=1000)


class VoiceQueryResponse(_Base):
    intent: str
    tool_call: dict[str, Any]
    voice_reply: str


class CurrentRiskResponse(_Base):
    ten_year_risk_pct: float
    model: str = "ACC/AHA 2013 Pooled Cohort Equations"
    attribution: dict[str, float]
    attribution_ci_95: dict[str, float]
    interventions_top3: list[dict[str, Any]]


class Intervention(_Base):
    kind: Literal["bp_target", "ldl_target", "weight_loss_lb", "a1c_target", "smoking_cessation"]
    value: float | None = None


class CounterfactualRequest(_Base):
    interventions: list[Intervention] = Field(..., min_length=1, max_length=8)


class CounterfactualResponse(_Base):
    baseline_risk_pct: float
    new_risk_pct: float
    delta_pct: float
    trajectory: list[dict[str, float]]


class DemoScenarioSummary(_Base):
    id: str
    title: str


class DemoScenariosResponse(_Base):
    scenarios: list[DemoScenarioSummary]


class AlertItem(_Base):
    severity: Literal["low", "medium", "high"]
    message: str
    kind: str


class AdvocateAlertsResponse(_Base):
    count: int
    alerts: list[AlertItem]


class DoctorPrescriptionRequest(_Base):
    proposed_drug: str = Field(..., min_length=1, max_length=64)
    dose_mg: float = Field(..., gt=0, le=10_000)


class DoctorPrescriptionResponse(_Base):
    proposed_drug: str
    blocking: list[str]
    severity: Literal["low", "medium", "high"]
    alerts: list[str]
    advocacy_script: str


class RouteRequest(_Base):
    query: str = Field(..., min_length=1, max_length=1000)
    needs_phi: bool = False
    urgency: Literal["low", "medium", "high"] = "low"


class RouteDecision(_Base):
    destination: Literal["LOCAL", "EDGE", "CLOUD"]
    rationale: str
    model: str
    latency_budget_ms: int


# ---------------------------------------------------------------------------
# App + middleware
# ---------------------------------------------------------------------------

app = FastAPI(
    title="Tavril API",
    version="0.1.0",
    description=(
        "Tavril — personal-PK digital twin backend. "
        "Demo surface for the YC Voice Agents Hackathon."
    ),
    lifespan=_lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:19006",
        "http://localhost:8081",     # Expo dev client
        "http://127.0.0.1:3000",
        "http://127.0.0.1:19006",
        "exp://localhost:19000",
        "exp://127.0.0.1:19000",
        "tavril://",
    ],
    allow_origin_regex=r"^(exp|tavril)://.*$",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_request_id(request: Request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex
    request.state.request_id = rid
    response = await call_next(request)
    response.headers["x-request-id"] = rid
    return response


# Rate limit: slowapi is optional. We import lazily; if missing we simply
# document this and proceed. The demo does not need real rate limiting.
try:
    from slowapi import Limiter  # type: ignore
    from slowapi.util import get_remote_address  # type: ignore
    limiter = Limiter(key_func=get_remote_address, default_limits=["120/minute"])
    app.state.limiter = limiter  # type: ignore[attr-defined]
    _HAS_SLOWAPI = True
except Exception:  # pragma: no cover
    _HAS_SLOWAPI = False


# ---------------------------------------------------------------------------
# Error handlers — never leak stack traces
# ---------------------------------------------------------------------------

def _sanitised(code: str, message: str, rid: str, http_status: int) -> JSONResponse:
    return JSONResponse(
        status_code=http_status,
        content=ErrorResponse(code=code, message=message, request_id=rid).model_dump(),
    )


@app.exception_handler(StarletteHTTPException)
async def _http_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    rid = getattr(request.state, "request_id", "")
    return _sanitised("http_error", str(exc.detail), rid, exc.status_code)


@app.exception_handler(RequestValidationError)
async def _validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    rid = getattr(request.state, "request_id", "")
    # Return a compact, non-stack-trace error.
    first = exc.errors()[0] if exc.errors() else {"msg": "invalid request", "loc": []}
    loc = ".".join(str(x) for x in first.get("loc", []))
    msg = f"{first.get('msg', 'invalid request')} [{loc}]" if loc else str(first.get("msg", "invalid request"))
    return _sanitised("validation_error", msg, rid, status.HTTP_422_UNPROCESSABLE_ENTITY)


@app.exception_handler(Exception)
async def _catch_all(request: Request, exc: Exception) -> JSONResponse:
    rid = getattr(request.state, "request_id", "")
    log.exception("unhandled error [rid=%s]", rid)
    return _sanitised(
        "internal_error",
        "An unexpected error occurred. Please retry or contact support.",
        rid,
        status.HTTP_500_INTERNAL_SERVER_ERROR,
    )


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _twin_state_payload(state: AppState) -> TwinStateResponse:
    drugs = state.pdtc.drug_names
    x = state.pdtc.state.x
    P = state.pdtc.state.P
    concentrations = {d: float(x[2 * i + 1]) for i, d in enumerate(drugs)}
    gut = {d: float(x[2 * i]) for i, d in enumerate(drugs)}
    theta_vals = x[state.pdtc._theta_slice()]
    theta = {lbl: float(theta_vals[i]) for i, lbl in enumerate(THETA_LABELS)}
    theta_prior_sd = {
        lbl: float(state.pdtc._theta_prior_sd[i]) for i, lbl in enumerate(THETA_LABELS)
    }
    return TwinStateResponse(
        drugs=list(drugs),
        concentrations_mg_l=concentrations,
        gut_amounts_mg=gut,
        theta=theta,
        theta_prior_sd=theta_prior_sd,
        n_observations=state.pdtc.state.n_observations,
        p_trace=float(np.trace(P)),
    )


def _severity_from(alerts: list[str], aucr: float) -> Literal["low", "medium", "high"]:
    if any("serotonin" in a.lower() for a in alerts):
        return "high"
    if any(kw in a.lower() for a in alerts for kw in ("aki", "black-box", "myopathy")):
        return "high"
    if aucr >= 2.0 or alerts:
        return "medium"
    return "low"


def _simulate_ddi(
    state: AppState,
    substrate: str,
    substrate_dose_mg: float,
    perpetrators: list[dict],
) -> tuple[dict, Literal["real", "stub"]]:
    """Run DDI either on the real engine (exposure_ratio) or the stub."""
    if state.pk_engine is not None and DoseEvent is not None:
        try:
            perp_events = [DoseEvent(p["drug"], float(p["dose_mg"]), time_h=0.0) for p in perpetrators]
            aucr = state.pk_engine.exposure_ratio(
                substrate=substrate,
                substrate_dose_mg=float(substrate_dose_mg),
                perpetrators=perp_events,
                window_h=24.0,
            )
            # Curves for rendering — simulate together so curves align.
            combo_events = [DoseEvent(substrate, float(substrate_dose_mg), time_h=0.0)] + perp_events
            combo = state.pk_engine.simulate(combo_events, end_h=24.0)
            curves = {
                d: {
                    "time_h": combo.time_h.tolist(),
                    "conc_mg_l": combo.concentrations[d].tolist(),
                }
                for d in combo.concentrations
            }
            alerts = list(combo.notes)
            # Enrich with stub alerts for known interactions.
            stub = simulate_ddi(substrate, substrate_dose_mg, perpetrators)
            for a in stub["alerts"]:
                if a not in alerts:
                    alerts.append(a)
            return {
                "substrate": substrate,
                "substrate_dose_mg": float(substrate_dose_mg),
                "perpetrators": perpetrators,
                "aucr": float(aucr),
                "cmax_ratio": 1.0 + max(0.0, float(aucr) - 1.0) * 0.6,
                "curves": curves,
                "alerts": alerts,
                "engine": "real",
            }, "real"
        except Exception as e:  # pragma: no cover — defensive fallback
            log.warning("real pk_engine DDI failed, falling back to stub: %s", e)

    stub = simulate_ddi(substrate, substrate_dose_mg, perpetrators)
    return stub, "stub"


# ---------------------------------------------------------------------------
# Routes — Health
# ---------------------------------------------------------------------------

@app.get(
    "/health",
    response_model=HealthResponse,
    status_code=status.HTTP_200_OK,
    tags=["system"],
)
async def health(state: AppState = Depends(get_state)) -> HealthResponse:
    return HealthResponse(
        uptime_s=round(time.time() - state.started_at, 3),
        pdtc="ok",
        rad="ok",
        pk_engine="ok" if state.pk_engine is not None else "pending",
    )


# ---------------------------------------------------------------------------
# Routes — Digital twin
# ---------------------------------------------------------------------------

@app.get(
    "/twin/state",
    response_model=TwinStateResponse,
    status_code=status.HTTP_200_OK,
    tags=["twin"],
)
async def twin_state(state: AppState = Depends(get_state)) -> TwinStateResponse:
    async with state.lock:
        return _twin_state_payload(state)


@app.post(
    "/twin/reset",
    response_model=TwinResetResponse,
    status_code=status.HTTP_200_OK,
    tags=["twin"],
)
async def twin_reset(state: AppState = Depends(get_state)) -> TwinResetResponse:
    async with state.lock:
        state.reset()
        return TwinResetResponse(drugs=list(state.pdtc.drug_names))


@app.post(
    "/twin/observe",
    response_model=ObserveResponse,
    status_code=status.HTTP_200_OK,
    tags=["twin"],
)
async def twin_observe(
    body: ObserveRequest,
    state: AppState = Depends(get_state),
) -> ObserveResponse:
    async with state.lock:
        pre = float(np.trace(state.pdtc.state.P))
        y = np.array([body.value], dtype=float)
        sensors = [body.sensor_type]

        def _work() -> tuple[float, float]:
            innov = float(body.value - state.pdtc._h(state.pdtc.state.x, sensors)[0])
            state.pdtc.update(y, sensors)
            post = float(np.trace(state.pdtc.state.P))
            return innov, post

        innovation, post = await asyncio.to_thread(_work)
        return ObserveResponse(
            n_observations=state.pdtc.state.n_observations,
            p_trace_before=pre,
            p_trace_after=post,
            innovation=innovation,
        )


@app.post(
    "/twin/predict",
    response_model=PredictResponse,
    status_code=status.HTTP_200_OK,
    tags=["twin"],
)
async def twin_predict(
    body: PredictRequest,
    state: AppState = Depends(get_state),
) -> PredictResponse:
    # Propagate forward by body.minutes / 60 hours in 0.25 h steps without
    # mutating the canonical filter state — render-only projection.
    dt_h = 0.25
    steps = max(1, int(np.ceil((body.minutes / 60.0) / dt_h)))
    dosing = {k: float(v) for k, v in (body.dosing_mg or {}).items() if v > 0}

    async with state.lock:
        # Snapshot before mutation; restore after.
        snapshot_x = state.pdtc.state.x.copy()
        snapshot_P = state.pdtc.state.P.copy()
        snapshot_n = state.pdtc.state.n_observations

        def _work() -> tuple[list[float], dict[str, list[float]]]:
            time_h: list[float] = [0.0]
            series: dict[str, list[float]] = {
                d: [float(state.pdtc.state.x[2 * i + 1])]
                for i, d in enumerate(state.pdtc.drug_names)
            }
            for step in range(steps):
                u = dosing if step == 0 else {}
                state.pdtc.predict(u, dt_h)
                time_h.append(round((step + 1) * dt_h, 4))
                for i, d in enumerate(state.pdtc.drug_names):
                    series[d].append(float(state.pdtc.state.x[2 * i + 1]))
            return time_h, series

        try:
            time_h, series = await asyncio.to_thread(_work)
        finally:
            # Restore — predict() is read-only by contract for the API.
            state.pdtc.state = PDTCState(snapshot_x, snapshot_P, snapshot_n)

        return PredictResponse(
            minutes=body.minutes,
            time_h=time_h,
            concentrations_mg_l=series,
        )


# ---------------------------------------------------------------------------
# Routes — Queries
# ---------------------------------------------------------------------------

@app.post(
    "/simulate/interaction",
    response_model=SimulateInteractionResponse,
    status_code=status.HTTP_200_OK,
    tags=["queries"],
)
async def simulate_interaction(
    body: SimulateInteractionRequest,
    state: AppState = Depends(get_state),
) -> SimulateInteractionResponse:
    m = get_maya()
    active = body.active_meds or [med.name for med in m.medications]
    # Cascade alerts: check the new drug against EACH active med.
    perps: list[dict] = []
    for drug in active:
        perps.append({"drug": drug, "dose_mg": 50.0})  # placeholder dose

    result, engine = await asyncio.to_thread(
        _simulate_ddi, state, body.new_drug.lower(), body.dose_mg, perps
    )

    alerts = result.get("alerts", [])
    aucr = float(result.get("aucr", 1.0))

    return SimulateInteractionResponse(
        new_drug=body.new_drug.lower(),
        dose_mg=body.dose_mg,
        aucr=aucr,
        cmax_ratio=float(result.get("cmax_ratio", 1.0)),
        curves=result.get("curves", {}),
        alerts=alerts,
        severity=_severity_from(alerts, aucr),
        engine=engine,
    )


@app.post(
    "/simulate/meal",
    response_model=SimulateMealResponse,
    status_code=status.HTTP_200_OK,
    tags=["queries"],
)
async def simulate_meal(
    body: SimulateMealRequest,
    state: AppState = Depends(get_state),
) -> SimulateMealResponse:
    total_carbs = sum(item.carbs_g for item in body.items)
    total_cal = sum(
        item.carbs_g * 4 + item.protein_g * 4 + item.fat_g * 9 for item in body.items
    )

    # Simple surrogate: peak = baseline + 3 mg/dL per gram of carbs,
    # peaking at 45-75 min post-meal depending on fat content.
    baseline = 110.0
    peak = baseline + 3.0 * total_carbs
    total_fat = sum(item.fat_g for item in body.items)
    peak_time = int(45 + min(30, total_fat * 0.6))  # fat delays gastric emptying

    alerts: list[str] = []
    names = {item.name.lower() for item in body.items}
    if "grapefruit" in names:
        alerts.append("Grapefruit can inhibit CYP3A4 — atorvastatin exposure may rise.")
    if any(n in names for n in ("kale", "spinach", "collard greens")):
        alerts.append("Leafy greens contain vitamin K — not an issue on your current meds.")
    if total_carbs > 100:
        alerts.append("High carb load — consider a corrective insulin dose per your plan.")

    return SimulateMealResponse(
        total_carbs_g=round(total_carbs, 1),
        total_cal=round(total_cal, 1),
        projected_glucose_peak_mg_dl=round(peak, 1),
        projected_glucose_peak_time_min=peak_time,
        interference_alerts=alerts,
    )


@app.post(
    "/query/voice-text",
    response_model=VoiceQueryResponse,
    status_code=status.HTTP_200_OK,
    tags=["queries"],
)
async def query_voice_text(
    body: VoiceQueryRequest,
    state: AppState = Depends(get_state),
) -> VoiceQueryResponse:
    t = body.transcript.lower()

    # Tiny deterministic intent matcher — good enough for hackathon demos.
    if any(kw in t for kw in ("risk", "heart attack", "stroke", "10 year", "10-year")):
        return VoiceQueryResponse(
            intent="risk_query",
            tool_call={"name": "get_current_risk", "args": {}},
            voice_reply="Let me pull up your 10-year risk decomposition.",
        )
    if any(kw in t for kw in ("smoothie", "kale", "warfarin")):
        return VoiceQueryResponse(
            intent="drug_food_interaction",
            tool_call={
                "name": "simulate_interaction",
                "args": {"new_drug": "kale", "dose_mg": 250.0},
            },
            voice_reply="Running the kale-plus-warfarin projection now.",
        )
    if any(kw in t for kw in ("tramadol", "new prescription", "pharmacist")):
        return VoiceQueryResponse(
            intent="new_prescription_check",
            tool_call={
                "name": "doctor_prescription",
                "args": {"proposed_drug": "tramadol", "dose_mg": 50.0},
            },
            voice_reply="Checking that new prescription against your active meds.",
        )
    if any(kw in t for kw in ("tingling", "feet", "numb", "b12")):
        return VoiceQueryResponse(
            intent="symptom_pattern",
            tool_call={"name": "run_demo", "args": {"scenario_id": "scenario_4_b12_catch"}},
            voice_reply="I've been watching this pattern. Let me show you.",
        )
    if any(kw in t for kw in ("lunch", "dinner", "meal", "plate", "food")):
        return VoiceQueryResponse(
            intent="meal_simulate",
            tool_call={"name": "simulate_meal", "args": {}},
            voice_reply="Show me the plate and I'll project your glucose.",
        )
    return VoiceQueryResponse(
        intent="general",
        tool_call={"name": "noop", "args": {}},
        voice_reply="I heard you, but I'm not sure what to run. Try asking about your meds, a meal, or your risk.",
    )


# ---------------------------------------------------------------------------
# Routes — Risk / trajectory
# ---------------------------------------------------------------------------

def _maya_framingham_patient() -> Patient:
    i = maya_framingham_inputs()
    return Patient(
        age=i["age"],
        sex=i["sex"],
        race="white",
        total_cholesterol_mg_dl=i["total_cholesterol_mg_dl"],
        hdl_cholesterol_mg_dl=i["hdl_cholesterol_mg_dl"],
        systolic_bp_mmhg=i["systolic_bp_mmhg"],
        on_bp_treatment=i["on_bp_treatment"],
        diabetes=i["diabetes"],
        current_smoker=i["current_smoker"],
    )


def _rad_attribution() -> tuple[dict[str, float], dict[str, float]]:
    """Shapley attribution — cached per-process (deterministic seed)."""
    m = get_maya()
    names = ("age", "total_chol", "hdl", "systolic_bp", "on_bp_treatment",
             "diabetes", "smoking")
    x = np.array([
        float(m.age),
        float(m.total_chol_mg_dl),
        float(m.hdl_mg_dl),
        float(m.systolic_bp_mmhg),
        1.0 if m.on_bp_treatment else 0.0,
        1.0 if m.diabetes else 0.0,
        1.0 if m.smoking == "current" else 0.0,
    ])
    ref = np.array([55.0, 180.0, 55.0, 120.0, 0.0, 0.0, 0.0])

    def rf(v: np.ndarray) -> float:
        p = Patient(
            age=float(v[0]),
            sex="female",
            race="white",
            total_cholesterol_mg_dl=float(v[1]),
            hdl_cholesterol_mg_dl=float(v[2]),
            systolic_bp_mmhg=float(v[3]),
            on_bp_treatment=bool(v[4] > 0.5),
            diabetes=bool(v[5] > 0.5),
            current_smoker=bool(v[6] > 0.5),
        )
        return float(risk(p))

    rng = np.random.default_rng(42)
    phi, ci = rad_shapley(rf, x, ref, M=60, min_M=40, tol=0.005, rng=rng)
    return (
        {name: float(phi[i]) for i, name in enumerate(names)},
        {name: float(ci[i]) for i, name in enumerate(names)},
    )


_risk_cache: dict[str, Any] = {}


@app.get(
    "/risk/current",
    response_model=CurrentRiskResponse,
    status_code=status.HTTP_200_OK,
    tags=["risk"],
)
async def risk_current() -> CurrentRiskResponse:
    if "attribution" not in _risk_cache:
        attribution, ci = await asyncio.to_thread(_rad_attribution)
        _risk_cache["attribution"] = attribution
        _risk_cache["ci"] = ci
    patient = _maya_framingham_patient()
    report = full_report(patient)
    return CurrentRiskResponse(
        ten_year_risk_pct=round(report["baseline_risk"] * 100, 2),
        attribution=_risk_cache["attribution"],
        attribution_ci_95=_risk_cache["ci"],
        interventions_top3=report["interventions"][:3],
    )


@app.post(
    "/risk/counterfactual",
    response_model=CounterfactualResponse,
    status_code=status.HTTP_200_OK,
    tags=["risk"],
)
async def risk_counterfactual(body: CounterfactualRequest) -> CounterfactualResponse:
    patient = _maya_framingham_patient()
    baseline = float(risk(patient))
    # Apply interventions in order.
    new_patient = patient
    for itv in body.interventions:
        kwargs = asdict(new_patient) if hasattr(new_patient, "__dataclass_fields__") else new_patient.__dict__.copy()
        if itv.kind == "bp_target" and itv.value is not None:
            kwargs["systolic_bp_mmhg"] = float(itv.value)
            kwargs["on_bp_treatment"] = True
        elif itv.kind == "ldl_target" and itv.value is not None:
            # Drop total chol proportionally.
            drop = max(0.0, patient.ldl_cholesterol_mg_dl - float(itv.value))
            kwargs["total_cholesterol_mg_dl"] = max(120.0, patient.total_cholesterol_mg_dl - drop)
            kwargs["ldl_cholesterol_mg_dl"] = float(itv.value)
        elif itv.kind == "weight_loss_lb" and itv.value is not None:
            # No direct term in PCE; proxy via SBP -2 mmHg per 10 lb, HDL +1 per 10 lb.
            lbs = float(itv.value)
            kwargs["systolic_bp_mmhg"] = max(100.0, patient.systolic_bp_mmhg - 2.0 * (lbs / 10.0))
            kwargs["hdl_cholesterol_mg_dl"] = patient.hdl_cholesterol_mg_dl + 1.0 * (lbs / 10.0)
        elif itv.kind == "a1c_target" and itv.value is not None:
            # If A1C ≤ 6.5, diabetes still flagged (structural), but proxy via reduced risk —
            # we leave diabetes=True (PCE is binary) but tighten other modifiable risks.
            kwargs["systolic_bp_mmhg"] = max(100.0, patient.systolic_bp_mmhg - 4.0)
        elif itv.kind == "smoking_cessation":
            kwargs["current_smoker"] = False
        new_patient = Patient(**kwargs)

    new_r = float(risk(new_patient))
    # Simple 10-step trajectory (linear interpolation between baseline and new).
    trajectory = [
        {"year": i, "risk_pct": round((baseline + (new_r - baseline) * (i / 10.0)) * 100, 2)}
        for i in range(0, 11)
    ]
    return CounterfactualResponse(
        baseline_risk_pct=round(baseline * 100, 2),
        new_risk_pct=round(new_r * 100, 2),
        delta_pct=round((baseline - new_r) * 100, 2),
        trajectory=trajectory,
    )


# ---------------------------------------------------------------------------
# Routes — Demo
# ---------------------------------------------------------------------------

@app.get(
    "/demo/scenarios",
    response_model=DemoScenariosResponse,
    status_code=status.HTTP_200_OK,
    tags=["demo"],
)
async def demo_scenarios() -> DemoScenariosResponse:
    return DemoScenariosResponse(
        scenarios=[DemoScenarioSummary(id=v["id"], title=v["title"]) for v in SCENARIOS.values()]
    )


@app.post(
    "/demo/run/{scenario_id}",
    response_model=dict,
    status_code=status.HTTP_200_OK,
    tags=["demo"],
)
async def demo_run(scenario_id: str) -> dict:
    meta = SCENARIOS.get(scenario_id)
    if meta is None:
        raise HTTPException(status_code=404, detail=f"unknown scenario: {scenario_id}")
    module = importlib.import_module(meta["module"])
    if not hasattr(module, "run"):
        raise HTTPException(status_code=500, detail=f"scenario {scenario_id} missing run()")
    return await asyncio.to_thread(module.run)


# ---------------------------------------------------------------------------
# Routes — Patient advocate
# ---------------------------------------------------------------------------

@app.get(
    "/advocate/alerts",
    response_model=AdvocateAlertsResponse,
    status_code=status.HTTP_200_OK,
    tags=["advocate"],
)
async def advocate_alerts() -> AdvocateAlertsResponse:
    m = get_maya()
    alerts: list[AlertItem] = []
    # B12 proactive alert
    tingling_days = len([s for s in m.symptoms if s.symptom == "tingling feet"])
    if tingling_days >= 7 and m.b12_pg_ml < 250:
        alerts.append(AlertItem(
            severity="medium",
            kind="b12_deficiency",
            message=(
                f"{tingling_days}-day tingling-feet pattern + B12 {m.b12_pg_ml} pg/mL + "
                "metformin — request serum B12 with MMA."
            ),
        ))
    # HTN alert
    if m.systolic_bp_mmhg >= 140:
        alerts.append(AlertItem(
            severity="medium",
            kind="htn_uncontrolled",
            message=(
                f"Recent SBP {m.systolic_bp_mmhg:.0f} — above the ADA/AHA target of <130 "
                "for diabetes; consider titrating lisinopril."
            ),
        ))
    # SLCO1B1 + atorvastatin
    if m.slco1b1_phenotype == "decreased function":
        alerts.append(AlertItem(
            severity="low",
            kind="pgx_statin",
            message=(
                "SLCO1B1 decreased-function variant — monitor for myalgias on atorvastatin 40 mg."
            ),
        ))
    return AdvocateAlertsResponse(count=len(alerts), alerts=alerts)


@app.post(
    "/advocate/doctor-prescription",
    response_model=DoctorPrescriptionResponse,
    status_code=status.HTTP_200_OK,
    tags=["advocate"],
)
async def advocate_doctor_prescription(
    body: DoctorPrescriptionRequest,
    state: AppState = Depends(get_state),
) -> DoctorPrescriptionResponse:
    m = get_maya()
    active_meds = [med.name for med in m.medications]
    perps = [{"drug": d, "dose_mg": 50.0} for d in active_meds]

    result, _engine = await asyncio.to_thread(
        _simulate_ddi, state, body.proposed_drug.lower(), body.dose_mg, perps
    )
    alerts = result.get("alerts", [])
    aucr = float(result.get("aucr", 1.0))
    severity = _severity_from(alerts, aucr)

    # Identify blocking meds — match by explicit name, plus known class
    # aliases that appear in the interaction alerts (SSRI, ACE inhibitor, NSAID).
    _CLASS_ALIASES = {
        "sertraline":       ("ssri",),
        "lisinopril":       ("ace inhibitor", "ace-i", "acei"),
        "atorvastatin":     ("statin",),
        "metformin":        ("biguanide",),
        "insulin_glargine": ("basal insulin", "insulin"),
    }

    def _blocks(med: str, alert: str) -> bool:
        lower = alert.lower()
        if med.lower() in lower:
            return True
        return any(alias in lower for alias in _CLASS_ALIASES.get(med.lower(), ()))

    blocking = [m for m in active_meds if any(_blocks(m, a) for a in alerts)]
    if severity == "high":
        script = (
            f"Hi doctor — Tavril flagged a high-severity interaction between "
            f"the proposed {body.proposed_drug} and my active "
            f"{', '.join(blocking) or 'medication regimen'}. "
            f"Could we consider a safer alternative before I fill the prescription?"
        )
    elif severity == "medium":
        script = (
            f"Hi doctor — before filling {body.proposed_drug}, could you confirm it's "
            "safe alongside my current meds? Tavril flagged a moderate interaction."
        )
    else:
        script = f"No clinically significant interactions flagged for {body.proposed_drug}."

    return DoctorPrescriptionResponse(
        proposed_drug=body.proposed_drug.lower(),
        blocking=blocking,
        severity=severity,
        alerts=alerts,
        advocacy_script=script,
    )


# ---------------------------------------------------------------------------
# Routes — PPCR / Cactus routing
# ---------------------------------------------------------------------------

_CRITICAL_KEYWORDS = (
    "tramadol", "warfarin", "insulin", "ssri", "serotonin",
    "chest pain", "overdose", "blood pressure", "sertraline", "prescription",
    "medication", "dose",
)

_OFFLINE_HINTS = ("offline", "no signal", "airplane")


@app.post(
    "/router/route",
    response_model=RouteDecision,
    status_code=status.HTTP_200_OK,
    tags=["router"],
)
async def router_route(body: RouteRequest) -> RouteDecision:
    q = body.query.lower()
    # Hard rule: PHI-flagged + critical → local.
    critical = body.urgency == "high" or any(kw in q for kw in _CRITICAL_KEYWORDS)
    offline = any(kw in q for kw in _OFFLINE_HINTS)

    if critical or offline or body.needs_phi:
        return RouteDecision(
            destination="LOCAL",
            rationale=(
                "Critical-drug query or PHI required — on-device inference only (no PHI "
                "leaves the phone, sub-300 ms budget)."
            ),
            model="cactus-local-sft-8b",
            latency_budget_ms=300,
        )
    if len(q) < 80 and body.urgency == "medium":
        return RouteDecision(
            destination="EDGE",
            rationale="Short, non-PHI query — edge model handles it with 500 ms budget.",
            model="cactus-edge-14b",
            latency_budget_ms=500,
        )
    return RouteDecision(
        destination="CLOUD",
        rationale="Long-horizon reasoning, no PHI — cloud model permitted.",
        model="claude-opus-4-7",
        latency_budget_ms=1500,
    )


# ---------------------------------------------------------------------------
# Module exports
# ---------------------------------------------------------------------------

__all__ = ["app"]
