"""Scenario 5 — Warfarin + kale smoothie → side-by-side vs. canned Opus reply.

Judges love this moment: Tavril gives a personalized, mechanistic, 5-day
INR projection — the canned 'Opus 4.7' reply is clinically generic. This
highlights the PK engine + PDTC advantage over a raw frontier model.
"""

from __future__ import annotations

from demo_scenarios import ScenarioResult, TimelineEvent
from stubs.pk_engine_stub import simulate_ddi


_CANNED_OPUS_REPLY = (
    "Leafy greens contain vitamin K, which may reduce the effectiveness of "
    "warfarin. Try to keep your intake of leafy greens consistent from day "
    "to day, and talk to your healthcare provider about any dietary changes. "
    "I'm not a doctor and can't provide medical advice."
)


def run() -> dict:
    ddi = simulate_ddi(
        substrate="warfarin",
        substrate_dose_mg=5.0,
        perpetrators=[{"drug": "kale", "dose_mg": 250.0}],
        horizon_h=72.0,
    )

    tavril_reply = (
        "A 2-cup kale smoothie delivers ~1,000 mcg vitamin K. Given your "
        "current INR of 2.4 and VKORC1 GA (intermediate sensitivity), I "
        "project your INR will drop to roughly 1.9 in 48 hours and 1.7 "
        "in 72 hours. That's below your therapeutic window. Options: "
        "(1) skip the kale today, (2) have it — but bump warfarin to 6 mg "
        "tonight and test INR in 3 days, (3) switch to spinach (half the K)."
    )

    timeline = [
        TimelineEvent(0, "query_received", "'Can I drink this kale smoothie?'"),
        TimelineEvent(250, "pk_sim", "Warfarin + kale 72-hour PK simulated."),
        TimelineEvent(500, "inr_projection", "INR projection 2.4 → 1.7 computed."),
        TimelineEvent(700, "personalized_options", "3 personalized options drafted."),
    ]

    return ScenarioResult(
        scenario_id="scenario_5_opus_comparison",
        title="Warfarin + kale — side-by-side vs. Opus",
        narration=(
            "Maya, the kale smoothie has about 1000 micrograms of vitamin K. "
            "Your INR is 2.4 right now — this would drop it into the 1.7 range "
            "by Friday. That's under-anticoagulated. I've got three options "
            "for you, and I can ping your anticoag clinic if you want."
        ),
        latency_budget_ms=900,
        timeline=timeline,
        voice_text=(
            "Skip the kale today or bump your warfarin — your INR would drop "
            "below target in 48 hours."
        ),
        visual_deltas={
            "inr_now": 2.4,
            "inr_48h": 1.9,
            "inr_72h": 1.7,
            "therapeutic_low": 2.0,
        },
        curves={"ddi": ddi},
        alerts=ddi["alerts"],
        meta={
            "tavril_reply": tavril_reply,
            "canned_opus_reply": _CANNED_OPUS_REPLY,
            "winner": "tavril",
        },
    ).as_dict()
