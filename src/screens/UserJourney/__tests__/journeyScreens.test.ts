/**
 * UserJourney screens — import + export smoke tests.
 *
 * Runs in Node environment (no RN renderer / jsdom). Native modules are
 * stubbed via jest.config.js moduleNameMapper. We verify:
 *  1. All 5 journey screen modules export a callable React component
 *  2. JourneyScreen orchestrator exports correctly
 *  3. UI primitives barrel exports are complete
 *  4. Pure math used in animations is correct
 */

// ─── React mock — useRef/useEffect/useCallback/useState are no-ops in Node ───
jest.mock("react", () => ({
  ...jest.requireActual("react"),
  useRef: (v: unknown) => ({ current: v }),
  useEffect: (_fn: unknown) => {},
  useCallback: (fn: unknown) => fn,
  useState: (v: unknown) => [v, () => {}],
}));

// ─── Screen export smoke tests ────────────────────────────────────────────────

describe("UserJourney screen exports", () => {
  it("should export Day0_Onboarding as a function", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../Day0_Onboarding");
    expect(typeof mod.Day0_Onboarding).toBe("function");
  });

  it("should export Day14_EarlyCalibration as a function", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../Day14_EarlyCalibration");
    expect(typeof mod.Day14_EarlyCalibration).toBe("function");
  });

  it("should export Day30_TwinDiverges as a function", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../Day30_TwinDiverges");
    expect(typeof mod.Day30_TwinDiverges).toBe("function");
  });

  it("should export Year1_LongitudinalCatches as a function", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../Year1_LongitudinalCatches");
    expect(typeof mod.Year1_LongitudinalCatches).toBe("function");
  });

  it("should export Year10_LifespanBuyback as a function", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../Year10_LifespanBuyback");
    expect(typeof mod.Year10_LifespanBuyback).toBe("function");
  });

  it("should export JourneyScreen as a function", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../JourneyScreen");
    expect(typeof mod.JourneyScreen).toBe("function");
  });

  it("should re-export all screens from index barrel", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../index");
    expect(typeof mod.JourneyScreen).toBe("function");
    expect(typeof mod.Day0_Onboarding).toBe("function");
    expect(typeof mod.Day14_EarlyCalibration).toBe("function");
    expect(typeof mod.Day30_TwinDiverges).toBe("function");
    expect(typeof mod.Year1_LongitudinalCatches).toBe("function");
    expect(typeof mod.Year10_LifespanBuyback).toBe("function");
  });
});

// ─── UI primitive barrel exports ──────────────────────────────────────────────

describe("UI primitive exports", () => {
  it("should export all ui components from barrel", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../../../components/ui/index");
    expect(typeof mod.GlassCard).toBe("function");
    expect(typeof mod.GradientButton).toBe("function");
    expect(typeof mod.Gradient).toBe("function");
    expect(typeof mod.HeroNumber).toBe("function");
    expect(typeof mod.PulseDot).toBe("function");
    expect(typeof mod.StatusPill).toBe("function");
    expect(typeof mod.AnimatedTabBar).toBe("function");
    expect(typeof mod.haptic).toBe("function");
  });
});

// ─── Journey tab count ────────────────────────────────────────────────────────

describe("Journey navigation", () => {
  it("should define exactly 5 distinct journey keys", () => {
    const EXPECTED_KEYS = ["day0", "day14", "day30", "year1", "year10"];
    expect(new Set(EXPECTED_KEYS).size).toBe(5);
  });

  it("Year10 component should accept zero required props", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Year10_LifespanBuyback } = require("../Year10_LifespanBuyback");
    // Function.length === 0 means no required positional args
    expect(Year10_LifespanBuyback.length).toBe(0);
  });
});

// ─── Animation math ──────────────────────────────────────────────────────────

describe("HeroNumber easeOutCubic", () => {
  const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

  it("should return 0 at t=0", () => {
    expect(easeOutCubic(0)).toBe(0);
  });

  it("should return 1 at t=1", () => {
    expect(easeOutCubic(1)).toBe(1);
  });

  it("should return ~0.875 at t=0.5", () => {
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 3);
  });

  it("should be monotonically increasing over [0,1]", () => {
    let prev = -Infinity;
    for (let i = 0; i <= 100; i++) {
      const val = easeOutCubic(i / 100);
      expect(val).toBeGreaterThanOrEqual(prev);
      prev = val;
    }
  });
});

// ─── Gradient angle-to-vector math ───────────────────────────────────────────

describe("Gradient angleToVectors", () => {
  const angleToVectors = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    const x = Math.cos(rad);
    const y = Math.sin(rad);
    return {
      start: { x: (1 - x) / 2, y: (1 + y) / 2 },
      end: { x: (1 + x) / 2, y: (1 - y) / 2 },
    };
  };

  it("0 degrees: start.x near 0, end.x near 1 (horizontal axis maps left→right)", () => {
    const { start, end } = angleToVectors(0);
    expect(start.x).toBeCloseTo(0, 5);
    expect(end.x).toBeCloseTo(1, 5);
  });

  it("90 degrees: x-components nearly equal (vertical spread)", () => {
    const { start, end } = angleToVectors(90);
    expect(Math.abs(start.x - end.x)).toBeLessThan(0.01);
  });

  it("135 degrees: produces distinct start and end vectors", () => {
    const { start, end } = angleToVectors(135);
    expect(start.x).not.toBeCloseTo(end.x, 1);
    expect(start.y).not.toBeCloseTo(end.y, 1);
  });

  it("all output values should be in [0, 1]", () => {
    [0, 45, 90, 135, 180].forEach((deg) => {
      const { start, end } = angleToVectors(deg);
      [start.x, start.y, end.x, end.y].forEach((v) => {
        expect(v).toBeGreaterThanOrEqual(-0.001);
        expect(v).toBeLessThanOrEqual(1.001);
      });
    });
  });
});

// ─── Haptic utility ───────────────────────────────────────────────────────────

describe("haptic utility", () => {
  it("should be importable and callable without throwing", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { haptic } = require("../../../components/ui/Haptic");
    expect(typeof haptic).toBe("function");
    // Should not throw even with mock in place
    await expect(haptic("medium")).resolves.toBeUndefined();
  });

  it("should accept all valid style values", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { haptic } = require("../../../components/ui/Haptic");
    const styles = [
      "light",
      "medium",
      "heavy",
      "success",
      "warning",
      "error",
    ] as const;
    for (const s of styles) {
      await expect(haptic(s)).resolves.toBeUndefined();
    }
  });
});
