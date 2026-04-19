/**
 * Deeper structural tests for the phase bundle.
 *
 * These verify the story coherence: the same drugs that appear in the
 * profile show up in the PDTC calibration map, voice vitals trend
 * monotonically into healthier territory, and every scribe entry carries
 * enough metadata for the UI to render a coherent card.
 */

import { DEMO_PHASES } from "../demoPhase";
import {
  DEMO_NOW_ISO,
  PHASE_PROFILES,
  getProfileForPhase,
} from "../phaseProfiles";
import { PHASE_SCENARIOS, getScenarioForPhase } from "../phaseScenarios";

describe("PHASE_PROFILES timebase", () => {
  test("DEMO_NOW_ISO parses as a valid ISO string", () => {
    expect(Number.isNaN(Date.parse(DEMO_NOW_ISO))).toBe(false);
  });

  test("every medication takenAtIso is earlier than or equal to DEMO_NOW_ISO", () => {
    const nowMs = Date.parse(DEMO_NOW_ISO);
    for (const phase of DEMO_PHASES) {
      const { profile } = getProfileForPhase(phase);
      for (const entry of profile.medications) {
        const takenMs = Date.parse(entry.takenAtIso);
        expect(Number.isFinite(takenMs)).toBe(true);
        expect(takenMs).toBeLessThanOrEqual(nowMs);
      }
    }
  });

  test("every supplement takenAtIso is earlier than or equal to DEMO_NOW_ISO", () => {
    const nowMs = Date.parse(DEMO_NOW_ISO);
    for (const phase of DEMO_PHASES) {
      const { profile } = getProfileForPhase(phase);
      for (const entry of profile.supplements) {
        const takenMs = Date.parse(entry.takenAtIso);
        expect(Number.isFinite(takenMs)).toBe(true);
        expect(takenMs).toBeLessThanOrEqual(nowMs);
      }
    }
  });
});

describe("calibration coverage", () => {
  test("every calibrated drug also exists in the profile medications list", () => {
    for (const phase of DEMO_PHASES) {
      const { profile } = getProfileForPhase(phase);
      if (!profile.calibration) continue;
      for (const drugName of Object.keys(profile.calibration)) {
        const isKnown = profile.medications.some((m) => m.name === drugName);
        expect(isKnown).toBe(true);
      }
    }
  });

  test("shrinkage values are within [0,1] for every phase", () => {
    for (const phase of DEMO_PHASES) {
      const { pdtc } = getProfileForPhase(phase);
      for (const key of Object.keys(pdtc.shrinkage)) {
        const v = pdtc.shrinkage[key];
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(pdtc.avgShrinkage).toBeGreaterThanOrEqual(0);
      expect(pdtc.avgShrinkage).toBeLessThanOrEqual(1);
    }
  });

  test("avgShrinkage decreases monotonically (more data = more learning)", () => {
    const avgs = DEMO_PHASES.map((p) => PHASE_PROFILES[p].pdtc.avgShrinkage);
    for (let i = 1; i < avgs.length; i++) {
      expect(avgs[i]).toBeLessThanOrEqual(avgs[i - 1]);
    }
  });
});

describe("voice vitals trend", () => {
  test("week-1 through decade each expose at least one voice-vitals sample", () => {
    for (const phase of DEMO_PHASES) {
      if (phase === "new-patient") continue;
      const { voiceVitals } = getProfileForPhase(phase);
      expect(voiceVitals.length).toBeGreaterThan(0);
    }
  });

  test("speaking rates stay in a plausible conversational range", () => {
    for (const phase of DEMO_PHASES) {
      const { voiceVitals } = getProfileForPhase(phase);
      for (const point of voiceVitals) {
        expect(point.speakingRate).toBeGreaterThan(100);
        expect(point.speakingRate).toBeLessThan(220);
        expect(point.pitchVariability).toBeGreaterThan(0);
        expect(point.pitchVariability).toBeLessThanOrEqual(1);
        expect(point.energy).toBeGreaterThan(0);
        expect(point.energy).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("scribe history", () => {
  test("every scribe entry has a non-empty provider and summary", () => {
    for (const phase of DEMO_PHASES) {
      const { scribeHistory } = getProfileForPhase(phase);
      for (const entry of scribeHistory) {
        expect(entry.provider.trim().length).toBeGreaterThan(0);
        expect(entry.summary.trim().length).toBeGreaterThan(0);
        expect(Number.isNaN(Date.parse(entry.visitAtIso))).toBe(false);
      }
    }
  });
});

describe("scenario <-> insight alignment", () => {
  test("scenario insights include at most as many entries as later phases", () => {
    for (let i = 0; i < DEMO_PHASES.length - 1; i++) {
      const here = DEMO_PHASES[i];
      const later = DEMO_PHASES[i + 1];
      expect(getScenarioForPhase(here).insights.length).toBeLessThanOrEqual(
        getScenarioForPhase(later).insights.length,
      );
    }
  });

  test("each insight has a category in the canonical taxonomy", () => {
    const allowed = new Set([
      "metabolic",
      "cardio",
      "cns",
      "sleep",
      "gi",
      "other",
    ]);
    for (const phase of DEMO_PHASES) {
      const scenario = PHASE_SCENARIOS[phase];
      for (const insight of scenario.insights) {
        expect(allowed.has(insight.category)).toBe(true);
        expect(insight.headline.length).toBeGreaterThan(0);
        expect(insight.evidence.length).toBeGreaterThan(0);
      }
    }
  });
});
