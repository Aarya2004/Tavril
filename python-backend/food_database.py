"""Curated food and supplement PK/interaction parameters for the PK engine.

Fields mirror ``drug_database.DRUG_DATABASE`` so the engine can treat foods and
supplements as the same mechanistic objects. PD-only effects are carried in
``pd_effects`` and induction-only effects in ``induction``.

Requested citation anchors:
Paine 2006 AJCN; FDA 2020 DDI Guidance; Flockhart interaction tables.
"""

from __future__ import annotations

from typing import Any

FOOD_FIELD_DOCS: dict[str, str] = {
    "molecular_weight": "g/mol for the marker moiety used in the heuristic PK model.",
    "fu": "Unbound fraction applied to inlet concentration approximation.",
    "ka": "First-order absorption rate constant (h^-1).",
    "V1": "Central volume (L) for the marker-compound surrogate.",
    "V2": "Peripheral volume (L) for the marker-compound surrogate.",
    "Q": "Inter-compartmental clearance (L/h).",
    "ke": "Elimination constant (h^-1).",
    "Ki_values_if_inhibitor": "Competitive inhibition Ki values in uM.",
    "kinact_KI_if_MBI": "Mechanism-based inhibition parameters keyed by enzyme.",
    "induction": "Enzyme induction Emax/onset heuristics for chronic exposures.",
    "pd_effects": "Non-PK effects tracked as notes for downstream risk layers.",
    "oral_F": "Oral bioavailability for the marker compound.",
    "inlet_multiplier": "Portal/gut enrichment scalar for gut-driven DDI effects.",
    "sources": "Human-readable provenance for the record.",
}


def _food(
    *,
    name: str,
    molecular_weight: float,
    fu: float,
    ka: float,
    V1: float,
    V2: float,
    Q: float,
    ke: float,
    oral_F: float,
    ki_values_if_inhibitor: dict[str, float] | None = None,
    kinact_ki_if_mbi: dict[str, dict[str, float]] | None = None,
    induction: dict[str, dict[str, float]] | None = None,
    pd_effects: dict[str, float | str] | None = None,
    inlet_multiplier: float = 1.0,
    fm_per_enzyme: dict[str, float] | None = None,
    sources: list[str] | None = None,
) -> dict[str, Any]:
    return {
        "name": name,
        "molecular_weight": molecular_weight,
        "fu": fu,
        "ka": ka,
        "V1": V1,
        "V2": V2,
        "Q": Q,
        "ke": ke,
        "Ki_values_if_inhibitor": ki_values_if_inhibitor or {},
        "kinact_KI_if_MBI": kinact_ki_if_mbi or {},
        "induction": induction or {},
        "pd_effects": pd_effects or {},
        "oral_F": oral_F,
        "inlet_multiplier": inlet_multiplier,
        "fm_per_enzyme": fm_per_enzyme or {},
        "sources": sources or ["Paine 2006 AJCN", "FDA 2020 DDI Guidance", "task brief"],
    }


FOOD_DATABASE: dict[str, dict[str, Any]] = {
    "grapefruit": _food(
        name="grapefruit",
        molecular_weight=216.28,
        fu=0.02,
        ka=0.9,
        V1=18.0,
        V2=25.0,
        Q=6.0,
        ke=0.18,
        oral_F=0.55,
        kinact_ki_if_mbi={"CYP3A4": {"kinact_h": 18.0, "KI_uM": 8.0, "kdeg_h": 0.030}},
        inlet_multiplier=150.0,
        pd_effects={"site": "gut", "recovery_half_life_h": 23.0},
        sources=["Paine 2006 AJCN", "FDA 2020 DDI Guidance", "task brief"],
    ),
    "kale": _food(
        name="kale",
        molecular_weight=450.70,
        fu=0.40,
        ka=0.7,
        V1=12.0,
        V2=8.0,
        Q=2.5,
        ke=0.10,
        oral_F=0.60,
        inlet_multiplier=1.0,
        pd_effects={"warfarin_vitamin_k_mcg_per_cup": 500.0, "inr_multiplier": 0.75},
        sources=["USDA food data", "task brief"],
    ),
    "alcohol": _food(
        name="alcohol",
        molecular_weight=46.07,
        fu=1.0,
        ka=1.8,
        V1=42.0,
        V2=18.0,
        Q=5.0,
        ke=0.20,
        oral_F=1.0,
        ki_values_if_inhibitor={"CYP2E1": 5000.0},
        induction={"CYP2E1": {"emax": 1.5, "ec50_uM": 8000.0, "onset_h": 240.0}},
        inlet_multiplier=1.0,
        pd_effects={"acute_vs_chronic": "biphasic"},
        sources=["Flockhart tables", "task brief"],
    ),
    "st johns wort": _food(
        name="st johns wort",
        molecular_weight=536.70,
        fu=0.20,
        ka=0.6,
        V1=20.0,
        V2=80.0,
        Q=4.0,
        ke=0.03,
        oral_F=0.30,
        induction={"CYP3A4": {"emax": 1.8, "ec50_uM": 0.5, "onset_h": 240.0}},
        inlet_multiplier=20.0,
        pd_effects={"pxr_induction_days": "7-14"},
        sources=["Flockhart tables", "FDA 2020 DDI Guidance", "task brief"],
    ),
    "caffeine": _food(
        name="caffeine",
        molecular_weight=194.19,
        fu=0.85,
        ka=1.4,
        V1=28.0,
        V2=14.0,
        Q=4.0,
        ke=0.14,
        oral_F=1.0,
        fm_per_enzyme={"CYP1A2": 0.95},
        inlet_multiplier=1.0,
        pd_effects={"probe_substrate": "CYP1A2"},
        sources=["DrugBank", "task brief"],
    ),
}


CORE_FOODS: tuple[str, ...] = ("grapefruit", "kale", "alcohol", "st johns wort", "caffeine")

