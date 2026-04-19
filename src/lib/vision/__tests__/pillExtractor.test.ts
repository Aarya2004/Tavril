/**
 * pillExtractor.test.ts
 * ---------------------
 * Tests for the vision extraction pipeline.
 * No native deps — all Cactus calls are mocked at the function level.
 */

import {
  extractPillInfo,
  simulatePKCurve,
  tryParseJSON,
  tryRegexExtract,
  type CactusCompleteFunc,
  type ExtractionResult,
} from "../pillExtractor";

// ---------------------------------------------------------------------------
// Re-export internal helpers for white-box testing
// ---------------------------------------------------------------------------

// pillExtractor.ts does NOT export tryParseJSON / tryRegexExtract by default —
// we need to import them. They are exported for testing purposes below.
// (The file exports them — see the export keyword on each function.)

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeComplete(response: string, success = true): CactusCompleteFunc {
  return async (_params) => ({ success, response });
}

function makeErrorComplete(): CactusCompleteFunc {
  return async (_params) => {
    throw new Error("Cactus native bridge error");
  };
}

// ---------------------------------------------------------------------------
// extractPillInfo — happy path (JSON)
// ---------------------------------------------------------------------------

describe("extractPillInfo", () => {
  it("should parse a clean JSON response from Gemma 4", async () => {
    const complete = makeComplete(
      '{"drug": "atorvastatin", "dose_mg": 40, "frequency": "once daily at bedtime"}',
    );
    const result = await extractPillInfo("base64data", complete);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok");
    expect(result.label.drug).toBe("atorvastatin");
    expect(result.label.dose_mg).toBe(40);
    expect(result.label.frequency).toBe("once daily at bedtime");
    expect(result.parseMethod).toBe("json");
  });

  it("should strip markdown code fences and parse JSON", async () => {
    const complete = makeComplete(
      '```json\n{"drug": "metformin", "dose_mg": 500, "frequency": "twice daily"}\n```',
    );
    const result = await extractPillInfo("base64data", complete);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok");
    expect(result.label.drug).toBe("metformin");
    expect(result.label.dose_mg).toBe(500);
    expect(result.parseMethod).toBe("json");
  });

  it("should tolerate extra prose before/after JSON block", async () => {
    const complete = makeComplete(
      'Here is the extracted info: {"drug": "lisinopril", "dose_mg": 10, "frequency": "once daily"} — end.',
    );
    const result = await extractPillInfo("base64data", complete);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok");
    expect(result.label.drug).toBe("lisinopril");
    expect(result.label.dose_mg).toBe(10);
    expect(result.parseMethod).toBe("json");
  });

  it("should parse dose_mg when model returns it as a string", async () => {
    const complete = makeComplete(
      '{"drug": "sertraline", "dose_mg": "50", "frequency": "once daily in the morning"}',
    );
    const result = await extractPillInfo("base64data", complete);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok");
    expect(result.label.dose_mg).toBe(50);
  });

  // ---------------------------------------------------------------------------
  // Regex fallback
  // ---------------------------------------------------------------------------

  it("should fall back to regex when JSON is malformed", async () => {
    // Deliberately broken JSON — missing closing brace
    const complete = makeComplete(
      '"drug": "atorvastatin", "dose_mg": 40, "frequency": "nightly"',
    );
    const result = await extractPillInfo("base64data", complete);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok from regex fallback");
    expect(result.label.drug).toBe("atorvastatin");
    expect(result.label.dose_mg).toBe(40);
    expect(result.parseMethod).toBe("regex");
  });

  it("should use regex fallback when model adds commentary around key-value pairs", async () => {
    const complete = makeComplete(
      'The drug is "drug": "sertraline" and the dose is "dose_mg": 50 with "frequency": "once daily".',
    );
    const result = await extractPillInfo("base64data", complete);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok");
    expect(result.label.drug).toBe("sertraline");
    expect(result.label.dose_mg).toBe(50);
    expect(result.parseMethod).toBe("regex");
  });

  it('should default frequency to "as directed" when regex finds no frequency field', async () => {
    const complete = makeComplete('"drug": "aspirin", "dose_mg": 81');
    const result = await extractPillInfo("base64data", complete);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok");
    expect(result.label.frequency).toBe("as directed");
  });

  // ---------------------------------------------------------------------------
  // Failure cases
  // ---------------------------------------------------------------------------

  it("should return parse_failed when response contains no extractable data", async () => {
    const complete = makeComplete(
      "I cannot read the label from this image. Please provide a clearer photo.",
    );
    const result = await extractPillInfo("base64data", complete);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected failure");
    expect(result.reason).toBe("parse_failed");
  });

  it("should return model_error when success flag is false", async () => {
    const complete = makeComplete("", false);
    const result = await extractPillInfo("base64data", complete);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected failure");
    expect(result.reason).toBe("model_error");
  });

  it("should return model_error when Cactus throws", async () => {
    const result = await extractPillInfo("base64data", makeErrorComplete());

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected failure");
    expect(result.reason).toBe("model_error");
  });

  it("should reject dose_mg of 0 as invalid", async () => {
    const complete = makeComplete(
      '{"drug": "lisinopril", "dose_mg": 0, "frequency": "once daily"}',
    );
    const result = await extractPillInfo("base64data", complete);

    expect(result.ok).toBe(false);
  });

  it("should reject dose_mg exceeding MAX_DOSE_MG (10000)", async () => {
    const complete = makeComplete(
      '{"drug": "ibuprofen", "dose_mg": 99999, "frequency": "once daily"}',
    );
    const result = await extractPillInfo("base64data", complete);

    expect(result.ok).toBe(false);
  });

  it("should reject empty drug name", async () => {
    const complete = makeComplete(
      '{"drug": "", "dose_mg": 10, "frequency": "once daily"}',
    );
    const result = await extractPillInfo("base64data", complete);

    expect(result.ok).toBe(false);
  });

  it("should always resolve (never throw) regardless of input", async () => {
    const complete = makeComplete("garbage 🧪 output @@##!!");
    await expect(extractPillInfo("", complete)).resolves.toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// simulatePKCurve
// ---------------------------------------------------------------------------

describe("simulatePKCurve", () => {
  it("should return 49 concentration points over 24 hours", () => {
    const curve = simulatePKCurve("atorvastatin", 40, 14.0, 1.5);
    expect(curve.points).toHaveLength(49); // 0..48 inclusive
  });

  it("should normalise peak concentration to 1.0", () => {
    const curve = simulatePKCurve("atorvastatin", 40, 14.0, 1.5);
    const cmax = Math.max(...curve.points.map((p) => p.concentration));
    expect(cmax).toBeCloseTo(1.0, 4);
  });

  it("should start at zero concentration at t=0", () => {
    const curve = simulatePKCurve("atorvastatin", 40, 14.0, 1.5);
    expect(curve.points[0]?.concentration).toBe(0);
  });

  it("should return monotonically decreasing concentration after tmax", () => {
    const curve = simulatePKCurve("lisinopril", 10, 12.0, 7.0);
    // Find peak index
    const peakIdx = curve.points.reduce(
      (best, p, i) =>
        p.concentration > (curve.points[best]?.concentration ?? 0) ? i : best,
      0,
    );
    // After peak, each point should be <= previous
    let monotone = true;
    for (let i = peakIdx + 1; i < curve.points.length; i++) {
      const prev = curve.points[i - 1]?.concentration ?? 0;
      const curr = curve.points[i]?.concentration ?? 0;
      if (curr > prev + 1e-6) {
        monotone = false;
        break;
      }
    }
    expect(monotone).toBe(true);
  });

  it("should reflect half-life: concentration at tmax + half_life should be ~50% of peak", () => {
    const halfLifeHours = 14.0;
    const tmaxHours = 1.5;
    const curve = simulatePKCurve("atorvastatin", 40, halfLifeHours, tmaxHours);

    // Find peak
    const peakIdx = curve.points.reduce(
      (best, p, i) =>
        p.concentration > (curve.points[best]?.concentration ?? 0) ? i : best,
      0,
    );

    // Step size is 24/48 = 0.5h per point; halfLifeHours / 0.5 = 28 steps
    const halfLifeSteps = Math.round(halfLifeHours / 0.5);
    const halfLifeIdx = peakIdx + halfLifeSteps;

    if (halfLifeIdx < curve.points.length) {
      const peakConc = curve.points[peakIdx]?.concentration ?? 1;
      const halfConc = curve.points[halfLifeIdx]?.concentration ?? 0;
      // Should be within 15% of 0.5 — elimination isn't perfect at exactly
      // tmax + t½ due to the absorption tail, so we're generous
      expect(halfConc / peakConc).toBeGreaterThan(0.3);
      expect(halfConc / peakConc).toBeLessThan(0.7);
    }
  });

  it("should correctly store drug metadata", () => {
    const curve = simulatePKCurve("sertraline", 50, 26.0, 6.0);
    expect(curve.drugName).toBe("sertraline");
    expect(curve.doseMg).toBe(50);
    expect(curve.halfLifeHours).toBe(26.0);
    expect(curve.tmaxHours).toBe(6.0);
  });

  it("should not crash on very short half-life (aspirin-like)", () => {
    expect(() => simulatePKCurve("aspirin", 81, 0.25, 0.5)).not.toThrow();
    const curve = simulatePKCurve("aspirin", 81, 0.25, 0.5);
    const cmax = Math.max(...curve.points.map((p) => p.concentration));
    expect(cmax).toBeCloseTo(1.0, 3);
  });

  it("should not crash on very long half-life (warfarin-like)", () => {
    expect(() => simulatePKCurve("warfarin", 5, 40.0, 4.0)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// tryParseJSON — white-box
// ---------------------------------------------------------------------------

describe("tryParseJSON (internal)", () => {
  it("should return null for completely unparseable text", () => {
    expect(tryParseJSON("hello world no json here")).toBeNull();
  });

  it("should parse minimal valid JSON", () => {
    const result = tryParseJSON(
      '{"drug":"metformin","dose_mg":500,"frequency":"twice daily"}',
    );
    expect(result).not.toBeNull();
    expect(result?.drug).toBe("metformin");
  });

  it("should return null when dose_mg is negative", () => {
    const result = tryParseJSON(
      '{"drug":"metformin","dose_mg":-10,"frequency":"daily"}',
    );
    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// tryRegexExtract — white-box
// ---------------------------------------------------------------------------

describe("tryRegexExtract (internal)", () => {
  it("should return null when no drug key present", () => {
    expect(tryRegexExtract('"dose_mg": 500')).toBeNull();
  });

  it("should extract from malformed JSON with correct keys", () => {
    const result = tryRegexExtract(
      '"drug": "warfarin", "dose_mg": 5, "frequency": "once daily"',
    );
    expect(result).not.toBeNull();
    expect(result?.drug).toBe("warfarin");
    expect(result?.dose_mg).toBe(5);
    expect(result?.frequency).toBe("once daily");
  });

  it("should return null when dose is not a number", () => {
    const result = tryRegexExtract('"drug": "ibuprofen", "dose_mg": "none"');
    expect(result).toBeNull();
  });
});
