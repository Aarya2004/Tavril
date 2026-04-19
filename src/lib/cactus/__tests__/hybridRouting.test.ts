/**
 * Tests for PII stripping logic in hybridRouting.ts.
 *
 * Verifies that patient name, drug names, and exact doses are masked
 * while drug *pairs* are preserved in structure (as [DRUG_A] and [DRUG_B])
 * so the cloud model can still reason about interaction patterns.
 */

import { stripPII, shouldHandoffToCloud } from '../hybridRouting';
import type { HealthProfile } from '../../../types/pk';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const DEMO_PROFILE: HealthProfile = {
  userId: 'demo-user-001',
  patient: { name: 'John Smith', age: 65 },
  medications: [
    { name: 'lisinopril', substanceType: 'medication', doseMg: 10, takenAtIso: '2026-04-18T08:00:00Z' },
    { name: 'atorvastatin', substanceType: 'medication', doseMg: 20, takenAtIso: '2026-04-18T08:00:00Z' },
    { name: 'aspirin', substanceType: 'medication', doseMg: 81, takenAtIso: '2026-04-18T08:00:00Z' },
  ],
  supplements: [
    { name: 'fish oil', substanceType: 'supplement', doseMg: 1000, takenAtIso: '2026-04-18T08:00:00Z' },
  ],
  foods: ['grapefruit'],
  conditions: ['hypertension', 'high cholesterol'],
  allergies: ['penicillin'],
  lastUpdatedIso: '2026-04-18T08:00:00Z',
};

// ---------------------------------------------------------------------------
// stripPII — patient name
// ---------------------------------------------------------------------------

describe('stripPII — patient name', () => {
  it('replaces the patient full name with [PATIENT]', () => {
    const input = 'John Smith takes lisinopril every morning.';
    const result = stripPII(input, DEMO_PROFILE);
    expect(result).not.toContain('John Smith');
    expect(result).toContain('[PATIENT]');
  });

  it('is case-insensitive when replacing the patient name', () => {
    const input = 'JOHN SMITH is asking about ibuprofen.';
    const result = stripPII(input, DEMO_PROFILE);
    expect(result).not.toContain('JOHN SMITH');
    expect(result).toContain('[PATIENT]');
  });
});

// ---------------------------------------------------------------------------
// stripPII — drug names
// ---------------------------------------------------------------------------

describe('stripPII — drug names', () => {
  it('replaces known drug names with [DRUG_x] placeholders', () => {
    const input = 'Can I take lisinopril with atorvastatin?';
    const result = stripPII(input, DEMO_PROFILE);
    expect(result).not.toContain('lisinopril');
    expect(result).not.toContain('atorvastatin');
  });

  it('preserves drug pair structure as placeholders', () => {
    const input = 'Is it safe to combine lisinopril and atorvastatin?';
    const result = stripPII(input, DEMO_PROFILE);
    // Both drugs replaced, but "and" / structure preserved
    expect(result).toContain('[DRUG_A]');
    expect(result).toContain('[DRUG_B]');
    expect(result).toContain('and');
  });

  it('replaces all three drug names in a triple combo query', () => {
    const input = 'I take lisinopril, atorvastatin and aspirin. Is this safe?';
    const result = stripPII(input, DEMO_PROFILE);
    expect(result).not.toContain('lisinopril');
    expect(result).not.toContain('atorvastatin');
    expect(result).not.toContain('aspirin');
    // Three distinct DRUG labels present
    expect(result).toContain('[DRUG_A]');
    expect(result).toContain('[DRUG_B]');
    expect(result).toContain('[DRUG_C]');
  });
});

// ---------------------------------------------------------------------------
// stripPII — supplement names
// ---------------------------------------------------------------------------

describe('stripPII — supplement names', () => {
  it('replaces supplement names with [SUPP_x] placeholders', () => {
    const input = 'I also take fish oil daily.';
    const result = stripPII(input, DEMO_PROFILE);
    expect(result).not.toContain('fish oil');
    expect(result).toContain('[SUPP_A]');
  });
});

// ---------------------------------------------------------------------------
// stripPII — dose values
// ---------------------------------------------------------------------------

describe('stripPII — dose values', () => {
  it('replaces dose strings like 10mg with [DOSE]', () => {
    const input = 'I take 10mg of lisinopril and 400 mg of ibuprofen.';
    const result = stripPII(input, DEMO_PROFILE);
    expect(result).not.toContain('10mg');
    expect(result).not.toContain('400 mg');
    expect(result).toContain('[DOSE]');
  });

  it('replaces decimal doses', () => {
    const input = 'He takes 2.5mg daily.';
    const result = stripPII(input, DEMO_PROFILE);
    expect(result).not.toContain('2.5mg');
    expect(result).toContain('[DOSE]');
  });
});

// ---------------------------------------------------------------------------
// stripPII — time expressions
// ---------------------------------------------------------------------------

describe('stripPII — time expressions', () => {
  it('replaces clock times like 8am with [TIME]', () => {
    const input = 'I took it at 8am and again at 2:30pm.';
    const result = stripPII(input, DEMO_PROFILE);
    expect(result).not.toContain('8am');
    expect(result).not.toContain('2:30pm');
    expect(result).toContain('[TIME]');
  });

  it('replaces relative time words like "this morning"', () => {
    const input = 'I had grapefruit this morning and atorvastatin at noon.';
    const result = stripPII(input, DEMO_PROFILE);
    expect(result).not.toContain('this morning');
    expect(result).not.toContain('at noon');
    expect(result).toContain('[TIME]');
  });
});

// ---------------------------------------------------------------------------
// stripPII — non-PII content preserved
// ---------------------------------------------------------------------------

describe('stripPII — non-PII content preserved', () => {
  it('does not alter unrelated words', () => {
    const input = 'Can I take ibuprofen for a headache?';
    // ibuprofen is NOT in the profile's med list, so it should be left alone
    const result = stripPII(input, DEMO_PROFILE);
    expect(result).toContain('ibuprofen');
    expect(result).toContain('headache');
  });

  it('returns the original string unchanged when no PII is present', () => {
    const input = 'What are the symptoms of serotonin syndrome?';
    const result = stripPII(input, DEMO_PROFILE);
    expect(result).toBe(input);
  });
});

// ---------------------------------------------------------------------------
// shouldHandoffToCloud
// ---------------------------------------------------------------------------

describe('shouldHandoffToCloud', () => {
  it('returns true when cloudHandoff flag is true regardless of confidence', () => {
    expect(shouldHandoffToCloud(0.9, true)).toBe(true);
    expect(shouldHandoffToCloud(1.0, true)).toBe(true);
  });

  it('returns true when confidence is below the 0.6 threshold', () => {
    expect(shouldHandoffToCloud(0.59, false)).toBe(true);
    expect(shouldHandoffToCloud(0.0, false)).toBe(true);
  });

  it('returns false when confidence is at or above 0.6 and cloudHandoff is false', () => {
    expect(shouldHandoffToCloud(0.6, false)).toBe(false);
    expect(shouldHandoffToCloud(1.0, false)).toBe(false);
    expect(shouldHandoffToCloud(0.75, false)).toBe(false);
  });
});
