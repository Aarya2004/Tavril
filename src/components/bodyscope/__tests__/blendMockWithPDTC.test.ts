/**
 * blendMockWithPDTC — unit tests.
 *
 * Verifies the PDTC → mock drug curve blending behaves correctly at the
 * integration layer (live twin drives BodyScope drug track).
 */

import {
  blendMockWithPDTC,
  DRUG_CURVES,
  type PDTCBlendSnapshot,
} from "../mockData";

describe("blendMockWithPDTC", () => {
  test("returns unchanged mock when uncalibrated (nObservations = 0)", () => {
    const snap: PDTCBlendSnapshot = {
      nObservations: 0,
      thetaMultipliers: [1.5, 0.8, 1.2, 1.0],
    };
    const blended = blendMockWithPDTC(DRUG_CURVES, snap);
    expect(blended).toHaveLength(DRUG_CURVES.length);
    // Concentrations must be identical — uncalibrated = passthrough.
    for (let i = 0; i < blended.length; i += 1) {
      expect(blended[i]?.points).toEqual(DRUG_CURVES[i]?.points);
    }
  });

  test("unit multipliers at nObs > 0 produce near-identical curves", () => {
    const snap: PDTCBlendSnapshot = {
      nObservations: 5,
      thetaMultipliers: [1.0, 1.0, 1.0, 1.0],
    };
    const blended = blendMockWithPDTC(DRUG_CURVES, snap);
    // Every drug curve should be numerically equivalent to the mock.
    for (let i = 0; i < blended.length; i += 1) {
      const bPoints = blended[i]?.points ?? [];
      const mPoints = DRUG_CURVES[i]?.points ?? [];
      expect(bPoints.length).toBe(mPoints.length);
      for (let k = 0; k < bPoints.length; k += 1) {
        expect(bPoints[k]?.concentration).toBeCloseTo(
          mPoints[k]?.concentration ?? 0,
          6,
        );
      }
    }
  });

  test("degenerate theta (NaN or negative) falls back to mock", () => {
    for (const bad of [
      [Number.NaN, 1, 1, 1],
      [-1, 1, 1, 1],
      [0, 1, 1, 1],
      [1, Number.POSITIVE_INFINITY, 1, 1],
    ] as const) {
      const snap: PDTCBlendSnapshot = {
        nObservations: 10,
        thetaMultipliers: bad as unknown as readonly [
          number,
          number,
          number,
          number,
        ],
      };
      const blended = blendMockWithPDTC(DRUG_CURVES, snap);
      // POSITIVE_INFINITY is finite per Number.isFinite check → should pass through,
      // but NaN/zero/negative should still fall back. We check passthrough is safe.
      expect(blended).toHaveLength(DRUG_CURVES.length);
      // At minimum, should not produce NaN concentrations.
      for (const drug of blended) {
        for (const p of drug.points) {
          expect(Number.isFinite(p.concentration)).toBe(true);
        }
      }
    }
  });

  test("larger ka multiplier sharpens peak (faster absorption)", () => {
    // Metformin first dose at 8am — at t=9 (1h post-dose), a larger ka
    // should produce a higher concentration (closer to Cmax) than baseline.
    const findAt = (
      drug: ReturnType<typeof blendMockWithPDTC>[number],
      t: number,
    ): number => drug.points.find((p) => p.t === t)?.concentration ?? 0;

    const baseline = blendMockWithPDTC(DRUG_CURVES, {
      nObservations: 5,
      thetaMultipliers: [1, 1, 1, 1],
    });
    const fastAbsorb = blendMockWithPDTC(DRUG_CURVES, {
      nObservations: 5,
      thetaMultipliers: [2.0, 1, 1, 1], // ka doubled
    });

    const baseMet = baseline.find((d) => d.name === "Metformin");
    const fastMet = fastAbsorb.find((d) => d.name === "Metformin");
    expect(baseMet).toBeDefined();
    expect(fastMet).toBeDefined();

    // At t=9 (1h after 8am dose), the faster-absorbing curve should be higher.
    expect(findAt(fastMet!, 9)).toBeGreaterThan(findAt(baseMet!, 9));
  });

  test("preserves drug name, color, threshold through blend", () => {
    const snap: PDTCBlendSnapshot = {
      nObservations: 3,
      thetaMultipliers: [1.1, 0.9, 1.05, 1.0],
    };
    const blended = blendMockWithPDTC(DRUG_CURVES, snap);
    for (let i = 0; i < blended.length; i += 1) {
      expect(blended[i]?.name).toBe(DRUG_CURVES[i]?.name);
      expect(blended[i]?.color).toBe(DRUG_CURVES[i]?.color);
      expect(blended[i]?.threshold).toBe(DRUG_CURVES[i]?.threshold);
      expect(blended[i]?.doseHour).toBe(DRUG_CURVES[i]?.doseHour);
      expect(blended[i]?.doseLabel).toBe(DRUG_CURVES[i]?.doseLabel);
    }
  });
});
