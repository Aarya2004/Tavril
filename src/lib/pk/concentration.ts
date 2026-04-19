/**
 * 1-compartment pharmacokinetic concentration model.
 * Ported from src/pk_engine/concentration.py (Python reference oracle).
 */
import type { ConcentrationPoint, DrugCurve, ProfileEntry } from '../../types/pk';
import type { DrugPKParams } from '../../types/pk';

/**
 * Calculate relative drug concentration using Bateman 1-compartment PK model.
 *
 * Returns a value in [0, 1] where 1.0 represents Cmax (peak).
 * At t=0 → 0 (no drug absorbed yet).
 * At t=Tmax → ~1.0.
 * At t >> 5*halfLife → approaches 0 (eliminated).
 *
 * Formula: C(t) = [ka / (ka - ke)] * [exp(-ke*t) - exp(-ka*t)]
 *   where ke = ln(2) / halfLife  (elimination rate constant)
 *         ka = ln(2) / (Tmax * 0.5)  (absorption rate constant, approximate)
 */
function solveKa(ke: number, tmaxHours: number): number {
  // Solve ln(ka/ke) / (ka - ke) = tmax for ka via Newton iteration.
  // Good initial guess: ka ≈ 5*ke for typical oral drugs.
  let ka = Math.max(5 * ke, 1e-3);
  for (let i = 0; i < 50; i++) {
    if (Math.abs(ka - ke) < 1e-9) ka = ke * 1.001;
    const f = Math.log(ka / ke) / (ka - ke) - tmaxHours;
    const dfdka = (1 / (ka * (ka - ke))) - Math.log(ka / ke) / Math.pow(ka - ke, 2);
    // Guard: if derivative is near-zero or NaN the Newton step would blow up.
    if (!Number.isFinite(dfdka) || Math.abs(dfdka) < 1e-14) break;
    const step = f / dfdka;
    if (!Number.isFinite(step)) break;
    ka -= step;
    if (ka <= ke) ka = ke * 1.01;
    if (Math.abs(step) < 1e-8) break;
  }
  return ka;
}

function bateman(ke: number, ka: number, t: number): number {
  if (Math.abs(ka - ke) < 1e-10) return t * ke * Math.exp(-ke * t);
  return (ka / (ka - ke)) * (Math.exp(-ke * t) - Math.exp(-ka * t));
}

export function drugConcentration(
  doseMg: number,      // used to gate zero/skipped doses; otherwise normalised out
  halfLifeHours: number,
  tmaxHours: number,
  hoursSinceDose: number
): number {
  if (hoursSinceDose <= 0) return 0.0;
  if (halfLifeHours <= 0 || tmaxHours <= 0) return 0.0;
  // Zero / negative / NaN dose → no drug present. Without this guard a
  // skipped-dose log normalizes to 1.0 at Tmax and feeds non-zero pressure
  // into interaction risk scoring, producing false-positive MAJOR alerts.
  if (!(doseMg > 0)) return 0.0;

  const ke = Math.log(2) / halfLifeHours;
  const ka = solveKa(ke, tmaxHours);
  // Normalize so peak == 1.0 (Cmax-normalized curve)
  const peakConc = bateman(ke, ka, tmaxHours);
  const raw = bateman(ke, ka, hoursSinceDose);
  const normalized = peakConc > 0 ? raw / peakConc : 0;
  return Math.max(0.0, normalized);
}

/**
 * Build a concentration curve for a drug from now (t=0) to horizonHours,
 * sampled every stepMinutes.
 *
 * tMinutes is relative to `nowIso` (the time the curve is queried, NOT the
 * time the drug was taken). hoursSinceDose is computed from takenAtIso.
 */
export function concentrationCurve(
  drug: ProfileEntry,
  params: DrugPKParams,
  horizonHours: number,
  stepMinutes: number = 15
): ConcentrationPoint[] {
  const takenAtMs = new Date(drug.takenAtIso).getTime();
  // The curve is computed "from now" — caller sets nowIso context; here we
  // reconstruct now from the drug entry's takenAt + offset. We just build
  // the curve relative to the call-site's notion of now.
  const nowMs = Date.now();
  const baseSinceDoseHours = (nowMs - takenAtMs) / 3_600_000;

  const points: ConcentrationPoint[] = [];
  const totalMinutes = horizonHours * 60;

  for (let tMin = 0; tMin <= totalMinutes; tMin += stepMinutes) {
    const hoursAhead = tMin / 60;
    const hoursSinceDose = baseSinceDoseHours + hoursAhead;
    const concentration = drugConcentration(
      drug.doseMg,
      params.halfLifeHours,
      params.tmaxHours,
      hoursSinceDose
    );
    points.push({ tMinutes: tMin, concentration });
  }

  return points;
}

/**
 * Build a concentration curve anchored to a specific nowIso timestamp.
 * This is the preferred function for simulations where "now" is explicit.
 */
export function concentrationCurveAt(
  drug: ProfileEntry,
  params: DrugPKParams,
  nowIso: string,
  horizonHours: number,
  stepMinutes: number = 15
): ConcentrationPoint[] {
  const takenAtMs = new Date(drug.takenAtIso).getTime();
  const nowMs = new Date(nowIso).getTime();
  const baseSinceDoseHours = (nowMs - takenAtMs) / 3_600_000;

  const points: ConcentrationPoint[] = [];
  const totalMinutes = horizonHours * 60;

  for (let tMin = 0; tMin <= totalMinutes; tMin += stepMinutes) {
    const hoursAhead = tMin / 60;
    const hoursSinceDose = baseSinceDoseHours + hoursAhead;
    const concentration = drugConcentration(
      drug.doseMg,
      params.halfLifeHours,
      params.tmaxHours,
      hoursSinceDose
    );
    points.push({ tMinutes: tMin, concentration });
  }

  return points;
}

/**
 * Build the full DrugCurve integration type.
 *
 * - tmaxMinutes: pharmacokinetic Tmax from params (time after dose)
 * - currentLevelPct: concentration at t=0 (now), expressed as 0–100
 */
export function buildDrugCurve(
  drug: ProfileEntry,
  params: DrugPKParams,
  nowIso: string,
  horizonHours: number
): DrugCurve {
  const takenAtMs = new Date(drug.takenAtIso).getTime();
  const nowMs = new Date(nowIso).getTime();
  const hoursSinceDose = (nowMs - takenAtMs) / 3_600_000;

  const currentConc = drugConcentration(
    drug.doseMg,
    params.halfLifeHours,
    params.tmaxHours,
    hoursSinceDose
  );

  const curve = concentrationCurveAt(drug, params, nowIso, horizonHours, 15);

  return {
    name: drug.name,
    curve,
    tmaxMinutes: params.tmaxHours * 60,
    currentLevelPct: Math.round(currentConc * 100 * 10) / 10, // 1 decimal place
  };
}
