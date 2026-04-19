/**
 * BodyScope Mock Data — deterministic 24h physiological simulation for Maya.
 *
 * Maya's regimen (April 18, 2026):
 *   - Lisinopril 10mg @ 8:00am  → ACE inhibitor → BP track shows overnight drop
 *   - Metformin 500mg @ 8:00am + 8:00pm → biguanide → glucose suppression
 *   - Atorvastatin 20mg @ 10:00pm → statin → slow hepatic absorption
 *   - Sertraline 50mg @ 8:00am → SSRI → HRV / mood proxy
 *
 * All values generated deterministically — no Math.random().
 * Predicted = PK engine output. Observed = predicted + structured noise +
 *   one "gap moment" at 14:00h where an unlogged meal pushed glucose +30 mg/dL.
 *
 * Wellness framing: "Simulation illustrates..." / "Estimated range..." /
 * "Discuss with your provider." Applied in UI strings, not here.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TimePoint {
  /** Hours since midnight, e.g. 8.5 = 8:30am */
  t: number;
  /** Predicted value from PK engine */
  predicted: number;
  /** Simulated observed value (CGM / wearable reading) */
  observed: number;
}

export interface DrugConcentration {
  /** Drug display name */
  name: string;
  /** Hex color for this drug's curve */
  color: string;
  /** Time points in mg/L plasma concentration */
  points: Array<{ t: number; concentration: number }>;
  /** Therapeutic threshold line (mg/L) */
  threshold: number;
  /** Dose time label for drag handle */
  doseHour: number;
  /** Dose amount string for display */
  doseLabel: string;
}

export interface CalibrationParameter {
  /** Parameter name */
  name: string;
  /** Drug it belongs to */
  drug: string;
  /** Shrinkage percentage (0–100). High = well identified. */
  shrinkage: number;
  /** Color coding: green >=70, amber 40-69, red <40 */
  status: "good" | "caution" | "poor";
  /** How many data points required for full identification */
  dataPointsNeeded: number;
  /** Data points already collected */
  dataPointsHave: number;
}

export interface SelfCorrectionEntry {
  id: string;
  timestamp: string;
  drugName: string;
  errorPercent: number;
  posteriorUpdatePercent: number;
  reason: string;
}

export interface BodilyTrack {
  id: "glucose" | "heartRate" | "bloodPressure" | "hrv";
  label: string;
  unit: string;
  color: string;
  /** Y-axis range for display */
  yMin: number;
  yMax: number;
  points: TimePoint[];
}

// ---------------------------------------------------------------------------
// Time helpers — deterministic
// ---------------------------------------------------------------------------

/** Generate evenly-spaced t values 0–24h with given step */
function timeRange(start: number, end: number, step: number): number[] {
  const pts: number[] = [];
  for (let t = start; t <= end; t += step) {
    pts.push(Math.round(t * 100) / 100);
  }
  return pts;
}

/** 1-compartment PK: concentration at time t after dose at doseTime */
function pkConc(
  t: number,
  doseTime: number,
  doseMg: number,
  volumeL: number,
  absorptionRateH: number,
  eliminationRateH: number,
): number {
  const elapsed = t - doseTime;
  if (elapsed < 0) return 0;
  const f =
    (doseMg / volumeL) *
    (absorptionRateH / (absorptionRateH - eliminationRateH));
  const conc =
    f *
    (Math.exp(-eliminationRateH * elapsed) -
      Math.exp(-absorptionRateH * elapsed));
  return Math.max(0, conc);
}

/** Deterministic noise — cycles through a fixed lookup table */
const NOISE_TABLE = [
  0.02, -0.03, 0.01, 0.04, -0.02, 0.03, -0.01, 0.02, -0.04, 0.03, 0.01, -0.02,
  0.04, -0.03, 0.02, -0.01, 0.03, -0.04, 0.01, 0.02,
];
function noise(index: number): number {
  return NOISE_TABLE[index % NOISE_TABLE.length];
}

// ---------------------------------------------------------------------------
// Drug concentration curves
// ---------------------------------------------------------------------------

const HOURS = timeRange(0, 24, 0.5);

/** Lisinopril 10mg @ 8am */
function lisinoprilCurve(): DrugConcentration {
  const points = HOURS.map((t) => ({
    t,
    concentration: pkConc(t, 8, 10, 50, 1.5, 0.12),
  }));
  return {
    name: "Lisinopril",
    color: "#2F4A3A",
    points,
    threshold: 0.04,
    doseHour: 8,
    doseLabel: "10mg",
  };
}

/** Metformin 500mg @ 8am + second dose @ 8pm */
function metforminCurve(): DrugConcentration {
  const points = HOURS.map((t) => ({
    t,
    concentration:
      pkConc(t, 8, 500, 200, 2.0, 0.25) + pkConc(t, 20, 500, 200, 2.0, 0.25),
  }));
  return {
    name: "Metformin",
    color: "#8FAE8D",
    points,
    threshold: 0.5,
    doseHour: 8,
    doseLabel: "500mg",
  };
}

/** Atorvastatin 20mg @ 10pm */
function atorvastatinCurve(): DrugConcentration {
  const points = HOURS.map((t) => ({
    t,
    // Doses at 22h — wrap to previous day: t+2 is t=0 of next cycle
    concentration: pkConc(t + 2, 0, 20, 40, 0.8, 0.08),
  }));
  return {
    name: "Atorvastatin",
    color: "#6B4464",
    points,
    threshold: 0.01,
    doseHour: 22,
    doseLabel: "20mg",
  };
}

/** Sertraline 50mg @ 8am */
function sertralineCurve(): DrugConcentration {
  const points = HOURS.map((t) => ({
    t,
    concentration: pkConc(t, 8, 50, 30, 1.2, 0.06),
  }));
  return {
    name: "Sertraline",
    color: "#C25A3E",
    points,
    threshold: 0.1,
    doseHour: 8,
    doseLabel: "50mg",
  };
}

export const DRUG_CURVES: DrugConcentration[] = [
  lisinoprilCurve(),
  metforminCurve(),
  atorvastatinCurve(),
  sertralineCurve(),
];

// ---------------------------------------------------------------------------
// Glucose track (CGM observed vs PK-PD predicted)
// ---------------------------------------------------------------------------

function glucoseTrack(): BodilyTrack {
  const points: TimePoint[] = HOURS.map((t, i) => {
    // Fasting baseline ~95 mg/dL
    const base = 95;

    // Breakfast spike at 8am, decay over 2h
    const breakfast =
      t >= 8 && t <= 11
        ? 40 * Math.exp(-1.5 * (t - 8)) * Math.sin(((t - 8) / 3) * Math.PI)
        : 0;

    // Metformin suppression effect kicks in ~2h post-dose
    const metSuppression =
      pkConc(t, 8, 500, 200, 2.0, 0.25) * 12 +
      pkConc(t, 20, 500, 200, 2.0, 0.25) * 12;

    // Dinner spike at ~18h (logged)
    const dinner =
      t >= 18 && t <= 21
        ? 25 * Math.exp(-1.2 * (t - 18)) * Math.sin(((t - 18) / 3) * Math.PI)
        : 0;

    const predicted = Math.max(70, base + breakfast - metSuppression + dinner);

    // Observed = predicted + noise + meal gap moment at ~14h (+30 mg/dL unlogged snack)
    const mealGap = t >= 14 && t <= 16.5 ? 30 * Math.exp(-0.9 * (t - 14)) : 0;
    const observed = Math.max(70, predicted + mealGap + noise(i) * 8);

    return { t, predicted, observed };
  });

  return {
    id: "glucose",
    label: "Glucose",
    unit: "mg/dL",
    color: "#8FAE8D",
    yMin: 60,
    yMax: 180,
    points,
  };
}

// ---------------------------------------------------------------------------
// Heart rate track
// ---------------------------------------------------------------------------

function heartRateTrack(): BodilyTrack {
  const points: TimePoint[] = HOURS.map((t, i) => {
    // Circadian HR pattern: lower at night, higher in daytime
    const circadian = 65 + 15 * Math.sin(((t - 6) / 24) * 2 * Math.PI);

    // Lisinopril slight HR reduction (reflex bradycardia)
    const lisEffect = pkConc(t, 8, 10, 50, 1.5, 0.12) * 30;

    // Post-meal tachycardia
    const mealTachy = t >= 8.5 && t <= 10 ? 8 * Math.exp(-2 * (t - 8.5)) : 0;
    const dinnerTachy =
      t >= 18.5 && t <= 20 ? 6 * Math.exp(-2 * (t - 18.5)) : 0;

    const predicted = Math.max(
      48,
      circadian - lisEffect + mealTachy + dinnerTachy,
    );
    const observed = Math.max(48, predicted + noise(i + 5) * 5);

    return { t, predicted, observed };
  });

  return {
    id: "heartRate",
    label: "Heart Rate",
    unit: "bpm",
    color: "#C25A3E",
    yMin: 45,
    yMax: 120,
    points,
  };
}

// ---------------------------------------------------------------------------
// Blood pressure — systolic track
// ---------------------------------------------------------------------------

function bloodPressureTrack(): BodilyTrack {
  const points: TimePoint[] = HOURS.map((t, i) => {
    // Diurnal: morning surge, overnight dip
    const diurnal = 128 - 12 * Math.sin(((t - 12) / 24) * 2 * Math.PI);

    // Lisinopril antihypertensive effect — builds over first 4h
    const lisEffect = pkConc(t, 8, 10, 50, 1.5, 0.12) * 60;

    const predicted = Math.max(90, diurnal - lisEffect);
    const observed = Math.max(90, predicted + noise(i + 10) * 4);

    return { t, predicted, observed };
  });

  return {
    id: "bloodPressure",
    label: "Blood Pressure",
    unit: "mmHg sys",
    color: "#C25A3E",
    yMin: 85,
    yMax: 160,
    points,
  };
}

// ---------------------------------------------------------------------------
// HRV / stress proxy track
// ---------------------------------------------------------------------------

function hrvTrack(): BodilyTrack {
  const points: TimePoint[] = HOURS.map((t, i) => {
    // HRV highest during sleep, drops when awake
    const circadian = 45 + 25 * (1 - Math.sin(((t - 4) / 24) * 2 * Math.PI));

    // Sertraline anxiolytic effect — gradual mood stability over 6h
    const ssriEffect = pkConc(t, 8, 50, 30, 1.2, 0.06) * 8;

    // Stress bump at mid-day
    const afternoonStress =
      t >= 12 && t <= 15 ? -8 * Math.exp(-0.5 * (t - 13.5) ** 2) : 0;

    const predicted = Math.max(15, circadian + ssriEffect + afternoonStress);
    const observed = Math.max(15, predicted + noise(i + 15) * 4);

    return { t, predicted, observed };
  });

  return {
    id: "hrv",
    label: "HRV / Stress",
    unit: "ms RMSSD",
    color: "#6B4464",
    yMin: 10,
    yMax: 80,
    points,
  };
}

export const BODILY_TRACKS: BodilyTrack[] = [
  glucoseTrack(),
  heartRateTrack(),
  bloodPressureTrack(),
  hrvTrack(),
];

// ---------------------------------------------------------------------------
// Calibration parameters (shrinkage diagnostics)
// ---------------------------------------------------------------------------

export const CALIBRATION_PARAMS: CalibrationParameter[] = [
  {
    name: "CYP3A4 Vmax",
    drug: "Atorvastatin",
    shrinkage: 78,
    status: "good",
    dataPointsNeeded: 4,
    dataPointsHave: 4,
  },
  {
    name: "CYP2D6 CL/F",
    drug: "Sertraline",
    shrinkage: 62,
    status: "caution",
    dataPointsNeeded: 4,
    dataPointsHave: 3,
  },
  {
    name: "ACE t½",
    drug: "Lisinopril",
    shrinkage: 85,
    status: "good",
    dataPointsNeeded: 3,
    dataPointsHave: 3,
  },
  {
    name: "AMPK EC50",
    drug: "Metformin",
    shrinkage: 41,
    status: "caution",
    dataPointsNeeded: 5,
    dataPointsHave: 2,
  },
];

// ---------------------------------------------------------------------------
// Self-correction diary
// ---------------------------------------------------------------------------

export const SELF_CORRECTION_LOG: SelfCorrectionEntry[] = [
  {
    id: "sc-001",
    timestamp: "2026-04-18T14:35:00Z",
    drugName: "Metformin",
    errorPercent: 18,
    posteriorUpdatePercent: 11,
    reason: "Unlogged snack at 2pm caused glucose overshoot",
  },
  {
    id: "sc-002",
    timestamp: "2026-04-17T09:12:00Z",
    drugName: "Lisinopril",
    errorPercent: 7,
    posteriorUpdatePercent: 4,
    reason:
      "Morning BP 6 mmHg lower than predicted — possible sodium restriction",
  },
  {
    id: "sc-003",
    timestamp: "2026-04-16T21:45:00Z",
    drugName: "Sertraline",
    errorPercent: 12,
    posteriorUpdatePercent: 6,
    reason: "HRV 15% above predicted — positive response to dose timing",
  },
];

// ---------------------------------------------------------------------------
// Recompute tracks after intervention drag (shift atorvastatin dose time)
// ---------------------------------------------------------------------------

/**
 * Recomputes drug curves and bodily tracks with atorvastatin dosed at
 * a shifted hour instead of the default 22h.
 * Used when the user drags the atorvastatin intervention handle.
 */
export function recomputeWithAtorvastatinAt(newDoseHour: number): {
  drugs: DrugConcentration[];
  tracks: BodilyTrack[];
} {
  // Rebuild atorvastatin with new dose time
  const shift = newDoseHour - 22; // hours shifted from default
  const newAtorva: DrugConcentration = {
    ...atorvastatinCurve(),
    doseHour: newDoseHour,
    points: HOURS.map((t) => ({
      t,
      concentration: pkConc(t + 2 - shift, 0, 20, 40, 0.8, 0.08),
    })),
  };

  const drugs = [
    lisinoprilCurve(),
    metforminCurve(),
    newAtorva,
    sertralineCurve(),
  ];

  // HR track affected by earlier statin (marginal myopathy risk → slight HR elevation)
  const hrShiftFactor = shift < 0 ? 0.98 : 1.0;
  const tracks: BodilyTrack[] = BODILY_TRACKS.map((track) => {
    if (track.id !== "heartRate") return track;
    return {
      ...track,
      points: track.points.map((p) => ({
        ...p,
        predicted: p.predicted * hrShiftFactor,
        observed: p.observed * hrShiftFactor,
      })),
    };
  });

  return { drugs, tracks };
}

// ---------------------------------------------------------------------------
// Live PDTC blending — applies calibrated θ multipliers to mock drug curves.
//
// The PDTC EKF learns per-patient θ multipliers in log-space:
//   θ0 = log_ka_mult   (absorption rate scale)
//   θ1 = log_V_mult    (volume-of-distribution scale)
//   θ2 = log_ke_mult   (elimination rate scale)
//   θ3 = log_CYP_mult  (CYP metabolism scale)
//
// Indices [2*nDrugs, 2*nDrugs+4) in the PDTC state vector. We re-run pkConc
// with personalised ka/V/ke so the chart shows the calibrated digital twin
// rather than population defaults. For uncalibrated state (nObservations===0)
// we return the mock unchanged so the "Demo mode" badge remains honest.
// ---------------------------------------------------------------------------

/**
 * Snapshot of the PDTC personal θ multipliers to blend into mock curves.
 *
 * `thetaMultipliers` is already exponentiated out of the PDTC log-space θ —
 * the BodyScope screen pulls x[thetaStart..+4] and applies Math.exp before
 * passing it here.
 */
export interface PDTCBlendSnapshot {
  /** Number of EKF observations absorbed so far. 0 → uncalibrated. */
  nObservations: number;
  /**
   * Exponentiated θ multipliers. Order matches THETA_LABELS:
   *   [ka_mult, V_mult, ke_mult, CYP_mult].
   */
  thetaMultipliers: readonly [number, number, number, number];
}

/**
 * Blend mock drug curves with calibrated θ multipliers from the PDTC filter.
 *
 * Strategy: apply the multipliers to the population PK params (ka, V, ke) for
 * every drug, then re-run `pkConc` to rebuild the curve. Visual shape is
 * preserved (same HOURS grid, same dose times) but peak height, trough depth,
 * and decay rate shift per the patient's live twin.
 *
 * Physiological tracks (CGM, HR, BP, HRV) are NOT re-simulated from PDTC —
 * they come from wearable sensor streams and are independent of PK
 * personalisation. Live blending affects the drug concentration track only.
 *
 * @param mockDrugs  Base mock drug curves (from DRUG_CURVES).
 * @param snapshot   PDTC snapshot. nObservations === 0 → passthrough.
 * @returns          Blended drug curves (same length, names, colors).
 */
export function blendMockWithPDTC(
  mockDrugs: readonly DrugConcentration[],
  snapshot: PDTCBlendSnapshot,
): DrugConcentration[] {
  if (snapshot.nObservations === 0) {
    // Uncalibrated — caller should keep showing the "Demo mode" badge.
    return [...mockDrugs];
  }

  const [kaMult, vMult, keMult] = snapshot.thetaMultipliers;

  // Defensive: degenerate θ (non-finite, zero, negative) would produce NaN
  // concentrations. Fall back to mock so we never render a broken chart.
  if (
    !Number.isFinite(kaMult) ||
    !Number.isFinite(vMult) ||
    !Number.isFinite(keMult) ||
    kaMult <= 0 ||
    vMult <= 0 ||
    keMult <= 0
  ) {
    return [...mockDrugs];
  }

  // Per-drug PK params — mirrors the *Curve() functions above. Sertraline is
  // included for demo parity; it is NOT in PDTC's default drug list
  // (metformin, lisinopril, atorvastatin), so in practice the θ multipliers
  // represent a shared personal scaling applied across all displayed drugs.
  const PARAMS: Record<
    string,
    {
      doseMg: number;
      volumeL: number;
      ka: number;
      ke: number;
      doseTime: number;
    }
  > = {
    Lisinopril: { doseMg: 10, volumeL: 50, ka: 1.5, ke: 0.12, doseTime: 8 },
    Metformin: { doseMg: 500, volumeL: 200, ka: 2.0, ke: 0.25, doseTime: 8 },
    Atorvastatin: { doseMg: 20, volumeL: 40, ka: 0.8, ke: 0.08, doseTime: 22 },
    Sertraline: { doseMg: 50, volumeL: 30, ka: 1.2, ke: 0.06, doseTime: 8 },
  };

  return mockDrugs.map((drug) => {
    const base = PARAMS[drug.name];
    if (!base) return drug;

    const ka = base.ka * kaMult;
    const V = base.volumeL * vMult;
    const ke = base.ke * keMult;

    // Atorvastatin is dosed at 22h → wraps to t+2 (matches atorvastatinCurve).
    const isWraparound = drug.name === "Atorvastatin";
    // Metformin has a second dose at 8pm — preserve that structure.
    const hasSecondDose = drug.name === "Metformin";

    const points = HOURS.map((t) => {
      let concentration: number;
      if (isWraparound) {
        concentration = pkConc(t + 2, 0, base.doseMg, V, ka, ke);
      } else if (hasSecondDose) {
        concentration =
          pkConc(t, base.doseTime, base.doseMg, V, ka, ke) +
          pkConc(t, 20, base.doseMg, V, ka, ke);
      } else {
        concentration = pkConc(t, base.doseTime, base.doseMg, V, ka, ke);
      }
      return { t, concentration };
    });

    return { ...drug, points };
  });
}
