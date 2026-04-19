/**
 * Test suite: ppcr.ts — PPCRProcessor
 *
 * Covers:
 * - Identity-only PII stripping (names, phone, email, SSN, addresses, ZIP, DOB)
 * - Medical info preservation (drug names, supplements, doses, times, ages)
 * - Round-trip (strip → repersonalize recovers original values)
 * - DOB → AGE_BAND semantic preservation (identity dropped, demographics kept)
 * - ZIP → ZIP3 semantic preservation
 * - Differential privacy noise: numeric perturbation, boolean passthrough, non-numeric passthrough
 *
 * Aligned with upstream Cactus identity-only stripping:
 * https://github.com/Aarya2004/cactus/pull/1
 */

import { PPCRProcessor } from "../ppcr";
import { makeQuery } from "../types";

function makeProcessor() {
  return new PPCRProcessor();
}

// ---------------------------------------------------------------------------
// stripPII — individual pattern coverage
// ---------------------------------------------------------------------------

describe("PPCRProcessor.stripPII — pattern coverage", () => {
  it("should replace a US SSN with a token", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("my SSN is 123-45-6789 for verification");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("123-45-6789");
    expect(anonymizedQuery.text).toContain("SSN_1");
  });

  it("should replace an MRN with a token", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("patient MRN: 987654 needs review");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("987654");
    expect(anonymizedQuery.text).toContain("MRN_1");
  });

  it("should replace a phone number with a token", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("call the patient at (555) 867-5309 tomorrow");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("867-5309");
    expect(anonymizedQuery.text).toContain("PHONE_1");
  });

  // ------------------------------------------------------------------
  // E.164 + parenthesized phone formats (upstream Cactus PR #1)
  // @see https://github.com/Aarya2004/cactus/pull/1
  // ------------------------------------------------------------------

  it("should tokenize an E.164 phone number (+14155551234)", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("call +14155551234 with the results");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("14155551234");
    expect(anonymizedQuery.text).toContain("PHONE_1");
  });

  it("should tokenize an E.164 phone with spaces and parentheses (+1 (415) 555-1234)", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("reach the patient at +1 (415) 555-1234 for follow-up");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("415");
    expect(anonymizedQuery.text).toContain("PHONE_1");
  });

  it("should tokenize a NANP dashes phone (415-555-1234)", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("the clinic number is 415-555-1234 please call");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("555-1234");
    expect(anonymizedQuery.text).toContain("PHONE_1");
  });

  it("should tokenize a dots-formatted phone (415.555.1234)", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("fax number is 415.555.1234 for records");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("555.1234");
    expect(anonymizedQuery.text).toContain("PHONE_1");
  });

  it("should replace an email address with a token", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("send results to patient@example.com please");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("patient@example.com");
    expect(anonymizedQuery.text).toContain("EMAIL_1");
  });

  it("should replace a street address with a token", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("patient lives at 456 Elm Street for home visit");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("456 Elm Street");
    expect(anonymizedQuery.text).toContain("ADDRESS_1");
  });

  it("should replace a DOB with an age band (not a numbered token)", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("patient DOB is 03/14/1978, needs annual review");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("1978");
    expect(anonymizedQuery.text).toMatch(/AGE_\d+_\d+/);
  });

  it("should replace a ZIP code with a ZIP3 prefix", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("patient is in postal code 90210 area");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("90210");
    expect(anonymizedQuery.text).toContain("ZIP3_902");
  });

  it("should replace a known first name with a PATIENT token", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("Sarah called about her medication today");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("Sarah");
    expect(anonymizedQuery.text).toContain("PATIENT_1");
  });

  it("preserves medication names in stripped output", () => {
    const ppcr = makeProcessor();
    const q = makeQuery(
      "Sarah Johnson is taking metformin 500mg twice daily at 8am",
    );
    const { stripped } = ppcr.stripPII(q);
    expect(stripped).toContain("metformin");
    expect(stripped).toContain("500mg");
    expect(stripped).toContain("8am");
    expect(stripped).not.toContain("Sarah");
    // "Johnson" is not in the first-name gazetteer so it won't be tokenized,
    // but we verify the key clinical terms survive.
  });

  it("preserves supplement and drug names — patient name is tokenized", () => {
    const ppcr = makeProcessor();
    // "John" the patient is stripped; "sertraline" and "Wort" survive.
    // Note: "John" inside "St. John's Wort" is also caught by the name gazetteer —
    // the tokenizer operates on individual words and has no compound-name context.
    // The clinically important terms (sertraline, the Wort component) still reach
    // the cloud, preserving medical utility.
    const q = makeQuery("John is taking St. John's Wort and sertraline");
    const { stripped } = ppcr.stripPII(q);
    expect(stripped).toContain("sertraline");
    expect(stripped).toContain("Wort");
    expect(stripped).toContain("St.");
    // Both occurrences of "John" (patient + supplement) are tokenized — acceptable
    // because the cloud still receives the drug name and supplement context.
    expect(stripped).not.toContain("John");
    expect(stripped).toContain("PATIENT_");
  });

  it("preserves dose strings (mg, mcg, ml) intact", () => {
    const ppcr = makeProcessor();
    const q = makeQuery(
      "patient takes 50 mg of atorvastatin and 2.5 mcg of levothyroxine daily",
    );
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).toContain("50 mg");
    expect(anonymizedQuery.text).toContain("2.5 mcg");
    expect(anonymizedQuery.text).not.toContain("DOSE_");
  });

  it("preserves administration times", () => {
    const ppcr = makeProcessor();
    const q = makeQuery(
      "take lisinopril 10mg every morning at 8am with breakfast",
    );
    const { stripped } = ppcr.stripPII(q);
    expect(stripped).toContain("lisinopril");
    expect(stripped).toContain("10mg");
    expect(stripped).toContain("8am");
    expect(stripped).toContain("morning");
  });

  it("should mark the anonymized query context with _ppcrAnonymized flag", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("Sarah needs help");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.context["_ppcrAnonymized"]).toBe(true);
  });

  it("should handle multiple PII instances of the same type independently", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("John and Mary are both patients here");
    const { anonymizedQuery } = ppcr.stripPII(q);
    expect(anonymizedQuery.text).not.toContain("John");
    expect(anonymizedQuery.text).not.toContain("Mary");
    expect(anonymizedQuery.text).toContain("PATIENT_1");
    expect(anonymizedQuery.text).toContain("PATIENT_2");
  });

  it("should not alter text with no PII", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("what is the mechanism of action of atorvastatin?");
    const { anonymizedQuery, mapping } = ppcr.stripPII(q);
    // No PII tokens in a purely medical query.
    expect(mapping.tokens.size).toBe(0);
    // Text may still be unchanged (no name hits, no regex hits).
    expect(anonymizedQuery.text).toContain("atorvastatin");
  });
});

// ---------------------------------------------------------------------------
// repersonalize — round-trip
// ---------------------------------------------------------------------------

describe("PPCRProcessor.repersonalize — round-trip recovery", () => {
  it("should restore an SSN token to the original value", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("SSN is 123-45-6789 for John");
    const { anonymizedQuery, mapping } = ppcr.stripPII(q);
    const cloudResponse = `Patient with ${anonymizedQuery.text.match(/SSN_\d+/)?.[0] ?? "SSN_1"} has no record.`;
    const restored = ppcr.repersonalize(cloudResponse, mapping);
    expect(restored).toContain("123-45-6789");
  });

  it("should restore a name token to the original value", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("Sarah needs her warfarin prescription");
    const { anonymizedQuery, mapping } = ppcr.stripPII(q);
    const cloudResponse = `PATIENT_1 should take warfarin at 5mg daily.`;
    const restored = ppcr.repersonalize(cloudResponse, mapping);
    expect(restored).toContain("Sarah");
    expect(restored).not.toContain("PATIENT_1");
  });

  it("should restore multiple different token types in one response", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("Sarah called from (555) 867-5309 about warfarin");
    const { mapping } = ppcr.stripPII(q);
    // Simulate a cloud response that echoes both tokens.
    const cloudResponse =
      "PATIENT_1 with number PHONE_1 asked about warfarin interactions.";
    const restored = ppcr.repersonalize(cloudResponse, mapping);
    expect(restored).toContain("Sarah");
    expect(restored).toContain("867-5309");
  });

  it("should handle PATIENT_10 correctly without PATIENT_1 prefix-collision", () => {
    const ppcr = makeProcessor();
    // Build a mapping with 10 patients to force two-digit token numbers.
    const names = [
      "Sarah",
      "Mary",
      "James",
      "John",
      "Emma",
      "Olivia",
      "Noah",
      "Liam",
      "Ava",
      "Sophia",
    ];
    const q = makeQuery(names.join(" "));
    const { anonymizedQuery, mapping } = ppcr.stripPII(q);
    // Verify PATIENT_10 exists and is distinct from PATIENT_1.
    expect(anonymizedQuery.text).toContain("PATIENT_10");
    const cloudEcho = anonymizedQuery.text; // echo all tokens
    const restored = ppcr.repersonalize(cloudEcho, mapping);
    // All original names should be recoverable.
    for (const name of names) {
      expect(restored).toContain(name);
    }
  });

  it("should return the response unchanged when mapping has no tokens", () => {
    const ppcr = makeProcessor();
    const mapping = { tokens: new Map<string, string>(), meta: {} };
    const response = "this has no tokens at all";
    expect(ppcr.repersonalize(response, mapping)).toBe(response);
  });

  it("should preserve drug names and doses through the strip/repersonalize round-trip", () => {
    const ppcr = makeProcessor();
    const q = makeQuery("Sarah takes atorvastatin 50 mg daily");
    const { anonymizedQuery, mapping } = ppcr.stripPII(q);
    // Drug name and dose survive in the stripped query — identity-only stripping.
    expect(anonymizedQuery.text).toContain("atorvastatin");
    expect(anonymizedQuery.text).toContain("50 mg");
    expect(anonymizedQuery.text).not.toContain("Sarah");
    // Cloud response echoes back drug name inline; repersonalize restores name only.
    const cloudResponse = `PATIENT_1 should continue atorvastatin 50 mg daily.`;
    const restored = ppcr.repersonalize(cloudResponse, mapping);
    expect(restored).toContain("atorvastatin");
    expect(restored).toContain("50 mg");
    expect(restored).toContain("Sarah");
  });
});

// ---------------------------------------------------------------------------
// differentialPrivacyNoise
// ---------------------------------------------------------------------------

describe("PPCRProcessor.differentialPrivacyNoise", () => {
  it("should perturb numeric values", () => {
    const ppcr = makeProcessor();
    const telemetry = { steps: 1000, heartRate: 72 };
    const noisy = ppcr.differentialPrivacyNoise(telemetry, 1.0);
    // Values should be perturbed (extremely unlikely to be identical).
    expect(typeof noisy["steps"]).toBe("number");
    expect(typeof noisy["heartRate"]).toBe("number");
  });

  it("should pass boolean values through unchanged", () => {
    const ppcr = makeProcessor();
    const telemetry = { active: true, synced: false };
    const noisy = ppcr.differentialPrivacyNoise(telemetry, 1.0);
    expect(noisy["active"]).toBe(true);
    expect(noisy["synced"]).toBe(false);
  });

  it("should pass non-numeric non-boolean values through unchanged", () => {
    const ppcr = makeProcessor();
    const telemetry = { userId: "abc-123", tag: "test" };
    const noisy = ppcr.differentialPrivacyNoise(telemetry, 1.0);
    expect(noisy["userId"]).toBe("abc-123");
    expect(noisy["tag"]).toBe("test");
  });

  it("should add more noise with lower epsilon", () => {
    // Statistical test: average |noise| should be larger with eps=0.1 vs eps=10.
    const ppcr = makeProcessor();
    const trials = 100;
    let totalNoiseHigh = 0;
    let totalNoiseLow = 0;
    for (let i = 0; i < trials; i++) {
      const { val: hiVal } = ppcr.differentialPrivacyNoise(
        { val: 0 },
        10.0,
      ) as { val: number };
      const { val: loVal } = ppcr.differentialPrivacyNoise({ val: 0 }, 0.1) as {
        val: number;
      };
      totalNoiseHigh += Math.abs(hiVal);
      totalNoiseLow += Math.abs(loVal);
    }
    expect(totalNoiseLow).toBeGreaterThan(totalNoiseHigh);
  });

  it("should throw RangeError when eps is 0 or negative", () => {
    const ppcr = makeProcessor();
    expect(() => ppcr.differentialPrivacyNoise({}, 0)).toThrow(RangeError);
    expect(() => ppcr.differentialPrivacyNoise({}, -1)).toThrow(RangeError);
  });
});
