/**
 * Time-aware risk assessment and simulation engine.
 *
 * This is the master module wiring together:
 *   - Drug concentration curves (concentration.ts)
 *   - CYP competition factors (cyp_competition.ts)
 *   - Hardcoded interaction rules for the 4 demo scenarios
 *   - Full PKSimulationResult output for the model_interaction tool
 */

import type {
  HealthProfile,
  ProfileEntry,
  InteractionDetail,
  InteractionMechanism,
  InteractionSeverity,
  CascadeAlert,
  PKSimulationResult,
  RiskPoint,
  DrugCurve,
} from '../../types/pk';

import { DRUG_PK_DATA } from './drug_data';
import { drugConcentration, buildDrugCurve } from './concentration';
import { cypCompetitionFactor } from './cyp_competition';

// ============================================================================
// INTERACTION RULE TYPES
// ============================================================================

export interface InteractionRule {
  /** All drug/food names that must be present to trigger this rule. */
  drugs: string[];
  mechanism: InteractionMechanism;
  severity: InteractionSeverity;
  humanExplanation: string;
  /**
   * Scoring function. Receives current effective concentrations for all
   * involved drugs (after CYP multipliers applied), returns 0–1 risk.
   */
  scoreFunction: (levels: Record<string, number>) => number;
}

// ============================================================================
// HARDCODED INTERACTION RULES (4 killer demo interactions)
// ============================================================================

export const INTERACTION_RULES: InteractionRule[] = [
  // 1. Warfarin + Aspirin + Fish Oil — triple bleeding risk
  {
    drugs: ['warfarin', 'aspirin', 'fish_oil'],
    mechanism: 'bleeding_risk',
    severity: 'MAJOR',
    humanExplanation:
      'Warfarin thins your blood, aspirin inhibits platelets, and fish oil has additional antiplatelet effects. ' +
      'This triple combination dramatically increases your risk of serious or life-threatening bleeding.',
    scoreFunction: (levels) => {
      const w = levels['warfarin'] ?? 0;
      const a = levels['aspirin'] ?? 0;
      const f = levels['fish_oil'] ?? 0;
      // Risk is multiplicative — even small levels of each are dangerous together
      return Math.min(1.0, 0.9 * ((w + 0.3) * (a + 0.2) * (f + 0.2)) / 1.5);
    },
  },

  // 2. Lisinopril + Ibuprofen — kidney perfusion risk
  {
    drugs: ['lisinopril', 'ibuprofen'],
    mechanism: 'kidney_perfusion',
    severity: 'MAJOR',
    humanExplanation:
      'Lisinopril (ACE inhibitor) depends on prostaglandins to maintain kidney blood flow. ' +
      'Ibuprofen (NSAID) blocks prostaglandin synthesis, which can critically reduce kidney ' +
      'perfusion and cause acute kidney injury, especially when both are near peak levels.',
    scoreFunction: (levels) => {
      const l = levels['lisinopril'] ?? 0;
      const i = levels['ibuprofen'] ?? 0;
      return Math.min(1.0, 0.85 * l * i * 1.8);
    },
  },

  // 3. Simvastatin + Grapefruit — CYP3A4 inhibition (9x statin levels)
  {
    drugs: ['simvastatin', 'grapefruit'],
    mechanism: 'cyp3a4_inhibition',
    severity: 'MAJOR',
    humanExplanation:
      'Grapefruit contains furanocoumarins that permanently inhibit intestinal CYP3A4 enzymes for up to 48 hours. ' +
      'Simvastatin is a CYP3A4 substrate — grapefruit can raise its blood levels up to 9 times, ' +
      'massively increasing the risk of myopathy and rhabdomyolysis.',
    scoreFunction: (levels) => {
      const s = levels['simvastatin'] ?? 0;
      // Grapefruit effect is modelled by the CYP multiplier on simvastatin
      // Here we use simvastatin's effective level (post-multiplier) as the risk driver
      return Math.min(1.0, 0.9 * s);
    },
  },

  // 4. Sertraline + St. John's Wort — serotonin syndrome
  {
    drugs: ['sertraline', 'st_johns_wort'],
    mechanism: 'serotonin_syndrome',
    severity: 'MAJOR',
    humanExplanation:
      'Sertraline is an SSRI that inhibits serotonin reuptake. St. John\'s Wort has mild serotonin ' +
      'reuptake inhibiting activity as well. The combination can push serotonin levels dangerously ' +
      'high, causing serotonin syndrome — agitation, rapid heart rate, high blood pressure, and seizures.',
    scoreFunction: (levels) => {
      const s = levels['sertraline'] ?? 0;
      const sjw = levels['st_johns_wort'] ?? 0;
      return Math.min(1.0, 0.95 * (s * 0.7 + sjw * 0.3) * (1 + sjw * 0.5));
    },
  },

  // 5. Ibuprofen + Aspirin — COX-1 antagonism (MODERATE)
  // NOTE: aspirin's plasma half-life is 15 min but its platelet effect is irreversible
  // (lasts 7-10 days). We use an effective floor of 0.7 to represent ongoing platelet
  // inhibition when ibuprofen competes with that effect.
  {
    drugs: ['ibuprofen', 'aspirin'],
    mechanism: 'cox1_antagonism',
    severity: 'MODERATE',
    humanExplanation:
      'Ibuprofen competes with aspirin for the COX-1 active site. Even after aspirin\'s plasma level ' +
      'drops (15-min half-life), its platelet inhibition is irreversible and lasts 7-10 days. ' +
      'Ibuprofen can block this ongoing cardioprotective effect and also increases GI bleed risk.',
    scoreFunction: (levels) => {
      const i = levels['ibuprofen'] ?? 0;
      // Aspirin's pharmacodynamic effect (irreversible platelet inhibition) persists
      // long after plasma clearance. Use effective floor of 0.7 representing residual effect.
      const aspirinPlasmLevel = levels['aspirin'] ?? 0;
      const aspirinEffective = Math.max(aspirinPlasmLevel, 0.7);
      return Math.min(1.0, 0.65 * i * aspirinEffective);
    },
  },

  // 6. Atorvastatin + Grapefruit — CYP3A4 inhibition (MODERATE, less than simvastatin)
  {
    drugs: ['atorvastatin', 'grapefruit'],
    mechanism: 'cyp3a4_inhibition',
    severity: 'MODERATE',
    humanExplanation:
      'Grapefruit inhibits CYP3A4, which metabolises atorvastatin. This can elevate atorvastatin ' +
      'blood levels (typically 2–4×), increasing the risk of muscle pain and liver toxicity. ' +
      'The effect is less severe than with simvastatin but still clinically significant.',
    scoreFunction: (levels) => {
      const a = levels['atorvastatin'] ?? 0;
      return Math.min(1.0, 0.7 * a);
    },
  },

  // 7. Warfarin + Aspirin — bleeding risk (MAJOR, subset of triple rule)
  {
    drugs: ['warfarin', 'aspirin'],
    mechanism: 'bleeding_risk',
    severity: 'MAJOR',
    humanExplanation:
      'Warfarin anticoagulation combined with aspirin\'s antiplatelet effect creates a significantly ' +
      'elevated bleeding risk. Even low-dose aspirin (81mg) can cause major GI bleeding in patients on warfarin.',
    scoreFunction: (levels) => {
      const w = levels['warfarin'] ?? 0;
      const a = levels['aspirin'] ?? 0;
      return Math.min(1.0, 0.85 * (w * 0.6 + a * 0.4) * 1.5);
    },
  },
];

// ============================================================================
// RISK THRESHOLD
// ============================================================================

/** Risk score below which an interaction is considered "acceptable". */
const SAFE_THRESHOLD = 0.2;

// ============================================================================
// HELPER: build active levels for a set of drugs at a given time offset
// ============================================================================

function buildActiveLevels(
  allEntries: ProfileEntry[],
  nowIso: string,
  hoursAhead: number
): Record<string, number> {
  const nowMs = new Date(nowIso).getTime();
  const levels: Record<string, number> = {};

  for (const entry of allEntries) {
    const params = DRUG_PK_DATA[entry.name];
    if (!params) continue;

    const takenAtMs = new Date(entry.takenAtIso).getTime();
    const hoursSinceDose = (nowMs - takenAtMs) / 3_600_000 + hoursAhead;
    levels[entry.name] = drugConcentration(entry.doseMg, params.halfLifeHours, params.tmaxHours, hoursSinceDose);
  }

  return levels;
}

// ============================================================================
// computeInteractions
// ============================================================================

/**
 * Walk all interaction rules, compute risk curves over horizonHours, and
 * return InteractionDetail[] sorted by severity then peakRiskScore.
 */
export function computeInteractions(
  profile: HealthProfile,
  newDrug: string,
  newDoseMg: number,
  nowIso: string,
  horizonHours: number = 12
): InteractionDetail[] {
  // Build the complete set of profile entries (medications + supplements)
  const profileEntries: ProfileEntry[] = [
    ...profile.medications,
    ...profile.supplements,
  ];

  // Build the "new drug" entry as if taken right now
  const newDrugEntry: ProfileEntry = {
    name: newDrug,
    substanceType: DRUG_PK_DATA[newDrug]?.category === 'supplement' ? 'supplement' : 'medication',
    doseMg: newDoseMg,
    takenAtIso: nowIso,
  };

  // All active drugs including the queried substance
  const allEntries: ProfileEntry[] = [...profileEntries, newDrugEntry];

  // Active foods from the profile + the queried drug if it's a food
  const activeFoods: string[] = [...profile.foods];
  if (DRUG_PK_DATA[newDrug]?.category === 'food') {
    if (!activeFoods.includes(newDrug)) activeFoods.push(newDrug);
  }
  // Also add supplements that act as food modifiers (st_johns_wort)
  for (const sup of profile.supplements) {
    if (sup.name === 'st_johns_wort' && !activeFoods.includes('st_johns_wort')) {
      activeFoods.push('st_johns_wort');
    }
  }
  if (newDrug === 'st_johns_wort' && !activeFoods.includes('st_johns_wort')) {
    activeFoods.push('st_johns_wort');
  }

  // Gather all drug names present (profile + new drug + active foods that have PK data)
  const allDrugNames = new Set<string>(allEntries.map(e => e.name));
  for (const food of activeFoods) {
    allDrugNames.add(food);
  }

  const stepMinutes = 15;
  const totalSteps = Math.ceil((horizonHours * 60) / stepMinutes) + 1;

  const details: InteractionDetail[] = [];

  for (const rule of INTERACTION_RULES) {
    // Check if all drugs in this rule are present in the active set
    const allPresent = rule.drugs.every(d => allDrugNames.has(d));
    if (!allPresent) continue;

    // Build risk curve over the horizon
    const riskCurve: RiskPoint[] = [];

    for (let step = 0; step < totalSteps; step++) {
      const tMinutes = step * stepMinutes;
      const hoursAhead = tMinutes / 60;

      // Compute raw levels for all entries at this time
      const rawLevels = buildActiveLevels(allEntries, nowIso, hoursAhead);

      // Add food pseudo-levels (foods maintain constant CYP effect until their duration expires)
      for (const food of activeFoods) {
        if (DRUG_PK_DATA[food]) {
          // If food has PK params, compute its level
          const foodEntry: ProfileEntry | undefined = allEntries.find(e => e.name === food);
          if (foodEntry) {
            rawLevels[food] = rawLevels[food] ?? 0;
          } else {
            // Food was consumed "at breakfast" — assume taken 1h before nowIso
            const foodTakenMs = new Date(nowIso).getTime() - 3600 * 1000;
            const takenHoursAgo = (new Date(nowIso).getTime() - foodTakenMs) / 3_600_000;
            const fp = DRUG_PK_DATA[food];
            rawLevels[food] = drugConcentration(fp.typicalDoseMg, fp.halfLifeHours, fp.tmaxHours, takenHoursAgo + hoursAhead);
          }
        } else {
          // Food with no PK params — constant moderate level
          rawLevels[food] = 0.7;
        }
      }

      // Compute CYP multipliers
      const cypInputs = allEntries
        .filter(e => DRUG_PK_DATA[e.name])
        .map(e => ({
          name: e.name,
          level: rawLevels[e.name] ?? 0,
          params: DRUG_PK_DATA[e.name],
        }));

      const multipliers = cypCompetitionFactor(cypInputs, activeFoods);

      // Build effective levels for rule drugs
      const effectiveLevels: Record<string, number> = {};
      for (const drugName of rule.drugs) {
        const raw = rawLevels[drugName] ?? 0;
        const mult = multipliers[drugName] ?? 1.0;
        effectiveLevels[drugName] = Math.min(raw * mult, 3.0); // cap at 3× for scoring
      }

      const riskScore = rule.scoreFunction(effectiveLevels);
      riskCurve.push({ tMinutes, riskScore: Math.max(0, Math.min(1, riskScore)) });
    }

    // Find peak risk
    let peakRiskScore = 0;
    let peakRiskTimeMinutes = 0;
    for (const point of riskCurve) {
      if (point.riskScore > peakRiskScore) {
        peakRiskScore = point.riskScore;
        peakRiskTimeMinutes = point.tMinutes;
      }
    }

    // Find safeAfterMinutes: first time risk drops below threshold AND stays below
    let safeAfterMinutes: number | null = null;
    for (let i = 0; i < riskCurve.length; i++) {
      if (riskCurve[i].riskScore < SAFE_THRESHOLD) {
        // Check that it stays below threshold for the rest of the horizon
        const staysSafe = riskCurve.slice(i).every(p => p.riskScore < SAFE_THRESHOLD);
        if (staysSafe) {
          safeAfterMinutes = riskCurve[i].tMinutes;
          break;
        }
      }
    }

    details.push({
      drugs: rule.drugs as [string, string] | [string, string, string],
      mechanism: rule.mechanism,
      severity: rule.severity,
      riskCurve,
      peakRiskTimeMinutes,
      peakRiskScore,
      safeAfterMinutes,
      humanExplanation: rule.humanExplanation,
    });
  }

  // Sort: MAJOR first, then by peakRiskScore descending
  details.sort((a, b) => {
    const severityOrder: Record<InteractionSeverity, number> = { MAJOR: 0, MODERATE: 1, MINOR: 2 };
    const sOrd = severityOrder[a.severity] - severityOrder[b.severity];
    if (sOrd !== 0) return sOrd;
    return b.peakRiskScore - a.peakRiskScore;
  });

  return details;
}

// ============================================================================
// simulate — master function for the model_interaction tool
// ============================================================================

/**
 * Master simulation entry point.
 *
 * Builds concentration curves for all profile drugs + queried substance,
 * computes interactions, generates cascade alerts, and returns a full
 * PKSimulationResult.
 */
export function simulate(
  profile: HealthProfile,
  queriedSubstance: string,
  queriedDose: string | null,
  nowIso: string,
  horizonHours: number = 12
): PKSimulationResult {
  const startMs = Date.now();

  // Parse dose string → mg
  let doseMg = DRUG_PK_DATA[queriedSubstance]?.typicalDoseMg ?? 400;
  if (queriedDose) {
    const parsed = parseFloat(queriedDose.replace(/[^\d.]/g, ''));
    if (!isNaN(parsed) && parsed > 0) doseMg = parsed;
  }

  // Collect all profile entries
  const profileEntries: ProfileEntry[] = [
    ...profile.medications,
    ...profile.supplements,
  ];

  // Build new drug entry
  const newDrugEntry: ProfileEntry = {
    name: queriedSubstance,
    substanceType: DRUG_PK_DATA[queriedSubstance]?.category === 'supplement' ? 'supplement' : 'medication',
    doseMg,
    takenAtIso: nowIso,
  };

  const allEntries: ProfileEntry[] = [...profileEntries, newDrugEntry];

  // Build DrugCurve for each entry that has PK params
  const drugCurves: DrugCurve[] = [];
  for (const entry of allEntries) {
    const params = DRUG_PK_DATA[entry.name];
    if (!params) continue;
    drugCurves.push(buildDrugCurve(entry, params, nowIso, horizonHours));
  }

  // Compute interactions
  const interactions = computeInteractions(profile, queriedSubstance, doseMg, nowIso, horizonHours);

  // Generate cascade alerts (MAJOR first, at most 5)
  const cascadeAlerts: CascadeAlert[] = interactions
    .slice(0, 5)
    .map((interaction, idx) => ({
      id: `alert-${idx}-${interaction.mechanism}`,
      severity: interaction.severity,
      headline: buildHeadline(interaction.drugs, interaction.mechanism),
      mechanism: interaction.mechanism,
      drugs: [...interaction.drugs],
      peakRiskTimeMinutes: interaction.peakRiskTimeMinutes,
      safeAfterMinutes: interaction.safeAfterMinutes,
      detail: interaction.humanExplanation,
    }));

  // Compute safeWindow: earliest time when ALL MAJOR interactions drop below threshold
  const majorInteractions = interactions.filter(i => i.severity === 'MAJOR');
  let safeWindow: PKSimulationResult['safeWindow'] = null;

  if (majorInteractions.length > 0) {
    const majorSafeTimes = majorInteractions
      .map(i => i.safeAfterMinutes)
      .filter((t): t is number => t !== null);

    if (majorSafeTimes.length === majorInteractions.length) {
      // All MAJOR interactions have a finite safe-after time
      const latestSafeMinutes = Math.max(...majorSafeTimes);
      safeWindow = {
        startMinutesFromNow: latestSafeMinutes,
        label: formatSafeWindowLabel(latestSafeMinutes, nowIso),
      };
    }
  } else if (interactions.length === 0) {
    // No interactions at all
    safeWindow = { startMinutesFromNow: 0, label: 'Safe to take now' };
  }

  const computeTimeMs = Date.now() - startMs;

  return {
    queriedSubstance,
    queriedDose,
    horizonHours,
    drugs: drugCurves,
    interactions,
    cascadeAlerts,
    safeWindow,
    computeTimeMs: Math.max(computeTimeMs, 1), // guarantee > 0
  };
}

// ============================================================================
// Helpers
// ============================================================================

function buildHeadline(drugs: readonly string[], mechanism: InteractionMechanism): string {
  const drugList = drugs.map(d => d.replace(/_/g, ' ')).join(' + ');
  const mechanismLabel: Record<InteractionMechanism, string> = {
    kidney_perfusion: 'Kidney Perfusion Risk',
    cox1_antagonism: 'COX-1 Antagonism',
    cyp_competition: 'CYP Enzyme Competition',
    serotonin_syndrome: 'Serotonin Syndrome Risk',
    bleeding_risk: 'Bleeding Risk',
    qt_prolongation: 'QT Prolongation Risk',
    cns_depression: 'CNS Depression',
    cyp3a4_inhibition: 'CYP3A4 Inhibition',
    cyp3a4_induction: 'CYP3A4 Induction',
  };
  return `${drugList}: ${mechanismLabel[mechanism] ?? mechanism}`;
}

function formatSafeWindowLabel(minutesFromNow: number, nowIso: string): string {
  const safeTime = new Date(new Date(nowIso).getTime() + minutesFromNow * 60 * 1000);
  const hours = safeTime.getUTCHours();
  const minutes = safeTime.getUTCMinutes();
  const ampm = hours >= 12 ? 'pm' : 'am';
  const displayHour = hours % 12 || 12;
  const displayMin = minutes > 0 ? `:${String(minutes).padStart(2, '0')}` : '';
  return `after ${displayHour}${displayMin}${ampm}`;
}
