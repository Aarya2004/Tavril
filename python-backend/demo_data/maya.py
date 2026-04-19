"""
Maya — Tavril demo patient.
============================

Full, realistic patient record used by every hackathon demo scenario.
All numeric values are bounded to plausible clinical ranges. Wearable
traces are deterministic (seeded pseudo-random) so demos reproduce
exactly across rehearsals.

She is a 54-yr-old woman with T2DM, hypertension, hyperlipidemia, and
mild depression — the modal multi-morbid primary-care patient.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Literal


# ---------------------------------------------------------------------------
# Entry types
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class MedicationEntry:
    name: str
    dose_mg: float
    schedule: str                       # e.g. "BID", "QD", "HS"
    route: Literal["PO", "SC", "IM", "IV"] = "PO"
    indication: str = ""
    start_date: str = ""                # ISO
    rxnorm: str = ""


@dataclass(frozen=True)
class SymptomEntry:
    timestamp: str                      # ISO8601 UTC
    symptom: str
    severity: int                       # 1-5
    note: str = ""


@dataclass(frozen=True)
class CGMPoint:
    timestamp: str
    mg_dl: float


@dataclass(frozen=True)
class HRVPoint:
    timestamp: str
    rmssd_ms: float


@dataclass(frozen=True)
class AppointmentEntry:
    when: str                           # ISO8601
    provider: str
    reason: str


# ---------------------------------------------------------------------------
# Deterministic trace generation
# ---------------------------------------------------------------------------

# Anchor "now" to a fixed datetime so the 30-day traces are stable across
# demos. Uses UTC; the mobile client renders in local TZ.
DEMO_NOW = datetime(2026, 4, 18, 9, 0, 0, tzinfo=timezone.utc)


def _cgm_trace(days: int = 30, step_min: int = 15, seed: int = 7) -> tuple[CGMPoint, ...]:
    """Synthetic CGM with realistic diurnal + post-prandial excursions.

    Baseline 105-130 mg/dL (well-controlled T2D on metformin+insulin),
    breakfast spike to ~170, lunch to ~160, dinner to ~175, overnight
    dip to ~95. ~5 mg/dL sensor jitter.
    """
    rng = random.Random(seed)
    points: list[CGMPoint] = []
    total_steps = days * 24 * 60 // step_min
    start = DEMO_NOW - timedelta(days=days)
    for i in range(total_steps):
        t = start + timedelta(minutes=i * step_min)
        hour = t.hour + t.minute / 60.0
        # Diurnal baseline
        base = 105.0
        # Meal spikes (7am, 12pm, 6pm)
        spike = 0.0
        for meal_h, mag in [(7.0, 65.0), (12.0, 55.0), (18.0, 70.0)]:
            spike += mag * math.exp(-((hour - meal_h) ** 2) / 1.5)
        # Overnight dip
        if hour < 5 or hour > 23:
            base -= 10.0
        val = base + spike + rng.gauss(0, 5.0)
        points.append(CGMPoint(t.isoformat(), round(max(70.0, min(260.0, val)), 1)))
    return tuple(points)


def _hrv_trace(days: int = 30, seed: int = 11) -> tuple[HRVPoint, ...]:
    """Nightly RMSSD samples. Baseline ~28 ms (T2D + middle-aged woman)."""
    rng = random.Random(seed)
    points: list[HRVPoint] = []
    start = DEMO_NOW - timedelta(days=days)
    for d in range(days):
        t = start + timedelta(days=d, hours=3)  # 3am sample
        val = 28.0 + rng.gauss(0, 4.0)
        points.append(HRVPoint(t.isoformat(), round(max(10.0, val), 1)))
    return tuple(points)


def _symptom_log() -> tuple[SymptomEntry, ...]:
    """14-day tingling-feet log for the B12 deficiency catch demo + 2 others."""
    entries: list[SymptomEntry] = []
    for d in range(14, 0, -1):
        t = DEMO_NOW - timedelta(days=d, hours=20)
        sev = 2 if d > 7 else 3          # worsening over time
        entries.append(SymptomEntry(
            timestamp=t.isoformat(),
            symptom="tingling feet",
            severity=sev,
            note="bilateral, worse at night",
        ))
    # A couple of unrelated minor symptoms for realism
    entries.append(SymptomEntry(
        timestamp=(DEMO_NOW - timedelta(days=5, hours=9)).isoformat(),
        symptom="fatigue",
        severity=3,
        note="no obvious trigger",
    ))
    entries.append(SymptomEntry(
        timestamp=(DEMO_NOW - timedelta(days=2, hours=11)).isoformat(),
        symptom="mild headache",
        severity=2,
        note="",
    ))
    return tuple(entries)


# ---------------------------------------------------------------------------
# MayaProfile
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class MayaProfile:
    # Demographics
    patient_id: str = "maya-demo-001"
    name: str = "Maya Patel"
    age: int = 54
    sex: Literal["F", "M"] = "F"
    weight_kg: float = 78.0
    height_cm: float = 165.0
    race: Literal["white", "aa", "asian", "hispanic", "other"] = "other"

    # Medications (real drug names from drug_database.py)
    medications: tuple[MedicationEntry, ...] = (
        MedicationEntry(
            name="lisinopril", dose_mg=20.0, schedule="QD", route="PO",
            indication="hypertension", start_date="2022-05-14", rxnorm="314076",
        ),
        MedicationEntry(
            name="metformin", dose_mg=1000.0, schedule="BID", route="PO",
            indication="type 2 diabetes", start_date="2021-09-02", rxnorm="860975",
        ),
        MedicationEntry(
            name="atorvastatin", dose_mg=40.0, schedule="HS", route="PO",
            indication="hyperlipidemia, primary prevention", start_date="2023-02-11", rxnorm="617312",
        ),
        MedicationEntry(
            name="sertraline", dose_mg=50.0, schedule="QD", route="PO",
            indication="major depressive disorder, mild", start_date="2024-06-22", rxnorm="312940",
        ),
        MedicationEntry(
            name="insulin_glargine", dose_mg=18.0, schedule="HS", route="SC",
            indication="basal insulin for T2DM", start_date="2024-11-03", rxnorm="285018",
        ),
    )

    # Labs (most recent, per ADA/AHA units)
    a1c_pct: float = 7.2
    ldl_mg_dl: float = 128.0
    hdl_mg_dl: float = 42.0
    total_chol_mg_dl: float = 220.0
    systolic_bp_mmhg: float = 148.0
    diastolic_bp_mmhg: float = 92.0
    fasting_glucose_mg_dl: float = 128.0
    egfr_ml_min: float = 78.0
    b12_pg_ml: float = 190.0           # low-normal — enables the B12 catch demo
    last_b12_test_date: str = "2025-09-12"

    # Risk factors
    family_mi_before_65: bool = True    # father MI at 62
    smoking: Literal["never", "former", "current"] = "never"
    diabetes: bool = True
    on_bp_treatment: bool = True

    # Pharmacogenomics (CPIC activity scores / phenotypes)
    cyp2d6_activity_score: float = 1.0           # intermediate metabolizer
    cyp2c9_phenotype: str = "NM"
    cyp2c19_phenotype: str = "NM"
    cyp3a4_phenotype: str = "NM"
    vkorc1_genotype: str = "GA"                  # intermediate warfarin sensitivity
    slco1b1_phenotype: str = "decreased function"  # elevated statin myopathy risk

    # Traces
    symptoms: tuple[SymptomEntry, ...] = field(default_factory=_symptom_log)
    cgm_trace: tuple[CGMPoint, ...] = field(default_factory=_cgm_trace)
    hrv_trace: tuple[HRVPoint, ...] = field(default_factory=_hrv_trace)

    # Appointments
    upcoming_appointments: tuple[AppointmentEntry, ...] = (
        AppointmentEntry(
            when=(DEMO_NOW + timedelta(days=3, hours=6)).isoformat(),
            provider="Dr. R. Chen, Internal Medicine",
            reason="Annual diabetes follow-up",
        ),
        AppointmentEntry(
            when=(DEMO_NOW + timedelta(days=21, hours=8)).isoformat(),
            provider="Ophthalmology Clinic",
            reason="Diabetic retinopathy screening",
        ),
    )


# Singleton — demos import this.
_MAYA: MayaProfile | None = None


def get_maya() -> MayaProfile:
    """Return the (lazily instantiated) Maya demo profile."""
    global _MAYA
    if _MAYA is None:
        _MAYA = MayaProfile()
    return _MAYA


def maya_framingham_inputs() -> dict:
    """Map Maya into framingham.Patient constructor kwargs."""
    m = get_maya()
    return {
        "age": float(m.age),
        "sex": "female" if m.sex == "F" else "male",
        "race": "white" if m.race not in ("aa", "white") else m.race,
        "total_cholesterol_mg_dl": m.total_chol_mg_dl,
        "hdl_cholesterol_mg_dl": m.hdl_mg_dl,
        "systolic_bp_mmhg": m.systolic_bp_mmhg,
        "on_bp_treatment": m.on_bp_treatment,
        "diabetes": m.diabetes,
        "current_smoker": m.smoking == "current",
        "weight_kg": m.weight_kg,
        "ldl_cholesterol_mg_dl": m.ldl_mg_dl,
        "hba1c_pct": m.a1c_pct,
        "bmi_kg_m2": round(m.weight_kg / ((m.height_cm / 100.0) ** 2), 1),
    }


__all__ = [
    "MayaProfile",
    "MedicationEntry",
    "SymptomEntry",
    "CGMPoint",
    "HRVPoint",
    "AppointmentEntry",
    "get_maya",
    "maya_framingham_inputs",
    "DEMO_NOW",
]
