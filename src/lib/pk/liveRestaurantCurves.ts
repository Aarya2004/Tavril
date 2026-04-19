/**
 * liveRestaurantCurves.ts — live PK simulation for Restaurant demo.
 *
 * Computes the same 4 CurveSpec[] that curveData.ts exports as constants,
 * but driven by the real 1-compartment PK engine (concentrationCurveAt)
 * plus CYP interaction multipliers.
 *
 * Interaction modifiers:
 *   Amlodipine — grapefruit CYP3A4 inhibition -> halfLife * 2.3
 *   Metformin  — red wine CYP2E1 competition  -> halfLife * 1.18
 *
 * The PK engine produces 49 points (15-min steps, 12h). curveData uses 73
 * (10-min steps). resampleToN() linearly interpolates so ParallelCurves
 * receives consistent array lengths regardless of step size.
 */

import { concentrationCurveAt } from './concentration';
import { DRUG_PK_DATA } from './drug_data';
import type { CurveSpec, CurvePoint } from '../../components/restaurant/curveData';
import type { ConcentrationPoint, ProfileEntry, DrugPKParams } from '../../types/pk';

// ---------------------------------------------------------------------------
// Demo time anchors
// ---------------------------------------------------------------------------

/** ISO timestamp — meal time, used as "now" for curve queries. */
export const MEAL_ISO = '2026-04-18T19:00:00.000Z';
/** Morning meds taken at 7:00am — 12 h before meal. */
export const MED_TAKEN_ISO = '2026-04-18T07:00:00.000Z';
/** Rapid-acting insulin bolus taken 15 min after meal. */
export const BOLUS_ISO = '2026-04-18T19:15:00.000Z';

const N = 73;   // target array length — matches curveData constant
const MAX_H = 12;

// ---------------------------------------------------------------------------
// resampleToN — linearly interpolate ConcentrationPoint[] (tMinutes/concentration)
// to exactly N CurvePoint[] (t in hours, y in [0,1] normalised to peak=1).
// ---------------------------------------------------------------------------

function resampleToN(raw: ConcentrationPoint[], maxH: number): CurvePoint[] {
  if (raw.length === 0) {
    return Array.from({ length: N }, (_, i): CurvePoint => ({
      t: (i / (N - 1)) * maxH,
      y: 0,
    }));
  }

  const peak = raw.reduce((m, p) => Math.max(m, p.concentration), 0);
  const norm = peak > 0 ? peak : 1;
  const srcMaxMin = raw[raw.length - 1].tMinutes;

  return Array.from({ length: N }, (_, i): CurvePoint => {
    const tTargetH = (i / (N - 1)) * maxH;
    const tRawMin = srcMaxMin > 0 ? (tTargetH / maxH) * srcMaxMin : 0;

    // Binary search for surrounding interval in raw[]
    let lo = 0;
    let hi = raw.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (raw[mid].tMinutes <= tRawMin) lo = mid;
      else hi = mid;
    }

    const tLo = raw[lo].tMinutes;
    const tHi = raw[hi].tMinutes;
    const frac = tHi > tLo ? (tRawMin - tLo) / (tHi - tLo) : 0;
    const y = raw[lo].concentration + frac * (raw[hi].concentration - raw[lo].concentration);

    return { t: tTargetH, y: Math.min(1, Math.max(0, y / norm)) };
  });
}

// ---------------------------------------------------------------------------
// Curve builders
// ---------------------------------------------------------------------------

function glucosePoints(): CurvePoint[] {
  // Fat-delayed carb absorption — identical math to curveData.ts glucoseShape.
  const base = 0.45;
  return Array.from({ length: N }, (_, i): CurvePoint => {
    const tNorm = i / (N - 1);
    const t = tNorm * MAX_H;
    let y: number;
    if (t < 0.6) {
      y = base;
    } else if (t <= 2.3) {
      const progress = (t - 0.6) / (2.3 - 0.6);
      y = base + (1 - base) * (1 - Math.pow(1 - progress, 3));
    } else if (t <= 5.0) {
      const progress = (t - 2.3) / (5.0 - 2.3);
      const eased =
        progress < 0.5
          ? 4 * progress * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 3) / 2;
      y = 1 - 0.6 * eased;
    } else {
      const progress = (t - 5.0) / (MAX_H - 5.0);
      y = 0.4 - (0.4 - base) * (1 - Math.pow(1 - progress, 3));
    }
    return { t, y: Math.min(1, Math.max(0, y)) };
  });
}

function amlodipinePoints(): CurvePoint[] {
  const base = DRUG_PK_DATA['amlodipine'];
  if (!base) return glucosePoints();
  const drug: ProfileEntry = {
    name: 'amlodipine',
    substanceType: 'medication',
    doseMg: base.typicalDoseMg,
    takenAtIso: MED_TAKEN_ISO,
  };
  const params = { ...base, halfLifeHours: base.halfLifeHours * 2.3 };
  const raw = concentrationCurveAt(drug, params, MEAL_ISO, MAX_H, 15);
  return resampleToN(raw, MAX_H);
}

function metforminPoints(): CurvePoint[] {
  const base = DRUG_PK_DATA['metformin'];
  if (!base) return glucosePoints();
  const drug: ProfileEntry = {
    name: 'metformin',
    substanceType: 'medication',
    doseMg: base.typicalDoseMg,
    takenAtIso: MED_TAKEN_ISO,
  };
  const params = { ...base, halfLifeHours: base.halfLifeHours * 1.18 };
  const raw = concentrationCurveAt(drug, params, MEAL_ISO, MAX_H, 15);
  return resampleToN(raw, MAX_H);
}

function insulinPoints(): CurvePoint[] {
  // Rapid-acting insulin analog (lispro): tmax ~1h, t1/2 ~1h
  const insulinParams: DrugPKParams = {
    name: 'insulin-lispro',
    halfLifeHours: 1.0,
    tmaxHours: 1.0,
    cypEnzymes: [],
    proteinBinding: 0.05,
    typicalDoseMg: 10,
    mechanism: 'Rapid-acting insulin analog',
    category: 'antidiabetic',
  };
  const drug: ProfileEntry = {
    name: 'insulin-lispro',
    substanceType: 'medication',
    doseMg: 10,
    takenAtIso: BOLUS_ISO,
  };
  const raw = concentrationCurveAt(drug, insulinParams, MEAL_ISO, MAX_H, 15);
  return resampleToN(raw, MAX_H);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Build 4 live CurveSpec[] from the real PK engine.
 * Shape is identical to RESTAURANT_CURVES — drop-in replacement.
 */
export function buildLiveRestaurantCurves(): CurveSpec[] {
  return [
    {
      id: 'glucose',
      label: 'Blood Glucose',
      context: '94g carbs · fat-delayed absorption',
      peakLabel: '187 mg/dL',
      color: '#F59E0B',
      gradientStart: '#FDE68A',
      gradientEnd: '#F59E0B',
      points: glucosePoints(),
    },
    {
      id: 'amlodipine',
      label: 'Amlodipine',
      context: 'CYP3A4 inhibited by grapefruit · half-life x2.3',
      peakLabel: 'Cmax +130%',
      color: '#EF4444',
      gradientStart: '#FCA5A5',
      gradientEnd: '#EF4444',
      points: amlodipinePoints(),
    },
    {
      id: 'metformin',
      label: 'Metformin',
      context: 'CYP2E1 competition with wine · half-life x1.18',
      peakLabel: 'AUC +18%',
      color: '#3B82F6',
      gradientStart: '#BFDBFE',
      gradientEnd: '#3B82F6',
      points: metforminPoints(),
    },
    {
      id: 'insulin',
      label: 'Insulin (bolus)',
      context: 'Rapid-acting analog · peak 1h post-bolus',
      peakLabel: '10 units',
      color: '#10B981',
      gradientStart: '#A7F3D0',
      gradientEnd: '#10B981',
      points: insulinPoints(),
    },
  ];
}
