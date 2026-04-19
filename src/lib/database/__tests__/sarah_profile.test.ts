/**
 * Sarah profile seed validation tests.
 *
 * Validates that SARAH_PROFILE and SARAH_CALIBRATED_PROFILE satisfy the
 * HealthProfile type contract from src/types/pk.ts exactly.
 */

import {
  SARAH_PROFILE,
  SARAH_CALIBRATED_PROFILE,
  nowForDemo,
  morningDoseTime,
} from '../sarah_profile';
import { HealthProfile, ProfileEntry, SubstanceType } from '../../../types/pk';

// ---------------------------------------------------------------------------
// Type-level helper — TypeScript will catch any shape mismatch at compile time
// ---------------------------------------------------------------------------

function assertIsHealthProfile(p: unknown): asserts p is HealthProfile {
  const profile = p as HealthProfile;
  if (typeof profile.userId !== 'string') throw new Error('userId must be string');
  if (typeof profile.patient !== 'object') throw new Error('patient must be object');
  if (typeof profile.patient.name !== 'string') throw new Error('patient.name must be string');
  if (typeof profile.patient.age !== 'number') throw new Error('patient.age must be number');
  if (!Array.isArray(profile.medications)) throw new Error('medications must be array');
  if (!Array.isArray(profile.supplements)) throw new Error('supplements must be array');
  if (!Array.isArray(profile.foods)) throw new Error('foods must be string[]');
  if (!Array.isArray(profile.conditions)) throw new Error('conditions must be array');
  if (!Array.isArray(profile.allergies)) throw new Error('allergies must be array');
  if (typeof profile.lastUpdatedIso !== 'string') throw new Error('lastUpdatedIso must be string');
}

function assertIsProfileEntry(e: unknown): asserts e is ProfileEntry {
  const entry = e as ProfileEntry;
  if (typeof entry.name !== 'string') throw new Error('name must be string');
  if (!['medication', 'supplement', 'food'].includes(entry.substanceType)) {
    throw new Error(`substanceType must be SubstanceType, got: ${entry.substanceType}`);
  }
  if (typeof entry.doseMg !== 'number') throw new Error('doseMg must be number');
  if (typeof entry.takenAtIso !== 'string') throw new Error('takenAtIso must be string');
}

// ---------------------------------------------------------------------------
// SARAH_PROFILE shape validation
// ---------------------------------------------------------------------------

describe('SARAH_PROFILE', () => {
  test('satisfies HealthProfile shape', () => {
    expect(() => assertIsHealthProfile(SARAH_PROFILE)).not.toThrow();
  });

  test('userId is sarah-demo-001', () => {
    expect(SARAH_PROFILE.userId).toBe('sarah-demo-001');
  });

  test('patient is Sarah, age 62', () => {
    expect(SARAH_PROFILE.patient.name).toBe('Sarah');
    expect(SARAH_PROFILE.patient.age).toBe(62);
  });

  test('has 4 medications', () => {
    expect(SARAH_PROFILE.medications.length).toBe(4);
  });

  test('medications include lisinopril 10mg', () => {
    const med = SARAH_PROFILE.medications.find((m) => m.name === 'lisinopril');
    expect(med).toBeDefined();
    expect(med?.doseMg).toBe(10);
    expect(med?.substanceType).toBe('medication' as SubstanceType);
  });

  test('medications include atorvastatin 20mg', () => {
    const med = SARAH_PROFILE.medications.find((m) => m.name === 'atorvastatin');
    expect(med).toBeDefined();
    expect(med?.doseMg).toBe(20);
  });

  test('medications include sertraline 50mg', () => {
    const med = SARAH_PROFILE.medications.find((m) => m.name === 'sertraline');
    expect(med).toBeDefined();
    expect(med?.doseMg).toBe(50);
  });

  test('medications include aspirin 81mg', () => {
    const med = SARAH_PROFILE.medications.find((m) => m.name === 'aspirin');
    expect(med).toBeDefined();
    expect(med?.doseMg).toBe(81);
  });

  test('all medication entries have valid ProfileEntry shape', () => {
    for (const entry of SARAH_PROFILE.medications) {
      expect(() => assertIsProfileEntry(entry)).not.toThrow();
    }
  });

  test('has 3 supplements', () => {
    expect(SARAH_PROFILE.supplements.length).toBe(3);
  });

  test('supplements include magnesium, vitamin_d, melatonin', () => {
    const names = SARAH_PROFILE.supplements.map((s) => s.name);
    expect(names).toContain('magnesium');
    expect(names).toContain('vitamin_d');
    expect(names).toContain('melatonin');
  });

  test('all supplement entries have valid ProfileEntry shape', () => {
    for (const entry of SARAH_PROFILE.supplements) {
      expect(() => assertIsProfileEntry(entry)).not.toThrow();
    }
  });

  test('foods is ["grapefruit"]', () => {
    expect(SARAH_PROFILE.foods).toEqual(['grapefruit']);
  });

  test('foods is string[] (not FoodItem[])', () => {
    for (const food of SARAH_PROFILE.foods) {
      expect(typeof food).toBe('string');
    }
  });

  test('all meds taken at 8am (morningDoseTime)', () => {
    const morning = morningDoseTime();
    for (const med of SARAH_PROFILE.medications) {
      expect(med.takenAtIso).toBe(morning);
    }
    for (const supp of SARAH_PROFILE.supplements) {
      expect(supp.takenAtIso).toBe(morning);
    }
  });

  test('isCalibrated is false on base profile', () => {
    expect(SARAH_PROFILE.isCalibrated).toBe(false);
  });

  test('calibration is undefined on base profile', () => {
    expect(SARAH_PROFILE.calibration).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// SARAH_CALIBRATED_PROFILE shape validation
// ---------------------------------------------------------------------------

describe('SARAH_CALIBRATED_PROFILE', () => {
  test('satisfies HealthProfile shape', () => {
    expect(() => assertIsHealthProfile(SARAH_CALIBRATED_PROFILE)).not.toThrow();
  });

  test('isCalibrated is true', () => {
    expect(SARAH_CALIBRATED_PROFILE.isCalibrated).toBe(true);
  });

  test('calibration has ibuprofen CYP2C9 40% slower (halfLifeMultiplier 1.4)', () => {
    expect(SARAH_CALIBRATED_PROFILE.calibration).toBeDefined();
    const ibuprofenCalib = SARAH_CALIBRATED_PROFILE.calibration!['ibuprofen'];
    expect(ibuprofenCalib).toBeDefined();
    expect(ibuprofenCalib.halfLifeMultiplier).toBe(1.4);
    expect(ibuprofenCalib.tmaxMultiplier).toBe(1.1);
  });

  test('medications are the same as base profile', () => {
    expect(SARAH_CALIBRATED_PROFILE.medications).toEqual(SARAH_PROFILE.medications);
  });

  test('patient data matches base profile', () => {
    expect(SARAH_CALIBRATED_PROFILE.patient).toEqual(SARAH_PROFILE.patient);
  });

  test('userId is same as base profile', () => {
    expect(SARAH_CALIBRATED_PROFILE.userId).toBe(SARAH_PROFILE.userId);
  });
});

// ---------------------------------------------------------------------------
// Time helpers
// ---------------------------------------------------------------------------

describe('nowForDemo()', () => {
  test('returns ISO string for 2pm on April 18 2026', () => {
    const iso = nowForDemo();
    const d = new Date(iso);
    expect(d.getUTCFullYear()).toBe(2026);
    expect(d.getUTCMonth()).toBe(3); // April is month index 3
    expect(d.getUTCDate()).toBe(18);
    expect(d.getUTCHours()).toBe(14);
    expect(d.getUTCMinutes()).toBe(0);
  });
});

describe('morningDoseTime()', () => {
  test('returns ISO string for 8am on April 18 2026', () => {
    const iso = morningDoseTime();
    const d = new Date(iso);
    expect(d.getUTCFullYear()).toBe(2026);
    expect(d.getUTCMonth()).toBe(3);
    expect(d.getUTCDate()).toBe(18);
    expect(d.getUTCHours()).toBe(8);
    expect(d.getUTCMinutes()).toBe(0);
  });
});
