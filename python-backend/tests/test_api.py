"""
End-to-end API tests for Tavril's public FastAPI surface.

Hits every endpoint via httpx.AsyncClient with the in-process ASGITransport,
so no socket binding is required. The tests assert:
  - happy-path 200s
  - response shape / Pydantic contract
  - PDTC observe reduces P-matrix trace (filter is learning)
  - ibuprofen-on-Maya triggers cascade alerts (ACE-inhibitor renal AKI)
  - tramadol advocacy catches sertraline serotonin-syndrome DDI
  - RAD Shapley risk attribution is non-null and signed
  - router sends critical-drug queries to LOCAL
  - demo scenario registry exposes all 5 scenarios
  - validation errors do not leak stack traces
"""

from __future__ import annotations

import os
import sys

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient


# Make `backend.api` importable from both `Tavril/` and `Tavril/backend/`.
HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.path.dirname(HERE)
TAVRIL = os.path.dirname(BACKEND)
for p in (BACKEND, TAVRIL):
    if p not in sys.path:
        sys.path.insert(0, p)

from api import app  # noqa: E402


# ---------------------------------------------------------------------------
# Fixture — one client per test, so PDTC state is reset between tests.
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def client():
    # Fresh app state per test.
    if hasattr(app.state, "app_state"):
        delattr(app.state, "app_state")
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        yield c


pytestmark = pytest.mark.asyncio


# ---------------------------------------------------------------------------
# Health + twin
# ---------------------------------------------------------------------------


async def test_health_returns_ok(client: AsyncClient):
    r = await client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["pdtc"] == "ok"
    assert body["rad"] == "ok"
    assert body["pk_engine"] in ("ok", "pending")
    assert "uptime_s" in body


async def test_twin_state_shape(client: AsyncClient):
    r = await client.get("/twin/state")
    assert r.status_code == 200
    body = r.json()
    assert set(body["drugs"]) == {"metformin", "lisinopril", "atorvastatin"}
    assert set(body["concentrations_mg_l"]) == set(body["drugs"])
    assert set(body["theta"]) == {
        "log_ka_mult", "log_V_mult", "log_ke_mult", "log_CYP_mult"
    }
    assert body["n_observations"] == 0
    assert body["p_trace"] > 0


async def test_twin_reset_is_idempotent(client: AsyncClient):
    r1 = await client.post("/twin/reset")
    r2 = await client.post("/twin/reset")
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json()["reset"] is True
    assert "metformin" in r1.json()["drugs"]


async def test_observe_reduces_p_trace(client: AsyncClient):
    """CGM reading should contract the covariance — the filter is learning."""
    r = await client.post(
        "/twin/observe",
        json={"sensor_type": "cgm_mg_dL", "value": 115.0},
    )
    assert r.status_code == 200
    body = r.json()
    # Observe must strictly shrink or hold the trace (never grow).
    assert body["p_trace_after"] <= body["p_trace_before"] + 1e-9
    assert body["n_observations"] == 1


async def test_observe_unknown_sensor_rejected(client: AsyncClient):
    r = await client.post(
        "/twin/observe",
        json={"sensor_type": "ouija_board", "value": 42.0},
    )
    assert r.status_code == 422
    # Sanitised — no stack trace.
    body = r.json()
    assert "code" in body and "message" in body and "request_id" in body
    assert "Traceback" not in body["message"]


async def test_predict_returns_series(client: AsyncClient):
    r = await client.post(
        "/twin/predict",
        json={"minutes": 120, "dosing_mg": {"metformin": 1000.0}},
    )
    assert r.status_code == 200
    body = r.json()
    assert len(body["time_h"]) >= 2
    assert set(body["concentrations_mg_l"]) == {"metformin", "lisinopril", "atorvastatin"}
    for series in body["concentrations_mg_l"].values():
        assert len(series) == len(body["time_h"])


async def test_predict_is_non_mutating(client: AsyncClient):
    """/twin/predict is a render-only projection — canonical filter state must
    not shift beneath the UI."""
    pre = (await client.get("/twin/state")).json()
    await client.post("/twin/predict", json={"minutes": 60, "dosing_mg": {"metformin": 1000}})
    post = (await client.get("/twin/state")).json()
    assert pre["n_observations"] == post["n_observations"]
    assert pre["concentrations_mg_l"] == post["concentrations_mg_l"]


# ---------------------------------------------------------------------------
# Simulate queries
# ---------------------------------------------------------------------------


async def test_ibuprofen_on_maya_triggers_cascade(client: AsyncClient):
    r = await client.post(
        "/simulate/interaction",
        json={"new_drug": "ibuprofen", "dose_mg": 400.0},
    )
    assert r.status_code == 200
    body = r.json()
    joined = " ".join(body["alerts"]).lower()
    # Renal AKI from NSAID + ACE inhibitor (lisinopril) — must fire.
    assert "aki" in joined or "renal" in joined or "gfr" in joined
    assert body["severity"] in {"medium", "high"}
    assert body["aucr"] >= 1.0


async def test_simulate_meal_high_carb_alert(client: AsyncClient):
    r = await client.post(
        "/simulate/meal",
        json={
            "items": [
                {"name": "pasta", "grams": 300, "carbs_g": 90, "fat_g": 10, "protein_g": 15},
                {"name": "bread", "grams": 100, "carbs_g": 40, "fat_g": 2, "protein_g": 4},
            ]
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["total_carbs_g"] == 130
    assert body["projected_glucose_peak_mg_dl"] > 110
    assert any("carb load" in a.lower() for a in body["interference_alerts"])


async def test_voice_text_risk_intent(client: AsyncClient):
    r = await client.post(
        "/query/voice-text",
        json={"transcript": "what is my ten-year heart attack risk?"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["intent"] == "risk_query"
    assert body["tool_call"]["name"] == "get_current_risk"


async def test_voice_text_prescription_intent(client: AsyncClient):
    r = await client.post(
        "/query/voice-text",
        json={"transcript": "my doctor wants to start tramadol"},
    )
    assert r.status_code == 200
    assert r.json()["intent"] == "new_prescription_check"


# ---------------------------------------------------------------------------
# Risk / counterfactual
# ---------------------------------------------------------------------------


async def test_current_risk_has_non_null_attribution(client: AsyncClient):
    r = await client.get("/risk/current")
    assert r.status_code == 200
    body = r.json()
    assert body["ten_year_risk_pct"] > 0
    assert "attribution" in body
    # Must have signed values (RAD gives both positive and negative contributions).
    assert len(body["attribution"]) >= 5
    assert sum(abs(v) for v in body["attribution"].values()) > 0
    # Confidence intervals reported per-feature.
    assert set(body["attribution_ci_95"].keys()) == set(body["attribution"].keys())
    # Top-3 interventions returned.
    assert len(body["interventions_top3"]) == 3


async def test_counterfactual_bp_control_reduces_risk(client: AsyncClient):
    r = await client.post(
        "/risk/counterfactual",
        json={"interventions": [{"kind": "bp_target", "value": 120.0}]},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["baseline_risk_pct"] > body["new_risk_pct"]
    assert body["delta_pct"] > 0
    assert len(body["trajectory"]) == 11  # 0..10 years inclusive
    assert body["trajectory"][0]["year"] == 0
    assert body["trajectory"][-1]["year"] == 10


async def test_counterfactual_empty_interventions_rejected(client: AsyncClient):
    r = await client.post("/risk/counterfactual", json={"interventions": []})
    assert r.status_code == 422


# ---------------------------------------------------------------------------
# Demo
# ---------------------------------------------------------------------------


async def test_demo_scenarios_lists_five(client: AsyncClient):
    r = await client.get("/demo/scenarios")
    assert r.status_code == 200
    body = r.json()
    ids = {s["id"] for s in body["scenarios"]}
    assert ids == {
        "scenario_1_restaurant",
        "scenario_2_trajectory",
        "scenario_3_doctor_error",
        "scenario_4_b12_catch",
        "scenario_5_opus_comparison",
    }


@pytest.mark.parametrize("scenario_id", [
    "scenario_1_restaurant",
    "scenario_2_trajectory",
    "scenario_3_doctor_error",
    "scenario_4_b12_catch",
    "scenario_5_opus_comparison",
])
async def test_demo_run_each_scenario(client: AsyncClient, scenario_id: str):
    r = await client.post(f"/demo/run/{scenario_id}")
    assert r.status_code == 200
    body = r.json()
    assert body["scenario_id"] == scenario_id
    assert "timeline" in body
    assert body["latency_budget_ms"] > 0


async def test_demo_run_unknown_returns_404(client: AsyncClient):
    r = await client.post("/demo/run/does_not_exist")
    assert r.status_code == 404
    assert "code" in r.json()


# ---------------------------------------------------------------------------
# Advocate
# ---------------------------------------------------------------------------


async def test_advocate_alerts_flags_maya_b12_and_htn(client: AsyncClient):
    r = await client.get("/advocate/alerts")
    assert r.status_code == 200
    body = r.json()
    assert body["count"] >= 2
    kinds = {a["kind"] for a in body["alerts"]}
    assert "b12_deficiency" in kinds
    assert "htn_uncontrolled" in kinds


async def test_advocate_tramadol_catches_sertraline_ddi(client: AsyncClient):
    r = await client.post(
        "/advocate/doctor-prescription",
        json={"proposed_drug": "tramadol", "dose_mg": 50.0},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["severity"] == "high"
    # Must mention serotonin syndrome somewhere.
    joined = " ".join(body["alerts"]).lower()
    assert "serotonin" in joined
    # Blocking list should flag sertraline via SSRI class alias.
    assert "sertraline" in body["blocking"]
    assert "safer alternative" in body["advocacy_script"].lower()


async def test_advocate_tylenol_low_severity(client: AsyncClient):
    r = await client.post(
        "/advocate/doctor-prescription",
        json={"proposed_drug": "acetaminophen", "dose_mg": 500.0},
    )
    # Unknown to the stub; still 200 with low severity and no alerts.
    assert r.status_code == 200
    body = r.json()
    assert body["severity"] == "low"


# ---------------------------------------------------------------------------
# Router / PPCR
# ---------------------------------------------------------------------------


async def test_router_critical_drug_goes_local(client: AsyncClient):
    r = await client.post(
        "/router/route",
        json={"query": "can I take tramadol tonight?", "urgency": "high"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["destination"] == "LOCAL"
    assert body["latency_budget_ms"] <= 300


async def test_router_phi_goes_local(client: AsyncClient):
    r = await client.post(
        "/router/route",
        json={"query": "look up my chart", "needs_phi": True, "urgency": "low"},
    )
    assert r.status_code == 200
    assert r.json()["destination"] == "LOCAL"


async def test_router_long_general_goes_cloud(client: AsyncClient):
    long_q = (
        "Explain in depth how statins interact with the HMG-CoA reductase "
        "pathway and what role CoQ10 plays and what the LDL trajectory looks "
        "like across 5 years of therapy for a hypothetical non-patient scenario."
    )
    r = await client.post(
        "/router/route",
        json={"query": long_q, "urgency": "low"},
    )
    assert r.status_code == 200
    assert r.json()["destination"] == "CLOUD"


# ---------------------------------------------------------------------------
# Error envelope + CORS
# ---------------------------------------------------------------------------


async def test_404_uses_sanitised_envelope(client: AsyncClient):
    r = await client.get("/nope")
    assert r.status_code == 404
    body = r.json()
    assert set(body.keys()) == {"code", "message", "request_id"}
    assert body["request_id"]


async def test_validation_missing_body(client: AsyncClient):
    r = await client.post("/twin/observe", json={})
    assert r.status_code == 422
    assert "message" in r.json()


async def test_request_id_header_propagates(client: AsyncClient):
    r = await client.get("/health", headers={"x-request-id": "abc-123"})
    assert r.status_code == 200
    assert r.headers.get("x-request-id") == "abc-123"
