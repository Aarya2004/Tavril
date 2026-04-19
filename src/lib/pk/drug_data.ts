/**
 * Pharmacokinetic parameters for demo drugs.
 *
 * This file contains two parallel datasets:
 *
 * 1. DRUG_PK_DATA — full PK model with CYP enzyme data, used by the PK
 *    engine (risk.ts, cyp_competition.ts, dispatcher.ts).
 *    cypInhibition: inhibitor constant Ki (lower = tighter inhibitor, more
 *    potent effect). These are relative Ki values normalized for this model.
 *
 * 2. DRUG_PK_DATABASE — simplified entries (no CYP fields), used by the
 *    vision pipeline (VisionDemo.tsx). Mirrors the Python DRUG_PK_DATA dict
 *    in src/pk_engine/drug_data.py. Keep both in sync when adding new drugs.
 */
import type { DrugPKParams, CYPEnzyme } from '../../types/pk';

// ============================================================================
// SUBSTANCE NAME NORMALIZATION
// ============================================================================

export const SUBSTANCE_ALIASES: Record<string, string> = {
  "st john's wort": 'st_johns_wort',
  "st johns wort": 'st_johns_wort',
  "st. john's wort": 'st_johns_wort',
  "saint john's wort": 'st_johns_wort',
  'fish oil': 'fish_oil',
  'fishoil': 'fish_oil',
  'omega-3': 'fish_oil',
  'omega 3': 'fish_oil',
  'vitamin d': 'vitamin_d',
  'vitamin d3': 'vitamin_d',
  'vit d': 'vitamin_d',
  'tylenol': 'acetaminophen',
  'paracetamol': 'acetaminophen',
  'panadol': 'acetaminophen',
  'advil': 'ibuprofen',
  'motrin': 'ibuprofen',
  'aleve': 'naproxen',
  'lipitor': 'atorvastatin',
  'zocor': 'simvastatin',
  'zoloft': 'sertraline',
  'coumadin': 'warfarin',
  'prinivil': 'lisinopril',
  'zestril': 'lisinopril',
};

/**
 * Normalizes a substance name to its canonical form for DRUG_PK_DATA lookup.
 * Handles brand names, common misspellings, and spacing variations.
 */
export function normalizeSubstanceName(input: string): string {
  const lower = input.toLowerCase().trim();
  if (SUBSTANCE_ALIASES[lower]) {
    return SUBSTANCE_ALIASES[lower];
  }
  return lower.replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '');
}

// ============================================================================
// FULL PK DATA (with CYP enzymes) — used by PK engine
// ============================================================================

export const DRUG_PK_DATA: Record<string, DrugPKParams> = {
  ibuprofen: {
    name: 'ibuprofen',
    halfLifeHours: 2.0,
    tmaxHours: 1.5,
    cypEnzymes: ['CYP2C9'],
    proteinBinding: 0.99,
    typicalDoseMg: 400,
    mechanism: 'COX-1/COX-2 inhibitor',
    category: 'NSAID',
  },

  lisinopril: {
    name: 'lisinopril',
    halfLifeHours: 12.0,
    tmaxHours: 7.0,
    cypEnzymes: [], // renally cleared, no CYP involvement
    proteinBinding: 0.0,
    typicalDoseMg: 10,
    mechanism: 'ACE inhibitor',
    category: 'antihypertensive',
  },

  atorvastatin: {
    name: 'atorvastatin',
    halfLifeHours: 14.0,
    tmaxHours: 1.5,
    cypEnzymes: ['CYP3A4'],
    proteinBinding: 0.98,
    typicalDoseMg: 20,
    mechanism: 'HMG-CoA reductase inhibitor',
    category: 'statin',
  },

  sertraline: {
    name: 'sertraline',
    halfLifeHours: 26.0,
    tmaxHours: 6.0,
    cypEnzymes: ['CYP2B6', 'CYP2C9', 'CYP2C19', 'CYP2D6', 'CYP3A4'],
    proteinBinding: 0.98,
    typicalDoseMg: 50,
    mechanism: 'SSRI',
    category: 'antidepressant',
  },

  aspirin: {
    name: 'aspirin',
    halfLifeHours: 0.25, // 15-20 min serum half-life; irreversible platelet effect lasts longer
    tmaxHours: 0.5,
    cypEnzymes: ['CYP2C9'],
    proteinBinding: 0.80,
    typicalDoseMg: 81,
    mechanism: 'COX inhibitor (irreversible)',
    category: 'antiplatelet',
  },

  acetaminophen: {
    name: 'acetaminophen',
    halfLifeHours: 2.5,
    tmaxHours: 1.0,
    cypEnzymes: ['CYP2E1', 'CYP1A2'],
    proteinBinding: 0.25,
    typicalDoseMg: 500,
    mechanism: 'COX inhibitor (central)',
    category: 'analgesic',
  },

  warfarin: {
    name: 'warfarin',
    halfLifeHours: 40.0,
    tmaxHours: 4.0,
    cypEnzymes: ['CYP2C9', 'CYP3A4', 'CYP1A2'],
    proteinBinding: 0.99,
    typicalDoseMg: 5,
    mechanism: 'Vitamin K antagonist',
    category: 'anticoagulant',
  },

  simvastatin: {
    name: 'simvastatin',
    halfLifeHours: 3.0,
    tmaxHours: 1.5,
    cypEnzymes: ['CYP3A4'],
    proteinBinding: 0.95,
    typicalDoseMg: 20,
    mechanism: 'HMG-CoA reductase inhibitor',
    category: 'statin',
  },

  metformin: {
    name: 'metformin',
    halfLifeHours: 5.0,
    tmaxHours: 2.5,
    cypEnzymes: [], // renally excreted, no significant CYP metabolism
    proteinBinding: 0.0,
    typicalDoseMg: 500,
    mechanism: 'AMPK activator / hepatic glucose production inhibitor',
    category: 'antidiabetic',
  },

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

  omeprazole: {
    name: 'omeprazole',
    halfLifeHours: 1.5,
    tmaxHours: 1.0,
    cypEnzymes: ['CYP2C19', 'CYP3A4'],
    proteinBinding: 0.97,
    typicalDoseMg: 20,
    mechanism: 'Proton pump inhibitor',
    category: 'antacid',
  },

  levothyroxine: {
    name: 'levothyroxine',
    halfLifeHours: 168.0,
    tmaxHours: 3.0,
    cypEnzymes: [], // metabolized peripherally, minimal CYP involvement
    proteinBinding: 0.99,
    typicalDoseMg: 0.1,
    mechanism: 'Thyroid hormone replacement',
    category: 'thyroid',
  },

  fish_oil: {
    name: 'fish_oil',
    halfLifeHours: 48.0,
    tmaxHours: 6.0,
    cypEnzymes: [], // no significant CYP metabolism
    proteinBinding: 0.99,
    typicalDoseMg: 1000,
    mechanism: 'Omega-3 fatty acids (antiplatelet effect)',
    category: 'supplement',
  },

  st_johns_wort: {
    name: 'st_johns_wort',
    halfLifeHours: 24.0,
    tmaxHours: 5.0,
    cypEnzymes: ['CYP3A4', 'CYP2C9'],
    proteinBinding: 0.50,
    typicalDoseMg: 300,
    mechanism: 'CYP inducer + serotonin reuptake inhibition',
    category: 'supplement',
    // Induction: increases CYP3A4/2C9 activity, lowering other drug levels.
    // Encoded as a negative Ki-equivalent handled in cyp_competition.
    cypInhibition: {
      CYP3A4: -0.8, // negative = inducer; magnitude indicates strength
      CYP2C9: -0.5,
    },
  },

  // Grapefruit is a food, included for completeness in the PK engine.
  // It is a potent CYP3A4 irreversible inhibitor (furanocoumarins).
  grapefruit: {
    name: 'grapefruit',
    halfLifeHours: 12.0, // duration of CYP3A4 inhibition
    tmaxHours: 1.0,
    cypEnzymes: ['CYP3A4'],
    proteinBinding: 0.0,
    typicalDoseMg: 200, // ~1 glass of juice
    mechanism: 'CYP3A4 inhibitor (furanocoumarins)',
    category: 'food',
    cypInhibition: {
      CYP3A4: 5.0, // Strong inhibitor — normalized Ki where high = more potent
    },
  },
};

// ============================================================================
// FOOD MODIFIERS
// ============================================================================

export interface FoodModifier {
  inhibits?: CYPEnzyme[];
  induces?: CYPEnzyme[];
  competes?: CYPEnzyme[];
  durationHours: number;
  /** Fold-increase in AUC for drugs metabolised by the inhibited enzyme (grapefruit ~ 9x for simvastatin). */
  foldIncreaseAUC?: number;
}

export const FOOD_MODIFIERS: Record<string, FoodModifier> = {
  grapefruit: {
    inhibits: ['CYP3A4'],
    durationHours: 48,
    foldIncreaseAUC: 9, // Up to 9× for simvastatin per HACKATHON_DOCS
  },
  st_johns_wort: {
    induces: ['CYP3A4'],
    durationHours: 72,
    foldIncreaseAUC: 0.5, // Reduces AUC by ~50% for CYP3A4 substrates
  },
  alcohol: {
    competes: ['CYP2E1'],
    durationHours: 8,
  },
};

// ============================================================================
// SIMPLIFIED PK DATABASE (no CYP fields) — used by vision pipeline
// ============================================================================

export interface DrugPKEntry {
  /** Generic name (lowercase, used as key). */
  name: string;
  halfLifeHours: number;
  tmaxHours: number;
  typicalDoseMg: number;
  proteinBinding: number;
  mechanism: string;
  category: string;
}

/**
 * Canonical drug PK parameters for the vision pipeline. Keys are lowercase
 * generic names. Aliases (brand names, common misspellings) are resolved by
 * the pillExtractor before lookup, or via lookupDrug() below.
 */
export const DRUG_PK_DATABASE: Readonly<Record<string, DrugPKEntry>> =
  Object.freeze({
    ibuprofen: {
      name: 'ibuprofen',
      halfLifeHours: 2.0,
      tmaxHours: 1.5,
      typicalDoseMg: 400,
      proteinBinding: 0.99,
      mechanism: 'COX-1/COX-2 inhibitor',
      category: 'NSAID',
    },
    lisinopril: {
      name: 'lisinopril',
      halfLifeHours: 12.0,
      tmaxHours: 7.0,
      typicalDoseMg: 10,
      proteinBinding: 0.0,
      mechanism: 'ACE inhibitor',
      category: 'antihypertensive',
    },
    atorvastatin: {
      name: 'atorvastatin',
      halfLifeHours: 14.0,
      tmaxHours: 1.5,
      typicalDoseMg: 20,
      proteinBinding: 0.98,
      mechanism: 'HMG-CoA reductase inhibitor',
      category: 'statin',
    },
    sertraline: {
      name: 'sertraline',
      halfLifeHours: 26.0,
      tmaxHours: 6.0,
      typicalDoseMg: 50,
      proteinBinding: 0.98,
      mechanism: 'SSRI',
      category: 'antidepressant',
    },
    aspirin: {
      name: 'aspirin',
      halfLifeHours: 0.25,
      tmaxHours: 0.5,
      typicalDoseMg: 81,
      proteinBinding: 0.8,
      mechanism: 'COX inhibitor (irreversible)',
      category: 'antiplatelet',
    },
    warfarin: {
      name: 'warfarin',
      halfLifeHours: 40.0,
      tmaxHours: 4.0,
      typicalDoseMg: 5,
      proteinBinding: 0.99,
      mechanism: 'Vitamin K antagonist',
      category: 'anticoagulant',
    },
    acetaminophen: {
      name: 'acetaminophen',
      halfLifeHours: 2.5,
      tmaxHours: 1.0,
      typicalDoseMg: 500,
      proteinBinding: 0.25,
      mechanism: 'COX inhibitor (central)',
      category: 'analgesic',
    },
    simvastatin: {
      name: 'simvastatin',
      halfLifeHours: 3.0,
      tmaxHours: 1.5,
      typicalDoseMg: 20,
      proteinBinding: 0.95,
      mechanism: 'HMG-CoA reductase inhibitor',
      category: 'statin',
    },
    metformin: {
      name: 'metformin',
      halfLifeHours: 5.0,
      tmaxHours: 2.5,
      typicalDoseMg: 500,
      proteinBinding: 0.0,
      mechanism: 'AMPK activator / hepatic glucose production inhibitor',
      category: 'antidiabetic',
    },
    amlodipine: {
      name: 'amlodipine',
      halfLifeHours: 35.0,
      tmaxHours: 6.0,
      typicalDoseMg: 5,
      proteinBinding: 0.93,
      mechanism: 'Calcium channel blocker',
      category: 'antihypertensive',
    },
    omeprazole: {
      name: 'omeprazole',
      halfLifeHours: 1.5,
      tmaxHours: 1.0,
      typicalDoseMg: 20,
      proteinBinding: 0.97,
      mechanism: 'Proton pump inhibitor',
      category: 'antacid',
    },
    levothyroxine: {
      name: 'levothyroxine',
      halfLifeHours: 168.0,
      tmaxHours: 3.0,
      typicalDoseMg: 0.1,
      proteinBinding: 0.99,
      mechanism: 'Thyroid hormone replacement',
      category: 'thyroid',
    },
    fish_oil: {
      name: 'fish_oil',
      halfLifeHours: 48.0,
      tmaxHours: 6.0,
      typicalDoseMg: 1000,
      proteinBinding: 0.99,
      mechanism: 'Omega-3 fatty acids (antiplatelet effect)',
      category: 'supplement',
    },
    st_johns_wort: {
      name: 'st_johns_wort',
      halfLifeHours: 24.0,
      tmaxHours: 5.0,
      typicalDoseMg: 300,
      proteinBinding: 0.50,
      mechanism: 'CYP inducer + serotonin reuptake inhibition',
      category: 'supplement',
    },
    grapefruit: {
      name: 'grapefruit',
      halfLifeHours: 12.0,
      tmaxHours: 1.0,
      typicalDoseMg: 200,
      proteinBinding: 0.0,
      mechanism: 'CYP3A4 inhibitor (furanocoumarins)',
      category: 'food',
    },
  });

// ============================================================================
// DRUG ALIASES — brand names resolved to canonical lowercase generic names
// ============================================================================

/**
 * Union of HEAD and main aliases. Extend as needed; keep alphabetical.
 */
export const DRUG_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  advil: 'ibuprofen',
  aleve: 'naproxen',
  coumadin: 'warfarin',
  crestor: 'rosuvastatin',
  glucophage: 'metformin',
  lipitor: 'atorvastatin',
  motrin: 'ibuprofen',
  norvasc: 'amlodipine',
  'omega-3': 'fish_oil',
  'omega 3': 'fish_oil',
  paracetamol: 'acetaminophen',
  prilosec: 'omeprazole',
  prinivil: 'lisinopril',
  synthroid: 'levothyroxine',
  tylenol: 'acetaminophen',
  zestril: 'lisinopril',
  zocor: 'simvastatin',
  zoloft: 'sertraline',
});

// ============================================================================
// VISION PIPELINE LOOKUP
// ============================================================================

/**
 * Look up a drug by name or brand alias.
 * Returns undefined when the drug is not in the local database.
 */
export function lookupDrug(rawName: string): DrugPKEntry | undefined {
  const key = rawName.trim().toLowerCase();
  return DRUG_PK_DATABASE[key] ?? DRUG_PK_DATABASE[DRUG_ALIASES[key] ?? ''];
}
