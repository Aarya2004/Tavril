/**
 * liveRestaurantCurves.test.ts
 *
 * Verifies buildLiveRestaurantCurves() returns 4 CurveSpec[] matching the
 * exact schema of RESTAURANT_CURVES, with correct point structure,
 * normalised y values [0,1], and correct time range.
 */

jest.mock('../concentration', () => ({
  concentrationCurveAt: jest.fn(
    (
      _drug: unknown,
      _params: unknown,
      _nowIso: string,
      horizonHours: number,
      stepMinutes: number,
    ) => {
      const n = Math.floor((horizonHours * 60) / stepMinutes) + 1;
      return Array.from({ length: n }, (_: unknown, i: number) => {
        const tNorm = i / (n - 1);
        const tMinutes = tNorm * horizonHours * 60;
        // Simple hat: rises to peak at 40% of horizon, then falls
        const concentration = tNorm < 0.4 ? tNorm / 0.4 : 1 - (tNorm - 0.4) / 0.6;
        return { tMinutes, concentration: Math.max(0, concentration) };
      });
    },
  ),
}));

jest.mock('../drug_data', () => ({
  DRUG_PK_DATA: {
    amlodipine: {
      name: 'amlodipine',
      halfLifeHours: 35.0,
      tmaxHours: 6.0,
      cypEnzymes: ['CYP3A4'],
      proteinBinding: 0.93,
      typicalDoseMg: 5,
      mechanism: 'Calcium channel blocker',
      category: 'antihypertensive',
    },
    metformin: {
      name: 'metformin',
      halfLifeHours: 5.0,
      tmaxHours: 2.5,
      cypEnzymes: [],
      proteinBinding: 0.0,
      typicalDoseMg: 500,
      mechanism: 'AMPK activator',
      category: 'antidiabetic',
    },
  },
}));

import { buildLiveRestaurantCurves, MEAL_ISO, MED_TAKEN_ISO, BOLUS_ISO } from '../liveRestaurantCurves';

type CurvePoint = { t: number; y: number };
type Curve = { id: string; points: CurvePoint[] };

const N = 73;
const MAX_H = 12;
const EXPECTED_IDS = ['glucose', 'amlodipine', 'metformin', 'insulin'];

describe('buildLiveRestaurantCurves', () => {
  let curves: Curve[];

  beforeAll(() => {
    curves = buildLiveRestaurantCurves() as Curve[];
  });

  it('returns exactly 4 curves', () => {
    expect(curves).toHaveLength(4);
  });

  it('returns curves with correct ids in order', () => {
    expect(curves.map((c: Curve) => c.id)).toEqual(EXPECTED_IDS);
  });

  it('each curve has required fields', () => {
    for (const curve of curves) {
      expect(curve).toHaveProperty('id');
      expect(curve).toHaveProperty('label');
      expect(curve).toHaveProperty('context');
      expect(curve).toHaveProperty('peakLabel');
      expect(curve).toHaveProperty('color');
      expect(curve).toHaveProperty('gradientStart');
      expect(curve).toHaveProperty('gradientEnd');
      expect(curve).toHaveProperty('points');
    }
  });

  it('each curve has exactly 73 points', () => {
    for (const curve of curves) {
      expect(curve.points).toHaveLength(N);
    }
  });

  it('all y values are in [0, 1]', () => {
    for (const curve of curves) {
      for (const pt of curve.points) {
        expect(pt.y).toBeGreaterThanOrEqual(0);
        expect(pt.y).toBeLessThanOrEqual(1 + 1e-6);
      }
    }
  });

  it('t values span 0 to 12 hours', () => {
    for (const curve of curves) {
      expect(curve.points[0].t).toBeCloseTo(0, 3);
      expect(curve.points[N - 1].t).toBeCloseTo(MAX_H, 3);
    }
  });

  it('t values are monotonically increasing', () => {
    for (const curve of curves) {
      for (let i = 1; i < curve.points.length; i++) {
        expect(curve.points[i].t).toBeGreaterThan(curve.points[i - 1].t);
      }
    }
  });

  it('glucose peak is between 1h and 4h (fat-delayed absorption)', () => {
    const glucose = curves.find((c: Curve) => c.id === 'glucose')!;
    const peakIdx = glucose.points.reduce(
      (best: number, pt: CurvePoint, i: number, arr: CurvePoint[]) =>
        pt.y > arr[best].y ? i : best,
      0,
    );
    const peakT = glucose.points[peakIdx].t;
    expect(peakT).toBeGreaterThanOrEqual(1.0);
    expect(peakT).toBeLessThanOrEqual(4.0);
  });

  it('amlodipine y > 0.05 at t=2h (drug present after morning dose)', () => {
    const amlodipine = curves.find((c: Curve) => c.id === 'amlodipine')!;
    const pt2h = amlodipine.points.reduce((best: CurvePoint, pt: CurvePoint) =>
      Math.abs(pt.t - 2) < Math.abs(best.t - 2) ? pt : best,
    );
    expect(pt2h.y).toBeGreaterThan(0.05);
  });

  it('metformin y > 0 at t=6h (drug has not fully cleared)', () => {
    const metformin = curves.find((c: Curve) => c.id === 'metformin')!;
    const pt6h = metformin.points.reduce((best: CurvePoint, pt: CurvePoint) =>
      Math.abs(pt.t - 6) < Math.abs(best.t - 6) ? pt : best,
    );
    expect(pt6h.y).toBeGreaterThan(0);
  });

  it('insulin peak exists and y > 0 (rapid-acting analog is present)', () => {
    // The mock concentrationCurveAt returns a hat function peaking at 40% of the
    // horizon — drug-agnostic. We verify the curve has a clear peak (y > 0.5)
    // rather than testing the exact peak time, which depends on real PK params.
    const insulin = curves.find((c: Curve) => c.id === 'insulin')!;
    const peakY = insulin.points.reduce(
      (m: number, pt: CurvePoint) => Math.max(m, pt.y),
      0,
    );
    expect(peakY).toBeGreaterThan(0.5);
  });

  it('curve schema matches CurveSpec (all fields are correct types)', () => {
    for (const curve of curves) {
      expect(typeof curve.id).toBe('string');
      expect(typeof (curve as Record<string, unknown>)['label']).toBe('string');
      expect(typeof (curve as Record<string, unknown>)['context']).toBe('string');
      expect(typeof (curve as Record<string, unknown>)['peakLabel']).toBe('string');
      expect(typeof (curve as Record<string, unknown>)['color']).toBe('string');
      expect(typeof (curve as Record<string, unknown>)['gradientStart']).toBe('string');
      expect(typeof (curve as Record<string, unknown>)['gradientEnd']).toBe('string');
      expect(Array.isArray(curve.points)).toBe(true);
      for (const pt of curve.points) {
        expect(typeof pt.t).toBe('number');
        expect(typeof pt.y).toBe('number');
      }
    }
  });

  it('completes in less than 50ms', () => {
    const start = Date.now();
    buildLiveRestaurantCurves();
    expect(Date.now() - start).toBeLessThan(50);
  });
});

describe('liveRestaurantCurves constants', () => {
  it('MEAL_ISO is a valid ISO date string', () => {
    expect(isNaN(new Date(MEAL_ISO).getTime())).toBe(false);
  });

  it('MED_TAKEN_ISO is earlier than MEAL_ISO', () => {
    expect(new Date(MED_TAKEN_ISO).getTime()).toBeLessThan(new Date(MEAL_ISO).getTime());
  });

  it('BOLUS_ISO is later than MEAL_ISO (bolus after meal)', () => {
    expect(new Date(BOLUS_ISO).getTime()).toBeGreaterThan(new Date(MEAL_ISO).getTime());
  });
});
