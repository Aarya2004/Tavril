/**
 * PPCR — Privacy-Preserving Cloud Routing.
 *
 * When the 7D policy decides a query should go to the cloud, PPCR rewrites
 * the query so PII is replaced with opaque tokens. Only identity information
 * is stripped (names, phone, email, SSN, addresses, ZIP, DOB). Medical
 * information — drug names, supplement names, dose strings, times, and ages —
 * is PRESERVED so the cloud LLM receives the clinical context it needs to
 * produce a useful answer.
 *
 * On the way back, `repersonalize()` swaps tokens back to the original
 * values so the patient-facing response reads naturally.
 *
 * Pure TypeScript + built-ins. No ML. Designed to run in <10ms per query.
 *
 * Aligned with upstream Cactus identity-only stripping:
 * https://github.com/Aarya2004/cactus/pull/1
 */

import { COMMON_FIRST_NAMES, PII_PATTERNS } from "./policies";
import { Query } from "./types";

// ---------------------------------------------------------------------------
// PIIMapping
// ---------------------------------------------------------------------------

/** Reversible mapping produced by stripPII(). */
export interface PIIMapping {
  /** token → original_value, e.g. "PATIENT_1" → "Sarah Johnson". */
  tokens: Map<string, string>;
  /** Anything else useful for re-personalization (age bands, zip3, etc.). */
  meta: Record<string, Record<string, string>>;
}

// ---------------------------------------------------------------------------
// Token prefixes (must match Python reference exactly)
// ---------------------------------------------------------------------------

const TOKEN_PREFIXES: Record<string, string> = {
  name: "PATIENT",
  caregiver: "CAREGIVER",
  phone: "PHONE",
  email: "EMAIL",
  ssn: "SSN",
  mrn: "MRN",
  dob: "DOB",
  zip: "ZIP",
  address: "ADDRESS",
  health_card: "HEALTHCARD",
};

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Turn a DOB like "03/14/1978" into an age-band string like "AGE_45_54". */
function ageBand(dobStr: string, today?: Date): string {
  const ref = today ?? new Date();
  const parts = dobStr.split(/[/-]/);
  if (parts.length !== 3) return "AGE_UNKNOWN";
  const month = parseInt(parts[0], 10);
  const day = parseInt(parts[1], 10);
  const year = parseInt(parts[2], 10);
  if (isNaN(month) || isNaN(day) || isNaN(year)) return "AGE_UNKNOWN";
  let age = ref.getFullYear() - year;
  if (
    ref.getMonth() + 1 < month ||
    (ref.getMonth() + 1 === month && ref.getDate() < day)
  ) {
    age -= 1;
  }
  const lower = Math.floor(age / 10) * 10;
  const upper = lower + 9;
  return `AGE_${lower}_${upper}`;
}

/** "90210" or "90210-1234" → "ZIP3_902". */
function zip3(zipStr: string): string {
  const digits = zipStr.replace(/\D/g, "");
  return digits.length >= 3 ? `ZIP3_${digits.slice(0, 3)}` : "ZIP3_XXX";
}

// ---------------------------------------------------------------------------
// PPCRProcessor
// ---------------------------------------------------------------------------

export class PPCRProcessor {
  /**
   * Identity-only stripping mode (aligned with upstream Cactus PR #1).
   *
   * Only patient-identifying information is redacted. Drug names, supplement
   * names, dose strings (e.g. "500mg"), administration times (e.g. "8am"),
   * and stated ages are preserved — the cloud LLM needs this medical context
   * to give a clinically useful answer.
   */
  constructor() {}

  // ------------------------------------------------------------------
  // stripPII
  // ------------------------------------------------------------------

  /**
   * Return `{ anonymizedQuery, stripped, mapping }` ready for cloud dispatch.
   *
   * - `anonymizedQuery` — full Query object with identity tokens substituted.
   * - `stripped` — convenience alias for `anonymizedQuery.text`.
   * - `mapping` — token→original map for repersonalization.
   *
   * Medical information (drug/supplement names, doses, times, ages) is
   * intentionally left intact. Only identity PII is tokenized.
   */
  stripPII(query: Query): {
    anonymizedQuery: Query;
    stripped: string;
    mapping: PIIMapping;
  } {
    const mapping: PIIMapping = { tokens: new Map(), meta: {} };
    const counters: Record<string, number> = Object.fromEntries(
      Object.keys(TOKEN_PREFIXES).map((k) => [k, 0]),
    );

    const nextToken = (kind: string): string => {
      counters[kind] += 1;
      return `${TOKEN_PREFIXES[kind]}_${counters[kind]}`;
    };

    /**
     * Replace all matches of `pattern` in `text` with opaque tokens.
     * If `transform` is provided it produces the replacement string directly
     * (used for DOB→AGE_BAND and ZIP→ZIP3 where we intentionally lose precision).
     */
    const substitute = (
      text: string,
      patternKey: string,
      kind: string,
      transform?: (raw: string) => string,
    ): string => {
      const pattern = new RegExp(
        PII_PATTERNS[patternKey].source,
        PII_PATTERNS[patternKey].flags.includes("i") ? "gi" : "g",
      );
      return text.replace(pattern, (original) => {
        if (transform) {
          const replacement = transform(original);
          // Store original keyed by replacement for meta purposes.
          mapping.tokens.set(replacement, original);
          return replacement;
        }
        const token = nextToken(kind);
        mapping.tokens.set(token, original);
        return token;
      });
    };

    // Order matters — apply most specific patterns first so health_card is not
    // swallowed by the generic phone regex.
    let text = query.text;
    text = substitute(text, "ssn", "ssn");
    text = substitute(text, "mrn", "mrn");
    text = substitute(text, "health_card", "health_card");
    text = substitute(text, "phone", "phone");
    text = substitute(text, "email", "email");
    text = substitute(text, "address", "address");

    // DOB → AGE_BAND. Preserve demographic approximation, drop identity.
    text = substitute(text, "dob", "dob", (raw) => {
      counters["dob"] += 1;
      const band = ageBand(raw);
      const key = `DOB_${counters["dob"]}`;
      if (!mapping.meta["age_bands"]) mapping.meta["age_bands"] = {};
      mapping.meta["age_bands"][key] = band;
      return band;
    });

    // ZIP → ZIP3.
    text = substitute(text, "zip", "zip", (raw) => {
      counters["zip"] += 1;
      const band = zip3(raw);
      const key = `ZIP_${counters["zip"]}`;
      if (!mapping.meta["zip3"]) mapping.meta["zip3"] = {};
      mapping.meta["zip3"][key] = band;
      return band;
    });

    // NOTE: doses, drug names, supplement names, times, and ages are NOT
    // stripped. The cloud LLM needs this medical context to answer correctly.
    // Only identity PII (names, phone, email, SSN, addresses, ZIP, DOB) is
    // tokenized — aligned with upstream Cactus identity-only stripping.

    // First-name replacement — done after regex PII so we don't try to replace
    // names inside a token like "PATIENT_1".
    text = this._tokenizeNames(text, mapping, counters);

    const newContext: Record<string, unknown> = {
      ...query.context,
      _ppcrAnonymized: true,
    };
    const anonymizedQuery: Query = {
      text,
      context: newContext,
      sensitivityOverride: query.sensitivityOverride,
    };

    return { anonymizedQuery, stripped: text, mapping };
  }

  private _tokenizeNames(
    text: string,
    mapping: PIIMapping,
    counters: Record<string, number>,
  ): string {
    return text.replace(/\b[A-Za-z]+\b/g, (original) => {
      if (COMMON_FIRST_NAMES.has(original.toLowerCase())) {
        counters["name"] += 1;
        const token = `${TOKEN_PREFIXES["name"]}_${counters["name"]}`;
        mapping.tokens.set(token, original);
        return token;
      }
      return original;
    });
  }

  // ------------------------------------------------------------------
  // repersonalize
  // ------------------------------------------------------------------

  /**
   * Swap tokens in the cloud response back to original values.
   * Replacements applied longest-token-first so "PATIENT_10" is not eaten
   * by a prefix match for "PATIENT_1".
   */
  repersonalize(anonResponse: string, mapping: PIIMapping): string {
    if (mapping.tokens.size === 0) return anonResponse;

    // Sort tokens by length descending to avoid prefix-collision.
    const sorted = [...mapping.tokens.keys()].sort(
      (a, b) => b.length - a.length,
    );
    let result = anonResponse;
    for (const token of sorted) {
      result = result.split(token).join(mapping.tokens.get(token) ?? token);
    }
    return result;
  }

  // ------------------------------------------------------------------
  // Differential-privacy noise (for telemetry pings, not query content)
  // ------------------------------------------------------------------

  /**
   * Return a copy of telemetry with Laplace noise added to numeric fields.
   *
   * @param telemetry — Dict of metric name → value.
   * @param eps — Privacy budget (epsilon). Lower = more noise = stronger privacy.
   *
   * Only numeric values are perturbed. Non-numeric fields are copied through
   * unchanged. Uses stdlib Math.random() with inverse-CDF Laplace sampler —
   * sufficient for hackathon-grade telemetry.
   */
  differentialPrivacyNoise(
    telemetry: Record<string, unknown>,
    eps: number = 1.0,
  ): Record<string, unknown> {
    if (eps <= 0) throw new RangeError("eps must be > 0");
    const scale = 1.0 / eps;
    const noisy: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(telemetry)) {
      if (typeof value === "boolean") {
        noisy[key] = value;
      } else if (typeof value === "number") {
        // Inverse-CDF Laplace sample.
        const u = Math.random() - 0.5;
        const noise = -scale * Math.sign(u) * Math.log(1 - 2 * Math.abs(u));
        noisy[key] = value + noise;
      } else {
        noisy[key] = value;
      }
    }

    return noisy;
  }
}
