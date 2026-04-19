"""
Fallback PK engine stub for Tavril.
=====================================

Produces realistic-shape concentration curves for Maya's 4 chronic meds when
the real mechanistic ``pk_engine.PKEngine`` is not importable. The stub's
return contract is a STRICT subset of the real engine: mobile-app renderable
dicts only (no numpy arrays cross the boundary; see ``simulate_concentration``
signature below).

Replacement contract (real engine, 1:1):
    simulate_concentration(drug, dose_mg, horizon_h=24.0, step_h=0.25)
        -> {"time_h": list[float], "conc_mg_l": list[float], "cmax": float, "auc": float}

    simulate_ddi(substrate, substrate_dose_mg, perpetrators, horizon_h=24.0)
        -> {"aucr": float, "cmax_ratio": float, "curves": {drug: {time_h, conc_mg_l}},
            "alerts": list[str]}

All returns are JSON-serializable. No numpy types leak through.
"""

from __future__ import annotations

import math
from typing import Iterable


# One-compartment oral PK population priors — aligned with pdtc.PRIOR where
# possible, plus extras used by the demo scenarios. Values are NOT intended
# to be physiologically exact: they produce plausibly-shaped curves so the
# mobile UI can render something real before Codex's engine lands.
_POP: dict[str, dict[str, float]] = {
    "metformin":     {"ka": 1.2, "V": 88.0,  "ke": 0.43, "F": 0.55},
    "lisinopril":    {"ka": 0.5, "V": 124.0, "ke": 0.10, "F": 0.25},
    "atorvastatin":  {"ka": 1.0, "V": 381.0, "ke": 0.10, "F": 0.14},
    "sertraline":    {"ka": 0.5, "V": 1400.0,"ke": 0.03, "F": 0.44},
    "insulin_glargine": {"ka": 0.7, "V": 12.0, "ke": 0.25, "F": 1.0},
    "ibuprofen":     {"ka": 1.5, "V": 14.0,  "ke": 0.35, "F": 0.90},
    "aspirin":       {"ka": 2.0, "V": 11.0,  "ke": 0.40, "F": 0.68},
    "warfarin":      {"ka": 1.0, "V": 8.0,   "ke": 0.017,"F": 1.00},
    "tramadol":      {"ka": 1.3, "V": 200.0, "ke": 0.12, "F": 0.68},
    "omeprazole":    {"ka": 1.0, "V": 23.0,  "ke": 1.0,  "F": 0.40},
    "amlodipine":    {"ka": 0.4, "V": 1400.0,"ke": 0.02, "F": 0.64},
    # Foods/supplements modeled as marker-compound PK surrogates.
    "kale":          {"ka": 0.7, "V": 12.0,  "ke": 0.10, "F": 0.60},
    "grapefruit":    {"ka": 0.9, "V": 18.0,  "ke": 0.18, "F": 0.55},
    "alcohol":       {"ka": 1.8, "V": 42.0,  "ke": 0.20, "F": 1.00},
    "st johns wort": {"ka": 0.6, "V": 20.0,  "ke": 0.03, "F": 0.30},
    "caffeine":      {"ka": 1.4, "V": 28.0,  "ke": 0.14, "F": 1.00},
    # Insulin fallback (already above — keep).
}

# Known competitive interactions for stub cascade alerting. In prod these
# come from the mechanistic engine's inhibitor terms + interactions_db.
_DDI_ALERTS: dict[tuple[str, str], str] = {
    ("sertraline", "tramadol"):  "Serotonin syndrome risk — tramadol + SSRI (FDA black-box).",
    ("ibuprofen",  "lisinopril"): "Renal AKI risk — NSAID + ACE inhibitor reduces GFR (~20%).",
    ("ibuprofen",  "aspirin"):    "COX-1 competition — ibuprofen blocks aspirin's antiplatelet effect.",
    ("warfarin",   "kale"):       "Vitamin K antagonism — expect INR decrease within 48 h.",
    ("atorvastatin","grapefruit"):"CYP3A4 inhibition — atorvastatin AUC up ~2.5x, myopathy risk.",
    ("sertraline", "st johns wort"): "Serotonin syndrome risk — SSRI + SJW.",
}


def _one_compartment(
    dose_mg: float, ka: float, V: float, ke: float, F: float, t: float
) -> float:
    """Bateman equation: plasma concentration (mg/L) at time t (h) after a
    single oral dose, 1-compartment model with first-order absorption."""
    if dose_mg <= 0 or t < 0:
        return 0.0
    if abs(ka - ke) < 1e-8:
        return (F * dose_mg / V) * ka * t * math.exp(-ke * t)
    return (F * dose_mg * ka / (V * (ka - ke))) * (math.exp(-ke * t) - math.exp(-ka * t))


def simulate_concentration(
    drug: str,
    dose_mg: float,
    horizon_h: float = 24.0,
    step_h: float = 0.25,
) -> dict:
    """Single-drug PK curve over ``horizon_h`` with ``step_h`` resolution."""
    drug_l = drug.lower()
    # Unknown drugs return a flat-zero curve rather than crash — keeps the
    # demo and mobile app resilient to unknown-to-the-stub substances.
    p = _POP.get(drug_l)
    if p is None:
        n_steps = max(1, int(math.ceil(horizon_h / step_h)))
        time_h = [round(i * step_h, 4) for i in range(n_steps + 1)]
        return {
            "drug": drug_l, "dose_mg": float(dose_mg),
            "time_h": time_h, "conc_mg_l": [0.0] * len(time_h),
            "cmax": 0.0, "auc": 0.0, "engine": "stub", "unknown": True,
        }
    n_steps = max(1, int(math.ceil(horizon_h / step_h)))
    time_h = [round(i * step_h, 4) for i in range(n_steps + 1)]
    conc = [
        round(_one_compartment(dose_mg, p["ka"], p["V"], p["ke"], p["F"], t), 6)
        for t in time_h
    ]
    cmax = max(conc) if conc else 0.0
    # Trapezoidal AUC.
    auc = 0.0
    for i in range(1, len(time_h)):
        auc += 0.5 * (conc[i] + conc[i - 1]) * (time_h[i] - time_h[i - 1])
    return {
        "drug": drug_l,
        "dose_mg": float(dose_mg),
        "time_h": time_h,
        "conc_mg_l": conc,
        "cmax": float(cmax),
        "auc": float(auc),
        "engine": "stub",
    }


def simulate_ddi(
    substrate: str,
    substrate_dose_mg: float,
    perpetrators: Iterable[dict] | None = None,
    horizon_h: float = 24.0,
) -> dict:
    """Substrate vs. substrate+perpetrators AUC ratio + cascade alerts.

    Parameters
    ----------
    substrate : drug being evaluated.
    substrate_dose_mg : its dose.
    perpetrators : iterable of ``{"drug": str, "dose_mg": float}``.
    """
    perps = list(perpetrators or [])
    base = simulate_concentration(substrate, substrate_dose_mg, horizon_h)

    # Stub DDI magnitude heuristic: lookup table if known, else identity.
    aucr = 1.0
    cmax_ratio = 1.0
    alerts: list[str] = []
    curves: dict[str, dict] = {substrate.lower(): base}
    for p in perps:
        perp_name = str(p["drug"]).lower()
        perp_dose = float(p.get("dose_mg", 0.0))
        curves[perp_name] = simulate_concentration(perp_name, perp_dose, horizon_h)
        key = (substrate.lower(), perp_name)
        key_rev = (perp_name, substrate.lower())
        msg = _DDI_ALERTS.get(key) or _DDI_ALERTS.get(key_rev)
        if msg:
            alerts.append(msg)
            aucr *= 1.8  # stub: flag known interactions as ~1.8x exposure
            cmax_ratio *= 1.4
    return {
        "substrate": substrate.lower(),
        "substrate_dose_mg": float(substrate_dose_mg),
        "perpetrators": [{"drug": str(p["drug"]).lower(),
                          "dose_mg": float(p.get("dose_mg", 0.0))} for p in perps],
        "aucr": float(aucr),
        "cmax_ratio": float(cmax_ratio),
        "curves": curves,
        "alerts": alerts,
        "engine": "stub",
    }


__all__ = ["simulate_concentration", "simulate_ddi"]
