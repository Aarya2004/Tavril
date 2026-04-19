/**
 * CYP enzyme competition model.
 *
 * When multiple drugs compete for the same CYP enzyme, metabolism slows,
 * raising the effective plasma concentration of each competing drug.
 *
 * Formula (from AARYA_BUILD_SPEC.md / PRD):
 *   Ke_eff = Ke_base × [1 / (1 + Σ(Ci / Ki))]
 *
 * Because a lower elimination rate → higher effective concentration, the
 * concentration multiplier is:
 *   multiplier = 1 / (1 + Σ(Ci / Ki))  if all Ki > 0 (inhibitors)
 * but since Ki is expressed here as a relative strength (higher = stronger),
 * we use the simplified form from the build spec for the basic case and add
 * explicit grapefruit / St. John's Wort modifiers.
 *
 * Grapefruit is a potent, irreversible CYP3A4 inhibitor — modelled with a
 * large effective Ki that pushes multipliers up by ~3–10×.
 *
 * St. John's Wort is a CYP3A4/2C9 inducer — it increases enzyme activity,
 * so affected drugs are cleared faster (multiplier < 1 for those drugs).
 */

import type { DrugPKParams, CYPEnzyme } from '../../types/pk';
import { FOOD_MODIFIERS } from './drug_data';

export interface ActiveDrug {
  name: string;
  level: number;      // current concentration 0–1
  params: DrugPKParams;
}

/**
 * Returns per-drug effective-concentration multipliers based on CYP overlap.
 *
 * @param activeDrugs  Drugs + current levels + PK params.
 * @param foodsActive  Names of active food modifiers (e.g. ['grapefruit']).
 * @returns            Record<drugName, multiplier> where > 1 means elevated.
 */
export function cypCompetitionFactor(
  activeDrugs: ActiveDrug[],
  foodsActive: string[] = []
): Record<string, number> {
  if (activeDrugs.length === 0) return {};

  // Initialise multipliers to 1.0 for all drugs
  const multipliers: Record<string, number> = {};
  for (const { name } of activeDrugs) {
    multipliers[name] = 1.0;
  }

  // Build a map: CYP enzyme → list of drugs using it + their levels
  const cypUsers: Map<CYPEnzyme, Array<{ name: string; level: number }>> = new Map();

  for (const { name, level, params } of activeDrugs) {
    for (const cyp of params.cypEnzymes) {
      if (!cypUsers.has(cyp)) {
        cypUsers.set(cyp, []);
      }
      cypUsers.get(cyp)!.push({ name, level });
    }
  }

  // Apply food modifiers: grapefruit/St. John's Wort affect CYP enzyme pools
  for (const food of foodsActive) {
    const modifier = FOOD_MODIFIERS[food];
    if (!modifier) continue;

    if (modifier.inhibits) {
      for (const cyp of modifier.inhibits) {
        // Add food as a virtual "drug" with a very high level on this enzyme
        // This forces the competition calculation to amplify all competing drugs
        if (!cypUsers.has(cyp)) {
          cypUsers.set(cyp, []);
        }
        // Grapefruit effective competition level — strong inhibitor, model at 1.0
        cypUsers.get(cyp)!.push({ name: food, level: 1.0 });
        // Grapefruit is not in multipliers, so drugs competing with grapefruit
        // get their multipliers boosted below. Grapefruit itself doesn't need one.
      }
    }

    if (modifier.induces) {
      for (const cyp of modifier.induces) {
        // Induction: existing drugs on this CYP are metabolised faster
        // We apply a reduction multiplier to each drug using this enzyme
        for (const { name, params: dParams } of activeDrugs) {
          if (dParams.cypEnzymes.includes(cyp)) {
            // Induction reduces effective level by up to 50% (from FOOD_MODIFIERS foldIncreaseAUC)
            const reductionFactor = modifier.foldIncreaseAUC ?? 0.5;
            multipliers[name] *= reductionFactor;
          }
        }
      }
    }
  }

  // Apply CYP competition: for each enzyme with multiple competitors, increase
  // the effective concentration of each competing drug.
  for (const [, users] of cypUsers.entries()) {
    // Filter to only actual drugs (not food placeholders) for multiplier application
    const drugUsers = users.filter(u => !foodsActive.includes(u.name));

    if (drugUsers.length === 0) continue;

    for (const { name } of drugUsers) {
      // Sum of all other drugs' levels on this CYP
      const competitors = users.filter(u => u.name !== name);
      let competitorPressure = 0;

      for (const comp of competitors) {
        if (foodsActive.includes(comp.name)) {
          // Food inhibitor: grapefruit is potent, use its fold increase as the pressure
          const mod = FOOD_MODIFIERS[comp.name];
          const foldAUC = mod?.foldIncreaseAUC ?? 3.0;
          // Map fold increase to pressure: a 9× fold = pressure of ~2.67 (so multiplier ~3×)
          competitorPressure += (foldAUC - 1.0) / 3.0;
        } else {
          // Drug competitor: each adds 0.3 × level per build spec
          competitorPressure += 0.3 * comp.level;
        }
      }

      if (competitorPressure > 0) {
        multipliers[name] = (multipliers[name] ?? 1.0) * (1.0 + competitorPressure);
      }
    }
  }

  return multipliers;
}
