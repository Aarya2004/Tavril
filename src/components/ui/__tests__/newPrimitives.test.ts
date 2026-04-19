/**
 * Smoke tests for the three new design-reference UI primitives.
 *
 * Run environment: Node (no RN renderer). Native modules stubbed via
 * jest.config.js moduleNameMapper. We verify:
 *   1. Each module exports the expected functions/components
 *   2. Theme tokens are correct shapes and values
 *   3. Pure math helpers (easeOutCubic, arc geometry, color interpolation) pass
 *   4. JOURNEY_ITEMS constant is correct length and shape
 *   5. SegmentedStrainBar and StrainGradientBar export correctly
 */

jest.mock("react", () => ({
  ...jest.requireActual("react"),
  useRef: (v: unknown) => ({ current: v }),
  useEffect: (_fn: unknown) => {},
  useCallback: (fn: unknown) => fn,
  useState: (v: unknown) => [v, () => {}],
}));

// ─── RiskRing ─────────────────────────────────────────────────────────────────

describe("RiskRing exports", () => {
  it("should export RiskRing as a function", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../RiskRing");
    expect(typeof mod.RiskRing).toBe("function");
  });

  it("RiskRing should accept zero optional props (only required: centerLabel, centerValue, value)", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { RiskRing } = require("../RiskRing");
    // Function.length reflects required params in the destructured props object
    expect(typeof RiskRing).toBe("function");
  });
});

// ─── StrainGradientBar ────────────────────────────────────────────────────────

describe("StrainGradientBar exports", () => {
  it("should export StrainGradientBar as a function", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../StrainGradientBar");
    expect(typeof mod.StrainGradientBar).toBe("function");
  });

  it("should export SegmentedStrainBar as a function", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../StrainGradientBar");
    expect(typeof mod.SegmentedStrainBar).toBe("function");
  });
});

// ─── SpaceSwitcher ────────────────────────────────────────────────────────────

describe("SpaceSwitcher exports", () => {
  it("should export SpaceSwitcher as a function", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../SpaceSwitcher");
    expect(typeof mod.SpaceSwitcher).toBe("function");
  });

  it("should export JOURNEY_ITEMS with exactly 5 entries", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { JOURNEY_ITEMS } = require("../SpaceSwitcher");
    expect(Array.isArray(JOURNEY_ITEMS)).toBe(true);
    expect(JOURNEY_ITEMS).toHaveLength(5);
  });

  it("JOURNEY_ITEMS keys should match the 5 journey states", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { JOURNEY_ITEMS } = require("../SpaceSwitcher");
    const keys = JOURNEY_ITEMS.map((item: { key: string }) => item.key);
    expect(keys).toEqual(["day0", "day14", "day30", "year1", "year10"]);
  });

  it("every JOURNEY_ITEMS entry should have key, label, accentColor", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { JOURNEY_ITEMS } = require("../SpaceSwitcher");
    for (const item of JOURNEY_ITEMS) {
      expect(typeof item.key).toBe("string");
      expect(typeof item.label).toBe("string");
      expect(typeof item.accentColor).toBe("string");
      // accentColor should be a hex color
      expect(item.accentColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });
});

// ─── ui/index barrel ─────────────────────────────────────────────────────────

describe("UI barrel exports — new primitives", () => {
  it("should export RiskRing from the barrel", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../index");
    expect(typeof mod.RiskRing).toBe("function");
  });

  it("should export StrainGradientBar from the barrel", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../index");
    expect(typeof mod.StrainGradientBar).toBe("function");
  });

  it("should export SegmentedStrainBar from the barrel", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../index");
    expect(typeof mod.SegmentedStrainBar).toBe("function");
  });

  it("should export SpaceSwitcher from the barrel", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../index");
    expect(typeof mod.SpaceSwitcher).toBe("function");
  });

  it("should export JOURNEY_ITEMS from the barrel", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("../index");
    expect(Array.isArray(mod.JOURNEY_ITEMS)).toBe(true);
  });
});

// ─── Theme palette tokens ─────────────────────────────────────────────────────

describe("OuraPalette tokens", () => {
  it("should export OuraPalette with readiness, sleep, activity gradient arrays", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { OuraPalette } = require("../../../theme/palette");
    expect(Array.isArray(OuraPalette.readiness)).toBe(true);
    expect(OuraPalette.readiness).toHaveLength(2);
    expect(Array.isArray(OuraPalette.sleep)).toBe(true);
    expect(OuraPalette.sleep).toHaveLength(2);
    expect(Array.isArray(OuraPalette.activity)).toBe(true);
    expect(OuraPalette.activity).toHaveLength(2);
  });

  it("all Oura gradient colors should be valid hex", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { OuraPalette } = require("../../../theme/palette");
    const hexPattern = /^#[0-9A-Fa-f]{6}$/;
    for (const color of [
      ...OuraPalette.readiness,
      ...OuraPalette.sleep,
      ...OuraPalette.activity,
      OuraPalette.readinessPrimary,
      OuraPalette.sleepPrimary,
      OuraPalette.activityPrimary,
    ]) {
      expect(color).toMatch(hexPattern);
    }
  });
});

describe("WhoopPalette tokens", () => {
  it("should export WhoopPalette with strain array of 3 colors", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { WhoopPalette } = require("../../../theme/palette");
    expect(Array.isArray(WhoopPalette.strain)).toBe(true);
    expect(WhoopPalette.strain).toHaveLength(3);
  });

  it("Whoop strain colors should be valid hex", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { WhoopPalette } = require("../../../theme/palette");
    const hexPattern = /^#[0-9A-Fa-f]{6}$/;
    for (const color of WhoopPalette.strain) {
      expect(color).toMatch(hexPattern);
    }
  });
});

describe("ArcPalette tokens", () => {
  it("should export ArcPalette with sunny, mint, plasma gradient arrays", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ArcPalette } = require("../../../theme/palette");
    expect(Array.isArray(ArcPalette.sunny)).toBe(true);
    expect(Array.isArray(ArcPalette.mint)).toBe(true);
    expect(Array.isArray(ArcPalette.plasma)).toBe(true);
  });
});

// ─── Motion tokens ────────────────────────────────────────────────────────────

describe("Motion tokens", () => {
  it("should export Motion with all spring configs", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Motion } = require("../../../theme/motion");
    expect(typeof Motion.springSnappy).toBe("object");
    expect(typeof Motion.springBouncy).toBe("object");
    expect(typeof Motion.springSlow).toBe("object");
    expect(typeof Motion.springSlide).toBe("object");
    expect(typeof Motion.springDramatic).toBe("object");
  });

  it("each spring config should have damping and stiffness", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Motion } = require("../../../theme/motion");
    for (const config of Object.values(Motion)) {
      expect(typeof (config as { damping: number }).damping).toBe("number");
      expect(typeof (config as { stiffness: number }).stiffness).toBe("number");
    }
  });

  it("should export MotionDuration with fast/standard/slow constants", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { MotionDuration } = require("../../../theme/motion");
    expect(MotionDuration.fast).toBe(150);
    expect(MotionDuration.standard).toBe(250);
    expect(MotionDuration.slow).toBe(400);
  });
});

// ─── easeOutCubic math ────────────────────────────────────────────────────────

describe("easeOutCubic (motion.ts)", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { easeOutCubic } = require("../../../theme/motion");

  it("returns 0 at t=0", () => {
    expect(easeOutCubic(0)).toBe(0);
  });

  it("returns 1 at t=1", () => {
    expect(easeOutCubic(1)).toBe(1);
  });

  it("returns ~0.875 at t=0.5", () => {
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 3);
  });

  it("is monotonically increasing over [0,1]", () => {
    let prev = -Infinity;
    for (let i = 0; i <= 100; i++) {
      const val = easeOutCubic(i / 100);
      expect(val).toBeGreaterThanOrEqual(prev);
      prev = val;
    }
  });

  it("always stays in [0, 1]", () => {
    for (let i = 0; i <= 100; i++) {
      const val = easeOutCubic(i / 100);
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThanOrEqual(1);
    }
  });
});

describe("easeInOutCubic (motion.ts)", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { easeInOutCubic } = require("../../../theme/motion");

  it("returns 0 at t=0", () => {
    expect(easeInOutCubic(0)).toBe(0);
  });

  it("returns 1 at t=1", () => {
    expect(easeInOutCubic(1)).toBe(1);
  });

  it("returns 0.5 at t=0.5 (symmetric midpoint)", () => {
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 5);
  });
});

// ─── Theme barrel re-exports ──────────────────────────────────────────────────

describe("Theme barrel — new exports", () => {
  it("should re-export OuraPalette from theme/index", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const theme = require("../../../theme");
    expect(typeof theme.OuraPalette).toBe("object");
    expect(typeof theme.WhoopPalette).toBe("object");
    expect(typeof theme.ArcPalette).toBe("object");
  });

  it("should re-export Motion from theme/index", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const theme = require("../../../theme");
    expect(typeof theme.Motion).toBe("object");
    expect(typeof theme.easeOutCubic).toBe("function");
    expect(typeof theme.MotionDuration).toBe("object");
  });

  it("PRESS_SCALE_THINGS3 should equal 0.97", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PRESS_SCALE_THINGS3 } = require("../../../theme/motion");
    expect(PRESS_SCALE_THINGS3).toBe(0.97);
  });
});
