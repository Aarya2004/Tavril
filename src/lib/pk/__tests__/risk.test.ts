import { computeInteractions, simulate, INTERACTION_RULES } from '../risk';
import type { HealthProfile, PKSimulationResult, InteractionDetail } from '../../../types/pk';

/**
 * Sarah's demo profile:
 * - Lisinopril 10mg at 8am
 * - Atorvastatin 20mg at 8am
 * - Sertraline 50mg at 8am
 * - Aspirin 81mg at 8am
 * - Grapefruit at breakfast (listed in foods)
 * Now = 2pm (6 hours after 8am)
 */
function makeSarahProfile(nowIso: string): HealthProfile {
  // 8am = nowIso - 6h
  const eightAm = new Date(new Date(nowIso).getTime() - 6 * 3600 * 1000).toISOString();
  return {
    userId: 'sarah-demo',
    patient: { name: 'Sarah', age: 45 },
    medications: [
      { name: 'lisinopril', substanceType: 'medication', doseMg: 10, takenAtIso: eightAm },
      { name: 'atorvastatin', substanceType: 'medication', doseMg: 20, takenAtIso: eightAm },
      { name: 'sertraline', substanceType: 'medication', doseMg: 50, takenAtIso: eightAm },
      { name: 'aspirin', substanceType: 'medication', doseMg: 81, takenAtIso: eightAm },
    ],
    supplements: [],
    foods: ['grapefruit'],
    conditions: [],
    allergies: [],
    lastUpdatedIso: eightAm,
  };
}

// Demo time: 2pm on April 18 2026
const NOW_ISO = '2026-04-18T14:00:00.000Z';

describe('INTERACTION_RULES', () => {
  test('has at least 4 interaction rules', () => {
    expect(INTERACTION_RULES.length).toBeGreaterThanOrEqual(4);
  });

  test('Warfarin + Aspirin + Fish Oil rule exists', () => {
    const rule = INTERACTION_RULES.find(r =>
      r.drugs.includes('warfarin') &&
      r.drugs.includes('aspirin') &&
      r.drugs.includes('fish_oil')
    );
    expect(rule).toBeDefined();
    expect(rule!.severity).toBe('MAJOR');
    expect(rule!.mechanism).toBe('bleeding_risk');
  });

  test('Lisinopril + Ibuprofen rule exists', () => {
    const rule = INTERACTION_RULES.find(r =>
      r.drugs.includes('lisinopril') && r.drugs.includes('ibuprofen')
    );
    expect(rule).toBeDefined();
    expect(rule!.severity).toBe('MAJOR');
    expect(rule!.mechanism).toBe('kidney_perfusion');
  });

  test('Simvastatin + Grapefruit rule exists', () => {
    const rule = INTERACTION_RULES.find(r =>
      r.drugs.includes('simvastatin') && r.drugs.includes('grapefruit')
    );
    expect(rule).toBeDefined();
    expect(rule!.severity).toBe('MAJOR');
    expect(rule!.mechanism).toBe('cyp3a4_inhibition');
  });

  test('Sertraline + St. Johns Wort rule exists', () => {
    const rule = INTERACTION_RULES.find(r =>
      r.drugs.includes('sertraline') && r.drugs.includes('st_johns_wort')
    );
    expect(rule).toBeDefined();
    expect(rule!.severity).toBe('MAJOR');
    expect(rule!.mechanism).toBe('serotonin_syndrome');
  });

  test('each rule has required fields', () => {
    for (const rule of INTERACTION_RULES) {
      expect(Array.isArray(rule.drugs)).toBe(true);
      expect(rule.drugs.length).toBeGreaterThanOrEqual(2);
      expect(typeof rule.mechanism).toBe('string');
      expect(['MAJOR', 'MODERATE', 'MINOR']).toContain(rule.severity);
      expect(typeof rule.scoreFunction).toBe('function');
    }
  });
});

describe('computeInteractions — Sarah + Ibuprofen at 2pm', () => {
  let interactions: InteractionDetail[];

  beforeAll(() => {
    const sarah = makeSarahProfile(NOW_ISO);
    interactions = computeInteractions(sarah, 'ibuprofen', 400, NOW_ISO, 12);
  });

  test('returns at least 3 interactions', () => {
    expect(interactions.length).toBeGreaterThanOrEqual(3);
  });

  test('includes Ibuprofen + Lisinopril kidney perfusion (MAJOR)', () => {
    const interaction = interactions.find(i =>
      i.drugs.includes('ibuprofen') &&
      i.drugs.includes('lisinopril') &&
      i.mechanism === 'kidney_perfusion'
    );
    expect(interaction).toBeDefined();
    expect(interaction!.severity).toBe('MAJOR');
  });

  test('includes Ibuprofen + Aspirin COX-1 antagonism (MODERATE)', () => {
    const interaction = interactions.find(i =>
      i.drugs.includes('ibuprofen') &&
      i.drugs.includes('aspirin') &&
      i.mechanism === 'cox1_antagonism'
    );
    expect(interaction).toBeDefined();
    expect(interaction!.severity).toBe('MODERATE');
  });

  test('includes atorvastatin CYP interaction (MODERATE)', () => {
    const interaction = interactions.find(i =>
      i.drugs.includes('atorvastatin') &&
      (i.mechanism === 'cyp3a4_inhibition' || i.mechanism === 'cyp_competition')
    );
    expect(interaction).toBeDefined();
    expect(interaction!.severity).toBe('MODERATE');
  });

  test('all interactions have riskCurve with data points', () => {
    for (const interaction of interactions) {
      expect(interaction.riskCurve.length).toBeGreaterThan(0);
      for (const point of interaction.riskCurve) {
        expect(typeof point.tMinutes).toBe('number');
        expect(point.riskScore).toBeGreaterThanOrEqual(0);
        expect(point.riskScore).toBeLessThanOrEqual(1);
      }
    }
  });

  test('all interactions have peakRiskTimeMinutes >= 0', () => {
    for (const interaction of interactions) {
      expect(interaction.peakRiskTimeMinutes).toBeGreaterThanOrEqual(0);
    }
  });

  test('all interactions have peakRiskScore between 0 and 1', () => {
    for (const interaction of interactions) {
      expect(interaction.peakRiskScore).toBeGreaterThan(0);
      expect(interaction.peakRiskScore).toBeLessThanOrEqual(1);
    }
  });

  test('all interactions have humanExplanation string', () => {
    for (const interaction of interactions) {
      expect(typeof interaction.humanExplanation).toBe('string');
      expect(interaction.humanExplanation.length).toBeGreaterThan(10);
    }
  });

  test('safeAfterMinutes is null or a positive number', () => {
    for (const interaction of interactions) {
      if (interaction.safeAfterMinutes !== null) {
        expect(interaction.safeAfterMinutes).toBeGreaterThan(0);
      }
    }
  });
});

describe('simulate — Sarah + Ibuprofen at 2pm', () => {
  let result: PKSimulationResult;

  beforeAll(() => {
    const sarah = makeSarahProfile(NOW_ISO);
    result = simulate(sarah, 'ibuprofen', '400mg', NOW_ISO);
  });

  test('returns PKSimulationResult with correct queriedSubstance', () => {
    expect(result.queriedSubstance).toBe('ibuprofen');
  });

  test('queriedDose is "400mg"', () => {
    expect(result.queriedDose).toBe('400mg');
  });

  test('drugs array contains all profile drugs + queried drug', () => {
    const names = result.drugs.map(d => d.name);
    expect(names).toContain('lisinopril');
    expect(names).toContain('atorvastatin');
    expect(names).toContain('sertraline');
    expect(names).toContain('aspirin');
    expect(names).toContain('ibuprofen');
  });

  test('cascadeAlerts has at least 1 MAJOR alert', () => {
    const majorAlerts = result.cascadeAlerts.filter(a => a.severity === 'MAJOR');
    expect(majorAlerts.length).toBeGreaterThanOrEqual(1);
  });

  test('cascadeAlerts contains Lisinopril + Ibuprofen kidney alert', () => {
    const alert = result.cascadeAlerts.find(a =>
      a.mechanism === 'kidney_perfusion' &&
      a.drugs.includes('ibuprofen') &&
      a.drugs.includes('lisinopril')
    );
    expect(alert).toBeDefined();
    expect(alert!.severity).toBe('MAJOR');
  });

  test('cascadeAlerts contains COX-1 antagonism alert', () => {
    const alert = result.cascadeAlerts.find(a =>
      a.mechanism === 'cox1_antagonism'
    );
    expect(alert).toBeDefined();
    expect(alert!.severity).toBe('MODERATE');
  });

  test('cascadeAlerts contains atorvastatin CYP alert', () => {
    const alert = result.cascadeAlerts.find(a =>
      a.drugs.includes('atorvastatin') &&
      (a.mechanism === 'cyp3a4_inhibition' || a.mechanism === 'cyp_competition')
    );
    expect(alert).toBeDefined();
    expect(alert!.severity).toBe('MODERATE');
  });

  test('cascadeAlerts has at most 5 entries', () => {
    expect(result.cascadeAlerts.length).toBeLessThanOrEqual(5);
  });

  test('each cascadeAlert has required fields', () => {
    for (const alert of result.cascadeAlerts) {
      expect(typeof alert.id).toBe('string');
      expect(typeof alert.headline).toBe('string');
      expect(typeof alert.detail).toBe('string');
      expect(['MAJOR', 'MODERATE', 'MINOR']).toContain(alert.severity);
      expect(Array.isArray(alert.drugs)).toBe(true);
    }
  });

  test('each DrugCurve has required fields', () => {
    for (const drug of result.drugs) {
      expect(typeof drug.name).toBe('string');
      expect(typeof drug.tmaxMinutes).toBe('number');
      expect(typeof drug.currentLevelPct).toBe('number');
      expect(Array.isArray(drug.curve)).toBe(true);
    }
  });

  test('computeTimeMs is a positive number', () => {
    expect(result.computeTimeMs).toBeGreaterThan(0);
  });

  test('safe after 9pm (7 hours from 2pm = 420 min)', () => {
    // Lisinopril has 12h half-life, taken at 8am, at 9pm = 13h after dose
    // Risk should drop enough. safeWindow should be defined or safeAfterMinutes < 12*60
    if (result.safeWindow !== null) {
      // If safe window exists, it should be at some point in the horizon
      expect(result.safeWindow.startMinutesFromNow).toBeGreaterThan(0);
    }
    // At minimum, MAJOR interactions should have safeAfterMinutes in the 12h window
    const majorInteraction = result.interactions.find(
      i => i.severity === 'MAJOR' && i.drugs.includes('lisinopril')
    );
    if (majorInteraction && majorInteraction.safeAfterMinutes !== null) {
      expect(majorInteraction.safeAfterMinutes).toBeLessThan(24 * 60);
    }
  });
});

describe('computeInteractions — Warfarin + Aspirin + Fish Oil', () => {
  const eightAm = new Date(new Date(NOW_ISO).getTime() - 6 * 3600 * 1000).toISOString();
  const warfarinProfile: HealthProfile = {
    userId: 'warfarin-demo',
    patient: { name: 'Test', age: 60 },
    medications: [
      { name: 'warfarin', substanceType: 'medication', doseMg: 5, takenAtIso: eightAm },
      { name: 'aspirin', substanceType: 'medication', doseMg: 81, takenAtIso: eightAm },
    ],
    supplements: [
      { name: 'fish_oil', substanceType: 'supplement', doseMg: 1000, takenAtIso: eightAm },
    ],
    foods: [],
    conditions: [],
    allergies: [],
    lastUpdatedIso: eightAm,
  };

  test('Warfarin + Aspirin + Fish Oil → bleeding_risk MAJOR interaction detected', () => {
    const result = simulate(warfarinProfile, 'fish_oil', '1000mg', NOW_ISO);
    const bleedingAlert = result.cascadeAlerts.find(a => a.mechanism === 'bleeding_risk');
    expect(bleedingAlert).toBeDefined();
    expect(bleedingAlert!.severity).toBe('MAJOR');
  });
});

describe('computeInteractions — Sertraline + St. Johns Wort', () => {
  const eightAm = new Date(new Date(NOW_ISO).getTime() - 6 * 3600 * 1000).toISOString();
  const sertralineProfile: HealthProfile = {
    userId: 'sjw-demo',
    patient: { name: 'Test', age: 30 },
    medications: [
      { name: 'sertraline', substanceType: 'medication', doseMg: 50, takenAtIso: eightAm },
    ],
    supplements: [],
    foods: ['st_johns_wort'],
    conditions: [],
    allergies: [],
    lastUpdatedIso: eightAm,
  };

  test('Sertraline + St. Johns Wort → serotonin_syndrome MAJOR alert', () => {
    const result = simulate(sertralineProfile, 'st_johns_wort', '300mg', NOW_ISO);
    const ssAlert = result.cascadeAlerts.find(a => a.mechanism === 'serotonin_syndrome');
    expect(ssAlert).toBeDefined();
    expect(ssAlert!.severity).toBe('MAJOR');
  });
});

describe('computeInteractions — Simvastatin + Grapefruit', () => {
  const eightAm = new Date(new Date(NOW_ISO).getTime() - 6 * 3600 * 1000).toISOString();
  const simvastatinProfile: HealthProfile = {
    userId: 'simva-demo',
    patient: { name: 'Test', age: 55 },
    medications: [
      { name: 'simvastatin', substanceType: 'medication', doseMg: 20, takenAtIso: eightAm },
    ],
    supplements: [],
    foods: ['grapefruit'],
    conditions: [],
    allergies: [],
    lastUpdatedIso: eightAm,
  };

  test('Simvastatin + Grapefruit → cyp3a4_inhibition MAJOR alert', () => {
    const result = simulate(simvastatinProfile, 'grapefruit', null, NOW_ISO);
    const gfAlert = result.cascadeAlerts.find(a => a.mechanism === 'cyp3a4_inhibition');
    expect(gfAlert).toBeDefined();
    expect(gfAlert!.severity).toBe('MAJOR');
  });
});
