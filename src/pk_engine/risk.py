"""Time-aware risk assessment model."""
from datetime import datetime, timedelta
from typing import Any, Dict, List, Tuple

from src.pk_engine.concentration import drug_concentration
from src.pk_engine.cyp_competition import cyp_competition_factor
from src.pk_engine.drug_data import DRUG_PK_DATA


# Known dangerous drug interactions with risk weights
DANGEROUS_INTERACTIONS = {
    ("lisinopril", "ibuprofen"): {
        "risk_weight": 0.8,
        "reason": "NSAIDs reduce kidney perfusion, ACE inhibitors depend on it"
    },
    ("lisinopril", "aspirin"): {
        "risk_weight": 0.4,
        "reason": "Low-dose aspirin less risky but still affects renal function"
    },
    ("warfarin", "aspirin"): {
        "risk_weight": 0.9,
        "reason": "Dual anticoagulation, major bleeding risk"
    },
    ("atorvastatin", "grapefruit"): {
        "risk_weight": 0.7,
        "reason": "CYP3A4 inhibition increases statin levels 9x"
    },
    ("sertraline", "st_johns_wort"): {
        "risk_weight": 0.95,
        "reason": "Serotonin syndrome risk"
    },
}


def _get_interaction_risk(drug1: str, drug2: str) -> float:
    """Look up known interaction risk between two drugs."""
    key1 = (drug1.lower(), drug2.lower())
    key2 = (drug2.lower(), drug1.lower())

    if key1 in DANGEROUS_INTERACTIONS:
        return DANGEROUS_INTERACTIONS[key1]["risk_weight"]
    if key2 in DANGEROUS_INTERACTIONS:
        return DANGEROUS_INTERACTIONS[key2]["risk_weight"]

    return 0.0


def compute_risk(
    active_levels: List[Tuple[str, float]],
    multipliers: Dict[str, float]
) -> float:
    """
    Compute overall risk score from active drug levels and CYP multipliers.

    Returns a risk score between 0 and 1.
    """
    if not active_levels:
        return 0.0

    risk = 0.0

    # Check all pairwise interactions
    drugs = [drug for drug, _ in active_levels]
    for i, drug1 in enumerate(drugs):
        for drug2 in drugs[i + 1:]:
            interaction_risk = _get_interaction_risk(drug1, drug2)
            if interaction_risk > 0:
                # Scale by concentration levels
                level1 = next(l for d, l in active_levels if d == drug1)
                level2 = next(l for d, l in active_levels if d == drug2)
                # Apply CYP multipliers
                mult1 = multipliers.get(drug1, 1.0)
                mult2 = multipliers.get(drug2, 1.0)
                effective_level = (level1 * mult1 + level2 * mult2) / 2
                risk = max(risk, interaction_risk * effective_level)

    # Add CYP competition risk
    for drug, mult in multipliers.items():
        if mult > 1.2:  # Significant competition
            competition_risk = (mult - 1.0) * 0.3
            risk = max(risk, min(0.5, competition_risk))

    return min(1.0, risk)


def assess_risk_at_time(
    profile: List[Dict[str, Any]],
    new_drug: str,
    new_dose: float,
    current_time: datetime
) -> List[Dict[str, Any]]:
    """
    Model risk timeline when adding a new drug to current profile.

    Args:
        profile: List of current medications with name, dose_mg, taken_at
        new_drug: Name of proposed new drug
        new_dose: Dose of proposed new drug in mg
        current_time: Current datetime

    Returns:
        List of risk assessments for hours 0-12, each containing:
        - hour: hours from now
        - risk: risk score 0-1
        - levels: list of (drug, level) tuples
    """
    timeline = []

    for hours_ahead in range(0, 13):
        t = current_time + timedelta(hours=hours_ahead)
        active_levels = []

        # Calculate levels for existing drugs
        for drug_entry in profile:
            drug_name = drug_entry["name"]
            if drug_name not in DRUG_PK_DATA:
                continue

            drug_data = DRUG_PK_DATA[drug_name]
            hours_since = (t - drug_entry["taken_at"]).total_seconds() / 3600

            level = drug_concentration(
                drug_entry["dose_mg"],
                drug_data["half_life_hours"],
                drug_data["tmax_hours"],
                hours_since
            )
            active_levels.append((drug_name, level))

        # Add the proposed new drug
        if new_drug in DRUG_PK_DATA:
            drug_data = DRUG_PK_DATA[new_drug]
            new_level = drug_concentration(
                new_dose,
                drug_data["half_life_hours"],
                drug_data["tmax_hours"],
                hours_ahead
            )
            active_levels.append((new_drug, new_level))

        # Calculate CYP competition
        multipliers = cyp_competition_factor(active_levels)

        # Compute risk score
        risk_score = compute_risk(active_levels, multipliers)

        timeline.append({
            "hour": hours_ahead,
            "risk": risk_score,
            "levels": active_levels
        })

    return timeline
