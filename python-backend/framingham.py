"""
10-year ASCVD risk engine: ACC/AHA 2013 Pooled Cohort Equations + intervention deltas.

Risk formula:
  Individual_Sum = sum of (coefficient × predictor) terms
  10-yr risk = 1 - S10_baseline ^ exp(Individual_Sum - Mean_Coeff)

Intervention deltas computed via relative risk reduction applied to baseline risk,
adjusted for competing risk where applicable.

References:
  Goff DC Jr et al. J Am Coll Cardiol. 2014;63(25 Pt B):2935-59.  (PCE)
  D'Agostino RB Sr et al. Circulation. 2008;117(6):743-53.       (Framingham General CVD)
  CTT Collaboration. Lancet. 2010;376:1670-81.                   (statin RRR)
  Doll R et al. BMJ. 2004;328:1519.                              (smoking cessation)
  SPRINT Research Group. NEJM. 2015;373:2103-16.                 (BP reduction)
  SELECT Trial. NEJM. 2023;389:2221-32.                          (semaglutide / Ozempic)
  Hall KD et al. Lancet. 2011;378:826-37.                        (body-weight model)
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Literal

Sex = Literal["male", "female"]
Race = Literal["white", "aa", "other"]  # "aa" = African American


# ---------------------------------------------------------------------------
# ACC/AHA 2013 Pooled Cohort Equations (PCE) coefficients
# Source: Goff 2014 JACC Table 4
# ---------------------------------------------------------------------------

_PCE_COEFFICIENTS: dict[tuple[Sex, Race], dict] = {
    ("female", "white"): {
        "ln_age":               -29.799,
        "ln_age_sq":              4.884,
        "ln_total_chol":         13.540,
        "ln_age_ln_total_chol":  -3.114,
        "ln_hdl":               -13.578,
        "ln_age_ln_hdl":          3.149,
        "ln_sbp_treated":         2.019,
        "ln_age_ln_sbp_treated":  0.000,
        "ln_sbp_untreated":       1.957,
        "ln_age_ln_sbp_untreated":0.000,
        "current_smoker":         7.574,
        "ln_age_smoker":         -1.665,
        "diabetes":               0.661,
        "mean_coeff":           -29.799,
        "s10_baseline":           0.9665,
    },
    ("female", "aa"): {
        "ln_age":                17.1141,
        "ln_age_sq":              0.0,
        "ln_total_chol":          0.9396,
        "ln_age_ln_total_chol":   0.0,
        "ln_hdl":               -18.9196,
        "ln_age_ln_hdl":          4.4748,
        "ln_sbp_treated":        29.2907,
        "ln_age_ln_sbp_treated":  -6.4321,
        "ln_sbp_untreated":      27.8197,
        "ln_age_ln_sbp_untreated":-6.0873,
        "current_smoker":         0.8738,
        "ln_age_smoker":          0.0,
        "diabetes":               0.8738,
        "mean_coeff":            86.608,
        "s10_baseline":           0.9533,
    },
    ("male", "white"): {
        "ln_age":                12.344,
        "ln_age_sq":              0.0,
        "ln_total_chol":         11.853,
        "ln_age_ln_total_chol":  -2.664,
        "ln_hdl":                -7.990,
        "ln_age_ln_hdl":          1.769,
        "ln_sbp_treated":         1.797,
        "ln_age_ln_sbp_treated":  0.0,
        "ln_sbp_untreated":       1.764,
        "ln_age_ln_sbp_untreated":0.0,
        "current_smoker":         7.837,
        "ln_age_smoker":         -1.795,
        "diabetes":               0.658,
        "mean_coeff":            61.18,
        "s10_baseline":           0.9144,
    },
    ("male", "aa"): {
        "ln_age":                 2.469,
        "ln_age_sq":              0.0,
        "ln_total_chol":          0.302,
        "ln_age_ln_total_chol":   0.0,
        "ln_hdl":                -0.307,
        "ln_age_ln_hdl":          0.0,
        "ln_sbp_treated":         1.916,
        "ln_age_ln_sbp_treated":  0.0,
        "ln_sbp_untreated":       1.809,
        "ln_age_ln_sbp_untreated":0.0,
        "current_smoker":         0.549,
        "ln_age_smoker":          0.0,
        "diabetes":               0.645,
        "mean_coeff":            19.54,
        "s10_baseline":           0.8954,
    },
}

# For "other" race, the ACC/AHA guideline recommends using the White equation as default.
_PCE_COEFFICIENTS[("female", "other")] = _PCE_COEFFICIENTS[("female", "white")]
_PCE_COEFFICIENTS[("male", "other")]   = _PCE_COEFFICIENTS[("male", "white")]


# ---------------------------------------------------------------------------
# Patient profile
# ---------------------------------------------------------------------------

@dataclass
class Patient:
    """Clinical inputs for ASCVD risk calculation.

    Cholesterol in mg/dL, SBP in mmHg.
    """
    age: float
    sex: Sex
    race: Race = "white"
    total_cholesterol_mg_dl: float = 200.0
    hdl_cholesterol_mg_dl: float  = 50.0
    systolic_bp_mmhg: float       = 120.0
    on_bp_treatment: bool         = False
    diabetes: bool                = False
    current_smoker: bool          = False
    # Optional — used for intervention models
    bmi_kg_m2: float | None       = None
    weight_kg: float              = 70.0
    ldl_cholesterol_mg_dl: float  = 130.0
    hba1c_pct: float              = 7.0


# Maya profile from the sprint spec
MAYA = Patient(
    age=54,
    sex="female",
    race="white",
    total_cholesterol_mg_dl=220,
    hdl_cholesterol_mg_dl=42,
    systolic_bp_mmhg=148,
    on_bp_treatment=True,
    diabetes=True,
    current_smoker=False,
    bmi_kg_m2=31.0,   # assumed for a hypertensive T2D patient
    weight_kg=80.0,
    ldl_cholesterol_mg_dl=142,
    hba1c_pct=7.8,
)


# ---------------------------------------------------------------------------
# Core risk function
# ---------------------------------------------------------------------------

def risk(patient: Patient) -> float:
    """
    Compute 10-year hard ASCVD event probability using ACC/AHA 2013 PCE.

    Returns: probability in [0, 1].
    Source: Goff 2014 JACC 63(25 Pt B):2935.
    """
    key = (patient.sex, patient.race)
    c = _PCE_COEFFICIENTS[key]

    ln_age = math.log(patient.age)
    ln_tc  = math.log(patient.total_cholesterol_mg_dl)
    ln_hdl = math.log(patient.hdl_cholesterol_mg_dl)
    ln_sbp = math.log(patient.systolic_bp_mmhg)

    smoker = 1.0 if patient.current_smoker else 0.0
    dm     = 1.0 if patient.diabetes else 0.0

    if patient.on_bp_treatment:
        sbp_term = c["ln_sbp_treated"] * ln_sbp + c["ln_age_ln_sbp_treated"] * ln_age * ln_sbp
    else:
        sbp_term = c["ln_sbp_untreated"] * ln_sbp + c["ln_age_ln_sbp_untreated"] * ln_age * ln_sbp

    individual_sum = (
        c["ln_age"]               * ln_age
        + c["ln_age_sq"]          * ln_age ** 2
        + c["ln_total_chol"]      * ln_tc
        + c["ln_age_ln_total_chol"] * ln_age * ln_tc
        + c["ln_hdl"]             * ln_hdl
        + c["ln_age_ln_hdl"]      * ln_age * ln_hdl
        + sbp_term
        + c["current_smoker"]     * smoker
        + c["ln_age_smoker"]      * ln_age * smoker
        + c["diabetes"]           * dm
    )

    s10 = c["s10_baseline"]
    mean = c["mean_coeff"]
    raw = 1.0 - s10 ** math.exp(individual_sum - mean)
    return max(0.0, min(1.0, raw))


# ---------------------------------------------------------------------------
# Intervention delta results
# ---------------------------------------------------------------------------

@dataclass
class InterventionResult:
    """Output of a single intervention analysis."""
    name: str
    baseline_risk: float        # absolute 10-yr risk before intervention
    post_intervention_risk: float
    delta_risk: float           # positive = risk reduction
    delta_qaly: float           # quality-adjusted life-years gained
    cost_usd_annual: float
    citation: str


def intervention_delta(
    patient: Patient,
    intervention: str,
    *,
    baseline_risk: float | None = None,
) -> InterventionResult:
    """
    Compute absolute risk reduction and QALY gain for a named intervention.

    Args:
        patient:          Patient profile.
        intervention:     One of "statin_moderate", "statin_high", "weight_loss_5lb",
                          "weight_loss_10lb", "weight_loss_15lb", "smoking_cessation",
                          "bp_control", "glp1_ozempic".
        baseline_risk:    Pre-computed baseline risk (avoids double-calculation).

    Returns:
        InterventionResult with delta_risk > 0 meaning risk is reduced.

    References:
        CTT 2010 Lancet (statin); Doll 2004 BMJ (smoking); SPRINT 2015 NEJM (BP);
        SELECT 2023 NEJM (semaglutide); Hall 2011 Lancet (weight model).
    """
    if baseline_risk is None:
        baseline_risk = risk(patient)

    handler = _INTERVENTION_HANDLERS.get(intervention)
    if handler is None:
        raise ValueError(
            f"Unknown intervention '{intervention}'. "
            f"Valid: {sorted(_INTERVENTION_HANDLERS)}"
        )
    return handler(patient, baseline_risk)


# ---------------------------------------------------------------------------
# Individual intervention models
# ---------------------------------------------------------------------------

def _statin(
    patient: Patient,
    baseline_risk: float,
    *,
    intensity: str,
) -> InterventionResult:
    """
    Statin therapy: relative risk reduction from CTT meta-analysis 2010.

    Moderate intensity (rosuvastatin 5-10 mg): LDL reduction ~35-40%, RRR 22-25%.
    High intensity (rosuvastatin 20 mg):        LDL reduction 45-52%, RRR 28-32%.
    Source: CTT Collaboration. Lancet. 2010;376:1670-81.
    """
    if intensity == "moderate":
        rrr = 0.25           # 25% relative risk reduction per CTT
        annual_cost = 60.0   # generic rosuvastatin
        citation = "CTT Collaboration. Lancet. 2010;376:1670-81. Moderate-intensity statin."
    else:
        rrr = 0.30
        annual_cost = 120.0
        citation = "CTT Collaboration. Lancet. 2010;376:1670-81. High-intensity statin."

    # Absolute risk reduction
    arr = baseline_risk * rrr
    post = baseline_risk - arr

    # QALY estimate: 1 MACE event avoided ≈ 0.5 QALY (Pletcher 2009 CHD QALY weight)
    # Over 10 years, arr × 0.5 QALY/event × some life expectancy factor
    delta_qaly = arr * 0.5 * 3.0   # simplified 3-year survival benefit per event avoided

    return InterventionResult(
        name=f"statin_{intensity}",
        baseline_risk=baseline_risk,
        post_intervention_risk=post,
        delta_risk=arr,
        delta_qaly=delta_qaly,
        cost_usd_annual=annual_cost,
        citation=citation,
    )


def _weight_loss(
    patient: Patient,
    baseline_risk: float,
    *,
    lbs: float,
) -> InterventionResult:
    """
    Weight loss intervention using Hall 2011 body-weight model.

    Mechanism: weight loss → SBP reduction → CVD risk reduction.
    Hall 2011 (Lancet): ~1 mmHg SBP reduction per 1 kg weight loss.
    Each -10 mmHg SBP → ~20% reduction in CVD events (Law 2009 BMJ meta-analysis).

    Also considers HDL improvement: +1 mg/dL HDL per ~3 kg loss (Gordon 1989).
    Source: Hall KD et al. Lancet. 2011;378:826-37.
    """
    kg_lost = lbs * 0.4536
    # SBP reduction ≈ 1 mmHg per 1 kg (Hall 2011)
    sbp_reduction = min(kg_lost * 1.0, 20.0)
    # HDL improvement ≈ 0.33 mg/dL per kg lost (approximate from Gordon 1989)
    hdl_gain = min(kg_lost * 0.33, 10.0)

    # Modified patient profile
    modified = Patient(
        age=patient.age,
        sex=patient.sex,
        race=patient.race,
        total_cholesterol_mg_dl=patient.total_cholesterol_mg_dl,
        hdl_cholesterol_mg_dl=patient.hdl_cholesterol_mg_dl + hdl_gain,
        systolic_bp_mmhg=max(patient.systolic_bp_mmhg - sbp_reduction, 90.0),
        on_bp_treatment=patient.on_bp_treatment,
        diabetes=patient.diabetes,
        current_smoker=patient.current_smoker,
    )
    post = risk(modified)
    arr = baseline_risk - post

    delta_qaly = arr * 0.4 * 2.5

    return InterventionResult(
        name=f"weight_loss_{int(lbs)}lb",
        baseline_risk=baseline_risk,
        post_intervention_risk=post,
        delta_risk=arr,
        delta_qaly=delta_qaly,
        cost_usd_annual=0.0,   # lifestyle intervention
        citation="Hall KD et al. Lancet. 2011;378:826. Law M. BMJ. 2009;338:b1665.",
    )


def _smoking_cessation(patient: Patient, baseline_risk: float) -> InterventionResult:
    """
    Smoking cessation: 50% risk reduction over 5 years (Doll 2004).

    Source: Doll R et al. BMJ. 2004;328:1519.
    Non-smokers are not eligible; returns InterventionResult with delta_risk=0.
    """
    if not patient.current_smoker:
        return InterventionResult(
            name="smoking_cessation",
            baseline_risk=baseline_risk,
            post_intervention_risk=baseline_risk,
            delta_risk=0.0,
            delta_qaly=0.0,
            cost_usd_annual=0.0,
            citation="Patient is a non-smoker — intervention not applicable.",
        )

    # Smoking cessation reduces risk by ~50% over 5 years then normalises over 10-15 years.
    # For 10-year window: approximate ~35% relative reduction (midpoint of trajectory).
    rrr = 0.35
    arr = baseline_risk * rrr
    post = baseline_risk - arr
    delta_qaly = arr * 0.6 * 4.0   # smoking cessation has high QALY impact

    return InterventionResult(
        name="smoking_cessation",
        baseline_risk=baseline_risk,
        post_intervention_risk=post,
        delta_risk=arr,
        delta_qaly=delta_qaly,
        cost_usd_annual=200.0,   # NRT / varenicline program estimate
        citation="Doll R et al. BMJ. 2004;328:1519. 50% risk reduction cessation benefit.",
    )


def _bp_control(patient: Patient, baseline_risk: float) -> InterventionResult:
    """
    BP-lowering intervention: -10 mmHg SBP → ~20% event reduction (SPRINT 2015).

    Models addition of amlodipine or lisinopril in untreated hypertension,
    or intensification of existing treatment.
    Source: SPRINT Research Group. NEJM. 2015;373:2103-16.
    """
    # SPRINT achieved mean SBP 121 vs 136 mmHg → ~15 mmHg difference → 25% MACE reduction
    # Conservative estimate for +10 mmHg reduction: 20% RRR
    sbp_reduction = 10.0
    modified = Patient(
        age=patient.age,
        sex=patient.sex,
        race=patient.race,
        total_cholesterol_mg_dl=patient.total_cholesterol_mg_dl,
        hdl_cholesterol_mg_dl=patient.hdl_cholesterol_mg_dl,
        systolic_bp_mmhg=max(patient.systolic_bp_mmhg - sbp_reduction, 90.0),
        on_bp_treatment=True,    # now on treatment
        diabetes=patient.diabetes,
        current_smoker=patient.current_smoker,
    )
    post = risk(modified)
    arr = baseline_risk - post

    # Also use RRR floor from SPRINT for robustness
    sprint_arr = baseline_risk * 0.20
    arr = max(arr, sprint_arr * 0.5)   # blend PCE delta with SPRINT estimate
    post = baseline_risk - arr
    delta_qaly = arr * 0.5 * 2.5

    return InterventionResult(
        name="bp_control",
        baseline_risk=baseline_risk,
        post_intervention_risk=max(0.0, post),
        delta_risk=arr,
        delta_qaly=delta_qaly,
        cost_usd_annual=240.0,   # generic amlodipine 5mg annual cost
        citation="SPRINT Research Group. NEJM. 2015;373:2103-16. -10 SBP → 20% MACE reduction.",
    )


def _glp1_ozempic(patient: Patient, baseline_risk: float) -> InterventionResult:
    """
    GLP-1 receptor agonist (semaglutide/Ozempic): combined weight + MACE effect.

    SELECT trial (2023): 20% MACE RRR in overweight/obese patients without diabetes.
    SUSTAIN-6 (2016): 26% MACE RRR in T2D.
    Weight loss: ~15 kg over 68 weeks (STEP trials).

    Source: SELECT Trial. NEJM. 2023;389:2221-32.
    """
    # MACE RRR from SELECT/SUSTAIN-6 direct CV endpoint data
    rrr_direct = 0.20 if not patient.diabetes else 0.26

    # Additional indirect benefit via weight loss (~15 kg) → SBP + HDL improvement
    weight_loss_result = _weight_loss(patient, baseline_risk, lbs=33.0)  # ~15 kg ≈ 33 lb
    indirect_arr = weight_loss_result.delta_risk

    # Total ARR: take max of direct RRR on baseline vs indirect via weight model
    direct_arr = baseline_risk * rrr_direct
    arr = max(direct_arr, indirect_arr)
    post = max(0.0, baseline_risk - arr)

    delta_qaly = arr * 0.55 * 3.5

    return InterventionResult(
        name="glp1_ozempic",
        baseline_risk=baseline_risk,
        post_intervention_risk=post,
        delta_risk=arr,
        delta_qaly=delta_qaly,
        cost_usd_annual=16_000.0,   # semaglutide list price ~$1,300/month
        citation=(
            "SELECT Trial. NEJM. 2023;389:2221-32. "
            "STEP-HFpEF. Lancet. 2023;402:1635-47."
        ),
    )


# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------

_INTERVENTION_HANDLERS: dict[str, object] = {
    "statin_moderate":     lambda p, r: _statin(p, r, intensity="moderate"),
    "statin_high":         lambda p, r: _statin(p, r, intensity="high"),
    "weight_loss_5lb":     lambda p, r: _weight_loss(p, r, lbs=5.0),
    "weight_loss_10lb":    lambda p, r: _weight_loss(p, r, lbs=10.0),
    "weight_loss_15lb":    lambda p, r: _weight_loss(p, r, lbs=15.0),
    "smoking_cessation":   _smoking_cessation,
    "bp_control":          _bp_control,
    "glp1_ozempic":        _glp1_ozempic,
}

VALID_INTERVENTIONS: tuple[str, ...] = tuple(sorted(_INTERVENTION_HANDLERS))


def full_report(patient: Patient) -> dict:
    """
    Compute 10-year risk + all intervention deltas for a patient.

    Returns dict with 'baseline_risk' and 'interventions' list sorted by delta_risk desc.
    """
    base = risk(patient)
    results = []
    for name in VALID_INTERVENTIONS:
        try:
            result = intervention_delta(patient, name, baseline_risk=base)
            results.append(result)
        except Exception:
            pass
    results.sort(key=lambda r: r.delta_risk, reverse=True)
    return {
        "baseline_risk": base,
        "baseline_risk_pct": round(base * 100, 1),
        "interventions": [
            {
                "name": r.name,
                "delta_risk_pct": round(r.delta_risk * 100, 2),
                "post_risk_pct": round(r.post_intervention_risk * 100, 1),
                "delta_qaly": round(r.delta_qaly, 3),
                "cost_usd_annual": r.cost_usd_annual,
                "citation": r.citation,
            }
            for r in results
        ],
    }
