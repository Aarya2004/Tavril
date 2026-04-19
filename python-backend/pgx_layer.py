"""
CPIC activity-score pharmacogenomic (PGx) adjustment layer for Tavril.

Maps patient diplotype/activity-score data to PK parameter multipliers
that the pk_engine applies at runtime.

Key clinical cases implemented:
  CYP2D6 + tramadol:   PM = inadequate analgesia; UM = fatal respiratory depression risk
  CYP2D6 + sertraline: UM = subtherapeutic; PM = 50% AUC increase
  CYP2C9 + warfarin:   *2/*3 → 50-80% dose reduction
  VKORC1 + warfarin:   rs9923231 AA = 25% dose reduction; GG = 20% increase
  CYP2C19 + omeprazole: PM = AUC 5-10×↑; RM = AUC 50%↓
  SLCO1B1 + atorvastatin: *5 carrier = 2× exposure, myopathy risk

References:
  Crews KR et al. Clin Pharmacol Ther. 2021;110:888-96. (CYP2D6/opioids — CPIC)
  Hicks JK et al. Clin Pharmacol Ther. 2015;98:127-34. (CYP2D6/SSRI — CPIC)
  Johnson JA et al. Clin Pharmacol Ther. 2017;102:397-404. (warfarin — CPIC)
  Cooper-DeHoff RM et al. Clin Pharmacol Ther. 2022;111:1009-16. (statins — CPIC)
  Sim SC et al. Clin Pharmacol Ther. 2006;79:103-13. (CYP2C19/omeprazole)
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

Phenotype = Literal["PM", "IM", "NM", "RM", "UM", "unknown"]


# ---------------------------------------------------------------------------
# CYP2D6 — diplotype → activity score
# Source: CPIC CYP2D6 allele functionality table, Crews 2021
# ---------------------------------------------------------------------------

CYP2D6_ACTIVITY_SCORES: dict[str, float] = {
    # Poor metabolisers (PM): AS = 0
    "*3/*3":   0.0,
    "*4/*4":   0.0,
    "*4/*5":   0.0,
    "*5/*5":   0.0,
    "*6/*6":   0.0,
    # Intermediate metabolisers (IM): AS = 0.25–1.25
    "*1/*4":   1.0,
    "*1/*5":   1.0,
    "*2/*4":   1.0,
    "*4/*41":  0.5,
    "*5/*41":  0.5,
    "*41/*41": 0.5,
    "*10/*10": 0.25,
    # Normal metabolisers (NM): AS = 1.5–2.25
    "*1/*1":   2.0,
    "*2/*2":   2.0,
    "*1/*2":   2.0,
    "*1/*41":  1.5,
    # Ultrarapid metabolisers (UM): AS > 2.25
    "*1xN/*1": 3.0,   # gene duplication
    "*2xN/*2": 3.0,
    "*1xN/*4": 2.0,   # UM carrier but one non-functional allele
}


def cyp2d6_phenotype(activity_score: float) -> Phenotype:
    """Map CYP2D6 activity score to phenotype (CPIC 2021 thresholds)."""
    if activity_score == 0.0:
        return "PM"
    if activity_score < 1.25:
        return "IM"
    if activity_score <= 2.25:
        return "NM"
    return "UM"


# ---------------------------------------------------------------------------
# CYP2C9 — diplotype → CL multiplier (warfarin S-enantiomer)
# Source: Johnson 2017 CPIC, Table 1
# ---------------------------------------------------------------------------

CYP2C9_CL_MULTIPLIER: dict[str, float] = {
    "*1/*1": 1.00,   # NM — full clearance
    "*1/*2": 0.78,   # IM — ~22% CL reduction
    "*1/*3": 0.52,   # IM — ~48% CL reduction
    "*2/*2": 0.60,   # IM
    "*2/*3": 0.32,   # PM-like
    "*3/*3": 0.12,   # PM — 88% CL reduction (severe warfarin sensitivity)
}


def cyp2c9_phenotype(diplotype: str) -> Phenotype:
    mult = CYP2C9_CL_MULTIPLIER.get(diplotype, 1.0)
    if mult >= 0.90:
        return "NM"
    if mult >= 0.45:
        return "IM"
    return "PM"


# ---------------------------------------------------------------------------
# VKORC1 — rs9923231 genotype → warfarin dose factor
# Source: Johnson 2017 CPIC Table 2
# VKORC1 affects pharmacodynamic target, not PK.
# The PK adjustment here is a pragmatic dose-equivalent multiplier.
# ---------------------------------------------------------------------------

VKORC1_PD_FACTOR: dict[str, float] = {
    "AA": 0.75,   # reduced VKORC1 expression → lower warfarin needed → dose × 0.75
    "AG": 1.00,   # intermediate expression (reference)
    "GG": 1.25,   # higher expression → more warfarin needed
    # rs9923231 equivalents (complement strand notation):
    "CC": 0.75,   # same as AA (complement)
    "CT": 1.00,
    "TT": 1.25,
}


# ---------------------------------------------------------------------------
# CYP2C19 — activity score → CL multiplier
# Source: Sim 2006; Caudle 2017 CPIC
# ---------------------------------------------------------------------------

CYP2C19_CL_MULTIPLIER: dict[str, float] = {
    # PM (*2/*2, *2/*3, *3/*3): CYP2C19 completely absent
    "PM":  0.12,   # omeprazole AUC 5-10× ↑ → CL ~5-10× ↓; use 8× factor midpoint
    # IM (*1/*2, *1/*3, *17/*2)
    "IM":  0.50,
    # NM (*1/*1, *1/*17 for some)
    "NM":  1.00,
    # RM / UM (*17/*17, *17/*1 in some classifications)
    "RM":  1.60,
    "UM":  2.00,
}

CYP2C19_ACTIVITY_SCORES: dict[str, float] = {
    "*2/*2":  0.0,   # PM
    "*2/*3":  0.0,
    "*3/*3":  0.0,
    "*1/*2":  1.0,   # IM
    "*1/*3":  0.5,
    "*17/*2": 1.5,
    "*1/*1":  2.0,   # NM
    "*1/*17": 2.5,   # RM
    "*17/*17":3.0,   # UM
}


def cyp2c19_phenotype(activity_score: float) -> Phenotype:
    if activity_score == 0.0:
        return "PM"
    if activity_score < 1.5:
        return "IM"
    if activity_score <= 2.25:
        return "NM"
    if activity_score <= 2.75:
        return "RM"
    return "UM"


# ---------------------------------------------------------------------------
# SLCO1B1 — rs4149056 genotype → statin exposure multiplier
# Source: Cooper-DeHoff 2022 CPIC, Table 1
# SLCO1B1 encodes OATP1B1 (hepatic uptake transporter for statins).
# Reduced function allele (*5, rs4149056) = reduced hepatic uptake → increased plasma conc.
# ---------------------------------------------------------------------------

SLCO1B1_EXPOSURE_MULTIPLIER: dict[str, float] = {
    # Normal function (NF): *1a/*1a, *1a/*1b, *1b/*1b
    "normal":   1.0,
    # Decreased function (DF): one *5 allele
    "one_star5": 1.70,   # ~70% higher statin exposure (Cooper-DeHoff 2022)
    # Poor function (PF): two *5 alleles — rare
    "two_star5": 2.40,
}

# Genotype → function class mapping
SLCO1B1_GENOTYPE_MAP: dict[str, str] = {
    "T/T":   "normal",
    "T/C":   "one_star5",   # heterozygous rs4149056
    "C/C":   "two_star5",   # homozygous rs4149056
    "*1/*1": "normal",
    "*1/*5": "one_star5",
    "*5/*5": "two_star5",
    "*1/*15":"one_star5",   # *15 = *1b + *5
    "*15/*15":"two_star5",
}


# ---------------------------------------------------------------------------
# Main adjustment function
# ---------------------------------------------------------------------------

@dataclass
class GeneEntry:
    """Patient gene panel entry."""
    diplotype: str = "*1/*1"
    activity_score: float | None = None     # overrides diplotype lookup if provided
    genotype_rs: str | None = None          # for VKORC1 / SLCO1B1 SNP notation


@dataclass
class PKMultipliers:
    """Multipliers applied to PK parameters by the pk_engine."""
    cl_multiplier: float = 1.0            # applied to ke (elimination rate constant)
    vd_multiplier: float = 1.0            # applied to V1/V2
    active_metabolite_fraction: float | None = None  # tramadol M1 formation fraction
    phenotype: Phenotype = "NM"
    warnings: list[str] = field(default_factory=list)
    recommendations: list[str] = field(default_factory=list)


def adjust_pk(drug: str, gene_panel: dict[str, GeneEntry | dict]) -> dict[str, PKMultipliers]:
    """
    Compute PK parameter multipliers for a drug given patient gene panel.

    Args:
        drug:       Drug name (lowercase, matches drug_database.DRUG_DATABASE keys).
        gene_panel: {gene_name: GeneEntry or dict with 'diplotype' / 'activity_score'}.

    Returns:
        Dict mapping gene_name → PKMultipliers.  Empty dict if no relevant genes.

    Examples:
        >>> panel = {"CYP2D6": GeneEntry(diplotype="*4/*4")}
        >>> results = adjust_pk("tramadol", panel)
        >>> results["CYP2D6"].cl_multiplier  # PM → reduced M1
        0.4

    References:
        Crews 2021 (opioids), Hicks 2015 (SSRI), Johnson 2017 (warfarin),
        Cooper-DeHoff 2022 (statins).
    """
    # Normalise gene_panel entries
    panel: dict[str, GeneEntry] = {}
    for gene, entry in gene_panel.items():
        if isinstance(entry, dict):
            panel[gene] = GeneEntry(
                diplotype=entry.get("diplotype", "*1/*1"),
                activity_score=entry.get("activity_score"),
                genotype_rs=entry.get("genotype_rs"),
            )
        else:
            panel[gene] = entry

    # Route to drug-specific handler
    handlers = _DRUG_PGX_HANDLERS.get(drug, [])
    if not handlers:
        return {}

    result: dict[str, PKMultipliers] = {}
    for handler in handlers:
        updates = handler(drug, panel)
        result.update(updates)
    return result


# ---------------------------------------------------------------------------
# Drug-specific PGx handlers
# ---------------------------------------------------------------------------

def _handle_cyp2d6(drug: str, panel: dict[str, GeneEntry]) -> dict[str, PKMultipliers]:
    entry = panel.get("CYP2D6")
    if entry is None:
        return {}

    # Resolve activity score
    if entry.activity_score is not None:
        as_score = entry.activity_score
    else:
        as_score = CYP2D6_ACTIVITY_SCORES.get(entry.diplotype, 2.0)

    phenotype = cyp2d6_phenotype(as_score)
    mult = PKMultipliers(phenotype=phenotype)

    if drug == "tramadol":
        # CYP2D6 converts tramadol to O-desmethyltramadol (M1), the active µ-opioid metabolite.
        # M1 fraction ∝ CYP2D6 activity score. Source: Paar 1997 CPT; Crews 2021 CPIC.
        if phenotype == "PM":
            mult.cl_multiplier = 0.40          # 60% reduction in CYP2D6-mediated CL
            mult.active_metabolite_fraction = 0.25  # M1 reduced to ~25% of NM value
            mult.warnings.append(
                "CYP2D6 PM: tramadol M1 (active opioid) formation severely reduced. "
                "Expect inadequate analgesia. Consider non-CYP2D6 opioid (morphine, hydromorphone)."
            )
            mult.recommendations.append("Avoid tramadol in CYP2D6 PMs. CPIC recommendation: use alternative.")
        elif phenotype == "IM":
            mult.cl_multiplier = 0.70
            mult.active_metabolite_fraction = 0.65
            mult.warnings.append("CYP2D6 IM: tramadol M1 reduced. Monitor analgesia response.")
        elif phenotype == "NM":
            mult.cl_multiplier = 1.00
            mult.active_metabolite_fraction = 1.00
        else:  # UM
            mult.cl_multiplier = 1.60
            mult.active_metabolite_fraction = 3.00  # M1 3× NM (FDA black box: codeine in breastfeeding UM)
            mult.warnings.append(
                "CYP2D6 UM: DANGER — tramadol M1 formation 3× normal. "
                "Risk of fatal respiratory depression. CONTRAINDICATED in known UMs."
            )
            mult.recommendations.append(
                "AVOID tramadol in CYP2D6 UMs. FDA black box warning. CPIC: use morphine or hydromorphone."
            )

    elif drug == "sertraline":
        # UM clears sertraline 2× faster → subtherapeutic; PM 50% AUC increase.
        # Source: Hicks 2015 CPIC SSRI guideline.
        if phenotype == "PM":
            mult.cl_multiplier = 0.50
            mult.warnings.append("CYP2D6 PM: sertraline AUC ~50% higher. Monitor for adverse effects.")
            mult.recommendations.append("Consider 50% dose reduction or switch to non-CYP2D6 SSRI (escitalopram).")
        elif phenotype == "IM":
            mult.cl_multiplier = 0.75
            mult.warnings.append("CYP2D6 IM: modest sertraline AUC increase. Standard starting dose OK.")
        elif phenotype == "UM":
            mult.cl_multiplier = 2.00
            mult.warnings.append("CYP2D6 UM: sertraline clearance 2× faster → possible subtherapeutic levels.")
            mult.recommendations.append("Consider escitalopram or citalopram (minimal CYP2D6).")

    return {"CYP2D6": mult}


def _handle_cyp2c9_warfarin(drug: str, panel: dict[str, GeneEntry]) -> dict[str, PKMultipliers]:
    if drug != "warfarin":
        return {}
    entry = panel.get("CYP2C9")
    if entry is None:
        return {}

    cl_mult = CYP2C9_CL_MULTIPLIER.get(entry.diplotype, 1.0)
    phenotype = cyp2c9_phenotype(entry.diplotype)
    mult = PKMultipliers(cl_multiplier=cl_mult, phenotype=phenotype)

    if phenotype == "PM":
        mult.warnings.append(
            f"CYP2C9 {entry.diplotype}: warfarin CL reduced {(1-cl_mult)*100:.0f}%. "
            "Severely reduced S-warfarin clearance — high bleeding risk at standard doses."
        )
        mult.recommendations.append(
            "Start at 25-50% standard dose. INR daily for 1 week. CPIC: Johnson 2017."
        )
    elif phenotype == "IM":
        mult.warnings.append(
            f"CYP2C9 {entry.diplotype}: warfarin CL reduced {(1-cl_mult)*100:.0f}%. "
            "Start at 50-75% standard dose."
        )

    return {"CYP2C9": mult}


def _handle_vkorc1_warfarin(drug: str, panel: dict[str, GeneEntry]) -> dict[str, PKMultipliers]:
    if drug != "warfarin":
        return {}
    entry = panel.get("VKORC1")
    if entry is None:
        return {}

    # VKORC1 affects PD (warfarin sensitivity), not PK directly.
    # We model it as a dose-equivalent CL multiplier (inverse relationship).
    # AA genotype → 25% lower warfarin requirement → equivalent to 25% higher CL for PK model.
    genotype = entry.genotype_rs or entry.diplotype
    pd_factor = VKORC1_PD_FACTOR.get(genotype, 1.0)

    # To achieve equivalent anticoagulation with lower dose requirement,
    # model as CL multiplier = 1/pd_factor (increased sensitivity = effectively lower clearance needed)
    # Actually: lower dose needed = same drug, lower target. We model sensitivity as CL adjustment.
    # cl_mult = pd_factor (AA → 0.75 → warfarin cleared more slowly, OR patient more sensitive)
    # Convention: cl_multiplier here represents relative CL change.
    # VKORC1 is a PD effect, so we flag it separately.
    mult = PKMultipliers(
        cl_multiplier=1.0,   # PK unchanged; PD effect modelled via pd_factor
        phenotype="NM",
    )
    mult.warnings.append(
        f"VKORC1 {genotype}: warfarin sensitivity factor = {pd_factor}. "
        "PD effect — same PK, lower/higher INR response."
    )
    if pd_factor < 1.0:
        mult.recommendations.append(
            f"VKORC1 {genotype}: start at {int(pd_factor*100)}% standard dose. "
            "INR monitoring as per CPIC Johnson 2017."
        )

    return {"VKORC1": mult}


def _handle_cyp2c19(drug: str, panel: dict[str, GeneEntry]) -> dict[str, PKMultipliers]:
    if drug not in ("omeprazole",):
        return {}
    entry = panel.get("CYP2C19")
    if entry is None:
        return {}

    if entry.activity_score is not None:
        as_score = entry.activity_score
    else:
        as_score = CYP2C19_ACTIVITY_SCORES.get(entry.diplotype, 2.0)

    phenotype = cyp2c19_phenotype(as_score)
    phenotype_str: Phenotype = phenotype  # type: ignore[assignment]
    cl_mult = CYP2C19_CL_MULTIPLIER.get(phenotype, 1.0)

    mult = PKMultipliers(cl_multiplier=cl_mult, phenotype=phenotype_str)

    if phenotype == "PM":
        mult.warnings.append(
            "CYP2C19 PM: omeprazole AUC 5-10× higher than NM. "
            "Efficacy improved but adverse effect risk increased at standard doses."
        )
        mult.recommendations.append("Consider 50% dose reduction for omeprazole in CYP2C19 PMs.")
    elif phenotype == "RM":
        mult.warnings.append("CYP2C19 RM: omeprazole cleared 60% faster. May need higher dose for H. pylori.")
    elif phenotype == "UM":
        mult.warnings.append("CYP2C19 UM: omeprazole AUC ~50% lower. Standard dosing may be insufficient.")

    return {"CYP2C19": mult}


def _handle_slco1b1(drug: str, panel: dict[str, GeneEntry]) -> dict[str, PKMultipliers]:
    if drug not in ("atorvastatin", "simvastatin"):
        return {}
    entry = panel.get("SLCO1B1")
    if entry is None:
        return {}

    genotype = entry.genotype_rs or entry.diplotype
    func_class = SLCO1B1_GENOTYPE_MAP.get(genotype, "normal")
    exposure_mult = SLCO1B1_EXPOSURE_MULTIPLIER.get(func_class, 1.0)

    # Increased statin exposure = effectively reduced clearance in PK model
    # cl_multiplier = 1/exposure_mult (less clearance = higher AUC = higher exposure)
    cl_mult = 1.0 / exposure_mult

    mult = PKMultipliers(cl_multiplier=cl_mult, phenotype="NM")

    if func_class == "one_star5":
        mult.warnings.append(
            f"SLCO1B1 *5 carrier ({genotype}): {drug} plasma exposure ~70% higher. "
            "Myopathy risk elevated. Monitor CK. Cooper-DeHoff 2022 CPIC."
        )
        mult.recommendations.append(
            f"Consider lower {drug} dose or alternative statin (pravastatin — not OATP1B1 substrate)."
        )
    elif func_class == "two_star5":
        mult.warnings.append(
            f"SLCO1B1 *5/*5 ({genotype}): {drug} exposure 2.4×. High myopathy risk."
        )
        mult.recommendations.append("Avoid simvastatin/atorvastatin. Switch to pravastatin or rosuvastatin (lower SLCO1B1 dependence).")

    return {"SLCO1B1": mult}


# ---------------------------------------------------------------------------
# Drug → applicable handler list
# ---------------------------------------------------------------------------

_DRUG_PGX_HANDLERS: dict[str, list] = {
    "tramadol":    [_handle_cyp2d6],
    "sertraline":  [_handle_cyp2d6],
    "warfarin":    [_handle_cyp2c9_warfarin, _handle_vkorc1_warfarin],
    "omeprazole":  [_handle_cyp2c19],
    "atorvastatin":[_handle_slco1b1],
    "simvastatin": [_handle_slco1b1],
}


# ---------------------------------------------------------------------------
# Combined report utility
# ---------------------------------------------------------------------------

def pgx_report(drug: str, gene_panel: dict) -> dict:
    """
    Full PGx report for a drug + gene panel.

    Returns dict with 'drug', 'multipliers', 'has_warnings', 'warnings', 'recommendations'.
    """
    results = adjust_pk(drug, gene_panel)
    warnings: list[str] = []
    recommendations: list[str] = []
    multiplier_summary: dict[str, float] = {}

    for gene, m in results.items():
        warnings.extend(m.warnings)
        recommendations.extend(m.recommendations)
        multiplier_summary[gene] = {
            "cl_multiplier": m.cl_multiplier,
            "phenotype": m.phenotype,
        }

    # Effective combined CL multiplier (product of all gene effects)
    effective_cl = 1.0
    for m in results.values():
        effective_cl *= m.cl_multiplier

    return {
        "drug": drug,
        "effective_cl_multiplier": round(effective_cl, 3),
        "genes": multiplier_summary,
        "has_warnings": bool(warnings),
        "warnings": warnings,
        "recommendations": recommendations,
    }
