import { FoodDrugInteraction } from '../../types';
import {
  LOCKED_DRUG_INTERACTIONS,
  LOCKED_KILLER_INTERACTIONS,
} from './curatedInteractions';

export const ENTITY_ALIASES: Record<string, string> = {
  'advil': 'ibuprofen',
  'aleve': 'naproxen',
  'coumadin': 'warfarin',
  'fish oil supplement': 'fish oil',
  'glucophage': 'metformin',
  'lipitor': 'atorvastatin',
  'motrin': 'ibuprofen',
  'norvasc': 'amlodipine',
  'omega 3': 'fish oil',
  'omega-3': 'fish oil',
  'potassium chloride': 'potassium supplements',
  'potassium supplement': 'potassium supplements',
  'potassium tablets': 'potassium supplements',
  'prilosec': 'omeprazole',
  'prozac': 'fluoxetine',
  'st johns wort': "st. john's wort",
  'st john s wort': "st. john's wort",
  "st john's wort": "st. john's wort",
  'st john wort': "st. john's wort",
  'st. johns wort': "st. john's wort",
  'synthroid': 'levothyroxine',
  'tylenol': 'acetaminophen',
  'vitamin k foods': 'leafy greens',
  'zocor': 'simvastatin',
  'zoloft': 'sertraline',
};

export const KILLER_INTERACTIONS = LOCKED_KILLER_INTERACTIONS;

export const DRUG_INTERACTIONS = LOCKED_DRUG_INTERACTIONS;

// Food-drug interactions - hardcoded as per spec
export const FOOD_INTERACTIONS: FoodDrugInteraction[] = [
  {
    food: 'grapefruit',
    drug: 'simvastatin',
    severity: 'MAJOR',
    description: 'Grapefruit can increase simvastatin blood levels by up to 9.3 times, dramatically increasing the risk of severe muscle damage (rhabdomyolysis).',
    recommendation: 'Avoid grapefruit and grapefruit juice entirely while taking simvastatin.'
  },
  {
    food: 'grapefruit',
    drug: 'atorvastatin',
    severity: 'MODERATE',
    description: 'Grapefruit increases atorvastatin levels, though less dramatically than with simvastatin.',
    recommendation: 'Limit grapefruit consumption. Small amounts may be okay, but discuss with your doctor.'
  },
  {
    food: 'grapefruit',
    drug: 'amlodipine',
    severity: 'MODERATE',
    description: 'Grapefruit can increase amlodipine levels, potentially causing low blood pressure and dizziness.',
    recommendation: 'Avoid large amounts of grapefruit. Monitor for dizziness or lightheadedness.'
  },
  {
    food: 'leafy greens',
    drug: 'warfarin',
    severity: 'MODERATE',
    description: 'Leafy greens are high in vitamin K, which directly counteracts warfarin and reduces its effectiveness.',
    recommendation: 'Keep vitamin K intake consistent day to day. Do not suddenly increase or decrease leafy green consumption.'
  },
  {
    food: 'alcohol',
    drug: 'metformin',
    severity: 'MODERATE',
    description: 'Alcohol increases the risk of lactic acidosis with metformin and can cause unpredictable blood sugar swings.',
    recommendation: 'Limit alcohol consumption. Avoid binge drinking. Never drink on an empty stomach.'
  },
  {
    food: 'alcohol',
    drug: 'acetaminophen',
    severity: 'MAJOR',
    description: 'Regular alcohol use with acetaminophen significantly increases the risk of liver damage.',
    recommendation: 'Avoid acetaminophen if you drink more than 3 alcoholic beverages per day.'
  },
  {
    food: 'dairy',
    drug: 'ciprofloxacin',
    severity: 'MODERATE',
    description: 'Calcium in dairy products reduces absorption of ciprofloxacin, making the antibiotic less effective.',
    recommendation: 'Take ciprofloxacin at least 2 hours before or 6 hours after dairy products.'
  },
  {
    food: 'dairy',
    drug: 'tetracycline',
    severity: 'MAJOR',
    description: 'Calcium in dairy dramatically reduces tetracycline absorption.',
    recommendation: 'Take tetracycline at least 2 hours before or after dairy products.'
  },
  {
    food: 'caffeine',
    drug: 'ciprofloxacin',
    severity: 'MODERATE',
    description: 'Ciprofloxacin reduces caffeine metabolism, potentially causing jitteriness, insomnia, and rapid heartbeat.',
    recommendation: 'Reduce caffeine intake while taking ciprofloxacin.'
  },
  {
    food: 'banana',
    drug: 'lisinopril',
    severity: 'MINOR',
    description: 'Bananas are high in potassium. ACE inhibitors can raise potassium levels, and excessive banana consumption could contribute to hyperkalemia.',
    recommendation: 'Moderate banana intake is fine. Avoid excessive consumption of high-potassium foods.'
  },
  {
    food: 'tyramine foods',
    drug: 'phenelzine',
    severity: 'MAJOR',
    description: 'Aged cheeses, cured meats, and fermented foods contain tyramine, which can cause dangerous blood pressure spikes with MAOIs.',
    recommendation: 'Strictly avoid aged cheeses, cured meats, sauerkraut, soy sauce, and draft beer.'
  },
  // Additional food-drug interactions
  {
    food: 'grapefruit',
    drug: 'cyclosporine',
    severity: 'MAJOR',
    description: 'Grapefruit dramatically increases cyclosporine levels, risking toxicity and kidney damage.',
    recommendation: 'Completely avoid grapefruit and grapefruit juice.'
  },
  {
    food: 'grapefruit',
    drug: 'felodipine',
    severity: 'MAJOR',
    description: 'Grapefruit can increase felodipine levels by up to 3x, causing dangerous drops in blood pressure.',
    recommendation: 'Avoid grapefruit entirely while taking felodipine.'
  },
  {
    food: 'grapefruit',
    drug: 'buspirone',
    severity: 'MODERATE',
    description: 'Grapefruit increases buspirone levels, potentially increasing sedation and side effects.',
    recommendation: 'Avoid grapefruit or limit to small amounts.'
  },
  {
    food: 'alcohol',
    drug: 'benzodiazepines',
    severity: 'MAJOR',
    description: 'Alcohol with benzodiazepines causes severe CNS depression, respiratory depression, and can be fatal.',
    recommendation: 'Avoid alcohol completely while taking benzodiazepines.'
  },
  {
    food: 'alcohol',
    drug: 'opioids',
    severity: 'MAJOR',
    description: 'Combining alcohol with opioids dramatically increases risk of fatal respiratory depression.',
    recommendation: 'Never combine alcohol with opioid medications.'
  },
  {
    food: 'alcohol',
    drug: 'warfarin',
    severity: 'MAJOR',
    description: 'Acute alcohol use increases warfarin effect and bleeding risk. Chronic use decreases effectiveness.',
    recommendation: 'Avoid alcohol or keep consumption very consistent and minimal.'
  },
  {
    food: 'cranberry juice',
    drug: 'warfarin',
    severity: 'MODERATE',
    description: 'Cranberry juice may increase warfarin effect and bleeding risk.',
    recommendation: 'Limit cranberry juice consumption and monitor for bleeding signs.'
  },
  {
    food: 'high-fiber foods',
    drug: 'digoxin',
    severity: 'MODERATE',
    description: 'High-fiber foods can reduce digoxin absorption.',
    recommendation: 'Take digoxin at least 2 hours apart from high-fiber meals.'
  },
  {
    food: 'high-fiber foods',
    drug: 'levothyroxine',
    severity: 'MODERATE',
    description: 'Fiber reduces levothyroxine absorption, potentially causing thyroid levels to be suboptimal.',
    recommendation: 'Take levothyroxine on empty stomach, 30-60 minutes before eating fiber.'
  },
  {
    food: 'soy products',
    drug: 'levothyroxine',
    severity: 'MODERATE',
    description: 'Soy can reduce levothyroxine absorption and effectiveness.',
    recommendation: 'Separate levothyroxine from soy products by at least 4 hours.'
  },
  {
    food: 'dairy',
    drug: 'levothyroxine',
    severity: 'MODERATE',
    description: 'Calcium in dairy reduces levothyroxine absorption.',
    recommendation: 'Take levothyroxine at least 4 hours apart from dairy products.'
  },
  {
    food: 'licorice',
    drug: 'digoxin',
    severity: 'MAJOR',
    description: 'Licorice causes potassium loss, increasing risk of dangerous digoxin toxicity.',
    recommendation: 'Avoid real licorice (glycyrrhizin-containing) products.'
  },
  {
    food: 'licorice',
    drug: 'diuretics',
    severity: 'MODERATE',
    description: 'Both licorice and diuretics deplete potassium, risking dangerous hypokalemia.',
    recommendation: 'Avoid real licorice products while on diuretics.'
  },
  {
    food: 'salt substitutes',
    drug: 'lisinopril',
    severity: 'MODERATE',
    description: 'Salt substitutes contain potassium. With ACE inhibitors, this can cause dangerous hyperkalemia.',
    recommendation: 'Avoid potassium-based salt substitutes or use very sparingly.'
  },
  {
    food: 'salt substitutes',
    drug: 'spironolactone',
    severity: 'MAJOR',
    description: 'Spironolactone retains potassium. Adding potassium from salt substitutes risks severe hyperkalemia.',
    recommendation: 'Do not use potassium-based salt substitutes.'
  },
  {
    food: 'green tea',
    drug: 'warfarin',
    severity: 'MODERATE',
    description: 'Green tea contains vitamin K which can reduce warfarin effectiveness.',
    recommendation: 'Keep green tea consumption consistent. Do not suddenly increase intake.'
  },
  {
    food: 'St. Johns Wort',
    drug: 'sertraline',
    severity: 'MAJOR',
    description: 'Combining with SSRIs can cause serotonin syndrome - a potentially life-threatening condition.',
    recommendation: 'Do not take St. Johns Wort with any SSRI antidepressant.'
  },
  {
    food: 'St. Johns Wort',
    drug: 'cyclosporine',
    severity: 'MAJOR',
    description: 'St. Johns Wort dramatically reduces cyclosporine levels, risking organ rejection.',
    recommendation: 'Never combine with immunosuppressants.'
  },
  {
    food: 'St. Johns Wort',
    drug: 'oral contraceptives',
    severity: 'MAJOR',
    description: 'St. Johns Wort reduces effectiveness of birth control pills, risking pregnancy.',
    recommendation: 'Use additional contraception or avoid St. Johns Wort.'
  }
];

// ---------------------------------------------------------------------------
// Sarah demo profile — canonical demo seed (imported from sarah_profile.ts).
// Re-exported here as DEMO_USER_PROFILE so existing consumers in
// src/lib/database/index.ts keep working without modification.
// ---------------------------------------------------------------------------
export { SARAH_PROFILE as SARAH_DEMO_PROFILE } from './sarah_profile';

// Legacy DEMO_USER_PROFILE shape — kept for backward compat with index.ts
// seedDemoData() which calls saveHealthProfile(DEMO_USER_PROFILE).
// New code should use SARAH_PROFILE from sarah_profile.ts directly.
export const DEMO_USER_PROFILE = {
  userId: 'demo-user-001',
  name: 'Demo User',
  medications: [
    { name: 'lisinopril', dose: '10mg', frequency: 'once daily', prescriber: 'Dr. Smith', startDate: '2026-03-01' },
    { name: 'metformin', dose: '500mg', frequency: 'twice daily', prescriber: 'Dr. Johnson', startDate: '2025-06-15' },
    { name: 'atorvastatin', dose: '20mg', frequency: 'once daily at bedtime', prescriber: 'Dr. Smith', startDate: '2025-08-20' }
  ],
  supplements: [
    { name: 'vitamin D', dose: '2000 IU' },
    { name: 'fish oil', dose: '1000mg' }
  ],
  foods: [
    { name: 'coffee', frequency: 'daily' as const }
  ],
  conditions: ['hypertension', 'type 2 diabetes', 'high cholesterol'],
  allergies: ['penicillin'],
  lastUpdated: '2026-04-10T14:30:00Z',
  conversationHistory: [
    { date: '2026-03-28', summary: 'Initial setup, added current medications' },
    { date: '2026-04-03', summary: 'Added fish oil supplement' },
    { date: '2026-04-10', summary: 'Routine check-in, no changes' }
  ],
  voiceBaseline: {
    avgSpeakingRate: 145,
    avgPitch: 165,
    avgEnergy: 0.42
  }
};
