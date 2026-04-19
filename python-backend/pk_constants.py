"""Constants and benchmark cases for Tavril's mechanistic PK engine.

Citation anchors requested by the sprint:
Ito 1998 Annu Rev Pharmacol; Mayhew 2000 DMD; Hovorka 2004 Physiol Meas;
Dalla Man 2007 IEEE TBME; Paine 2006 AJCN; Guest 2011 DMD; FDA 2020 DDI
Guidance.
"""

from __future__ import annotations

from drug_database import CORE_DRUGS, DRUG_DATABASE
from food_database import CORE_FOODS, FOOD_DATABASE

REFERENCE_BODY_WEIGHT_KG = 70.0
Q_HEPATIC_L_H = 90.0
DEFAULT_STEP_H = 0.1
DEFAULT_HORIZON_H = 48.0

GRAPEFRUIT_CYP3A4_KDEG_H = 0.030
GRAPEFRUIT_KINACT_H = 18.0
GRAPEFRUIT_KI_UM = 8.0

GUEST_NEAR_UNITY_MAX_FOLD_ERROR = 1.25
GUEST_GENERAL_MAX_FOLD_ERROR = 1.50
GUEST_HIGH_AUCR_MAX_FOLD_ERROR = 2.00

VALIDATION_CASES: tuple[dict[str, object], ...] = (
    {
        "name": "midazolam_ketoconazole",
        "substrate": "midazolam",
        "substrate_dose_mg": 5.0,
        "substrate_time_h": 0.0,
        "perpetrators": [
            {"compound": "ketoconazole", "amount_mg": 400.0, "time_h": -12.0},
            {"compound": "ketoconazole", "amount_mg": 400.0, "time_h": 0.0},
        ],
        "target_aucr": 16.0,
        "citation": "Guest 2011 DMD canonical benchmark via FDA strong CYP3A inhibitor scenario.",
    },
    {
        "name": "simvastatin_grapefruit",
        "substrate": "simvastatin",
        "substrate_dose_mg": 40.0,
        "substrate_time_h": 0.0,
        "perpetrators": [
            {"compound": "grapefruit", "amount_mg": 250.0, "time_h": -24.0},
            {"compound": "grapefruit", "amount_mg": 250.0, "time_h": -12.0},
            {"compound": "grapefruit", "amount_mg": 250.0, "time_h": 0.0},
        ],
        "target_aucr": 15.0,
        "citation": "Paine 2006 AJCN grapefruit-furanocoumarin gut CYP3A4 depletion benchmark.",
    },
    {
        "name": "warfarin_fluconazole",
        "substrate": "warfarin",
        "substrate_dose_mg": 5.0,
        "substrate_time_h": 0.0,
        "perpetrators": [
            {"compound": "fluconazole", "amount_mg": 200.0, "time_h": -24.0},
            {"compound": "fluconazole", "amount_mg": 200.0, "time_h": 0.0},
        ],
        "target_aucr": 2.4,
        "citation": "Guest 2011 DMD / FDA moderate CYP2C9 inhibition benchmark.",
    },
)


def guest_acceptance_limit(observed_aucr: float) -> float:
    if 0.8 <= observed_aucr <= 1.25:
        return GUEST_NEAR_UNITY_MAX_FOLD_ERROR
    if observed_aucr > 5.0:
        return GUEST_HIGH_AUCR_MAX_FOLD_ERROR
    return GUEST_GENERAL_MAX_FOLD_ERROR


COMPOUND_DATABASE = {**DRUG_DATABASE, **FOOD_DATABASE}

