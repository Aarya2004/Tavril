/**
 * Pre-built demo profiles for every phase in Arav's keynote.
 *
 * Each phase bundles:
 *   - {@link HealthProfile}   — drugs/supplements/foods the user has logged
 *   - PDTC snapshot          — observation count, calibration flags, shrinkage
 *   - Symptom log            — free-text observations the user spoke to Tavril
 *   - Voice vitals           — speech-rate / pitch-var / energy trend points
 *   - Scribe visit history   — summarised office visits with conflicts caught
 *
 * The data is authored by hand so the demo tells a coherent story:
 *   Day 0     → empty, population defaults only
 *   Week 1    → 40% more personalised, first meds learned
 *   Week 3    → first personal insight (glucose peaks earlier)
 *   Month 3   → digital twin diverges from population mean
 *   Year 1    → longitudinal catches (B12 drift, A1c regression)
 *   Decade    → lifespan-buyback visualisation seed
 *
 * Everything is frozen so screens can't mutate demo state by accident.
 * All timestamps derive from `DEMO_NOW_ISO` so the demo is deterministic.
 */

import type { HealthProfile, ProfileEntry } from "../../types/pk";
import type { DemoPhase } from "./demoPhase";

// ---------------------------------------------------------------------------
// Demo timebase — keep in sync with sarah_profile.ts#nowForDemo()
// ---------------------------------------------------------------------------

/** Reference "now" used throughout the demo bundle. April 18 2026, 2pm UTC. */
export const DEMO_NOW_ISO = "2026-04-18T14:00:00.000Z";
const DEMO_NOW_MS = Date.parse(DEMO_NOW_ISO);
const ONE_HOUR = 3_600_000;
const ONE_DAY = 86_400_000;

/** Shift `DEMO_NOW_ISO` by `hours` and return an ISO string. */
const isoMinus = (hours: number): string =>
  new Date(DEMO_NOW_MS - hours * ONE_HOUR).toISOString();

/** Shift `DEMO_NOW_ISO` by `days` and return an ISO string. */
const daysAgo = (days: number): string =>
  new Date(DEMO_NOW_MS - days * ONE_DAY).toISOString();

// ---------------------------------------------------------------------------
// Bundle type
// ---------------------------------------------------------------------------

/** Compact PDTC snapshot for UI — the full filter state lives in usePDTC. */
export interface DemoPdtcSnapshot {
  /** Total sensor observations ingested by the EKF. */
  nObservations: number;
  /** True once the filter has learned at least one personal parameter. */
  isCalibrated: boolean;
  /**
   * Per-θ shrinkage (posterior SD / prior SD). 0 = fully learned,
   * 1 = still at population prior. Keys track the PDTC theta labels.
   */
  shrinkage: Readonly<Record<string, number>>;
  /** Average of all theta shrinkage values — useful headline stat. */
  avgShrinkage: number;
  /**
   * How many real days of observation the presenter should imply.
   * (The in-memory filter obviously runs for a few seconds.)
   */
  impliedDaysCalibrated: number;
}

export interface DemoSymptomEntry {
  /** User-spoken symptom text. */
  text: string;
  /** When the user logged it (ISO). */
  loggedAtIso: string;
  /** Free-form category tag — consumed by the "Why at risk" screen. */
  tag: "gi" | "cardio" | "cns" | "sleep" | "metabolic" | "other";
}

export interface DemoVoiceVitalPoint {
  timestamp: number;
  /** Words per minute (normative range 140–180). */
  speakingRate: number;
  /** Semitone pitch variability — lower = monotone. */
  pitchVariability: number;
  /** RMS energy proxy (0..1). */
  energy: number;
  /** Longest pause in seconds during the sample. */
  pauseDuration: number;
}

export interface DemoScribeEntry {
  /** Visit ISO timestamp. */
  visitAtIso: string;
  /** Clinic / provider label. */
  provider: string;
  /** Plain-language summary shown in the scribe card. */
  summary: string;
  /**
   * Optional conflict flag the scribe caught at encounter time
   * (e.g. "previous prescriber flagged NSAID — noting for this visit").
   */
  conflictCaught?: string;
}

export interface DemoProfileBundle {
  profile: HealthProfile;
  pdtc: DemoPdtcSnapshot;
  symptoms: readonly DemoSymptomEntry[];
  voiceVitals: readonly DemoVoiceVitalPoint[];
  scribeHistory: readonly DemoScribeEntry[];
}

// ---------------------------------------------------------------------------
// ProfileEntry helpers
// ---------------------------------------------------------------------------

const med = (
  name: string,
  doseMg: number,
  takenHoursAgo: number,
): ProfileEntry => ({
  name,
  substanceType: "medication",
  doseMg,
  takenAtIso: isoMinus(takenHoursAgo),
});

const supp = (
  name: string,
  doseMg: number,
  takenHoursAgo: number,
): ProfileEntry => ({
  name,
  substanceType: "supplement",
  doseMg,
  takenAtIso: isoMinus(takenHoursAgo),
});

/** Build a bundle profile with demo user identity pre-filled. */
const buildProfile = (overrides: Partial<HealthProfile>): HealthProfile => ({
  userId: "demo-tavril-001",
  patient: { name: "Alex", age: 54 },
  medications: [],
  supplements: [],
  foods: [],
  conditions: [],
  allergies: [],
  lastUpdatedIso: DEMO_NOW_ISO,
  isCalibrated: false,
  ...overrides,
});

/**
 * Compose a PDTC snapshot, auto-computing the avg shrinkage.
 * Shrinkage values are clamped to [0,1] to keep UI math sane.
 */
const buildPdtc = (
  nObservations: number,
  impliedDaysCalibrated: number,
  shrinkage: Record<string, number>,
): DemoPdtcSnapshot => {
  const clamped: Record<string, number> = {};
  const values: number[] = [];
  for (const key of Object.keys(shrinkage)) {
    const v = Math.max(0, Math.min(1, shrinkage[key]));
    clamped[key] = v;
    values.push(v);
  }
  const avg =
    values.length === 0
      ? 1
      : values.reduce((acc, v) => acc + v, 0) / values.length;
  return {
    nObservations,
    isCalibrated: nObservations > 0,
    shrinkage: Object.freeze(clamped),
    avgShrinkage: avg,
    impliedDaysCalibrated,
  };
};

// ---------------------------------------------------------------------------
// Phase 1 — new-patient (Day 0)
// ---------------------------------------------------------------------------

const newPatient: DemoProfileBundle = {
  profile: buildProfile({}),
  pdtc: buildPdtc(0, 0, {
    // All θ at prior — shrinkage = 1.0 means "no learning yet".
    ka: 1.0,
    V: 1.0,
    ke: 1.0,
    sens: 1.0,
  }),
  symptoms: [],
  voiceVitals: [],
  scribeHistory: [],
};

// ---------------------------------------------------------------------------
// Phase 2 — week-1
// ---------------------------------------------------------------------------

const week1: DemoProfileBundle = {
  profile: buildProfile({
    medications: [med("metformin", 500, 6), med("lisinopril", 10, 6)],
    conditions: ["type-2-diabetes", "hypertension"],
    isCalibrated: true,
    calibration: {
      metformin: { halfLifeMultiplier: 0.98, tmaxMultiplier: 0.96 },
    },
  }),
  pdtc: buildPdtc(7, 7, {
    // ~40% personalization → shrinkage drops to ~0.6 on well-observed params.
    ka: 0.62,
    V: 0.58,
    ke: 0.55,
    sens: 0.68,
  }),
  symptoms: [
    {
      text: "mild nausea about 30 minutes after breakfast metformin",
      loggedAtIso: daysAgo(3),
      tag: "gi",
    },
  ],
  voiceVitals: [
    {
      timestamp: DEMO_NOW_MS - 6 * ONE_DAY,
      speakingRate: 152,
      pitchVariability: 0.68,
      energy: 0.54,
      pauseDuration: 0.4,
    },
    {
      timestamp: DEMO_NOW_MS - 2 * ONE_DAY,
      speakingRate: 148,
      pitchVariability: 0.72,
      energy: 0.58,
      pauseDuration: 0.35,
    },
  ],
  scribeHistory: [],
};

// ---------------------------------------------------------------------------
// Phase 3 — week-3
// ---------------------------------------------------------------------------

const week3: DemoProfileBundle = {
  profile: buildProfile({
    medications: [
      med("metformin", 500, 6),
      med("lisinopril", 10, 6),
      med("atorvastatin", 20, 12),
    ],
    supplements: [supp("vitamin_d", 1000, 6)],
    conditions: ["type-2-diabetes", "hypertension", "hyperlipidemia"],
    isCalibrated: true,
    calibration: {
      // Metformin peaks earlier than population for this user.
      metformin: { halfLifeMultiplier: 0.92, tmaxMultiplier: 0.82 },
      atorvastatin: { halfLifeMultiplier: 1.04, tmaxMultiplier: 1.0 },
    },
  }),
  pdtc: buildPdtc(21, 21, {
    ka: 0.48,
    V: 0.42,
    ke: 0.4,
    sens: 0.52,
  }),
  symptoms: [
    {
      text: "mild nausea about 30 minutes after breakfast metformin",
      loggedAtIso: daysAgo(17),
      tag: "gi",
    },
    {
      text: "glucose is peaking around 9:20 not 9:45 like the default chart",
      loggedAtIso: daysAgo(8),
      tag: "metabolic",
    },
    {
      text: "slightly drier cough in the mornings",
      loggedAtIso: daysAgo(4),
      tag: "cardio",
    },
  ],
  voiceVitals: [
    {
      timestamp: DEMO_NOW_MS - 18 * ONE_DAY,
      speakingRate: 150,
      pitchVariability: 0.7,
      energy: 0.55,
      pauseDuration: 0.4,
    },
    {
      timestamp: DEMO_NOW_MS - 9 * ONE_DAY,
      speakingRate: 146,
      pitchVariability: 0.74,
      energy: 0.57,
      pauseDuration: 0.36,
    },
    {
      timestamp: DEMO_NOW_MS - 2 * ONE_DAY,
      speakingRate: 154,
      pitchVariability: 0.71,
      energy: 0.6,
      pauseDuration: 0.32,
    },
  ],
  scribeHistory: [],
};

// ---------------------------------------------------------------------------
// Phase 4 — month-3
// ---------------------------------------------------------------------------

const month3: DemoProfileBundle = {
  profile: buildProfile({
    medications: [
      med("metformin", 1000, 6),
      med("lisinopril", 10, 6),
      med("atorvastatin", 20, 12),
      med("sertraline", 50, 22),
    ],
    supplements: [supp("vitamin_d", 1000, 6), supp("magnesium", 400, 22)],
    conditions: [
      "type-2-diabetes",
      "hypertension",
      "hyperlipidemia",
      "mild-depression",
    ],
    isCalibrated: true,
    calibration: {
      metformin: { halfLifeMultiplier: 0.88, tmaxMultiplier: 0.78 },
      atorvastatin: { halfLifeMultiplier: 1.06, tmaxMultiplier: 1.02 },
      lisinopril: { halfLifeMultiplier: 1.12, tmaxMultiplier: 1.08 },
      sertraline: { halfLifeMultiplier: 0.95, tmaxMultiplier: 0.98 },
    },
  }),
  pdtc: buildPdtc(90, 92, {
    ka: 0.28,
    V: 0.24,
    ke: 0.22,
    sens: 0.3,
  }),
  symptoms: [
    {
      text: "mild nausea about 30 minutes after breakfast metformin",
      loggedAtIso: daysAgo(85),
      tag: "gi",
    },
    {
      text: "glucose is peaking around 9:20 not 9:45 like the default chart",
      loggedAtIso: daysAgo(70),
      tag: "metabolic",
    },
    {
      text: "slightly drier cough in the mornings",
      loggedAtIso: daysAgo(55),
      tag: "cardio",
    },
    {
      text: "sleep is noticeably deeper since switching metformin to dinner",
      loggedAtIso: daysAgo(40),
      tag: "sleep",
    },
    {
      text: "mood lift starting to feel durable — not just within 3 hours of dose",
      loggedAtIso: daysAgo(18),
      tag: "cns",
    },
  ],
  voiceVitals: [
    {
      timestamp: DEMO_NOW_MS - 80 * ONE_DAY,
      speakingRate: 144,
      pitchVariability: 0.64,
      energy: 0.5,
      pauseDuration: 0.46,
    },
    {
      timestamp: DEMO_NOW_MS - 60 * ONE_DAY,
      speakingRate: 148,
      pitchVariability: 0.68,
      energy: 0.55,
      pauseDuration: 0.4,
    },
    {
      timestamp: DEMO_NOW_MS - 30 * ONE_DAY,
      speakingRate: 156,
      pitchVariability: 0.74,
      energy: 0.62,
      pauseDuration: 0.3,
    },
    {
      timestamp: DEMO_NOW_MS - 5 * ONE_DAY,
      speakingRate: 160,
      pitchVariability: 0.78,
      energy: 0.66,
      pauseDuration: 0.28,
    },
  ],
  scribeHistory: [
    {
      visitAtIso: daysAgo(60),
      provider: "Primary Care — Dr. Singh",
      summary:
        "Quarterly diabetes follow-up. Discussed adherence and lifestyle. Tavril history reviewed on screen.",
    },
  ],
};

// ---------------------------------------------------------------------------
// Phase 5 — year-1
// ---------------------------------------------------------------------------

const year1: DemoProfileBundle = {
  profile: buildProfile({
    medications: [
      med("metformin", 1000, 6),
      med("lisinopril", 20, 6),
      med("atorvastatin", 40, 12),
      med("sertraline", 50, 22),
    ],
    supplements: [
      supp("vitamin_d", 2000, 6),
      supp("magnesium", 400, 22),
      supp("b12", 1000, 6),
    ],
    conditions: [
      "type-2-diabetes",
      "hypertension",
      "hyperlipidemia",
      "mild-depression",
    ],
    isCalibrated: true,
    calibration: {
      metformin: { halfLifeMultiplier: 0.85, tmaxMultiplier: 0.76 },
      atorvastatin: { halfLifeMultiplier: 1.08, tmaxMultiplier: 1.02 },
      lisinopril: { halfLifeMultiplier: 1.18, tmaxMultiplier: 1.1 },
      sertraline: { halfLifeMultiplier: 0.92, tmaxMultiplier: 0.96 },
    },
  }),
  pdtc: buildPdtc(362, 365, {
    ka: 0.14,
    V: 0.12,
    ke: 0.1,
    sens: 0.16,
  }),
  symptoms: [
    {
      text: "metformin-related B12 decline flagged — started supplement in month 8",
      loggedAtIso: daysAgo(240),
      tag: "metabolic",
    },
    {
      text: "A1c trending from 7.4 toward 6.5 over year",
      loggedAtIso: daysAgo(180),
      tag: "metabolic",
    },
    {
      text: "lisinopril cough resolved after switching dose to morning",
      loggedAtIso: daysAgo(120),
      tag: "cardio",
    },
    {
      text: "voice energy and pace sustained at personal baseline for 6 months",
      loggedAtIso: daysAgo(60),
      tag: "cns",
    },
    {
      text: "sleep depth stable — less awake time after midnight",
      loggedAtIso: daysAgo(30),
      tag: "sleep",
    },
  ],
  voiceVitals: [
    {
      timestamp: DEMO_NOW_MS - 330 * ONE_DAY,
      speakingRate: 142,
      pitchVariability: 0.6,
      energy: 0.48,
      pauseDuration: 0.5,
    },
    {
      timestamp: DEMO_NOW_MS - 240 * ONE_DAY,
      speakingRate: 150,
      pitchVariability: 0.68,
      energy: 0.56,
      pauseDuration: 0.42,
    },
    {
      timestamp: DEMO_NOW_MS - 150 * ONE_DAY,
      speakingRate: 158,
      pitchVariability: 0.76,
      energy: 0.63,
      pauseDuration: 0.32,
    },
    {
      timestamp: DEMO_NOW_MS - 60 * ONE_DAY,
      speakingRate: 162,
      pitchVariability: 0.8,
      energy: 0.67,
      pauseDuration: 0.28,
    },
    {
      timestamp: DEMO_NOW_MS - 7 * ONE_DAY,
      speakingRate: 164,
      pitchVariability: 0.82,
      energy: 0.68,
      pauseDuration: 0.27,
    },
  ],
  scribeHistory: [
    {
      visitAtIso: daysAgo(240),
      provider: "Primary Care — Dr. Singh",
      summary:
        "Six-month follow-up. Noted energy improvement and stable vitals. Starting B12 based on Tavril longitudinal flag.",
      conflictCaught:
        "Tavril caught drifting B12 before the routine lab window.",
    },
    {
      visitAtIso: daysAgo(90),
      provider: "Cardiology — Dr. Patel",
      summary:
        "Post-titration review. Blood pressure stable at home. Cough resolved after timing shift.",
    },
  ],
};

// ---------------------------------------------------------------------------
// Phase 6 — decade
// ---------------------------------------------------------------------------

const decade: DemoProfileBundle = {
  profile: buildProfile({
    medications: [
      med("metformin", 1000, 6),
      med("lisinopril", 20, 6),
      med("atorvastatin", 40, 12),
    ],
    supplements: [
      supp("vitamin_d", 2000, 6),
      supp("magnesium", 400, 22),
      supp("b12", 1000, 6),
    ],
    conditions: ["type-2-diabetes", "hypertension", "hyperlipidemia"],
    isCalibrated: true,
    calibration: {
      metformin: { halfLifeMultiplier: 0.82, tmaxMultiplier: 0.74 },
      atorvastatin: { halfLifeMultiplier: 1.1, tmaxMultiplier: 1.04 },
      lisinopril: { halfLifeMultiplier: 1.22, tmaxMultiplier: 1.12 },
    },
  }),
  pdtc: buildPdtc(3650, 3652, {
    ka: 0.05,
    V: 0.04,
    ke: 0.04,
    sens: 0.06,
  }),
  symptoms: [
    {
      text: "cumulative A1c time in range: 86% over the decade",
      loggedAtIso: daysAgo(365 * 9),
      tag: "metabolic",
    },
    {
      text: "no statin-related myalgia events logged since year 2",
      loggedAtIso: daysAgo(365 * 7),
      tag: "other",
    },
    {
      text: "sleep architecture stable through years 3–10",
      loggedAtIso: daysAgo(365 * 5),
      tag: "sleep",
    },
    {
      text: "voice pattern normalized — no depressive regression signal",
      loggedAtIso: daysAgo(365 * 3),
      tag: "cns",
    },
    {
      text: "cardiovascular risk score trending 18% below age-matched cohort",
      loggedAtIso: daysAgo(180),
      tag: "cardio",
    },
  ],
  voiceVitals: [
    {
      timestamp: DEMO_NOW_MS - 365 * 9 * ONE_DAY,
      speakingRate: 144,
      pitchVariability: 0.62,
      energy: 0.5,
      pauseDuration: 0.48,
    },
    {
      timestamp: DEMO_NOW_MS - 365 * 6 * ONE_DAY,
      speakingRate: 156,
      pitchVariability: 0.74,
      energy: 0.62,
      pauseDuration: 0.32,
    },
    {
      timestamp: DEMO_NOW_MS - 365 * 3 * ONE_DAY,
      speakingRate: 162,
      pitchVariability: 0.8,
      energy: 0.67,
      pauseDuration: 0.28,
    },
    {
      timestamp: DEMO_NOW_MS - 30 * ONE_DAY,
      speakingRate: 164,
      pitchVariability: 0.82,
      energy: 0.69,
      pauseDuration: 0.27,
    },
  ],
  scribeHistory: [
    {
      visitAtIso: daysAgo(365 * 8),
      provider: "Primary Care — Dr. Singh",
      summary:
        "Annual physical. Every med change in the past 2 years was Tavril-suggested and accepted.",
    },
    {
      visitAtIso: daysAgo(365 * 5),
      provider: "Endocrinology — Dr. Kaur",
      summary:
        "A1c stable at 6.3. Discussed reducing atorvastatin — deferred. Tavril twin projects 20% lower lifetime MACE risk at current regimen.",
      conflictCaught:
        "Tavril flagged a proposed duplicate ACE-inhibitor refill from an urgent-care visit; caught before dispensing.",
    },
    {
      visitAtIso: daysAgo(365),
      provider: "Primary Care — Dr. Singh",
      summary:
        "Year-10 review. Lifespan-buyback projection: +3.2 quality-adjusted years vs untreated trajectory.",
    },
  ],
};

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

/** All bundles keyed by phase. Frozen — screens consume read-only. */
export const PHASE_PROFILES: Readonly<Record<DemoPhase, DemoProfileBundle>> =
  Object.freeze({
    "new-patient": newPatient,
    "week-1": week1,
    "week-3": week3,
    "month-3": month3,
    "year-1": year1,
    decade,
  });

/**
 * Resolve the bundle for a given phase.
 * Throws if the phase is unknown — callers should never hit this because
 * every phase in {@link DemoPhase} has a registered bundle.
 */
export function getProfileForPhase(phase: DemoPhase): DemoProfileBundle {
  const bundle = PHASE_PROFILES[phase];
  if (!bundle) {
    throw new Error(`[phaseProfiles] no bundle registered for "${phase}"`);
  }
  return bundle;
}
