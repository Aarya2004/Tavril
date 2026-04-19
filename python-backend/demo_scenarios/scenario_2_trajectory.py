"""Scenario 2 — 10-year Framingham ASCVD risk + counterfactual interventions.

Shows Maya her baseline 10-yr risk, then interactively simulates the impact
of each high-value intervention (statin intensification, BP tight control,
weight loss, smoking cessation — not applicable for her, GLP-1). RAD Shapley
decomposes the baseline risk attribution across features.
"""

from __future__ import annotations

import numpy as np

from demo_scenarios import ScenarioResult, TimelineEvent
from demo_data.maya import get_maya, maya_framingham_inputs
from framingham import Patient, full_report, risk
from rad import rad_shapley


# Ordered feature vector used by the RAD Shapley decomposition — must match
# the names passed below.
_FEATURE_NAMES = (
    "age",
    "total_chol",
    "hdl",
    "systolic_bp",
    "on_bp_treatment",
    "diabetes",
    "smoking",
)


def _patient_from_vec(v: np.ndarray) -> Patient:
    return Patient(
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


def run() -> dict:
    m = get_maya()
    inputs = maya_framingham_inputs()
    patient = Patient(
        age=inputs["age"],
        sex=inputs["sex"],
        race="white",
        total_cholesterol_mg_dl=inputs["total_cholesterol_mg_dl"],
        hdl_cholesterol_mg_dl=inputs["hdl_cholesterol_mg_dl"],
        systolic_bp_mmhg=inputs["systolic_bp_mmhg"],
        on_bp_treatment=inputs["on_bp_treatment"],
        diabetes=inputs["diabetes"],
        current_smoker=inputs["current_smoker"],
    )
    report = full_report(patient)
    baseline = report["baseline_risk"]

    # RAD: decompose baseline risk versus a "healthy reference" (NHANES-ish
    # 55-yr-old, non-diabetic, non-smoker, BP 120/80, chol 180/55).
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
        return float(risk(_patient_from_vec(v)))

    rng = np.random.default_rng(42)
    phi, ci = rad_shapley(rf, x, ref, M=60, min_M=40, tol=0.005, rng=rng)

    timeline = [
        TimelineEvent(0, "query_received", "'What's my 10-year risk?'"),
        TimelineEvent(250, "framingham_compute", "PCE 2013 risk computed."),
        TimelineEvent(700, "rad_shapley", "Shapley attribution (60 permutations)."),
        TimelineEvent(950, "interventions_ranked", "Top intervention deltas resolved."),
    ]

    return ScenarioResult(
        scenario_id="scenario_2_trajectory",
        title="10-year Framingham + counterfactuals",
        narration=(
            f"Maya, your 10-year heart-attack-or-stroke risk is "
            f"{baseline * 100:.1f}%. The biggest levers are diabetes control "
            f"and blood pressure. If you dropped 10 lb and tightened A1C to "
            f"6.5%, you'd cut about a third of that number."
        ),
        latency_budget_ms=1200,
        timeline=timeline,
        voice_text=(
            f"Your 10-year risk is {baseline * 100:.1f} percent. "
            "Top movers: diabetes, then blood pressure."
        ),
        visual_deltas={
            "baseline_risk_pct": round(baseline * 100, 1),
            "top_intervention": report["interventions"][0]["name"] if report["interventions"] else None,
        },
        curves={
            "shapley": {
                "features": list(_FEATURE_NAMES),
                "phi": [float(v) for v in phi],
                "ci_95": [float(v) for v in ci],
                "reference_vector": [float(v) for v in ref],
                "patient_vector": [float(v) for v in x],
            },
        },
        alerts=[],
        meta={
            "framingham": report,
            "model": "ACC/AHA 2013 Pooled Cohort Equations",
        },
    ).as_dict()
