# Tavril Backend

FastAPI wrapper around Tavril's on-device patient digital twin
(`PDTC`), causal risk attribution (`RAD`), and mechanistic PK engine.
Public REST surface used by the mobile app and the web demo.

## Quickstart

```bash
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install 'httpx>=0.27' 'pytest-asyncio>=0.23' 'pytest-cov>=5.0' 'pydantic>=2.6'

uvicorn api:app --reload --port 8000
# open http://localhost:8000/docs
```

## Tests

```bash
pytest tests/            # full suite
pytest tests/test_api.py --cov=api --cov-report=term
```

Coverage: **api.py 90% / suite 93%** as of latest run. 105/105 tests green.

## Endpoints

```
GET  /health
GET  /twin/state
POST /twin/reset
POST /twin/observe          {sensor_type, value, [timestamp]}
POST /twin/predict          {minutes, dosing_mg: {drug: mg}}

POST /simulate/interaction  {new_drug, dose_mg, timing, [active_meds]}
POST /simulate/meal         {items: [MealItem], timing_offset_min}
POST /query/voice-text      {transcript}

GET  /risk/current
POST /risk/counterfactual   {interventions: [Intervention]}

GET  /demo/scenarios
POST /demo/run/{scenario_id}

GET  /advocate/alerts
POST /advocate/doctor-prescription  {proposed_drug, dose_mg}

POST /router/route          {query, needs_phi, urgency}
```

Every route has an explicit `response_model` and `status_code`.
Every error returns `{code, message, request_id}` — never a stack trace.
Full OpenAPI at `/docs`.

## Architecture

```
                             ┌──────────────────────┐
  Mobile (Expo) ─────────┐   │       api.py         │
  Web demo (Next.js) ────┼──▶│   (FastAPI surface)  │
  Chrome extension ──────┘   │                      │
                             │  AppState singleton  │
                             │  ┌────────────────┐  │
                             │  │  PDTC (EKF)    │◀────── pdtc.py
                             │  ├────────────────┤  │
                             │  │  RAD Shapley   │◀────── rad.py
                             │  ├────────────────┤  │
                             │  │  PK engine     │◀────── pk_engine.py
                             │  │  (real or stub)│     or stubs/pk_engine_stub.py
                             │  ├────────────────┤  │
                             │  │  Framingham    │◀────── framingham.py
                             │  │  PCE 2013      │  │
                             │  └────────────────┘  │
                             │                      │
   Cactus router ◀───────────│  /router/route       │
                             └──────────────────────┘
```

- **PDTC** (`pdtc.py`): 10-dim joint state-parameter EKF. Personalises
  per-patient PK multipliers via Kalman updates on CGM / HRV / BP / symptom
  scores and hardens with observation-count adaptive shrinkage toward the
  population prior. ~5 ms per step on M-class silicon.
- **RAD** (`rad.py`): Monte Carlo Shapley with antithetic permutations,
  Welford online variance, and early-stop on CI half-width. Interventional
  (do-calculus) attribution because the mechanistic simulator _is_ the
  structural causal model.
- **PK engine** (`pk_engine.py`): 2-compartment oral ODE with mechanism-based
  inhibition, competitive DDI coupling, and PGx-aware clearance scaling.
  When unavailable the API transparently falls back to `stubs/pk_engine_stub.py`.
- **Framingham** (`framingham.py`): ACC/AHA 2013 Pooled Cohort Equations +
  eight intervention-delta models (statin, BP, weight, smoking, GLP-1, …).

## Demo data

`demo_data/maya.py` — Maya, 54 F, T2D + HTN + hyperlipidemia + mild
depression. Five real meds (lisinopril, metformin, atorvastatin, sertraline,
insulin glargine). Deterministic 30-day CGM + HRV traces. 14-day tingling-feet
log for the B12 catch demo. Real pharmacogenomics (SLCO1B1 decreased function,
VKORC1 GA, etc.).

`demo_scenarios/` — five scenario modules. Each exports `run() -> dict`
with `timeline`, `voice_text`, `visual_deltas`, `curves`, `alerts`, and
`meta`. The API surfaces them at `POST /demo/run/{scenario_id}`.

## Deployment notes

- Demo-only backend — no DB, no auth, no PHI logging. All state is in-process.
- CORS open for Expo (`localhost:19006`, `exp://`), Next.js (`localhost:3000`),
  and custom `tavril://` URL scheme.
- Rate limiting: slowapi is optional; defaults to 120 req/min/IP if installed.
- For production: mount behind a reverse proxy that terminates TLS, set
  `--workers` to `(2 * cores) + 1`, and externalize `AppState` to Redis
  (current singleton is not horizontally scalable).
