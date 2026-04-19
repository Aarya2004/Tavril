/**
 * ParallelCurves smoke tests.
 *
 * We test the pure logic layer (curveData) thoroughly and the component
 * tree shallowly — no native driver or SVG rendering in Jest/Node.
 *
 * Arrange-Act-Assert throughout. Tests read as sentences.
 */

import {
  RESTAURANT_CURVES,
  MEAL_LABEL,
  VOICE_TEXT,
  LATENCY_MS,
  type CurveSpec,
  type CurvePoint,
} from "../curveData";

// ---------------------------------------------------------------------------
// curveData — deterministic shape tests
// ---------------------------------------------------------------------------

describe("RESTAURANT_CURVES", () => {
  it("should export exactly 4 curves", () => {
    expect(RESTAURANT_CURVES).toHaveLength(4);
  });

  it("should have the correct curve ids in order", () => {
    const ids = RESTAURANT_CURVES.map((c) => c.id);
    expect(ids).toEqual(["glucose", "amlodipine", "metformin", "insulin"]);
  });

  it("should have 73 points per curve (0..12h every 10min)", () => {
    RESTAURANT_CURVES.forEach((curve) => {
      expect(curve.points).toHaveLength(73);
    });
  });

  it("should start every curve at t=0", () => {
    RESTAURANT_CURVES.forEach((curve) => {
      expect(curve.points[0]!.t).toBe(0);
    });
  });

  it("should end every curve at t=12 hours", () => {
    RESTAURANT_CURVES.forEach((curve) => {
      const last = curve.points[curve.points.length - 1]!;
      expect(last.t).toBeCloseTo(12, 5);
    });
  });

  it("should keep all y values within normalised [0, 1] range", () => {
    RESTAURANT_CURVES.forEach((curve) => {
      curve.points.forEach((pt) => {
        expect(pt.y).toBeGreaterThanOrEqual(0);
        expect(pt.y).toBeLessThanOrEqual(1);
      });
    });
  });

  it("should have monotonically increasing t values", () => {
    RESTAURANT_CURVES.forEach((curve) => {
      for (let i = 1; i < curve.points.length; i++) {
        expect(curve.points[i]!.t).toBeGreaterThan(curve.points[i - 1]!.t);
      }
    });
  });
});

// ---------------------------------------------------------------------------
// Glucose curve — fat-delayed absorption shape
// ---------------------------------------------------------------------------

describe("glucose curve", () => {
  const glucose = RESTAURANT_CURVES.find((c) => c.id === "glucose")!;

  it("should exist", () => {
    expect(glucose).toBeDefined();
  });

  it("should start near fasting baseline (y ≈ 0.45)", () => {
    // First point is at t=0, before meal absorption begins
    const y0 = glucose.points[0]!.y;
    expect(y0).toBeGreaterThanOrEqual(0.4);
    expect(y0).toBeLessThanOrEqual(0.55);
  });

  it("should peak above 0.85 (normalised 187/200 mg/dL) within first 4h", () => {
    // Fat-delayed peak at ~2.3h (point index ~14 of 73)
    const first4h = glucose.points.filter((p) => p.t <= 4);
    const peak = Math.max(...first4h.map((p) => p.y));
    expect(peak).toBeGreaterThan(0.85);
  });

  it("should recover toward baseline after the peak", () => {
    const peakIdx = glucose.points.reduce(
      (best, pt, i) => (pt.y > glucose.points[best]!.y ? i : best),
      0,
    );
    const lastY = glucose.points[glucose.points.length - 1]!.y;
    const peakY = glucose.points[peakIdx]!.y;
    // Final value should be noticeably below peak
    expect(lastY).toBeLessThan(peakY - 0.1);
  });
});

// ---------------------------------------------------------------------------
// Amlodipine curve — CYP3A4 inhibition shape
// ---------------------------------------------------------------------------

describe("amlodipine curve", () => {
  const amlodipine = RESTAURANT_CURVES.find((c) => c.id === "amlodipine")!;

  it("should exist", () => {
    expect(amlodipine).toBeDefined();
  });

  it("should rise well above baseline within first 2 hours", () => {
    const baseline = amlodipine.points[0]!.y;
    const at2h = amlodipine.points.find((p) => p.t >= 2)!.y;
    expect(at2h).toBeGreaterThan(baseline + 0.2);
  });

  it("should remain elevated throughout 12h (72h inhibition — barely decays)", () => {
    const peak = Math.max(...amlodipine.points.map((p) => p.y));
    const last = amlodipine.points[amlodipine.points.length - 1]!.y;
    // In a 72h-inhibition scenario, <15% decay in first 12h window
    expect(last).toBeGreaterThan(peak * 0.85);
  });
});

// ---------------------------------------------------------------------------
// Metformin curve — CYP2E1 competition shape
// ---------------------------------------------------------------------------

describe("metformin curve", () => {
  const metformin = RESTAURANT_CURVES.find((c) => c.id === "metformin")!;

  it("should exist", () => {
    expect(metformin).toBeDefined();
  });

  it("should start at absorption peak (y > 0.7)", () => {
    expect(metformin.points[0]!.y).toBeGreaterThan(0.7);
  });

  it("should decrease over 12h (drug being cleared)", () => {
    const first = metformin.points[0]!.y;
    const last = metformin.points[metformin.points.length - 1]!.y;
    expect(last).toBeLessThan(first);
  });

  it("should never reach zero (wine slows clearance — drug lingers)", () => {
    const minY = Math.min(...metformin.points.map((p) => p.y));
    expect(minY).toBeGreaterThan(0.05);
  });
});

// ---------------------------------------------------------------------------
// Insulin-on-board curve — pre-bolus shape
// ---------------------------------------------------------------------------

describe("insulin curve", () => {
  const insulin = RESTAURANT_CURVES.find((c) => c.id === "insulin")!;

  it("should exist", () => {
    expect(insulin).toBeDefined();
  });

  it("should have near-zero IOB at t=0 (bolus not yet given)", () => {
    // Bolus at 0.25h; first point at t=0 should be minimal
    expect(insulin.points[0]!.y).toBeLessThan(0.1);
  });

  it("should peak above 0.6 (meaningful bolus coverage)", () => {
    const peak = Math.max(...insulin.points.map((p) => p.y));
    expect(peak).toBeGreaterThan(0.6);
  });

  it("should decline to near zero by end of 12h window", () => {
    const last = insulin.points[insulin.points.length - 1]!.y;
    expect(last).toBeLessThan(0.15);
  });
});

// ---------------------------------------------------------------------------
// Gradient / visual metadata
// ---------------------------------------------------------------------------

describe("curve visual metadata", () => {
  it("should have distinct colors for all 4 curves", () => {
    const colors = RESTAURANT_CURVES.map((c) => c.color);
    const unique = new Set(colors);
    expect(unique.size).toBe(4);
  });

  it("should have gradient start and end defined for all curves", () => {
    RESTAURANT_CURVES.forEach((curve) => {
      expect(curve.gradientStart).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(curve.gradientEnd).toMatch(/^#[0-9A-Fa-f]{6}$/);
    });
  });

  it("should have non-empty label, context, and peakLabel for all curves", () => {
    RESTAURANT_CURVES.forEach((curve) => {
      expect(curve.label.length).toBeGreaterThan(0);
      expect(curve.context.length).toBeGreaterThan(0);
      expect(curve.peakLabel.length).toBeGreaterThan(0);
    });
  });
});

// ---------------------------------------------------------------------------
// Module-level constants
// ---------------------------------------------------------------------------

describe("module constants", () => {
  it("should export a non-empty MEAL_LABEL", () => {
    expect(MEAL_LABEL.length).toBeGreaterThan(0);
  });

  it("should export VOICE_TEXT mentioning the bolus and grapefruit", () => {
    expect(VOICE_TEXT.toLowerCase()).toContain("bolus");
    expect(VOICE_TEXT.toLowerCase()).toContain("grapefruit");
  });

  it("should export LATENCY_MS under 1000ms (beats the 1s spec)", () => {
    expect(LATENCY_MS).toBeLessThan(1000);
    expect(LATENCY_MS).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Point structure integrity
// ---------------------------------------------------------------------------

describe("CurvePoint structure", () => {
  it("should have numeric t and y on every point of every curve", () => {
    RESTAURANT_CURVES.forEach((curve: CurveSpec) => {
      curve.points.forEach((pt: CurvePoint) => {
        expect(typeof pt.t).toBe("number");
        expect(typeof pt.y).toBe("number");
        expect(Number.isFinite(pt.t)).toBe(true);
        expect(Number.isFinite(pt.y)).toBe(true);
      });
    });
  });
});
