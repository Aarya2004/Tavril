import { drugConcentration, concentrationCurve, buildDrugCurve } from '../concentration';
import { DRUG_PK_DATA } from '../drug_data';
import type { ProfileEntry } from '../../../types/pk';

describe('drugConcentration', () => {
  const HALF_LIFE = 14.0; // atorvastatin
  const TMAX = 1.5;
  const DOSE = 20;

  test('returns 0 when hours_since_dose is 0', () => {
    expect(drugConcentration(DOSE, HALF_LIFE, TMAX, 0)).toBe(0);
  });

  test('returns 0 for negative hours_since_dose', () => {
    expect(drugConcentration(DOSE, HALF_LIFE, TMAX, -1)).toBe(0);
  });

  test('peak occurs at or near Tmax', () => {
    const step = 0.25;
    let peakTime = 0;
    let peakConc = 0;
    for (let t = step; t <= TMAX * 4; t += step) {
      const c = drugConcentration(DOSE, HALF_LIFE, TMAX, t);
      if (c > peakConc) {
        peakConc = c;
        peakTime = t;
      }
    }
    // Peak should be within ±1h of Tmax
    expect(Math.abs(peakTime - TMAX)).toBeLessThan(1.0);
    // Peak concentration should be near 1.0
    expect(peakConc).toBeGreaterThan(0.5);
  });

  test('concentration is less than peak at 5 half-lives', () => {
    const fiveHalfLives = HALF_LIFE * 5;
    const peakConc = drugConcentration(DOSE, HALF_LIFE, TMAX, TMAX);
    const laterConc = drugConcentration(DOSE, HALF_LIFE, TMAX, fiveHalfLives);
    expect(laterConc).toBeLessThan(peakConc * 0.1);
  });

  test('concentration decays toward 0 at t >> half_life*5', () => {
    const veryLateConc = drugConcentration(DOSE, HALF_LIFE, TMAX, HALF_LIFE * 10);
    expect(veryLateConc).toBeLessThan(0.01);
  });

  test('concentration is monotonically non-increasing after Tmax', () => {
    const samples: number[] = [];
    for (let t = TMAX; t <= TMAX + HALF_LIFE * 3; t += 0.5) {
      samples.push(drugConcentration(DOSE, HALF_LIFE, TMAX, t));
    }
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]).toBeLessThanOrEqual(samples[i - 1] + 0.001);
    }
  });

  test('ibuprofen peaks near 1.5h', () => {
    const ibuprofenParams = DRUG_PK_DATA['ibuprofen'];
    let peakTime = 0;
    let peakConc = 0;
    for (let t = 0.1; t <= 6; t += 0.1) {
      const c = drugConcentration(400, ibuprofenParams.halfLifeHours, ibuprofenParams.tmaxHours, t);
      if (c > peakConc) {
        peakConc = c;
        peakTime = t;
      }
    }
    expect(Math.abs(peakTime - ibuprofenParams.tmaxHours)).toBeLessThan(0.5);
  });

  test('aspirin decays fast (half_life 0.25h)', () => {
    const aspirinParams = DRUG_PK_DATA['aspirin'];
    const c3h = drugConcentration(81, aspirinParams.halfLifeHours, aspirinParams.tmaxHours, 3.0);
    expect(c3h).toBeLessThan(0.05);
  });
});

describe('concentrationCurve', () => {
  const entry: ProfileEntry = {
    name: 'atorvastatin',
    substanceType: 'medication',
    doseMg: 20,
    takenAtIso: new Date(Date.now() - 2 * 3600 * 1000).toISOString(), // 2h ago
  };
  const params = DRUG_PK_DATA['atorvastatin'];

  test('returns ConcentrationPoint array', () => {
    const curve = concentrationCurve(entry, params, 12, 15);
    expect(Array.isArray(curve)).toBe(true);
    expect(curve.length).toBeGreaterThan(0);
  });

  test('each point has tMinutes and concentration', () => {
    const curve = concentrationCurve(entry, params, 6, 30);
    for (const point of curve) {
      expect(typeof point.tMinutes).toBe('number');
      expect(typeof point.concentration).toBe('number');
      expect(point.concentration).toBeGreaterThanOrEqual(0);
    }
  });

  test('covers the full horizon', () => {
    const horizonHours = 8;
    const curve = concentrationCurve(entry, params, horizonHours, 60);
    const maxT = Math.max(...curve.map(p => p.tMinutes));
    expect(maxT).toBeGreaterThanOrEqual(horizonHours * 60 - 60);
  });

  test('step size is respected', () => {
    const curve = concentrationCurve(entry, params, 2, 30);
    if (curve.length >= 2) {
      const diff = curve[1].tMinutes - curve[0].tMinutes;
      expect(diff).toBe(30);
    }
  });
});

describe('buildDrugCurve', () => {
  const nowIso = new Date().toISOString();
  const takenAt2hAgo = new Date(Date.now() - 2 * 3600 * 1000).toISOString();

  const entry: ProfileEntry = {
    name: 'atorvastatin',
    substanceType: 'medication',
    doseMg: 20,
    takenAtIso: takenAt2hAgo,
  };
  const params = DRUG_PK_DATA['atorvastatin'];

  test('returns a DrugCurve with correct shape', () => {
    const curve = buildDrugCurve(entry, params, nowIso, 12);
    expect(curve.name).toBe('atorvastatin');
    expect(Array.isArray(curve.curve)).toBe(true);
    expect(typeof curve.tmaxMinutes).toBe('number');
    expect(typeof curve.currentLevelPct).toBe('number');
  });

  test('tmaxMinutes equals tmaxHours * 60', () => {
    const curve = buildDrugCurve(entry, params, nowIso, 12);
    expect(curve.tmaxMinutes).toBe(params.tmaxHours * 60);
  });

  test('currentLevelPct is between 0 and 100', () => {
    const curve = buildDrugCurve(entry, params, nowIso, 12);
    expect(curve.currentLevelPct).toBeGreaterThanOrEqual(0);
    expect(curve.currentLevelPct).toBeLessThanOrEqual(100);
  });

  test('drug just taken has low currentLevelPct (absorption ongoing)', () => {
    const justTaken: ProfileEntry = {
      name: 'atorvastatin',
      substanceType: 'medication',
      doseMg: 20,
      takenAtIso: nowIso,
    };
    const curve = buildDrugCurve(justTaken, params, nowIso, 12);
    // At t=0, concentration = 0 per Bateman equation
    expect(curve.currentLevelPct).toBeLessThan(10);
  });

  test('drug taken at Tmax has high currentLevelPct', () => {
    const atPeak: ProfileEntry = {
      name: 'atorvastatin',
      substanceType: 'medication',
      doseMg: 20,
      takenAtIso: new Date(Date.now() - params.tmaxHours * 3600 * 1000).toISOString(),
    };
    const curve = buildDrugCurve(atPeak, params, nowIso, 12);
    // At Tmax, concentration should be near peak (>50%)
    expect(curve.currentLevelPct).toBeGreaterThan(50);
  });
});

// ---------------------------------------------------------------------------
// Regression tests for solveKa Newton iteration stability (fix: dfdka guard)
// ---------------------------------------------------------------------------

describe('solveKa stability — regression for NaN propagation', () => {
  test('drugConcentration never returns NaN for aspirin extreme params', () => {
    // Aspirin: very short half-life (0.25h), short tmax (0.5h) — previously
    // caused near-zero dfdka in Newton iteration, silently corrupting ka to NaN.
    const c = drugConcentration(81, 0.25, 0.5, 1.0);
    expect(Number.isFinite(c)).toBe(true);
    expect(c).toBeGreaterThanOrEqual(0);
  });

  test('drugConcentration never returns NaN for extreme ke≈ka case', () => {
    // When ka and ke are very close, dfdka can approach zero.
    // half_life = tmax * 2 gives ka ≈ ke — must not produce NaN.
    const c = drugConcentration(100, 2.0, 1.386, 3.0);
    expect(Number.isFinite(c)).toBe(true);
    expect(c).toBeGreaterThanOrEqual(0);
  });

  test('drugConcentration never returns NaN for very short tmax', () => {
    // Very short tmax (0.1h) pushes ka far from ke — must remain finite.
    const c = drugConcentration(100, 10.0, 0.1, 5.0);
    expect(Number.isFinite(c)).toBe(true);
    expect(c).toBeGreaterThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------
// Regression: zero-dose must produce zero concentration
// ---------------------------------------------------------------------------

describe('drugConcentration zero-dose regression', () => {
  test('dose=0 returns exactly 0 at all time points', () => {
    // Before the fix, the normalization ignored dose entirely, so a zero-dose
    // log was returning 1.0 at Tmax — feeding pressure into interaction rules
    // and producing false-positive MAJOR alerts for skipped medications.
    expect(drugConcentration(0, 10, 2, 0.5)).toBe(0);
    expect(drugConcentration(0, 10, 2, 2.0)).toBe(0);  // at Tmax
    expect(drugConcentration(0, 10, 2, 20.0)).toBe(0);
  });

  test('negative and NaN doses are treated as no drug', () => {
    expect(drugConcentration(-5, 10, 2, 2.0)).toBe(0);
    expect(drugConcentration(Number.NaN, 10, 2, 2.0)).toBe(0);
  });

  test('positive dose still normalizes to peak ~1.0 at Tmax', () => {
    const c = drugConcentration(100, 10, 2, 2.0);
    expect(c).toBeGreaterThan(0.9);
  });
});

