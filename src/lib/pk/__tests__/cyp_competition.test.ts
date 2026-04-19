import { cypCompetitionFactor } from '../cyp_competition';
import { DRUG_PK_DATA } from '../drug_data';

describe('cypCompetitionFactor', () => {
  test('returns empty object for empty input', () => {
    const result = cypCompetitionFactor([]);
    expect(result).toEqual({});
  });

  test('single drug with no competitors returns multiplier of 1.0', () => {
    const result = cypCompetitionFactor([
      { name: 'atorvastatin', level: 0.8, params: DRUG_PK_DATA['atorvastatin'] },
    ]);
    expect(result['atorvastatin']).toBe(1.0);
  });

  test('two drugs sharing CYP3A4 → multiplier > 1 for both', () => {
    // atorvastatin (CYP3A4) + simvastatin (CYP3A4)
    const result = cypCompetitionFactor([
      { name: 'atorvastatin', level: 0.8, params: DRUG_PK_DATA['atorvastatin'] },
      { name: 'simvastatin', level: 0.7, params: DRUG_PK_DATA['simvastatin'] },
    ]);
    expect(result['atorvastatin']).toBeGreaterThan(1.0);
    expect(result['simvastatin']).toBeGreaterThan(1.0);
  });

  test('two drugs sharing CYP2C9 → multiplier > 1 for both', () => {
    // ibuprofen (CYP2C9) + aspirin (CYP2C9)
    const result = cypCompetitionFactor([
      { name: 'ibuprofen', level: 0.9, params: DRUG_PK_DATA['ibuprofen'] },
      { name: 'aspirin', level: 0.5, params: DRUG_PK_DATA['aspirin'] },
    ]);
    expect(result['ibuprofen']).toBeGreaterThan(1.0);
    expect(result['aspirin']).toBeGreaterThan(1.0);
  });

  test('non-competing drugs (different CYP) return multiplier 1.0', () => {
    // lisinopril (no CYP) + atorvastatin (CYP3A4) → no competition
    const result = cypCompetitionFactor([
      { name: 'lisinopril', level: 0.9, params: DRUG_PK_DATA['lisinopril'] },
      { name: 'atorvastatin', level: 0.8, params: DRUG_PK_DATA['atorvastatin'] },
    ]);
    expect(result['lisinopril']).toBe(1.0);
    expect(result['atorvastatin']).toBe(1.0);
  });

  test('grapefruit food active → atorvastatin CYP3A4 multiplier boosted', () => {
    // Without grapefruit
    const withoutGrapefruit = cypCompetitionFactor(
      [{ name: 'atorvastatin', level: 0.8, params: DRUG_PK_DATA['atorvastatin'] }],
      []
    );

    // With grapefruit (CYP3A4 inhibitor)
    const withGrapefruit = cypCompetitionFactor(
      [{ name: 'atorvastatin', level: 0.8, params: DRUG_PK_DATA['atorvastatin'] }],
      ['grapefruit']
    );

    expect(withGrapefruit['atorvastatin']).toBeGreaterThan(withoutGrapefruit['atorvastatin']);
    // Grapefruit is documented to increase atorvastatin levels significantly
    expect(withGrapefruit['atorvastatin']).toBeGreaterThan(2.0);
  });

  test('st_johns_wort active → sertraline multiplier changed', () => {
    // St. John's Wort induces CYP3A4 and CYP2C9 — sertraline uses CYP2C9, CYP3A4 among others
    const withoutSJW = cypCompetitionFactor(
      [{ name: 'sertraline', level: 0.8, params: DRUG_PK_DATA['sertraline'] }],
      []
    );
    const withSJW = cypCompetitionFactor(
      [{ name: 'sertraline', level: 0.8, params: DRUG_PK_DATA['sertraline'] }],
      ['st_johns_wort']
    );
    // St. John's Wort is an inducer → increases metabolism → different effective concentration
    // We model this as a modification (could be reduction due to increased clearance)
    expect(withSJW['sertraline']).not.toBe(withoutSJW['sertraline']);
  });

  test('multiplier scales with concentration level', () => {
    // Higher concentration of competitor → larger multiplier
    const lowLevel = cypCompetitionFactor([
      { name: 'atorvastatin', level: 0.3, params: DRUG_PK_DATA['atorvastatin'] },
      { name: 'simvastatin', level: 0.1, params: DRUG_PK_DATA['simvastatin'] },
    ]);
    const highLevel = cypCompetitionFactor([
      { name: 'atorvastatin', level: 0.9, params: DRUG_PK_DATA['atorvastatin'] },
      { name: 'simvastatin', level: 0.9, params: DRUG_PK_DATA['simvastatin'] },
    ]);
    expect(highLevel['atorvastatin']).toBeGreaterThan(lowLevel['atorvastatin']);
  });

  test('ibuprofen + atorvastatin share CYP2C9 (via sertraline bridge) — individual CYP check', () => {
    // atorvastatin uses CYP3A4, ibuprofen uses CYP2C9 — no shared CYP, so multiplier 1.0
    const result = cypCompetitionFactor([
      { name: 'atorvastatin', level: 0.8, params: DRUG_PK_DATA['atorvastatin'] },
      { name: 'ibuprofen', level: 0.9, params: DRUG_PK_DATA['ibuprofen'] },
    ]);
    // No shared CYP between atorvastatin (CYP3A4) and ibuprofen (CYP2C9)
    expect(result['atorvastatin']).toBe(1.0);
    expect(result['ibuprofen']).toBe(1.0);
  });

  test('warfarin (CYP2C9/CYP3A4/CYP1A2) + ibuprofen (CYP2C9) → competition on CYP2C9', () => {
    const result = cypCompetitionFactor([
      { name: 'warfarin', level: 0.6, params: DRUG_PK_DATA['warfarin'] },
      { name: 'ibuprofen', level: 0.8, params: DRUG_PK_DATA['ibuprofen'] },
    ]);
    // They share CYP2C9
    expect(result['warfarin']).toBeGreaterThan(1.0);
    expect(result['ibuprofen']).toBeGreaterThan(1.0);
  });
});
