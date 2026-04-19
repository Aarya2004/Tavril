import { DRUG_PK_DATA, FOOD_MODIFIERS } from '../drug_data';

const REQUIRED_DRUGS = [
  'ibuprofen',
  'lisinopril',
  'atorvastatin',
  'sertraline',
  'aspirin',
  'acetaminophen',
  'warfarin',
  'simvastatin',
  'fish_oil',
  'st_johns_wort',
];

const REQUIRED_FIELDS = [
  'name',
  'halfLifeHours',
  'tmaxHours',
  'cypEnzymes',
  'proteinBinding',
  'typicalDoseMg',
  'mechanism',
  'category',
];

describe('DRUG_PK_DATA', () => {
  test('contains all 10 required demo drugs', () => {
    for (const drug of REQUIRED_DRUGS) {
      expect(DRUG_PK_DATA).toHaveProperty(drug);
    }
  });

  test.each(REQUIRED_DRUGS)('%s has all required fields', (drug) => {
    const params = DRUG_PK_DATA[drug];
    for (const field of REQUIRED_FIELDS) {
      expect(params).toHaveProperty(field);
    }
  });

  test.each(REQUIRED_DRUGS)('%s has positive halfLifeHours', (drug) => {
    expect(DRUG_PK_DATA[drug].halfLifeHours).toBeGreaterThan(0);
  });

  test.each(REQUIRED_DRUGS)('%s has positive tmaxHours', (drug) => {
    expect(DRUG_PK_DATA[drug].tmaxHours).toBeGreaterThan(0);
  });

  test.each(REQUIRED_DRUGS)('%s has proteinBinding between 0 and 1', (drug) => {
    const pb = DRUG_PK_DATA[drug].proteinBinding;
    expect(pb).toBeGreaterThanOrEqual(0);
    expect(pb).toBeLessThanOrEqual(1);
  });

  test.each(REQUIRED_DRUGS)('%s has positive typicalDoseMg', (drug) => {
    expect(DRUG_PK_DATA[drug].typicalDoseMg).toBeGreaterThan(0);
  });

  test.each(REQUIRED_DRUGS)('%s has cypEnzymes as array', (drug) => {
    expect(Array.isArray(DRUG_PK_DATA[drug].cypEnzymes)).toBe(true);
  });

  test('atorvastatin uses CYP3A4', () => {
    expect(DRUG_PK_DATA['atorvastatin'].cypEnzymes).toContain('CYP3A4');
  });

  test('ibuprofen uses CYP2C9', () => {
    expect(DRUG_PK_DATA['ibuprofen'].cypEnzymes).toContain('CYP2C9');
  });

  test('lisinopril has no CYP enzymes (renally cleared)', () => {
    expect(DRUG_PK_DATA['lisinopril'].cypEnzymes).toHaveLength(0);
  });

  test('sertraline uses multiple CYP enzymes', () => {
    expect(DRUG_PK_DATA['sertraline'].cypEnzymes.length).toBeGreaterThan(1);
  });

  test('simvastatin uses CYP3A4', () => {
    expect(DRUG_PK_DATA['simvastatin'].cypEnzymes).toContain('CYP3A4');
  });

  test('warfarin uses CYP2C9', () => {
    expect(DRUG_PK_DATA['warfarin'].cypEnzymes).toContain('CYP2C9');
  });

  test('st_johns_wort has cypInhibition or cypInduction data', () => {
    // st_johns_wort is a CYP inducer — should have cypEnzymes populated
    expect(DRUG_PK_DATA['st_johns_wort'].cypEnzymes.length).toBeGreaterThan(0);
  });
});

describe('FOOD_MODIFIERS', () => {
  test('has grapefruit entry', () => {
    expect(FOOD_MODIFIERS).toHaveProperty('grapefruit');
  });

  test('has st_johns_wort entry', () => {
    expect(FOOD_MODIFIERS).toHaveProperty('st_johns_wort');
  });

  test('has alcohol entry', () => {
    expect(FOOD_MODIFIERS).toHaveProperty('alcohol');
  });

  test('grapefruit inhibits CYP3A4', () => {
    expect(FOOD_MODIFIERS.grapefruit.inhibits).toContain('CYP3A4');
  });

  test('grapefruit effect lasts 48 hours', () => {
    expect(FOOD_MODIFIERS.grapefruit.durationHours).toBe(48);
  });

  test('st_johns_wort induces CYP3A4', () => {
    expect(FOOD_MODIFIERS.st_johns_wort.induces).toContain('CYP3A4');
  });

  test('st_johns_wort effect lasts 72 hours', () => {
    expect(FOOD_MODIFIERS.st_johns_wort.durationHours).toBe(72);
  });

  test('alcohol competes with CYP2E1', () => {
    expect(FOOD_MODIFIERS.alcohol.competes).toContain('CYP2E1');
  });

  test('alcohol effect lasts 8 hours', () => {
    expect(FOOD_MODIFIERS.alcohol.durationHours).toBe(8);
  });
});
