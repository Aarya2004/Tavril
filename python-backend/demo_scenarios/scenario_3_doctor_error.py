"""Scenario 3 — Doctor prescribes tramadol. Tavril catches the sertraline DDI.

Maya leaves an urgent-care visit with a prescription for tramadol 50 mg QID
for knee pain. Tavril's patient-advocate layer cross-references her active
sertraline (SSRI) and surfaces the serotonin-syndrome risk BEFORE she fills
the script — produces a plain-language script she can read to the pharmacist
or PCP.
"""

from __future__ import annotations

from demo_scenarios import ScenarioResult, TimelineEvent
from demo_data.maya import get_maya
from stubs.pk_engine_stub import simulate_ddi


def run() -> dict:
    m = get_maya()

    # Simulate the combined PK profile: tramadol substrate, sertraline perpetrator.
    ddi = simulate_ddi(
        substrate="tramadol",
        substrate_dose_mg=50.0,
        perpetrators=[{"drug": "sertraline", "dose_mg": 50.0}],
        horizon_h=24.0,
    )

    timeline = [
        TimelineEvent(0, "prescription_scanned", "Photo of tramadol Rx captured."),
        TimelineEvent(400, "med_cross_check", "Active meds: sertraline detected."),
        TimelineEvent(700, "ddi_cascade_sim", "Serotonin-syndrome pathway flagged."),
        TimelineEvent(1100, "advocacy_script", "Patient-ready script generated."),
    ]

    advocacy_script = (
        "Hi Dr. Chen — Tavril flagged that tramadol plus my sertraline "
        "can cause serotonin syndrome. FDA has a black-box warning on this "
        "combination. Is there a safer alternative — acetaminophen, topical "
        "diclofenac, or a short course of a non-SSRI-interacting opioid like "
        "hydrocodone? I'd rather not fill this one."
    )

    return ScenarioResult(
        scenario_id="scenario_3_doctor_error",
        title="Doctor prescribes tramadol — advocacy catch",
        narration=(
            "Maya, your doctor just prescribed tramadol, but you're on "
            "sertraline. The combination can trigger serotonin syndrome. "
            "I've drafted a message you can send your doctor."
        ),
        latency_budget_ms=1400,
        timeline=timeline,
        voice_text=(
            "Hold on — tramadol plus sertraline is a serotonin-syndrome risk. "
            "Don't fill it. I have a message ready for your doctor."
        ),
        visual_deltas={
            "proposed_drug": "tramadol",
            "blocking_drug": "sertraline",
            "severity": "HIGH",
        },
        curves={"ddi": ddi},
        alerts=ddi["alerts"],
        meta={
            "advocacy_script": advocacy_script,
            "active_meds": [med.name for med in m.medications],
            "source": "FDA black-box warning; Tramadol label (2017)",
        },
    ).as_dict()
