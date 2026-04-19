/**
 * curveData.ts — deterministic mock PK curves for Restaurant demo.
 *
 * Maya's plate: pasta alfredo + grapefruit juice + red wine.
 * Maya's meds:  Amlodipine 10mg (BP), Metformin 1000mg (T2D), Insulin (bolus).
 *
 * All 4 curves pre-computed at t = 0..12h (every 10min = 73 points).
 * No live engine needed — fast and guaranteed for demo.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CurvePoint {
  /** Hour offset from 7:00pm meal time (0 = 7:00pm) */
  t: number;
  /** Normalised value in [0, 1] for rendering */
  y: number;
}

export interface CurveSpec {
  id: "glucose" | "amlodipine" | "metformin" | "insulin";
  label: string;
  /** Short clinical context shown in chart header */
  context: string;
  /** Peak label (for axis annotation) */
  peakLabel: string;
  /** Color for stroke — matches gradient anchor */
  color: string;
  /** Gradient start → end for defs */
  gradientStart: string;
  gradientEnd: string;
  points: CurvePoint[];
}

// ---------------------------------------------------------------------------
// Curve generation helpers — easeOutCubic from theme/motion
// ---------------------------------------------------------------------------

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Generate n evenly-spaced points from t=0 to t=maxHours.
 * shapeFn maps normalised time [0,1] → concentration [0,1].
 */
function makeCurve(
  maxHours: number,
  n: number,
  shapeFn: (tNorm: number) => number,
): CurvePoint[] {
  return Array.from({ length: n }, (_, i) => {
    const tNorm = i / (n - 1);
    const t = tNorm * maxHours;
    const y = Math.min(1, Math.max(0, shapeFn(tNorm)));
    return { t, y };
  });
}

// ---------------------------------------------------------------------------
// 1. Glucose trajectory — pasta alfredo, 94g carbs, fat-delayed absorption
//    Fasting baseline ~90 mg/dL  (normalised 0.08)
//    Peak 187 mg/dL at ~2.3h post-meal (fat delays typical 1.5h to 2.3h)
//    Normalised to [0, 1] where 1 = 200 mg/dL
// ---------------------------------------------------------------------------

const N = 73; // 0..12h, one point per 10min
const MAX_H = 12;

function glucoseShape(tNorm: number): number {
  // Baseline: 0.45 (90/200)
  // Rise starts at tNorm=0.05 (0.6h), peak at tNorm=0.19 (2.3h), decay over 6h
  const base = 0.45;
  const t = tNorm * MAX_H;
  if (t < 0.6) return base;
  const riseT = Math.min((t - 0.6) / 1.7, 1);
  const rise = easeOutCubic(riseT) * 0.485; // +0.485 → peak 0.935 ≈ 187/200
  const decayT = Math.max(0, (t - 2.3) / 7.0);
  const decay = easeInOutCubic(Math.min(decayT, 1)) * 0.485;
  return base + rise - decay;
}

// ---------------------------------------------------------------------------
// 2. Amlodipine — grapefruit inhibits CYP3A4 → 2.3× plasma spike, 72h tail
//    Baseline at start of meal (steady state): normalised 0.32
//    With grapefruit: spikes to ~0.74 within 1h, decays very slowly (72h half-life effective)
// ---------------------------------------------------------------------------

function amlodipineShape(tNorm: number): number {
  const base = 0.32;
  const t = tNorm * MAX_H;
  // Rapid rise as grapefruit furanocoumarins hit CYP3A4 within 30-60min
  const riseT = Math.min(t / 1.0, 1);
  const rise = easeOutCubic(riseT) * 0.42; // peak 0.74
  // Very slow decay — CYP3A4 stays inhibited ~72h; over 12h window barely drops
  const decayT = Math.max(0, (t - 1.0) / 60.0); // 60h decay period
  const decay = easeInOutCubic(Math.min(decayT, 1)) * 0.42;
  return base + rise - decay;
}

// ---------------------------------------------------------------------------
// 3. Metformin clearance — wine / CYP2E1 competition → 18% slower elimination
//    Baseline clearance = 1.0 (normalised). Effect = reduced clearance → higher
//    plasma level. Show as drug level (higher = less cleared = worse).
//    Without wine: would decay to 0.35 by 12h.
//    With wine: decays to only 0.52 (18% more drug remaining).
// ---------------------------------------------------------------------------

function metforminShape(tNorm: number): number {
  // Starts at absorption peak post-meal: 0.82
  // Normal decay halflife ~6h. Wine slows by 18%.
  const t = tNorm * MAX_H;
  const effectiveHalfLife = 6 * 1.18; // 7.08h
  const peak = 0.82;
  // Biexponential decay approximation
  const decay = peak * Math.exp((-0.693 / effectiveHalfLife) * t);
  return Math.max(0.1, decay);
}

// ---------------------------------------------------------------------------
// 4. Insulin-on-board — with vs without recommended pre-bolus
//    "Without bolus" (dashed reference, lower curve): IOB built from meal only — peaks low ~0.28
//    "With bolus"   (solid, higher/better): 7 unit bolus at 7:15 → correct coverage
//    We show the WITH-bolus curve (the recommendation we're selling)
//    IOB shape: rapid onset 15min, peak 45-60min, decay by 3.5h
// ---------------------------------------------------------------------------

function insulinShape(tNorm: number): number {
  const t = tNorm * MAX_H;
  // Bolus at t=0.25h (7:15 per spec), onset 15min, peak 1h, gone by 3.5h
  const bolus = (() => {
    if (t < 0.25) return 0;
    const tShifted = t - 0.25;
    const peak = 0.88;
    // Rise: logistic
    const rise = tShifted < 0.75 ? easeOutCubic(tShifted / 0.75) * peak : peak;
    // Decay: expo from peak
    const decayT = Math.max(0, tShifted - 0.75) / 2.75;
    const decay = easeInOutCubic(Math.min(decayT, 1)) * peak;
    return rise - decay;
  })();
  return Math.max(0.02, bolus);
}

// ---------------------------------------------------------------------------
// Export all 4 specs
// ---------------------------------------------------------------------------

export const RESTAURANT_CURVES: CurveSpec[] = [
  {
    id: "glucose",
    label: "Glucose",
    context: "Pasta → 94g carbs · fat delays peak by 40 min",
    peakLabel: "187 mg/dL @ 9:14pm",
    color: "#2F4A3A",
    gradientStart: "#2F4A3A",
    gradientEnd: "#8FAE8D",
    points: makeCurve(MAX_H, N, glucoseShape),
  },
  {
    id: "amlodipine",
    label: "Amlodipine",
    context: "Grapefruit inhibits CYP3A4 → 2.3× for 72h",
    peakLabel: "2.3× spike · 72h duration",
    color: "#C25A3E",
    gradientStart: "#C25A3E",
    gradientEnd: "#C25A3E",
    points: makeCurve(MAX_H, N, amlodipineShape),
  },
  {
    id: "metformin",
    label: "Metformin",
    context: "Wine / CYP2E1 competition → clearance −18%",
    peakLabel: "−18% clearance",
    color: "#6B4464",
    gradientStart: "#6B4464",
    gradientEnd: "#6B8A74",
    points: makeCurve(MAX_H, N, metforminShape),
  },
  {
    id: "insulin",
    label: "Insulin IOB",
    context: "Bolus 7u @ 7:15pm — pre-bolus recommended",
    peakLabel: "7u pre-bolus",
    color: "#8FAE8D",
    gradientStart: "#8FAE8D",
    gradientEnd: "#2F4A3A",
    points: makeCurve(MAX_H, N, insulinShape),
  },
];

export const MEAL_LABEL = "Pasta Alfredo · Grapefruit Juice · Red Wine";

export const VOICE_TEXT =
  "Bolus 7 units at 7:15, not now — pasta's fat delays glucose by 40 min. " +
  "Skip grapefruit — your BP med spikes for 3 days. One wine is fine.";

export const LATENCY_MS = 842;
