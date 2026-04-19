"""Tavril demo scenarios — each exports ``run() -> dict`` for the mobile app."""

from __future__ import annotations

from dataclasses import dataclass, field, asdict
from typing import Any


@dataclass
class TimelineEvent:
    t_ms: int
    label: str
    detail: str = ""


@dataclass
class ScenarioResult:
    """Canonical shape returned by every scenario's run() function."""

    scenario_id: str
    title: str
    narration: str
    latency_budget_ms: int
    timeline: list[TimelineEvent] = field(default_factory=list)
    voice_text: str = ""
    visual_deltas: dict[str, Any] = field(default_factory=dict)
    curves: dict[str, Any] = field(default_factory=dict)
    alerts: list[str] = field(default_factory=list)
    meta: dict[str, Any] = field(default_factory=dict)

    def as_dict(self) -> dict:
        return asdict(self)


# Registry — one row per demo moment. The API's /demo/scenarios endpoint
# returns the values; /demo/run/{id} invokes the module's ``run()``.
SCENARIOS: dict[str, dict] = {
    "scenario_1_restaurant": {
        "id": "scenario_1_restaurant",
        "title": "Restaurant meal — 4 concurrent curves",
        "module": "demo_scenarios.scenario_1_restaurant",
    },
    "scenario_2_trajectory": {
        "id": "scenario_2_trajectory",
        "title": "10-year Framingham + counterfactuals",
        "module": "demo_scenarios.scenario_2_trajectory",
    },
    "scenario_3_doctor_error": {
        "id": "scenario_3_doctor_error",
        "title": "Doctor prescribes tramadol — advocacy catch",
        "module": "demo_scenarios.scenario_3_doctor_error",
    },
    "scenario_4_b12_catch": {
        "id": "scenario_4_b12_catch",
        "title": "Longitudinal symptom-pattern B12 catch",
        "module": "demo_scenarios.scenario_4_b12_catch",
    },
    "scenario_5_opus_comparison": {
        "id": "scenario_5_opus_comparison",
        "title": "Warfarin + kale — side-by-side vs. Opus",
        "module": "demo_scenarios.scenario_5_opus_comparison",
    },
}


__all__ = ["ScenarioResult", "TimelineEvent", "SCENARIOS"]
