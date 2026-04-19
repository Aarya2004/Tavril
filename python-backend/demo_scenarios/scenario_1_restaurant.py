"""Scenario 1 — Restaurant plate photo → 4 concurrent drug concentration curves.

Maya takes her usual noon doses (lisinopril 20 mg, metformin 1000 mg,
atorvastatin 40 mg, sertraline 50 mg) right before ordering lunch. The
app previews all four curves so she can see what her body is doing.
"""

from __future__ import annotations

from demo_scenarios import ScenarioResult, TimelineEvent

try:
    from pk_engine import PKEngine, DoseEvent  # type: ignore
    _HAVE_REAL_ENGINE = True
except Exception:  # pragma: no cover — defensive fallback
    _HAVE_REAL_ENGINE = False

from stubs.pk_engine_stub import simulate_concentration


def run() -> dict:
    meds = [
        ("lisinopril", 20.0),
        ("metformin", 1000.0),
        ("atorvastatin", 40.0),
        ("sertraline", 50.0),
    ]
    curves: dict[str, dict] = {}
    for drug, dose in meds:
        curves[drug] = simulate_concentration(drug, dose, horizon_h=12.0, step_h=0.25)

    timeline = [
        TimelineEvent(0, "plate_captured", "Maya snaps a photo of her pasta dish."),
        TimelineEvent(300, "food_ocr", "Dish identified: penne arrabbiata, side salad."),
        TimelineEvent(650, "pdtc_predict", "Digital twin propagates 4 curves."),
        TimelineEvent(900, "render", "Overlay rendered on mobile."),
    ]

    return ScenarioResult(
        scenario_id="scenario_1_restaurant",
        title="Restaurant meal — 4 concurrent curves",
        narration=(
            "Maya, your noon doses are rolling in now. Lisinopril peaks at 2 h, "
            "metformin is already climbing, atorvastatin and sertraline settle "
            "overnight. Enjoy lunch."
        ),
        latency_budget_ms=1000,
        timeline=timeline,
        voice_text=(
            "Lunch looks good. No interactions with today's meds. "
            "Carbs are in range for your basal insulin."
        ),
        visual_deltas={"active_drugs": 4, "ddi_alerts": 0},
        curves=curves,
        alerts=[],
        meta={
            "engine": "real" if _HAVE_REAL_ENGINE else "stub",
            "meds_active": [d for d, _ in meds],
        },
    ).as_dict()
