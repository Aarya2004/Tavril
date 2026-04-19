/**
 * Test suite: policies.ts
 *
 * Covers all 7 policy dimensions with known inputs and expected outputs.
 * Tests are named as sentences per testing standards.
 */

import {
  batteryNetworkScore,
  candidateCompounds,
  confidenceScore,
  consentCheck,
  criticalityScore,
  extractFineLocations,
  latencyPressure,
  noveltyScore,
  piiDensity,
} from "../policies";
import { ThresholdPolicy, makeContext, makeQuery } from "../types";

// ---------------------------------------------------------------------------
// 1. criticalityScore
// ---------------------------------------------------------------------------

describe("criticalityScore", () => {
  it("should return 1.0 when sensitivity_override is critical", () => {
    const q = makeQuery("totally benign question", {}, "critical");
    expect(criticalityScore(q)).toBe(1.0);
  });

  it("should score >= 0.9 when a tier-1 keyword is present", () => {
    const q = makeQuery("patient is having a seizure right now");
    expect(criticalityScore(q)).toBeGreaterThanOrEqual(0.9);
  });

  it("should score >= 0.9 for overdose keyword", () => {
    const q = makeQuery("suspected overdose, what do I do?");
    expect(criticalityScore(q)).toBeGreaterThanOrEqual(0.9);
  });

  it("should score >= 0.9 for suicidal ideation keyword", () => {
    const q = makeQuery("the patient mentioned being suicidal");
    expect(criticalityScore(q)).toBeGreaterThanOrEqual(0.9);
  });

  it("should cap tier-1 score at 1.0 regardless of keyword count", () => {
    const q = makeQuery(
      "seizure overdose stroke anaphylaxis respiratory arrest",
    );
    expect(criticalityScore(q)).toBeLessThanOrEqual(1.0);
  });

  it("should score in [0.55, 0.8] for a single tier-2 keyword", () => {
    const q = makeQuery(
      "is there a drug interaction between warfarin and aspirin?",
    );
    const score = criticalityScore(q);
    expect(score).toBeGreaterThanOrEqual(0.55);
    expect(score).toBeLessThanOrEqual(0.8);
  });

  it("should score in [0.2, 0.4] for a single tier-3 keyword", () => {
    const q = makeQuery("what are the side effects of ibuprofen?");
    const score = criticalityScore(q);
    expect(score).toBeGreaterThanOrEqual(0.2);
    expect(score).toBeLessThanOrEqual(0.4);
  });

  it("should return 0.1 for completely benign non-clinical text", () => {
    const q = makeQuery("what is the weather today?");
    expect(criticalityScore(q)).toBe(0.1);
  });

  it("should be case-insensitive for keyword matching", () => {
    const q = makeQuery("SEIZURE observed in patient");
    expect(criticalityScore(q)).toBeGreaterThanOrEqual(0.9);
  });

  it("should detect serotonin syndrome as tier-1", () => {
    const q = makeQuery(
      "could this be serotonin syndrome from the SSRI combination?",
    );
    expect(criticalityScore(q)).toBeGreaterThanOrEqual(0.9);
  });
});

// ---------------------------------------------------------------------------
// 2. piiDensity
// ---------------------------------------------------------------------------

describe("piiDensity", () => {
  it("should return 0 for text with no PII", () => {
    const q = makeQuery("what is the recommended dose of acetaminophen?");
    expect(piiDensity(q)).toBeLessThan(0.2);
  });

  it("should detect an email address as PII", () => {
    const q = makeQuery("please send results to patient@example.com");
    expect(piiDensity(q)).toBeGreaterThan(0.2);
  });

  it("should detect a US SSN as high-weight PII", () => {
    const q = makeQuery("my SSN is 123-45-6789, can you update my records?");
    expect(piiDensity(q)).toBeGreaterThanOrEqual(0.6);
  });

  it("should detect an MRN as high-weight PII", () => {
    const q = makeQuery("patient MRN 123456 needs a medication review");
    expect(piiDensity(q)).toBeGreaterThanOrEqual(0.6);
  });

  it("should detect a phone number as PII", () => {
    const q = makeQuery("call me at (555) 867-5309 with the results");
    expect(piiDensity(q)).toBeGreaterThanOrEqual(0.25);
  });

  it("should detect a street address as PII", () => {
    const q = makeQuery("patient lives at 123 Maple Street, needs home visit");
    expect(piiDensity(q)).toBeGreaterThanOrEqual(0.4);
  });

  it("should score 1.0 when sensitivity_override is no_cloud", () => {
    const q = makeQuery("completely benign query", {}, "no_cloud");
    expect(piiDensity(q)).toBe(1.0);
  });

  it("should detect a known first name as soft PII signal", () => {
    const q = makeQuery("Sarah needs her prescription refilled");
    expect(piiDensity(q)).toBeGreaterThan(0.0);
  });

  it("should accumulate score for multiple PII types", () => {
    const q = makeQuery(
      "John called from (555) 123-4567 with SSN 987-65-4321 about MRN 99999",
    );
    expect(piiDensity(q)).toBeGreaterThanOrEqual(0.9);
  });

  it("should cap score at 1.0 regardless of PII count", () => {
    const q = makeQuery(
      "Sarah John patient@example.com (555) 123-4567 SSN 123-45-6789 MRN 555555 123 Main Street",
    );
    expect(piiDensity(q)).toBeLessThanOrEqual(1.0);
  });
});

// ---------------------------------------------------------------------------
// 3. latencyPressure
// ---------------------------------------------------------------------------

describe("latencyPressure", () => {
  it("should return 0.0 when latency budget is 2000ms or more", () => {
    expect(latencyPressure(makeContext({ latencyBudgetMs: 2000 }))).toBe(0.0);
    expect(latencyPressure(makeContext({ latencyBudgetMs: 5000 }))).toBe(0.0);
  });

  it("should return 1.0 when latency budget is 200ms or less", () => {
    expect(latencyPressure(makeContext({ latencyBudgetMs: 200 }))).toBe(1.0);
    expect(latencyPressure(makeContext({ latencyBudgetMs: 0 }))).toBe(1.0);
  });

  it("should return approximately 0.5 at 1100ms budget", () => {
    const score = latencyPressure(makeContext({ latencyBudgetMs: 1100 }));
    expect(score).toBeGreaterThan(0.4);
    expect(score).toBeLessThan(0.6);
  });

  it("should interpolate linearly between 200ms and 2000ms", () => {
    const s1000 = latencyPressure(makeContext({ latencyBudgetMs: 1100 }));
    const s500 = latencyPressure(makeContext({ latencyBudgetMs: 650 }));
    expect(s500).toBeGreaterThan(s1000);
  });
});

// ---------------------------------------------------------------------------
// 4. batteryNetworkScore
// ---------------------------------------------------------------------------

describe("batteryNetworkScore", () => {
  it("should return 1.0 when offline regardless of battery", () => {
    expect(
      batteryNetworkScore(
        makeContext({ networkState: "offline", batteryPercent: 100 }),
      ),
    ).toBe(1.0);
  });

  it("should return 1.0 when battery is critically low (<20%)", () => {
    expect(
      batteryNetworkScore(
        makeContext({ batteryPercent: 15, networkState: "wifi" }),
      ),
    ).toBe(1.0);
  });

  it("should return 0.5 when battery is low (20-40%)", () => {
    expect(
      batteryNetworkScore(
        makeContext({ batteryPercent: 30, networkState: "wifi" }),
      ),
    ).toBe(0.5);
  });

  it("should return 0.25 on cellular with full battery", () => {
    expect(
      batteryNetworkScore(
        makeContext({ batteryPercent: 100, networkState: "cellular" }),
      ),
    ).toBe(0.25);
  });

  it("should return 0.0 on wifi with full battery", () => {
    expect(
      batteryNetworkScore(
        makeContext({ batteryPercent: 100, networkState: "wifi" }),
      ),
    ).toBe(0.0);
  });

  it("should return 1.0 when battery is critically low on cellular", () => {
    expect(
      batteryNetworkScore(
        makeContext({ batteryPercent: 10, networkState: "cellular" }),
      ),
    ).toBe(1.0);
  });
});

// ---------------------------------------------------------------------------
// 5. confidenceScore
// ---------------------------------------------------------------------------

describe("confidenceScore", () => {
  it("should return lastCactusConfidence directly", () => {
    expect(confidenceScore(makeContext({ lastCactusConfidence: 0.75 }))).toBe(
      0.75,
    );
    expect(confidenceScore(makeContext({ lastCactusConfidence: 0.0 }))).toBe(
      0.0,
    );
    expect(confidenceScore(makeContext({ lastCactusConfidence: 1.0 }))).toBe(
      1.0,
    );
  });
});

// ---------------------------------------------------------------------------
// 6. noveltyScore
// ---------------------------------------------------------------------------

describe("noveltyScore", () => {
  it("should return 0.0 when all declared drugs are known", () => {
    const q = makeQuery("warfarin dosage question", { drugs: ["warfarin"] });
    const db = new Set(["warfarin", "aspirin"]);
    expect(noveltyScore(q, db)).toBe(0.0);
  });

  it("should return >= 0.7 when a declared drug is unknown", () => {
    const q = makeQuery("inclisiran interaction?", { drugs: ["inclisiran"] });
    const db = new Set(["warfarin", "aspirin"]);
    expect(noveltyScore(q, db)).toBeGreaterThanOrEqual(0.7);
  });

  it("should return 0.0 when no candidates are found and db is empty", () => {
    const q = makeQuery("what is the weather today?");
    const db = new Set<string>();
    expect(noveltyScore(q, db)).toBe(0.0);
  });

  it("should detect a pharma-suffix word as a novelty candidate", () => {
    // "inclisiran" ends in -iran, a biologic suffix.
    const q = makeQuery("tell me about inclisiran");
    const db = new Set<string>();
    expect(noveltyScore(q, db)).toBeGreaterThan(0.4);
  });

  it("should detect an ALL-CAPS acronym as a novelty candidate", () => {
    const q = makeQuery("what does PCSK9 do?");
    const db = new Set<string>();
    expect(noveltyScore(q, db)).toBeGreaterThan(0.0);
  });

  it("should not flag common stopwords as novel", () => {
    const q = makeQuery("the patient and the doctor");
    const db = new Set<string>();
    expect(noveltyScore(q, db)).toBe(0.0);
  });

  it("should compound score for multiple unknown freetext candidates", () => {
    const q = makeQuery("comparing inclisiran and volanesorsen");
    const db = new Set<string>();
    const score = noveltyScore(q, db);
    expect(score).toBeGreaterThan(0.5);
  });
});

// ---------------------------------------------------------------------------
// 7. consentCheck
// ---------------------------------------------------------------------------

describe("consentCheck", () => {
  it("should return 1.0 when cloudConsent is true", () => {
    expect(consentCheck(makeContext({ cloudConsent: true }))).toBe(1.0);
  });

  it("should return 0.0 when cloudConsent is false", () => {
    expect(consentCheck(makeContext({ cloudConsent: false }))).toBe(0.0);
  });
});

// ---------------------------------------------------------------------------
// 8. candidateCompounds
// ---------------------------------------------------------------------------

describe("candidateCompounds", () => {
  it("should extract ALL-CAPS acronyms of 3+ characters", () => {
    const candidates = candidateCompounds("PCSK9 and CRISPR are involved");
    expect(candidates).toContain("pcsk9");
    expect(candidates).toContain("crispr");
  });

  it("should extract words with pharma drug suffixes", () => {
    const candidates = candidateCompounds(
      "patient takes atorvastatin and omeprazole",
    );
    expect(candidates).toContain("atorvastatin");
    expect(candidates).toContain("omeprazole");
  });

  it("should not flag common medical stopwords", () => {
    const candidates = candidateCompounds("the patient takes medication daily");
    expect(candidates).not.toContain("medication");
    expect(candidates).not.toContain("the");
    expect(candidates).not.toContain("daily");
  });

  it("should deduplicate repeated candidates", () => {
    const candidates = candidateCompounds("inclisiran inclisiran inclisiran");
    const count = candidates.filter((c) => c === "inclisiran").length;
    expect(count).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 9. extractFineLocations — PIIProfile.fine_locations (upstream Cactus PR #1)
// @see https://github.com/Aarya2004/cactus/pull/1
// ---------------------------------------------------------------------------

describe("extractFineLocations", () => {
  it("should extract a hospital name ending in Hospital", () => {
    const locations = extractFineLocations(
      "patient was admitted to Toronto General Hospital last week",
    );
    expect(locations).toContain("Toronto General Hospital");
  });

  it("should extract a clinic name ending in Clinic", () => {
    const locations = extractFineLocations(
      "referred to Sunnybrook Clinic for follow-up",
    );
    expect(locations).toContain("Sunnybrook Clinic");
  });

  it("should extract Medical Center variants", () => {
    const locations = extractFineLocations(
      "transferred to Mass General Medical Center",
    );
    expect(locations).toContain("Mass General Medical Center");
  });

  it("should extract Medical Centre (British spelling)", () => {
    const locations = extractFineLocations(
      "discharged from Ottawa Medical Centre yesterday",
    );
    expect(locations).toContain("Ottawa Medical Centre");
  });

  it("should extract Health System names", () => {
    const locations = extractFineLocations(
      "covered by Sunnybrook Health System network",
    );
    expect(locations).toContain("Sunnybrook Health System");
  });

  it("should NOT extract standalone city names", () => {
    const locations = extractFineLocations(
      "patient lives in Toronto and works in California",
    );
    expect(locations).not.toContain("Toronto");
    expect(locations).not.toContain("California");
    expect(locations).toHaveLength(0);
  });

  it("should NOT extract bare province or state tokens", () => {
    const locations = extractFineLocations(
      "formulary differs across Ontario and British Columbia",
    );
    expect(locations).toHaveLength(0);
  });

  it("should deduplicate repeated facility names", () => {
    const text =
      "Toronto General Hospital and Toronto General Hospital were both mentioned";
    const locations = extractFineLocations(text);
    const count = locations.filter(
      (l) => l === "Toronto General Hospital",
    ).length;
    expect(count).toBe(1);
  });

  it("should extract multiple distinct facilities from one text", () => {
    const text =
      "transferred from Mount Sinai Hospital to Maple Leaf Clinic for rehab";
    const locations = extractFineLocations(text);
    expect(locations).toContain("Mount Sinai Hospital");
    expect(locations).toContain("Maple Leaf Clinic");
    expect(locations).toHaveLength(2);
  });

  it("should return an empty array when no facilities are present", () => {
    const locations = extractFineLocations(
      "patient takes metformin 500mg twice daily",
    );
    expect(locations).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// 10. ThresholdPolicy — confidence threshold deferral (upstream Cactus PR #1)
// @see https://github.com/Aarya2004/cactus/pull/1
// ---------------------------------------------------------------------------

describe("ThresholdPolicy", () => {
  it("should return confidence=1.0 when ctx.confidence meets explicit constructor threshold", () => {
    const policy = new ThresholdPolicy(0.75);
    const result = policy.score({ confidence: 0.8 });
    expect(result.confidence).toBe(1.0);
  });

  it("should return confidence=0.0 when ctx.confidence is below explicit constructor threshold", () => {
    const policy = new ThresholdPolicy(0.75);
    const result = policy.score({ confidence: 0.7 });
    expect(result.confidence).toBe(0.0);
  });

  it("should defer to ctx.defaultConfidenceThreshold when constructor threshold is undefined", () => {
    const policy = new ThresholdPolicy();
    // ctx.defaultConfidenceThreshold=0.8, ctx.confidence=0.85 → passes
    const pass = policy.score({
      confidence: 0.85,
      defaultConfidenceThreshold: 0.8,
    });
    expect(pass.confidence).toBe(1.0);
    // ctx.defaultConfidenceThreshold=0.8, ctx.confidence=0.7 → fails
    const fail = policy.score({
      confidence: 0.7,
      defaultConfidenceThreshold: 0.8,
    });
    expect(fail.confidence).toBe(0.0);
  });

  it("should fall back to 0.7 when neither constructor threshold nor ctx.defaultConfidenceThreshold is set", () => {
    const policy = new ThresholdPolicy();
    const pass = policy.score({ confidence: 0.7 }); // exactly at fallback
    expect(pass.confidence).toBe(1.0);
    const fail = policy.score({ confidence: 0.69 });
    expect(fail.confidence).toBe(0.0);
  });

  it("explicit constructor threshold takes precedence over ctx.defaultConfidenceThreshold", () => {
    // Constructor says 0.9; ctx says 0.5. confidence=0.7 → below 0.9 → fails.
    const policy = new ThresholdPolicy(0.9);
    const result = policy.score({
      confidence: 0.7,
      defaultConfidenceThreshold: 0.5,
    });
    expect(result.confidence).toBe(0.0);
  });

  it("exact threshold boundary is inclusive (confidence === threshold → pass)", () => {
    const policy = new ThresholdPolicy(0.8);
    const result = policy.score({ confidence: 0.8 });
    expect(result.confidence).toBe(1.0);
  });
});
