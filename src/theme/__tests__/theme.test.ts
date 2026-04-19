/**
 * Theme design system — token existence + type-safety tests.
 */

import {
  Colors,
  Typography,
  Spacing,
  Radius,
  Shadow,
  Spring,
  Duration,
} from "../index";

describe("Colors", () => {
  it("should have required background tokens", () => {
    expect(Colors.bg.base).toBe("#000000");
    expect(Colors.bg.app).toBe("#0A0E27");
    expect(Colors.bg.surface).toBe("#12172E");
    expect(Colors.bg.elevated).toBe("#1A1F3A");
  });

  it("should have primary accent tokens", () => {
    expect(Colors.accent.cyan).toBe("#00D9FF");
    expect(Colors.accent.violet).toBe("#7C3AED");
  });

  it("should have semantic color tokens", () => {
    expect(Colors.semantic.success).toBe("#10F5A8");
    expect(Colors.semantic.warning).toBe("#FF6B35");
    expect(Colors.semantic.error).toBe("#FF3B5C");
  });

  it("should have text hierarchy tokens", () => {
    expect(Colors.text.primary).toBe("#FFFFFF");
    expect(Colors.text.secondary).toBe("#A0A8C0");
    expect(Colors.text.muted).toBe("#5A6080");
  });

  it("should have gradient arrays with correct lengths", () => {
    expect(Colors.gradient.primary).toHaveLength(2);
    expect(Colors.gradient.hero).toHaveLength(3);
    expect(Colors.gradient.success).toHaveLength(2);
    expect(Colors.gradient.gold).toHaveLength(2);
  });

  it("should have glass overlay tokens as rgba strings", () => {
    expect(Colors.bg.glass).toMatch(/^rgba/);
    expect(Colors.bg.glassBorder).toMatch(/^rgba/);
  });
});

describe("Typography", () => {
  it("should have hero size >= 60pt", () => {
    expect(Typography.size.hero).toBeGreaterThanOrEqual(60);
    expect(Typography.size.heroLg).toBeGreaterThanOrEqual(60);
  });

  it("should have all weight tokens as string numerals", () => {
    const weights = Object.values(Typography.weight);
    weights.forEach((w) => {
      expect(typeof w).toBe("string");
      const n = parseInt(w, 10);
      expect(n).toBeGreaterThanOrEqual(100);
      expect(n).toBeLessThanOrEqual(900);
    });
  });

  it("should have negative letter-spacing for hero numbers", () => {
    expect(Typography.tracking.heroTight).toBeLessThan(0);
    expect(Typography.tracking.tight).toBeLessThan(0);
  });

  it("should have positive letter-spacing for uppercase labels", () => {
    expect(Typography.tracking.wide).toBeGreaterThan(0);
    expect(Typography.tracking.widest).toBeGreaterThan(0);
  });
});

describe("Spacing", () => {
  it("should follow 4pt base grid", () => {
    expect(Spacing.xs % 2).toBe(0);
    expect(Spacing.sm % 4).toBe(0);
    expect(Spacing.md % 4).toBe(0);
    expect(Spacing.lg % 4).toBe(0);
  });

  it("should have ascending values", () => {
    expect(Spacing.xs).toBeLessThan(Spacing.sm);
    expect(Spacing.sm).toBeLessThan(Spacing.md);
    expect(Spacing.md).toBeLessThan(Spacing.lg);
    expect(Spacing.lg).toBeLessThan(Spacing.xl);
    expect(Spacing.xl).toBeLessThan(Spacing.xxl);
  });

  it("should have all Radius values as positive numbers", () => {
    Object.values(Radius).forEach((r) => {
      expect(r).toBeGreaterThan(0);
    });
  });

  it("should have Radius.full as very large number", () => {
    expect(Radius.full).toBeGreaterThanOrEqual(999);
  });

  it("should have shadow tokens with boxShadow strings (apothecary)", () => {
    expect(Shadow.sm.boxShadow).toBeDefined();
    expect(Shadow.glowCyan.boxShadow).toMatch(/^0 /);
    expect(Shadow.glowViolet.boxShadow).toMatch(/^0 /);
    expect(Shadow.glowMint.boxShadow).toMatch(/^0 /);
  });
});

describe("Spring animations", () => {
  it("should have all required spring presets", () => {
    expect(Spring.snappy).toBeDefined();
    expect(Spring.standard).toBeDefined();
    expect(Spring.bouncy).toBeDefined();
    expect(Spring.gentle).toBeDefined();
    expect(Spring.dramatic).toBeDefined();
  });

  it("should have positive damping and stiffness", () => {
    Object.values(Spring).forEach((s) => {
      expect(s.damping).toBeGreaterThan(0);
      expect(s.stiffness).toBeGreaterThan(0);
      expect(s.mass).toBeGreaterThan(0);
    });
  });

  it("should have snappy spring faster than dramatic", () => {
    // Higher stiffness = faster spring
    expect(Spring.snappy.stiffness).toBeGreaterThan(Spring.dramatic.stiffness);
  });
});

describe("Duration tokens", () => {
  it("should have all required duration values in ms", () => {
    expect(Duration.fast).toBeLessThan(Duration.normal);
    expect(Duration.normal).toBeLessThan(Duration.slow);
    expect(Duration.slow).toBeLessThan(Duration.dramatic);
  });

  it("should have countUp duration suitable for animation", () => {
    expect(Duration.countUp).toBeGreaterThanOrEqual(800);
    expect(Duration.countUp).toBeLessThanOrEqual(2000);
  });
});
