/**
 * Dispatcher tests — verifies the 4 PRD tool implementations against
 * Sarah's demo profile.
 *
 * These tests run purely in Node (no native modules, no SQLite, no Cactus).
 * They exercise the TypeScript PK engine and dispatcher logic directly.
 */

import { dispatchTool } from '../dispatcher';
import { SARAH_PROFILE } from '../../database/sarah_profile';
import {
  PKSimulationResult,
  SafeAlternativesResult,
  CurrentLevelsResult,
  ProfileUpdateResult,
} from '../../../types/pk';

// ---------------------------------------------------------------------------
// model_interaction tests
// ---------------------------------------------------------------------------

describe('model_interaction', () => {
  test('ibuprofen against Sarah profile returns >= 3 cascade alerts', async () => {
    const { result, trace } = await dispatchTool(
      'model_interaction',
      { substance: 'ibuprofen', substance_type: 'medication', dose: '400mg' },
      SARAH_PROFILE,
    );

    const pk = result as PKSimulationResult;

    expect(pk.queriedSubstance).toBe('ibuprofen');
    expect(pk.queriedDose).toBe('400mg');
    expect(pk.cascadeAlerts.length).toBeGreaterThanOrEqual(3);

    // Should have at least one MAJOR alert
    const majorAlerts = pk.cascadeAlerts.filter((a) => a.severity === 'MAJOR');
    expect(majorAlerts.length).toBeGreaterThanOrEqual(1);

    // Trace should have latency info
    expect(trace.tool).toBe('model_interaction');
    expect(trace.latencyMs).toBeGreaterThanOrEqual(0);
    expect(trace.resultSummary).toMatch(/alert/i);
  });

  test('ibuprofen alerts include kidney_perfusion mechanism (lisinopril)', async () => {
    const { result } = await dispatchTool(
      'model_interaction',
      { substance: 'ibuprofen', substance_type: 'medication', dose: '400mg' },
      SARAH_PROFILE,
    );

    const pk = result as PKSimulationResult;
    const kidneyAlert = pk.cascadeAlerts.find(
      (a) => a.mechanism === 'kidney_perfusion',
    );
    expect(kidneyAlert).toBeDefined();
    expect(kidneyAlert?.drugs).toContain('lisinopril');
  });

  test('ibuprofen alerts include the PRD demo cascade (kidney/cox1/cyp)', async () => {
    const { result } = await dispatchTool(
      'model_interaction',
      { substance: 'ibuprofen', substance_type: 'medication', dose: '400mg' },
      SARAH_PROFILE,
    );

    const pk = result as PKSimulationResult;
    const mechs = new Set(pk.cascadeAlerts.map((a) => a.mechanism));
    // PRD demo cascade: kidney perfusion MAJOR + at least one of COX-1 or CYP interaction
    expect(mechs.has('kidney_perfusion')).toBe(true);
    const hasSecondary =
      mechs.has('cox1_antagonism') ||
      mechs.has('cyp_competition') ||
      mechs.has('cyp3a4_inhibition');
    expect(hasSecondary).toBe(true);
  });

  test('drug curves include the queried substance', async () => {
    const { result } = await dispatchTool(
      'model_interaction',
      { substance: 'ibuprofen', substance_type: 'medication', dose: '400mg' },
      SARAH_PROFILE,
    );

    const pk = result as PKSimulationResult;
    const ibuprofenCurve = pk.drugs.find(
      (d) => d.name.toLowerCase() === 'ibuprofen',
    );
    expect(ibuprofenCurve).toBeDefined();
    expect(ibuprofenCurve?.curve.length).toBeGreaterThan(0);
  });

  test('result shape matches PKSimulationResult interface exactly', async () => {
    const { result } = await dispatchTool(
      'model_interaction',
      { substance: 'ibuprofen', substance_type: 'medication', dose: '400mg' },
      SARAH_PROFILE,
    );

    const pk = result as PKSimulationResult;
    expect(typeof pk.queriedSubstance).toBe('string');
    expect(typeof pk.horizonHours).toBe('number');
    expect(Array.isArray(pk.drugs)).toBe(true);
    expect(Array.isArray(pk.interactions)).toBe(true);
    expect(Array.isArray(pk.cascadeAlerts)).toBe(true);
    expect(typeof pk.computeTimeMs).toBe('number');
  });
});

// ---------------------------------------------------------------------------
// get_safe_alternatives tests
// ---------------------------------------------------------------------------

describe('get_safe_alternatives', () => {
  test('returns acetaminophen for ibuprofen + headache', async () => {
    const { result } = await dispatchTool(
      'get_safe_alternatives',
      { flagged_substance: 'ibuprofen', purpose: 'headache' },
      SARAH_PROFILE,
    );

    const alts = result as SafeAlternativesResult;
    expect(alts.flaggedSubstance).toBe('ibuprofen');
    expect(alts.purpose).toBe('headache');

    const names = alts.alternatives.map((a) => a.name.toLowerCase());
    expect(names).toContain('acetaminophen');
  });

  test('all alternatives have SAFE severity', async () => {
    const { result } = await dispatchTool(
      'get_safe_alternatives',
      { flagged_substance: 'ibuprofen', purpose: 'headache' },
      SARAH_PROFILE,
    );

    const alts = result as SafeAlternativesResult;
    for (const alt of alts.alternatives) {
      expect(alt.severity).toBe('SAFE');
    }
  });

  test('pain purpose returns acetaminophen and topical_diclofenac', async () => {
    const { result } = await dispatchTool(
      'get_safe_alternatives',
      { flagged_substance: 'naproxen', purpose: 'pain' },
      SARAH_PROFILE,
    );

    const alts = result as SafeAlternativesResult;
    const names = alts.alternatives.map((a) => a.name.toLowerCase());
    expect(names).toContain('acetaminophen');
    expect(names).toContain('topical_diclofenac');
  });

  test('alternatives have non-empty rationale', async () => {
    const { result } = await dispatchTool(
      'get_safe_alternatives',
      { flagged_substance: 'ibuprofen', purpose: 'headache' },
      SARAH_PROFILE,
    );

    const alts = result as SafeAlternativesResult;
    for (const alt of alts.alternatives) {
      expect(alt.rationale.length).toBeGreaterThan(10);
    }
  });
});

// ---------------------------------------------------------------------------
// update_profile tests
// ---------------------------------------------------------------------------

describe('update_profile', () => {
  test('adding warfarin returns profile with warfarin in medications', async () => {
    const { result, updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '5mg', time_taken: '9am today' },
      SARAH_PROFILE,
    );

    const updateResult = result as ProfileUpdateResult;
    expect(updateResult.success).toBe(true);
    expect(updateResult.action).toBe('add');
    expect(updateResult.substance).toBe('warfarin');
    expect(updatedProfile).toBeDefined();

    const warfarinEntry = updatedProfile!.medications.find(
      (m) => m.name.toLowerCase() === 'warfarin',
    );
    expect(warfarinEntry).toBeDefined();
    expect(warfarinEntry?.doseMg).toBe(5);
  });

  test('adding warfarin sets takenAtIso based on time_taken', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '5mg', time_taken: '9am today' },
      SARAH_PROFILE,
    );

    const warfarinEntry = updatedProfile!.medications.find(
      (m) => m.name.toLowerCase() === 'warfarin',
    );
    // Should be 9am on 2026-04-18 (the demo day)
    expect(warfarinEntry?.takenAtIso).toBe('2026-04-18T09:00:00.000Z');
  });

  test('removing lisinopril removes it from medications', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'lisinopril', action: 'remove' },
      SARAH_PROFILE,
    );

    const lisinoprilEntry = updatedProfile!.medications.find(
      (m) => m.name.toLowerCase() === 'lisinopril',
    );
    expect(lisinoprilEntry).toBeUndefined();
  });

  test('original profile is not mutated', async () => {
    const originalCount = SARAH_PROFILE.medications.length;

    await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '5mg', time_taken: '9am today' },
      SARAH_PROFILE,
    );

    expect(SARAH_PROFILE.medications.length).toBe(originalCount);
  });

  test('duplicate add does not double-add the substance', async () => {
    // lisinopril is already in SARAH_PROFILE
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'lisinopril', action: 'add', dose: '10mg', time_taken: '8am today' },
      SARAH_PROFILE,
    );

    const lisinoprilEntries = updatedProfile!.medications.filter(
      (m) => m.name.toLowerCase() === 'lisinopril',
    );
    expect(lisinoprilEntries.length).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// get_current_levels tests
// ---------------------------------------------------------------------------

describe('get_current_levels', () => {
  test('returns levels for all profile medications and supplements', async () => {
    const { result } = await dispatchTool(
      'get_current_levels',
      {},
      SARAH_PROFILE,
    );

    const levels = result as CurrentLevelsResult;
    expect(typeof levels.nowIso).toBe('string');
    expect(Array.isArray(levels.drugs)).toBe(true);

    // Should have entries for all meds + supplements
    const totalEntries = SARAH_PROFILE.medications.length + SARAH_PROFILE.supplements.length;
    expect(levels.drugs.length).toBe(totalEntries);
  });

  test('lisinopril is near peak at 2pm (6h after 8am dose, tmax=7h)', async () => {
    const { result } = await dispatchTool(
      'get_current_levels',
      {},
      SARAH_PROFILE,
    );

    const levels = result as CurrentLevelsResult;
    const lisinopril = levels.drugs.find((d) => d.name.toLowerCase() === 'lisinopril');
    expect(lisinopril).toBeDefined();
    // At 6h post-dose with tmax=7h, lisinopril is approaching peak — should be > 50%
    expect(lisinopril!.currentLevelPct).toBeGreaterThan(50);
  });

  test('aspirin is near zero at 2pm (half-life 15min, taken at 8am)', async () => {
    const { result } = await dispatchTool(
      'get_current_levels',
      {},
      SARAH_PROFILE,
    );

    const levels = result as CurrentLevelsResult;
    const aspirin = levels.drugs.find((d) => d.name.toLowerCase() === 'aspirin');
    expect(aspirin).toBeDefined();
    // After 6h with 15min half-life, aspirin plasma level is essentially 0
    expect(aspirin!.currentLevelPct).toBeLessThan(5);
  });

  test('each drug entry has required fields', async () => {
    const { result } = await dispatchTool(
      'get_current_levels',
      {},
      SARAH_PROFILE,
    );

    const levels = result as CurrentLevelsResult;
    for (const drug of levels.drugs) {
      expect(typeof drug.name).toBe('string');
      expect(typeof drug.currentLevelPct).toBe('number');
      expect(typeof drug.concentration).toBe('number');
      expect(typeof drug.hoursSinceDose).toBe('number');
    }
  });

  test('hoursSinceDose for 8am meds is approximately 6 hours at 2pm', async () => {
    const { result } = await dispatchTool(
      'get_current_levels',
      {},
      SARAH_PROFILE,
    );

    const levels = result as CurrentLevelsResult;
    const atorvastatin = levels.drugs.find((d) => d.name.toLowerCase() === 'atorvastatin');
    expect(atorvastatin).toBeDefined();
    expect(atorvastatin!.hoursSinceDose).toBeCloseTo(6.0, 0);
  });
});

// ---------------------------------------------------------------------------
// Trace shape tests
// ---------------------------------------------------------------------------

describe('ToolCallTrace shape', () => {
  test('trace has all required fields', async () => {
    const { trace } = await dispatchTool(
      'get_current_levels',
      {},
      SARAH_PROFILE,
    );

    expect(typeof trace.id).toBe('string');
    expect(trace.tool).toBe('get_current_levels');
    expect(typeof trace.latencyMs).toBe('number');
    expect(typeof trace.resultSummary).toBe('string');
    expect(typeof trace.timestampMs).toBe('number');
    expect(trace.result).toBeDefined();
    expect(trace.args).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// Regression: NaN date in doGetCurrentLevels (fix: malformed takenAtIso guard)
// ---------------------------------------------------------------------------

describe('get_current_levels — NaN takenAtIso regression', () => {
  test('should not return NaN concentration for malformed takenAtIso', async () => {
    const profileWithBadDate = {
      ...SARAH_PROFILE,
      medications: [
        {
          name: 'lisinopril',
          substanceType: 'medication' as const,
          doseMg: 10,
          takenAtIso: 'not-a-date', // malformed — Date.parse returns NaN
        },
      ],
      supplements: [],
    };

    const { result } = await dispatchTool('get_current_levels', {}, profileWithBadDate);
    const levels = result as import('../../../types/pk').CurrentLevelsResult;

    for (const drug of levels.drugs) {
      expect(Number.isFinite(drug.currentLevelPct)).toBe(true);
      expect(Number.isFinite(drug.concentration)).toBe(true);
      expect(Number.isFinite(drug.hoursSinceDose)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// Regression: parseDoseMg hardening (negative / zero / whitespace)
// ---------------------------------------------------------------------------

describe('update_profile — parseDoseMg hardening', () => {
  test('negative dose string like "-5mg" falls back to TYPICAL_DOSES', async () => {
    // warfarin typical dose = 5 — verify fallback engages rather than
    // propagating -5 into the profile.
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '-5mg', time_taken: '9am today' },
      SARAH_PROFILE,
    );
    const entry = updatedProfile?.medications.find((m) => m.name === 'warfarin');
    expect(entry).toBeDefined();
    expect(entry!.doseMg).toBeGreaterThan(0);
  });

  test('zero dose "0mg" falls back to TYPICAL_DOSES', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '0mg', time_taken: '9am today' },
      SARAH_PROFILE,
    );
    const entry = updatedProfile?.medications.find((m) => m.name === 'warfarin');
    expect(entry!.doseMg).toBeGreaterThan(0);
  });

  test('whitespace-only dose falls back cleanly', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '   ', time_taken: '9am today' },
      SARAH_PROFILE,
    );
    const entry = updatedProfile?.medications.find((m) => m.name === 'warfarin');
    expect(entry!.doseMg).toBeGreaterThan(0);
  });

  test('decimal "10.5 mg" parses correctly', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '10.5 mg', time_taken: '9am today' },
      SARAH_PROFILE,
    );
    const entry = updatedProfile?.medications.find((m) => m.name === 'warfarin');
    expect(entry!.doseMg).toBe(10.5);
  });

  test('bare positive number "400" parses as mg', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'ibuprofen', action: 'add', dose: '400', time_taken: '9am today' },
      SARAH_PROFILE,
    );
    const entry = updatedProfile?.medications.find((m) => m.name === 'ibuprofen');
    expect(entry!.doseMg).toBe(400);
  });

  test('non-numeric string "ten mg" falls back', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: 'ten mg', time_taken: '9am today' },
      SARAH_PROFILE,
    );
    const entry = updatedProfile?.medications.find((m) => m.name === 'warfarin');
    expect(entry!.doseMg).toBeGreaterThan(0);
    expect(Number.isFinite(entry!.doseMg)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Regression: parseTimeToIso out-of-range + literals
// ---------------------------------------------------------------------------

describe('update_profile — parseTimeToIso hardening', () => {
  test('"noon" parses to 12:00 on demo date', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '5mg', time_taken: 'noon' },
      SARAH_PROFILE,
    );
    const entry = updatedProfile?.medications.find((m) => m.name === 'warfarin');
    expect(entry!.takenAtIso).toBe('2026-04-18T12:00:00.000Z');
  });

  test('"midnight" parses to 00:00 on demo date', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '5mg', time_taken: 'midnight' },
      SARAH_PROFILE,
    );
    const entry = updatedProfile?.medications.find((m) => m.name === 'warfarin');
    expect(entry!.takenAtIso).toBe('2026-04-18T00:00:00.000Z');
  });

  test('hallucinated "25am" does not produce invalid ISO', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '5mg', time_taken: '25am' },
      SARAH_PROFILE,
    );
    const entry = updatedProfile?.medications.find((m) => m.name === 'warfarin');
    // Must still parse as a valid ISO date (falls back to nowForDemo).
    const parsed = new Date(entry!.takenAtIso).getTime();
    expect(Number.isFinite(parsed)).toBe(true);
    // And must not be "25:00".
    expect(entry!.takenAtIso.startsWith('2026-04-18T25')).toBe(false);
  });

  test('"70 minutes" malformed times do not produce invalid ISO', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '5mg', time_taken: '8:70am' },
      SARAH_PROFILE,
    );
    const entry = updatedProfile?.medications.find((m) => m.name === 'warfarin');
    const parsed = new Date(entry!.takenAtIso).getTime();
    expect(Number.isFinite(parsed)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Regression: NaN minute in parseTimeToIso (fix: parseInt on empty group)
// ---------------------------------------------------------------------------

describe('update_profile — time parsing regression', () => {
  test('should produce a valid ISO string for simple am time "9am"', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '5mg', time_taken: '9am' },
      SARAH_PROFILE,
    );

    const entry = updatedProfile?.medications.find((m) => m.name === 'warfarin');
    expect(entry).toBeDefined();
    // Must be a parseable ISO date — not "2026-04-18T09:NaN:00.000Z"
    const parsed = new Date(entry!.takenAtIso).getTime();
    expect(Number.isFinite(parsed)).toBe(true);
  });

  test('should produce a valid ISO string for time with minutes "9:30am"', async () => {
    const { updatedProfile } = await dispatchTool(
      'update_profile',
      { substance: 'warfarin', action: 'add', dose: '5mg', time_taken: '9:30am' },
      SARAH_PROFILE,
    );

    const entry = updatedProfile?.medications.find((m) => m.name === 'warfarin');
    expect(entry).toBeDefined();
    const parsed = new Date(entry!.takenAtIso).getTime();
    expect(Number.isFinite(parsed)).toBe(true);
  });

  test('empty substance name returns success=false without crash', async () => {
    const { result } = await dispatchTool(
      'update_profile',
      { substance: '', action: 'add' },
      SARAH_PROFILE,
    );

    const r = result as import('../../../types/pk').ProfileUpdateResult;
    expect(r.success).toBe(false);
  });
});
