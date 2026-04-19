"""Scenario 4 — Longitudinal symptom pattern → B12 deficiency catch.

Maya has been logging 'tingling feet' for 14 days. Combined with her
5+ years on metformin (suppresses B12 absorption), low-normal serum B12,
and worsening severity trend, Tavril raises a proactive alert.
"""

from __future__ import annotations

from demo_scenarios import ScenarioResult, TimelineEvent
from demo_data.maya import get_maya


def run() -> dict:
    m = get_maya()
    tingling = [s for s in m.symptoms if s.symptom == "tingling feet"]
    days_reported = len(tingling)
    avg_sev = sum(s.severity for s in tingling) / max(1, days_reported)

    on_metformin_years = 4.5  # stable approximation for demo

    timeline = [
        TimelineEvent(0, "background_scan", "Nightly symptom-log scan."),
        TimelineEvent(200, "pattern_match", f"{days_reported}-day tingling pattern."),
        TimelineEvent(450, "risk_factors", "Metformin 4.5 y + B12 low-normal."),
        TimelineEvent(700, "alert_surfaced", "Proactive insight surfaced."),
    ]

    advocacy = (
        "Ask your doctor for a serum B12 with methylmalonic acid and "
        "homocysteine. Metformin is a well-known cause of B12 deficiency "
        "and your last level was low-normal (190 pg/mL)."
    )

    return ScenarioResult(
        scenario_id="scenario_4_b12_catch",
        title="Longitudinal symptom-pattern B12 catch",
        narration=(
            "I've noticed you've logged tingling in your feet every day for "
            f"the last {days_reported} days. Metformin can quietly drop your "
            "B12 over years. Your last B12 was 190 — low-normal. Worth asking "
            "your doctor for an MMA-confirmed level."
        ),
        latency_budget_ms=800,
        timeline=timeline,
        voice_text=(
            "Hey — the tingling pattern in your feet is worth a test. "
            "Metformin can lower B12. I've drafted what to ask."
        ),
        visual_deltas={
            "pattern_days": days_reported,
            "avg_severity": round(avg_sev, 2),
            "b12_pg_ml": m.b12_pg_ml,
            "metformin_years": on_metformin_years,
        },
        curves={},
        alerts=[
            "Metformin-induced B12 deficiency is recognized by the ADA "
            "(Standards of Care 2024) — request serum B12 + MMA."
        ],
        meta={
            "advocacy_script": advocacy,
            "citations": [
                "Aroda et al. J Clin Endocrinol Metab 2016",
                "ADA Standards of Care 2024",
            ],
        },
    ).as_dict()
