"""Curated PK parameter tables for the Tavril mechanistic PK engine.

Each entry is plain-data and YAML-serializable. Field semantics:
- ``molecular_weight``: g/mol; used for mg/L -> uM conversions.
- ``fu``: unbound plasma fraction.
- ``ka``: oral absorption rate constant in h^-1.
- ``V1`` / ``V2``: central and peripheral compartment volumes in litres.
- ``Q``: inter-compartmental clearance in L/h.
- ``ke``: baseline first-order elimination constant in h^-1.
- ``fm_per_enzyme``: fractional metabolic contribution by enzyme, grounded in
  Obach 2007 DMD and label/DrugBank pathway summaries.
- ``Ki_values_if_inhibitor``: competitive inhibition Ki values in uM.
- ``kinact_KI_if_MBI``: mechanism-based inhibition parameters with ``kinact_h``
  and ``KI_uM`` sourced from the requested literature bundle.
- ``renal_fraction``: fraction of total clearance that is predominantly renal.
- ``oral_F``: oral bioavailability.
- ``inlet_multiplier``: pragmatic portal/gut enrichment scalar used when the
  interaction signal is driven by enterocyte/hepatic inlet exposure rather than
  measured systemic plasma concentration.

Primary references requested by the room task:
Obach RS et al. Drug Metab Dispos. 2007; DrugBank monographs; FDA 2020 DDI
guidance; Flockhart interaction tables.
"""

from __future__ import annotations

from typing import Any

REFERENCE_BODY_WEIGHT_KG = 70.0

DRUG_FIELD_DOCS: dict[str, str] = {
    "molecular_weight": "g/mol; used for concentration conversion. DrugBank monographs.",
    "fu": "Unbound fraction in plasma. Obach 2007 DMD / DrugBank.",
    "ka": "First-order oral absorption rate constant (h^-1). Literature-derived pragmatic estimate.",
    "V1": "Central volume (L), partitioned from total Vd using a 2-compartment approximation.",
    "V2": "Peripheral volume (L), remaining distribution space from total Vd.",
    "Q": "Inter-compartmental clearance (L/h). Pragmatic fraction of total clearance.",
    "ke": "Baseline elimination constant (h^-1), derived from CL/V1 for the solver.",
    "fm_per_enzyme": "Fraction metabolized by each enzyme. Obach 2007 DMD / Flockhart / DrugBank.",
    "Ki_values_if_inhibitor": "Competitive inhibition Ki values in uM. FDA 2020 DDI guidance conventions.",
    "kinact_KI_if_MBI": "Mechanism-based inhibition parameters. Paine 2006 AJCN and cited DDI literature.",
    "renal_fraction": "Fraction of clearance that is primarily renal.",
    "oral_F": "Absolute oral bioavailability.",
    "pgx_relevant_genes": "Genes that later PGx layers can use to scale CL or exposure.",
    "sources": "Human-readable provenance for the record.",
    "inlet_multiplier": "Portal/gut enrichment scalar used for inlet concentration heuristics.",
}


def _compartments(vd_l_per_kg: float, *, central_fraction: float = 0.78) -> tuple[float, float]:
    total_vd = vd_l_per_kg * REFERENCE_BODY_WEIGHT_KG
    v1 = max(total_vd * central_fraction, 1.0)
    v2 = max(total_vd - v1, 0.5)
    return v1, v2


def _drug(
    *,
    name: str,
    molecular_weight: float,
    fu: float,
    ka: float,
    vd_l_per_kg: float,
    cl_l_h: float,
    oral_f: float,
    fm_per_enzyme: dict[str, float] | None = None,
    ki_values_if_inhibitor: dict[str, float] | None = None,
    kinact_ki_if_mbi: dict[str, dict[str, float]] | None = None,
    renal_fraction: float = 0.0,
    pgx_relevant_genes: list[str] | None = None,
    inlet_multiplier: float = 1.0,
    q_fraction: float = 0.25,
    central_fraction: float = 0.78,
    sources: list[str] | None = None,
) -> dict[str, Any]:
    v1, v2 = _compartments(vd_l_per_kg, central_fraction=central_fraction)
    q = max(cl_l_h * q_fraction, 0.25)
    ke = cl_l_h / v1
    return {
        "name": name,
        "molecular_weight": molecular_weight,
        "fu": fu,
        "ka": ka,
        "V1": v1,
        "V2": v2,
        "Q": q,
        "ke": ke,
        "fm_per_enzyme": fm_per_enzyme or {},
        "Ki_values_if_inhibitor": ki_values_if_inhibitor or {},
        "kinact_KI_if_MBI": kinact_ki_if_mbi or {},
        "renal_fraction": renal_fraction,
        "oral_F": oral_f,
        "pgx_relevant_genes": pgx_relevant_genes or [],
        "inlet_multiplier": inlet_multiplier,
        "sources": sources or ["Obach 2007 DMD", "DrugBank", "FDA 2020 DDI Guidance"],
    }


DRUG_DATABASE: dict[str, dict[str, Any]] = {
    "lisinopril": _drug(
        name="lisinopril",
        molecular_weight=405.49,
        fu=0.75,
        ka=1.0,
        vd_l_per_kg=0.5,
        cl_l_h=6.0,
        oral_f=0.25,
        renal_fraction=1.0,
        pgx_relevant_genes=["SLC22A6"],
        sources=["DrugBank", "package insert", "task brief"],
    ),
    "metformin": _drug(
        name="metformin",
        molecular_weight=129.16,
        fu=0.95,
        ka=1.4,
        vd_l_per_kg=1.1,
        cl_l_h=30.0,
        oral_f=0.55,
        renal_fraction=1.0,
        pgx_relevant_genes=["SLC22A2", "SLC47A1"],
        sources=["DrugBank", "Obach 2007 DMD", "task brief"],
    ),
    "atorvastatin": _drug(
        name="atorvastatin",
        molecular_weight=558.64,
        fu=0.02,
        ka=1.2,
        vd_l_per_kg=5.4,
        cl_l_h=25.0,
        oral_f=0.14,
        fm_per_enzyme={"CYP3A4": 0.70, "CYP3A5": 0.10},
        pgx_relevant_genes=["CYP3A4", "SLCO1B1"],
        inlet_multiplier=2.0,
        sources=["DrugBank", "Obach 2007 DMD", "task brief"],
    ),
    "sertraline": _drug(
        name="sertraline",
        molecular_weight=306.23,
        fu=0.02,
        ka=0.9,
        vd_l_per_kg=20.0,
        cl_l_h=96.0,
        oral_f=0.44,
        fm_per_enzyme={"CYP2B6": 0.40, "CYP2C19": 0.20, "CYP2D6": 0.15, "CYP3A4": 0.10},
        ki_values_if_inhibitor={"CYP2D6": 0.7},
        pgx_relevant_genes=["CYP2B6", "CYP2C19", "CYP2D6"],
        inlet_multiplier=1.5,
        sources=["DrugBank", "Flockhart tables", "task brief"],
    ),
    "ibuprofen": _drug(
        name="ibuprofen",
        molecular_weight=206.28,
        fu=0.01,
        ka=2.1,
        vd_l_per_kg=0.15,
        cl_l_h=4.0,
        oral_f=0.85,
        fm_per_enzyme={"CYP2C9": 0.60, "CYP2C8": 0.10},
        pgx_relevant_genes=["CYP2C9"],
        sources=["DrugBank", "Obach 2007 DMD", "task brief"],
    ),
    "aspirin": _drug(
        name="aspirin",
        molecular_weight=180.16,
        fu=0.10,
        ka=3.0,
        vd_l_per_kg=0.15,
        cl_l_h=20.0,
        oral_f=0.50,
        renal_fraction=0.25,
        sources=["DrugBank", "task brief"],
    ),
    "warfarin": _drug(
        name="warfarin",
        molecular_weight=308.33,
        fu=0.01,
        ka=1.0,
        vd_l_per_kg=0.14,
        cl_l_h=0.2,
        oral_f=1.0,
        fm_per_enzyme={"CYP2C9": 0.90, "CYP3A4": 0.05},
        pgx_relevant_genes=["CYP2C9", "VKORC1", "CYP4F2"],
        sources=["DrugBank", "Johnson 2017 CPIC", "task brief"],
    ),
    "omeprazole": _drug(
        name="omeprazole",
        molecular_weight=345.42,
        fu=0.05,
        ka=1.3,
        vd_l_per_kg=0.35,
        cl_l_h=30.0,
        oral_f=0.35,
        fm_per_enzyme={"CYP2C19": 0.80, "CYP3A4": 0.10},
        ki_values_if_inhibitor={"CYP2C19": 3.0},
        pgx_relevant_genes=["CYP2C19"],
        inlet_multiplier=2.0,
        sources=["DrugBank", "Flockhart tables", "task brief"],
    ),
    "amlodipine": _drug(
        name="amlodipine",
        molecular_weight=408.88,
        fu=0.03,
        ka=0.5,
        vd_l_per_kg=21.0,
        cl_l_h=25.0,
        oral_f=0.65,
        fm_per_enzyme={"CYP3A4": 0.90},
        pgx_relevant_genes=["CYP3A5", "CYP3A4"],
        sources=["DrugBank", "task brief"],
    ),
    "tramadol": _drug(
        name="tramadol",
        molecular_weight=263.38,
        fu=0.80,
        ka=1.1,
        vd_l_per_kg=2.7,
        cl_l_h=35.0,
        oral_f=0.75,
        fm_per_enzyme={"CYP2D6": 0.60, "CYP3A4": 0.20, "CYP2B6": 0.10},
        pgx_relevant_genes=["CYP2D6", "CYP3A4"],
        inlet_multiplier=1.5,
        sources=["DrugBank", "Crews 2021 CPIC", "task brief"],
    ),
    "midazolam": _drug(
        name="midazolam",
        molecular_weight=325.77,
        fu=0.03,
        ka=1.6,
        vd_l_per_kg=1.1,
        cl_l_h=35.0,
        oral_f=0.40,
        fm_per_enzyme={"CYP3A4": 0.95},
        inlet_multiplier=1.5,
        sources=["FDA 2020 DDI Guidance", "DrugBank", "Guest 2011 DMD benchmark"],
    ),
    "simvastatin": _drug(
        name="simvastatin",
        molecular_weight=418.57,
        fu=0.05,
        ka=1.1,
        vd_l_per_kg=3.8,
        cl_l_h=55.0,
        oral_f=0.05,
        fm_per_enzyme={"CYP3A4": 0.94},
        pgx_relevant_genes=["SLCO1B1", "CYP3A4"],
        inlet_multiplier=2.0,
        sources=["DrugBank", "Guest 2011 DMD benchmark"],
    ),
    "ketoconazole": _drug(
        name="ketoconazole",
        molecular_weight=531.43,
        fu=0.02,
        ka=1.0,
        vd_l_per_kg=1.2,
        cl_l_h=10.0,
        oral_f=0.75,
        ki_values_if_inhibitor={"CYP3A4": 0.015},
        inlet_multiplier=10.0,
        sources=["Mayhew 2000 DMD", "FDA 2020 DDI Guidance", "Guest 2011 DMD benchmark"],
    ),
    "fluconazole": _drug(
        name="fluconazole",
        molecular_weight=306.27,
        fu=0.88,
        ka=1.1,
        vd_l_per_kg=0.7,
        cl_l_h=1.2,
        oral_f=0.90,
        ki_values_if_inhibitor={"CYP2C9": 8.0, "CYP3A4": 15.0},
        inlet_multiplier=3.0,
        sources=["FDA 2020 DDI Guidance", "DrugBank", "Guest 2011 DMD benchmark"],
    ),
    "clarithromycin": _drug(
        name="clarithromycin",
        molecular_weight=747.95,
        fu=0.25,
        ka=0.8,
        vd_l_per_kg=3.5,
        cl_l_h=18.0,
        oral_f=0.55,
        ki_values_if_inhibitor={"CYP3A4": 0.25},
        kinact_ki_if_mbi={"CYP3A4": {"kinact_h": 3.6, "KI_uM": 2.25, "kdeg_h": 0.03}},
        inlet_multiplier=4.0,
        sources=["Mayhew 2000 DMD", "DrugBank"],
    ),
}


CORE_DRUGS: tuple[str, ...] = (
    "lisinopril",
    "metformin",
    "atorvastatin",
    "sertraline",
    "ibuprofen",
    "aspirin",
    "warfarin",
    "omeprazole",
    "amlodipine",
    "tramadol",
)

