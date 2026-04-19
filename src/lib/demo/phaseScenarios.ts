/**
 * Narrative beats for the keynote demo.
 *
 * Each phase has a {@link PhaseScenario} holding the one-line title the
 * presenter references, the voice line Tavril speaks when the phase loads,
 * a hero visual token the screen chooses to render (pulse-dot, ring, etc.),
 * and an ordered list of insights surfaced at that phase.
 *
 * The scenarios are authored as living prose — they should read well out
 * loud because `speak()` will actually vocalise them during the keynote.
 * All language is wellness-framed and avoids diagnostic claims.
 */

import type { DemoPhase } from "./demoPhase";

export type PhaseHero =
  | "pulse-dot"
  | "calibration-ring-40"
  | "calibration-ring-65"
  | "twin-diverges"
  | "longitudinal-trail"
  | "lifespan-buyback";

export interface PhaseInsight {
  /** Headline surfaced on cards + in scribe notes. */
  headline: string;
  /** Short reason / evidence shown beneath the headline. */
  evidence: string;
  /**
   * Category lines up with the Tavril "Why at risk" taxonomy so the
   * insight cards on BodyScope / WhyAtRisk can style consistently.
   */
  category: "metabolic" | "cardio" | "cns" | "sleep" | "gi" | "other";
}

export interface PhaseScenario {
  /** Short presenter-facing title. Shown in the phase scrubber tooltip. */
  title: string;
  /** One-sentence subtitle shown under the title in DemoBadge expanded mode. */
  subtitle: string;
  /** Voice line Tavril speaks when the phase loads. Must be wellness-framed. */
  voiceLine: string;
  /** Hero visual token the screen renders — see PhaseHero. */
  hero: PhaseHero;
  /**
   * Insights surfaced at this phase. Must grow monotonically through the
   * demo: new-patient = [], decade = longest list.
   */
  insights: readonly PhaseInsight[];
  /** Minutes of real calibration implied by the state. */
  impliedMinutes: number;
}

// ---------------------------------------------------------------------------
// Phase bundles
// ---------------------------------------------------------------------------

const insightWeek3: PhaseInsight = {
  headline: "Your glucose peaks about 20 minutes earlier than the default",
  evidence:
    "Across 21 post-meal observations your CGM curve tops out at 9:22, not 9:45.",
  category: "metabolic",
};

const insightsMonth3: readonly PhaseInsight[] = [
  insightWeek3,
  {
    headline: "Metformin lands faster but clears faster for you",
    evidence:
      "Personalised tmax is 18% shorter and half-life is 12% shorter than the population prior.",
    category: "metabolic",
  },
  {
    headline: "Morning cough is a lisinopril signal worth discussing",
    evidence:
      "Three logged mentions in the last two weeks align with a known class effect.",
    category: "cardio",
  },
];

const insightsYear1: readonly PhaseInsight[] = [
  ...insightsMonth3,
  {
    headline: "Vitamin B12 is drifting low on metformin",
    evidence:
      "Tavril projected the threshold crossing in month 8 — starting B12 earlier than the routine lab window caught it.",
    category: "metabolic",
  },
  {
    headline: "A1c trending from 7.4 toward 6.5 over the year",
    evidence:
      "Your personalised glucose response matched the projected 12-month trajectory within 0.3 points.",
    category: "metabolic",
  },
  {
    headline: "Lisinopril cough resolved after a timing shift",
    evidence:
      "Switching the dose from evening to morning aligned with the cough disappearing from the voice log.",
    category: "cardio",
  },
];

const insightsDecade: readonly PhaseInsight[] = [
  ...insightsYear1,
  {
    headline: "86% of the decade spent in A1c time-in-range",
    evidence:
      "Continuous Tavril-guided titration kept you above the ADA TIR target for 9 of 10 years.",
    category: "metabolic",
  },
  {
    headline: "Projected +3.2 quality-adjusted years vs untreated trajectory",
    evidence:
      "Aggregate lifespan-buyback model from your twin integrated across MACE, diabetes, and depression pathways.",
    category: "other",
  },
  {
    headline: "Cardiovascular risk sitting 18% below age-matched cohort",
    evidence:
      "Ten years of home BP plus voice-vitals and lab data run through the personalised risk model.",
    category: "cardio",
  },
];

export const PHASE_SCENARIOS: Readonly<Record<DemoPhase, PhaseScenario>> =
  Object.freeze({
    "new-patient": {
      title: "Day 0 — New Patient",
      subtitle:
        "Population defaults only. Tavril is meeting you for the first time.",
      voiceLine:
        "Hi, I'm Tavril. Tell me what medications you're currently taking, and I'll start building a model of how your body responds.",
      hero: "pulse-dot",
      insights: [],
      impliedMinutes: 0,
    },
    "week-1": {
      title: "Week 1 — First Calibration",
      subtitle:
        "Seven observations in. Forty percent more personalised than the population.",
      voiceLine:
        "I'm learning how your body is responding. Already about forty percent more personalised than the population average.",
      hero: "calibration-ring-40",
      insights: [],
      impliedMinutes: 60 * 24 * 7,
    },
    "week-3": {
      title: "Week 3 — First Personal Insight",
      subtitle:
        "21 observations. Tavril flags a timing pattern only visible with personalised data.",
      voiceLine:
        "Something specific to you: your glucose curve is peaking around twenty minutes earlier than the default chart suggests.",
      hero: "calibration-ring-65",
      insights: [insightWeek3],
      impliedMinutes: 60 * 24 * 21,
    },
    "month-3": {
      title: "Month 3 — Your Twin Diverges",
      subtitle:
        "90 observations. The personalised curves are visibly different from population defaults.",
      voiceLine:
        "Your personal twin is diverging from the population model. I'm noticing faster absorption and a cleaner sleep architecture when metformin moves to dinner.",
      hero: "twin-diverges",
      insights: insightsMonth3,
      impliedMinutes: 60 * 24 * 90,
    },
    "year-1": {
      title: "Year 1 — Longitudinal Catches",
      subtitle:
        "A full year of data. Tavril catches slow-moving signals routine labs miss.",
      voiceLine:
        "A full year together. The longitudinal model caught B12 drifting earlier than routine labs would have, and the lisinopril cough resolved after a timing change.",
      hero: "longitudinal-trail",
      insights: insightsYear1,
      impliedMinutes: 60 * 24 * 365,
    },
    decade: {
      title: "Decade — Lifespan Buyback",
      subtitle:
        "Ten years of continuous personalisation. Projected +3.2 quality-adjusted life years.",
      voiceLine:
        "Ten years together. The personalised twin projects about three extra quality-adjusted years of healthy life versus the untreated trajectory.",
      hero: "lifespan-buyback",
      insights: insightsDecade,
      impliedMinutes: 60 * 24 * 365 * 10,
    },
  });

/**
 * Resolve the scenario for a given phase. Throws on unknown phases so
 * missing registrations surface loudly during wiring.
 */
export function getScenarioForPhase(phase: DemoPhase): PhaseScenario {
  const scenario = PHASE_SCENARIOS[phase];
  if (!scenario) {
    throw new Error(`[phaseScenarios] no scenario registered for "${phase}"`);
  }
  return scenario;
}
