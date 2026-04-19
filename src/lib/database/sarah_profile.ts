/**
 * Demo seed profile for Sarah (62F) — pre-seeded for hackathon demo.
 *
 * Demo scenario: It's 2pm on April 18, 2026. Sarah took all her morning
 * medications at 8am. She had grapefruit with breakfast. She now asks
 * "Can I take ibuprofen for a headache?"
 *
 * Imports HealthProfile and ProfileEntry from src/types/pk.ts EXACTLY.
 */

import { HealthProfile, ProfileEntry } from '../../types/pk';

// ---------------------------------------------------------------------------
// Demo time helpers
// ---------------------------------------------------------------------------

/**
 * Returns ISO string for "8am today" (April 18, 2026) — time Sarah took her
 * morning medications.
 */
export function morningDoseTime(): string {
  return '2026-04-18T08:00:00.000Z';
}

/**
 * Returns ISO string for "2pm today" (April 18, 2026) — the demo query time.
 * Use this as the `now` reference throughout dispatcher and PK simulation.
 */
export function nowForDemo(): string {
  return '2026-04-18T14:00:00.000Z';
}

/**
 * Returns the demo date as YYYY-MM-DD (no time component).
 * Use this for parsing relative time strings like "8am today".
 */
export function demoDateIso(): string {
  return '2026-04-18';
}

// ---------------------------------------------------------------------------
// Helper to build a ProfileEntry with consistent structure
// ---------------------------------------------------------------------------

function med(
  name: string,
  doseMg: number,
  takenAtIso: string = morningDoseTime(),
): ProfileEntry {
  return { name, substanceType: 'medication', doseMg, takenAtIso };
}

function supp(
  name: string,
  doseMg: number,
  takenAtIso: string = morningDoseTime(),
): ProfileEntry {
  return { name, substanceType: 'supplement', doseMg, takenAtIso };
}

// ---------------------------------------------------------------------------
// Base Sarah profile
// ---------------------------------------------------------------------------

/**
 * Sarah's base HealthProfile. All meds taken at 8am today.
 * Grapefruit consumed at breakfast (~8am).
 *
 * This is the profile to pass to dispatchTool() and simulate() during the demo.
 */
export const SARAH_PROFILE: HealthProfile = {
  userId: 'sarah-demo-001',
  patient: {
    name: 'Sarah',
    age: 62,
  },
  medications: [
    med('lisinopril', 10),
    med('atorvastatin', 20),
    med('sertraline', 50),
    med('aspirin', 81),
  ],
  supplements: [
    supp('magnesium', 400),
    supp('vitamin_d', 1000),
    supp('melatonin', 3),
  ],
  foods: ['grapefruit'],
  conditions: ['hypertension', 'hyperlipidemia', 'depression'],
  allergies: [],
  lastUpdatedIso: morningDoseTime(),
  isCalibrated: false,
};

// ---------------------------------------------------------------------------
// Calibrated Sarah profile (Moment 3 from PRD)
// ---------------------------------------------------------------------------

/**
 * Sarah's self-calibrated profile after the system has observed her responses.
 *
 * Calibration finding: Sarah metabolizes ibuprofen via CYP2C9 ~40% slower
 * than population average (consistent with CYP2C9*2 or *3 variant pattern).
 * This means ibuprofen stays in her system longer and competes more intensely
 * with aspirin and sertraline for CYP2C9 binding sites.
 *
 * The halfLifeMultiplier of 1.4 means: effective half-life for ibuprofen in
 * Sarah = 2.0h * 1.4 = 2.8h instead of population-typical 2.0h.
 */
export const SARAH_CALIBRATED_PROFILE: HealthProfile = {
  ...SARAH_PROFILE,
  isCalibrated: true,
  calibration: {
    ibuprofen: {
      halfLifeMultiplier: 1.4,
      tmaxMultiplier: 1.1,
    },
  },
};

// ---------------------------------------------------------------------------
// Re-export as DEMO_USER_PROFILE alias for existing consumers in data.ts
// ---------------------------------------------------------------------------

export { SARAH_PROFILE as SARAH_SEED_PROFILE };
