/**
 * Tool dispatcher for Tavril's 4 PRD function tools.
 *
 * dispatchTool() is the single entry point called by the Cactus tool call
 * handler. It routes to the correct implementation, runs the PK engine or
 * profile mutation, and returns a ToolCallTrace for the UI + the raw result.
 *
 * Import types from src/types/pk.ts ONLY — do not import from src/types/index.ts
 * to avoid the legacy HealthProfile shape mismatch.
 */

import {
  HealthProfile,
  ToolName,
  ToolCallTrace,
  PKSimulationResult,
  SafeAlternativesResult,
  CurrentLevelsResult,
  ProfileUpdateResult,
  ProfileEntry,
  SubstanceType,
} from '../../types/pk';

import { simulate } from '../pk/risk';
import { buildDrugCurve } from '../pk/concentration';
import { DRUG_PK_DATA, normalizeSubstanceName } from '../pk/drug_data';
import { nowForDemo, demoDateIso } from '../database/sarah_profile';

// ---------------------------------------------------------------------------
// Safe alternatives map — hardcoded for demo
// ---------------------------------------------------------------------------

interface AlternativeEntry {
  name: string;
  doseMg: number;
  rationale: string;
}

const SAFE_ALTERNATIVES_MAP: Record<string, AlternativeEntry[]> = {
  headache: [
    {
      name: 'acetaminophen',
      doseMg: 500,
      rationale:
        'Acetaminophen does not affect COX-1, renal prostaglandins, or platelet serotonin. Safe with lisinopril, sertraline, aspirin, and atorvastatin at Sarah\'s current doses.',
    },
  ],
  pain: [
    {
      name: 'acetaminophen',
      doseMg: 500,
      rationale:
        'Acetaminophen provides mild-to-moderate analgesia without NSAID-class kidney or bleeding risks. Safe with current profile.',
    },
    {
      name: 'topical_diclofenac',
      doseMg: 0,
      rationale:
        'Topical diclofenac gel has minimal systemic absorption, greatly reducing the kidney perfusion and bleeding risks vs oral NSAIDs. Suitable for localized musculoskeletal pain.',
    },
  ],
  fever: [
    {
      name: 'acetaminophen',
      doseMg: 500,
      rationale:
        'First-line antipyretic for patients on ACE inhibitors and SSRIs. No interaction with current medications at standard doses (≤3g/day).',
    },
  ],
  inflammation: [
    {
      name: 'acetaminophen',
      doseMg: 1000,
      rationale:
        'For systemic inflammation, consider acetaminophen for symptom relief while the underlying cause is addressed. Discuss corticosteroid options with prescriber if inflammation is significant.',
    },
    {
      name: 'topical_diclofenac',
      doseMg: 0,
      rationale:
        'For localized inflammation (joint, muscle), topical NSAIDs minimize systemic risks.',
    },
  ],
  muscle_pain: [
    {
      name: 'acetaminophen',
      doseMg: 500,
      rationale: 'Safe analgesia without platelet or renal effects.',
    },
    {
      name: 'topical_diclofenac',
      doseMg: 0,
      rationale: 'Topical application for local muscle pain keeps systemic exposure minimal.',
    },
  ],
};

function normalizedPurpose(raw: string): string {
  const lower = raw.toLowerCase().trim();
  if (lower.includes('headache') || lower.includes('migraine')) return 'headache';
  if (lower.includes('fever') || lower.includes('temperature')) return 'fever';
  if (lower.includes('inflam')) return 'inflammation';
  if (lower.includes('muscle')) return 'muscle_pain';
  if (lower.includes('pain')) return 'pain';
  return 'pain'; // default fallback
}

// ---------------------------------------------------------------------------
// Dose string parser
// ---------------------------------------------------------------------------

function parseDoseMg(doseStr: string | undefined, fallbackMg: number): number {
  // Guard: whitespace-only or empty string should not parse to 0.
  if (!doseStr || !doseStr.trim()) return fallbackMg;

  // Prefer "<number>mg" pattern (anchored to the mg unit). Absorbs "10mg",
  // "10 mg", "10.5 mg" — and ignores leading negative signs so "-5mg"
  // cleanly falls through to the fallback rather than feeding a negative
  // dose into the PK engine.
  const match = doseStr.match(/(?<!\S)(\d+(?:\.\d+)?)\s*mg/i);
  if (match && match[1]) {
    const parsed = parseFloat(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
    return fallbackMg;
  }

  // Fallback: accept a bare positive number ("10", "10.5"). Reject 0, NaN,
  // and negatives — these corrupt concentration curves downstream.
  const num = parseFloat(doseStr);
  if (Number.isFinite(num) && num > 0) return num;
  return fallbackMg;
}

// Default typical doses by substance (mg)
const TYPICAL_DOSES: Record<string, number> = {
  ibuprofen: 400,
  acetaminophen: 500,
  aspirin: 81,
  lisinopril: 10,
  atorvastatin: 20,
  sertraline: 50,
  warfarin: 5,
  simvastatin: 20,
  metformin: 500,
};

// ---------------------------------------------------------------------------
// Tool implementations
// ---------------------------------------------------------------------------

function doModelInteraction(
  args: Record<string, string>,
  profile: HealthProfile,
): PKSimulationResult {
  const substance = normalizeSubstanceName(args.substance ?? '');
  const doseStr = args.dose ?? null;
  const nowIso = nowForDemo();
  return simulate(profile, substance, doseStr, nowIso);
}

function doGetSafeAlternatives(
  args: Record<string, string>,
): SafeAlternativesResult {
  const flaggedSubstance = args.flagged_substance ?? args.flaggedSubstance ?? '';
  const purpose = args.purpose ?? 'pain';
  const purposeKey = normalizedPurpose(purpose);
  const entries = SAFE_ALTERNATIVES_MAP[purposeKey] ?? SAFE_ALTERNATIVES_MAP.pain;

  return {
    flaggedSubstance,
    purpose,
    alternatives: entries.map((entry) => ({
      name: entry.name,
      doseMg: entry.doseMg,
      severity: 'SAFE' as const,
      rationale: entry.rationale,
    })),
  };
}

function parseTimeToIso(timeTaken: string): string {
  if (timeTaken.includes('T') && timeTaken.includes(':')) {
    return timeTaken;
  }

  const lower = timeTaken.toLowerCase();
  // Handle common English time literals that the am/pm regex misses.
  if (/\bnoon\b/.test(lower)) {
    return `${demoDateIso()}T12:00:00.000Z`;
  }
  if (/\bmidnight\b/.test(lower)) {
    return `${demoDateIso()}T00:00:00.000Z`;
  }

  const timeMatch = timeTaken.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
  if (timeMatch) {
    let hour = parseInt(timeMatch[1] ?? '0', 10);
    const rawMinute = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
    // Guard: parseInt of a non-numeric capture returns NaN — default to 0.
    const minute = Number.isFinite(rawMinute) ? rawMinute : 0;
    const ampm = (timeMatch[3] ?? 'am').toLowerCase();
    // Reject out-of-range hours (e.g. "25am") rather than silently producing
    // an invalid ISO string like "T25:00:00.000Z".
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      return nowForDemo();
    }
    if (ampm === 'pm' && hour !== 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    return `${demoDateIso()}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`;
  }
  return nowForDemo();
}

function doUpdateProfile(
  args: Record<string, string>,
  profile: HealthProfile,
): ProfileUpdateResult {
  const rawSubstance = args.substance ?? '';
  const action = (args.action ?? 'add') as 'add' | 'remove';

  // Validate: reject empty or whitespace-only substance names
  if (!rawSubstance.trim()) {
    return {
      success: false,
      action,
      substance: '',
      updatedProfile: profile,
    };
  }

  const substance = normalizeSubstanceName(rawSubstance);
  const doseStr = args.dose;
  const timeTaken = args.time_taken ?? args.timeTaken ?? '';

  const doseMg = parseDoseMg(doseStr, TYPICAL_DOSES[substance] ?? 100);
  const takenAtIso = parseTimeToIso(timeTaken);

  const newEntry: ProfileEntry = {
    name: substance,
    substanceType: 'medication' as SubstanceType,
    doseMg,
    takenAtIso,
  };

  let updatedProfile: HealthProfile;

  if (action === 'add') {
    const alreadyInMeds = profile.medications.some(
      (m) => normalizeSubstanceName(m.name) === substance,
    );
    const alreadyInSupps = profile.supplements.some(
      (s) => normalizeSubstanceName(s.name) === substance,
    );

    if (!alreadyInMeds && !alreadyInSupps) {
      updatedProfile = {
        ...profile,
        medications: [...profile.medications, newEntry],
        lastUpdatedIso: nowForDemo(),
      };
    } else {
      updatedProfile = { ...profile, lastUpdatedIso: nowForDemo() };
    }
  } else {
    updatedProfile = {
      ...profile,
      medications: profile.medications.filter(
        (m) => normalizeSubstanceName(m.name) !== substance,
      ),
      supplements: profile.supplements.filter(
        (s) => normalizeSubstanceName(s.name) !== substance,
      ),
      lastUpdatedIso: nowForDemo(),
    };
  }

  return {
    success: true,
    action,
    substance,
    updatedProfile,
  };
}

function doGetCurrentLevels(
  profile: HealthProfile,
): CurrentLevelsResult {
  const nowIso = nowForDemo();
  const nowMs = new Date(nowIso).getTime();

  const allEntries = [...profile.medications, ...profile.supplements];
  const drugs = allEntries.map((entry) => {
    const takenMs = new Date(entry.takenAtIso).getTime();
    // Guard: malformed takenAtIso produces NaN; treat as 0h since dose.
    const hoursSinceDose = Number.isFinite(takenMs)
      ? (nowMs - takenMs) / 3_600_000
      : 0;
    const params = DRUG_PK_DATA[entry.name.toLowerCase()];

    if (!params) {
      // Unknown supplement (magnesium, vitamin_d, melatonin) — return 0 concentration
      return {
        name: entry.name,
        currentLevelPct: 0,
        concentration: 0,
        hoursSinceDose: Math.round(hoursSinceDose * 10) / 10,
      };
    }

    // Build a safe entry: if takenAtIso is malformed, fall back to nowIso so
    // buildDrugCurve receives a valid date (hoursSinceDose will be 0 → concentration 0).
    const safeEntry = Number.isFinite(takenMs)
      ? entry
      : { ...entry, takenAtIso: nowIso };
    const curve = buildDrugCurve(safeEntry, params, nowIso, 1);
    return {
      name: entry.name,
      currentLevelPct: curve.currentLevelPct,
      concentration: curve.currentLevelPct / 100,
      hoursSinceDose: Math.round(hoursSinceDose * 10) / 10,
    };
  });

  return { nowIso, drugs };
}

// ---------------------------------------------------------------------------
// Main dispatcher
// ---------------------------------------------------------------------------

export interface DispatchResult {
  result: PKSimulationResult | SafeAlternativesResult | CurrentLevelsResult | ProfileUpdateResult;
  updatedProfile?: HealthProfile;
  trace: ToolCallTrace;
}

/**
 * Route a Cactus tool call to the correct implementation.
 *
 * @param toolName   - One of the 4 ToolName values from src/types/pk.ts
 * @param args       - Raw string arguments from Gemma's function call
 * @param profile    - Current HealthProfile (from src/types/pk.ts)
 * @returns          - Result + optional updatedProfile + ToolCallTrace for UI
 */
export async function dispatchTool(
  toolName: ToolName,
  args: Record<string, string>,
  profile: HealthProfile,
): Promise<DispatchResult> {
  const startMs = Date.now();
  let result: DispatchResult['result'];
  let updatedProfile: HealthProfile | undefined;

  switch (toolName) {
    case 'model_interaction': {
      result = doModelInteraction(args, profile);
      break;
    }
    case 'get_safe_alternatives': {
      result = doGetSafeAlternatives(args);
      break;
    }
    case 'update_profile': {
      const updateResult = doUpdateProfile(args, profile);
      result = updateResult;
      updatedProfile = updateResult.updatedProfile;
      break;
    }
    case 'get_current_levels': {
      result = doGetCurrentLevels(profile);
      break;
    }
    default: {
      // TypeScript exhaustiveness guard
      const _exhaustive: never = toolName;
      throw new Error(`Unknown tool: ${String(_exhaustive)}`);
    }
  }

  const latencyMs = Date.now() - startMs;

  const trace: ToolCallTrace = {
    id: `trace-${toolName}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tool: toolName,
    args,
    latencyMs,
    resultSummary: buildResultSummary(toolName, result),
    timestampMs: startMs,
    result,
  };

  return { result, updatedProfile, trace };
}

function buildResultSummary(
  toolName: ToolName,
  result: DispatchResult['result'],
): string {
  switch (toolName) {
    case 'model_interaction': {
      const r = result as PKSimulationResult;
      const alertCount = r.cascadeAlerts.length;
      const majors = r.cascadeAlerts.filter((a) => a.severity === 'MAJOR').length;
      return `${alertCount} alert(s) — ${majors} MAJOR. Compute: ${r.computeTimeMs}ms`;
    }
    case 'get_safe_alternatives': {
      const r = result as SafeAlternativesResult;
      return `${r.alternatives.length} safe alternative(s) for ${r.purpose}`;
    }
    case 'update_profile': {
      const r = result as ProfileUpdateResult;
      return `${r.action === 'add' ? 'Added' : 'Removed'} ${r.substance}`;
    }
    case 'get_current_levels': {
      const r = result as CurrentLevelsResult;
      return `${r.drugs.length} active drug(s) tracked`;
    }
  }
}
