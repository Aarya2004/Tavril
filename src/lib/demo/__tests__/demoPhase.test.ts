/**
 * Tests for the demo phase state machine.
 *
 * These tests exercise the pure helpers (nextPhase, prevPhase, phaseIndex)
 * plus the profile/scenario resolution. The React provider itself is
 * integration-tested via the `useDemoPhase` hook in a lightweight harness.
 */

import {
  DEMO_PHASES,
  DEMO_PHASE_LABELS,
  nextPhase,
  prevPhase,
  phaseIndex,
  type DemoPhase,
} from "../demoPhase";
import { getProfileForPhase, PHASE_PROFILES } from "../phaseProfiles";
import { getScenarioForPhase, PHASE_SCENARIOS } from "../phaseScenarios";

describe("DEMO_PHASES tuple", () => {
  test("contains exactly six ordered phases", () => {
    expect(DEMO_PHASES).toEqual([
      "new-patient",
      "week-1",
      "week-3",
      "month-3",
      "year-1",
      "decade",
    ]);
  });

  test("every phase has a short user-facing label", () => {
    for (const p of DEMO_PHASES) {
      expect(DEMO_PHASE_LABELS[p]).toBeTruthy();
      expect(DEMO_PHASE_LABELS[p].length).toBeLessThan(16);
    }
  });
});

describe("nextPhase / prevPhase", () => {
  test("nextPhase walks forward through every phase", () => {
    expect(nextPhase("new-patient")).toBe("week-1");
    expect(nextPhase("week-1")).toBe("week-3");
    expect(nextPhase("week-3")).toBe("month-3");
    expect(nextPhase("month-3")).toBe("year-1");
    expect(nextPhase("year-1")).toBe("decade");
  });

  test("nextPhase returns null at the final phase", () => {
    expect(nextPhase("decade")).toBeNull();
  });

  test("prevPhase walks backward through every phase", () => {
    expect(prevPhase("decade")).toBe("year-1");
    expect(prevPhase("year-1")).toBe("month-3");
    expect(prevPhase("month-3")).toBe("week-3");
    expect(prevPhase("week-3")).toBe("week-1");
    expect(prevPhase("week-1")).toBe("new-patient");
  });

  test("prevPhase returns null at the first phase", () => {
    expect(prevPhase("new-patient")).toBeNull();
  });
});

describe("phaseIndex", () => {
  test("maps each phase to its position in the tuple", () => {
    DEMO_PHASES.forEach((p, i) => {
      expect(phaseIndex(p)).toBe(i);
    });
  });

  test("defends against an unknown phase by returning 0", () => {
    // Cast through unknown so we exercise the defensive guard.
    const bogus = "mystery" as unknown as DemoPhase;
    expect(phaseIndex(bogus)).toBe(0);
  });
});

describe("getProfileForPhase", () => {
  test("returns a populated bundle for every phase", () => {
    for (const p of DEMO_PHASES) {
      const bundle = getProfileForPhase(p);
      expect(bundle).toBeDefined();
      expect(bundle.profile).toBeDefined();
      expect(bundle.pdtc).toBeDefined();
      expect(Array.isArray(bundle.symptoms)).toBe(true);
      expect(Array.isArray(bundle.voiceVitals)).toBe(true);
      expect(Array.isArray(bundle.scribeHistory)).toBe(true);
    }
  });

  test("observations grow monotonically across phases", () => {
    const counts = DEMO_PHASES.map((p) => PHASE_PROFILES[p].pdtc.nObservations);
    for (let i = 1; i < counts.length; i++) {
      expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]);
    }
  });

  test("new-patient has zero observations and empty medications", () => {
    const bundle = getProfileForPhase("new-patient");
    expect(bundle.pdtc.nObservations).toBe(0);
    expect(bundle.pdtc.isCalibrated).toBe(false);
    expect(bundle.profile.medications).toHaveLength(0);
  });

  test("week-1 profile is calibrated with a plausible shrinkage", () => {
    const bundle = getProfileForPhase("week-1");
    expect(bundle.pdtc.isCalibrated).toBe(true);
    expect(bundle.pdtc.nObservations).toBeGreaterThanOrEqual(7);
    // 40% personalization target → shrinkage reduction of roughly 0.4
    expect(bundle.pdtc.avgShrinkage).toBeGreaterThan(0);
    expect(bundle.pdtc.avgShrinkage).toBeLessThan(1);
  });

  test("symptoms grow in length with phase progression", () => {
    const lengths = DEMO_PHASES.map((p) => PHASE_PROFILES[p].symptoms.length);
    // It is fine if a phase stays flat, but it must never shrink.
    for (let i = 1; i < lengths.length; i++) {
      expect(lengths[i]).toBeGreaterThanOrEqual(lengths[i - 1]);
    }
  });

  test("deterministic — same phase always returns same reference data", () => {
    const first = getProfileForPhase("month-3");
    const second = getProfileForPhase("month-3");
    expect(first.profile.medications.length).toBe(
      second.profile.medications.length,
    );
    expect(first.pdtc.nObservations).toBe(second.pdtc.nObservations);
  });
});

describe("getScenarioForPhase", () => {
  test("every phase has a populated scenario", () => {
    for (const p of DEMO_PHASES) {
      const s = getScenarioForPhase(p);
      expect(s.title).toBeTruthy();
      expect(s.voiceLine).toBeTruthy();
      expect(Array.isArray(s.insights)).toBe(true);
    }
  });

  test("voice lines stay wellness-framed (no diagnostic claims)", () => {
    const banned = /\bcure\b|\bdiagnose\b|\bprescribe\b/i;
    for (const p of DEMO_PHASES) {
      const { voiceLine } = PHASE_SCENARIOS[p];
      expect(voiceLine).not.toMatch(banned);
    }
  });

  test("new-patient scenario surfaces zero insights", () => {
    expect(PHASE_SCENARIOS["new-patient"].insights).toHaveLength(0);
  });

  test("insights accumulate across phases", () => {
    const insightCounts = DEMO_PHASES.map(
      (p) => PHASE_SCENARIOS[p].insights.length,
    );
    // Insights must never shrink when advancing the demo narrative.
    for (let i = 1; i < insightCounts.length; i++) {
      expect(insightCounts[i]).toBeGreaterThanOrEqual(insightCounts[i - 1]);
    }
  });
});
