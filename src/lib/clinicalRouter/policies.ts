/**
 * The 7 dimensions that decide how a clinical query gets routed.
 *
 * Each policy is a pure function returning a float in [0.0, 1.0].
 * All evaluation is regex + keyword only — no ML, no external calls.
 * Target: <5ms per full policy evaluation.
 *
 * 1:1 port of cactus-clinical-router/policies.py.
 */

import { Context, Query } from "./types";

// ---------------------------------------------------------------------------
// 1. Criticality — is this a life-threatening clinical query?
// ---------------------------------------------------------------------------

/** Tier 1: immediate life-threat keywords. One hit → score >= 0.9. */
export const CRITICAL_KEYWORDS_TIER1: readonly string[] = [
  "serotonin syndrome",
  "anaphylaxis",
  "anaphylactic",
  "qt prolongation",
  "qtc prolongation",
  "torsades",
  "respiratory depression",
  "respiratory arrest",
  "overdose",
  "suicidal",
  "suicide",
  "self-harm",
  "chest pain",
  "stroke",
  "heart attack",
  "myocardial infarction",
  "stevens-johnson",
  "toxic epidermal necrolysis",
  "agranulocytosis",
  "neuroleptic malignant",
  "malignant hyperthermia",
  "severe bleeding",
  "hemorrhage",
  "sepsis",
  "septic shock",
  "hypoglycemia",
  "diabetic ketoacidosis",
  "dka",
  "unconscious",
  "can't breathe",
  "cannot breathe",
  "seizure",
  "status epilepticus",
];

/** Tier 2: serious clinical concerns — interactions, contraindications, warnings. */
export const CRITICAL_KEYWORDS_TIER2: readonly string[] = [
  "drug interaction",
  "contraindication",
  "contraindicated",
  "black box warning",
  "maoi",
  "ssri",
  "snri",
  "warfarin",
  "lithium",
  "digoxin",
  "insulin",
  "allergic reaction",
  "severe allergy",
  "pregnancy",
  "pregnant",
  "breastfeeding",
  "kidney failure",
  "renal failure",
  "liver failure",
  "hepatic failure",
  "elderly",
  "pediatric",
  "infant",
];

/** Tier 3: everyday medication questions — still clinical, but not dangerous. */
export const CRITICAL_KEYWORDS_TIER3: readonly string[] = [
  "side effect",
  "side effects",
  "dose",
  "dosage",
  "missed dose",
  "taper",
  "withdrawal",
  "refill",
  "generic",
  "brand name",
];

/**
 * Score how life-or-death the query is. 1.0 = immediate danger, 0.0 = benign.
 * An explicit `sensitivityOverride="critical"` short-circuits to 1.0.
 */
export function criticalityScore(query: Query): number {
  if (query.sensitivityOverride === "critical") return 1.0;

  const text = query.text.toLowerCase();

  const tier1Hits = CRITICAL_KEYWORDS_TIER1.filter((kw) =>
    text.includes(kw),
  ).length;
  if (tier1Hits >= 1) {
    return Math.min(1.0, 0.9 + 0.05 * tier1Hits);
  }

  const tier2Hits = CRITICAL_KEYWORDS_TIER2.filter((kw) =>
    text.includes(kw),
  ).length;
  if (tier2Hits >= 1) {
    return Math.min(0.8, 0.55 + 0.1 * tier2Hits);
  }

  const tier3Hits = CRITICAL_KEYWORDS_TIER3.filter((kw) =>
    text.includes(kw),
  ).length;
  if (tier3Hits >= 1) {
    return Math.min(0.4, 0.2 + 0.05 * tier3Hits);
  }

  return 0.1;
}

// ---------------------------------------------------------------------------
// 2. PII density — how much personally identifiable data is in this query?
// ---------------------------------------------------------------------------

/**
 * Regex-based PII detectors. Deliberately conservative — false positives are
 * acceptable, false negatives are not.
 */
export const PII_PATTERNS: Record<string, RegExp> = {
  /**
   * E.164 + NANP + parenthesized area-code phone numbers.
   *
   * Matches:
   *   +14155551234          (E.164)
   *   +1 (415) 555-1234     (E.164 + parenthesized)
   *   (415) 555-1234        (NANP parenthesized)
   *   415-555-1234          (NANP dashes)
   *   415.555.1234          (NANP dots)
   *
   * Aligned with upstream Cactus PR #1:
   * https://github.com/Aarya2004/cactus/pull/1
   */
  phone: /(\+?\d{1,3}[\s.-]?)?(\(\d{1,4}\)|\d{1,4})[\s.-]?\d{3,4}[\s.-]?\d{4}/,
  // Email addresses.
  email: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
  // US SSN.
  ssn: /\b\d{3}-\d{2}-\d{4}\b/,
  // MRN — "MRN" followed by 5+ digits.
  mrn: /\bMRN[:\s#]*\d{5,}\b/i,
  // DOB-ish dates: mm/dd/yyyy or mm-dd-yyyy.
  dob: /\b(?:0?[1-9]|1[0-2])[/-](?:0?[1-9]|[12]\d|3[01])[/-](?:19|20)\d{2}\b/,
  // ZIP5 / ZIP9.
  zip: /\b\d{5}(?:-\d{4})?\b/,
  // Street address heuristic: number + word + street-type.
  address:
    /\b\d{1,5}\s+[A-Za-z][A-Za-z\s]{1,30}\s+(?:st|street|ave|avenue|blvd|boulevard|rd|road|ln|lane|dr|drive|way|ct|court)\b/i,
  // Specific doses — "50 mg", "2.5 mcg", "100mg".
  dose: /\b\d+(?:\.\d+)?\s?(?:mg|mcg|µg|ml|g|iu|units?)\b/i,
  // Health card / insurance policy — 9-12 digit blob.
  health_card: /\b\d{4}[-\s]?\d{3}[-\s]?\d{3}\b/,
};

/** Common first names gazetteer. Conservative subset for hackathon use. */
export const COMMON_FIRST_NAMES: ReadonlySet<string> = new Set([
  "james",
  "john",
  "robert",
  "michael",
  "william",
  "david",
  "richard",
  "joseph",
  "thomas",
  "charles",
  "mary",
  "patricia",
  "jennifer",
  "linda",
  "elizabeth",
  "barbara",
  "susan",
  "jessica",
  "sarah",
  "karen",
  "nancy",
  "lisa",
  "sandra",
  "donna",
  "carol",
  "ruth",
  "sharon",
  "emily",
  "kate",
  "anna",
  "arav",
  "aarya",
  "priya",
  "raj",
  "ahmed",
  "fatima",
  "liam",
  "noah",
  "emma",
  "olivia",
  "ava",
  "sophia",
  "mia",
  "isabella",
  "amelia",
]);

// ---------------------------------------------------------------------------
// Fine-location facility stripping (upstream Cactus PR #1)
// ---------------------------------------------------------------------------

/**
 * Regex that matches specific healthcare facility names.
 *
 * Captures hospital names, clinics, and medical centers only.
 * Standalone city/state tokens (e.g. "Toronto", "California") are intentionally
 * NOT matched — they are regionally relevant for formulary lookups.
 *
 * Pattern: one or more capitalized words followed by a facility-type keyword.
 * Examples matched:
 *   "Toronto General Hospital"
 *   "Mount Sinai"            (partial match — only if followed by Hospital/Clinic/…)
 *   "Mass General Hospital"
 *   "Sunnybrook Health System"
 *
 * @see https://github.com/Aarya2004/cactus/pull/1
 */
export const FACILITY_REGEX =
  /\b([A-Z][a-z]+\s+)+(Hospital|Clinic|Medical Center|Medical Centre|Health System)\b/g;

/**
 * Extract specific healthcare facility names from `text`.
 * Returns deduplicated matches. Used to populate `PIIProfile.fine_locations`.
 *
 * Only facility-level identifiers are extracted — not cities or states —
 * so the cloud LLM retains regional context for formulary lookups.
 *
 * @see https://github.com/Aarya2004/cactus/pull/1
 */
export function extractFineLocations(text: string): string[] {
  const seen = new Set<string>();
  const results: string[] = [];
  for (const match of text.matchAll(new RegExp(FACILITY_REGEX.source, "g"))) {
    const facility = match[0];
    if (!seen.has(facility)) {
      seen.add(facility);
      results.push(facility);
    }
  }
  return results;
}

const PII_WEIGHTS: Record<string, number> = {
  phone: 0.25,
  email: 0.25,
  ssn: 0.6,
  mrn: 0.6,
  dob: 0.35,
  zip: 0.1,
  address: 0.4,
  dose: 0.15,
  health_card: 0.5,
};

/**
 * Rough PII density in [0, 1]. Higher = more PII.
 * Score = min(1.0, weighted_hits). Different PII types weight differently.
 */
export function piiDensity(query: Query): number {
  const text = query.text;
  const lowered = text.toLowerCase();

  let score = 0.0;
  for (const [key, pattern] of Object.entries(PII_PATTERNS)) {
    if (pattern.test(text)) {
      score += PII_WEIGHTS[key] ?? 0;
    }
  }

  // First-name hits.
  const tokens = lowered.match(/\b[a-z]+\b/g) ?? [];
  const nameHits = tokens.filter((t) => COMMON_FIRST_NAMES.has(t)).length;
  if (nameHits > 0) {
    score += Math.min(0.25, 0.1 * nameHits);
  }

  // Explicit override.
  if (query.sensitivityOverride === "no_cloud") {
    score = Math.max(score, 1.0);
  }

  return Math.min(1.0, score);
}

// ---------------------------------------------------------------------------
// 3. Latency pressure — tight budget forces local.
// ---------------------------------------------------------------------------

/**
 * Score in [0, 1] expressing how tight the latency budget is.
 * >2000ms → 0.0 (plenty of time)
 * ~1000ms → ~0.5
 * <500ms  → ~1.0 (must stay on-device)
 */
export function latencyPressure(ctx: Context): number {
  const budget = ctx.latencyBudgetMs;
  if (budget >= 2000) return 0.0;
  if (budget <= 200) return 1.0;
  return Math.max(0.0, Math.min(1.0, (2000 - budget) / 1800));
}

// ---------------------------------------------------------------------------
// 4. Battery / network — degraded conditions force local.
// ---------------------------------------------------------------------------

/** Score in [0, 1]. Higher = worse conditions for cloud use. */
export function batteryNetworkScore(ctx: Context): number {
  if (ctx.networkState === "offline") return 1.0;

  let batteryComponent = 0.0;
  if (ctx.batteryPercent < 20) {
    batteryComponent = 1.0;
  } else if (ctx.batteryPercent < 40) {
    batteryComponent = 0.5;
  } else if (ctx.batteryPercent < 60) {
    batteryComponent = 0.2;
  }

  const networkComponent = ctx.networkState === "cellular" ? 0.25 : 0.0;

  return Math.min(1.0, Math.max(batteryComponent, networkComponent));
}

// ---------------------------------------------------------------------------
// 5. Confidence — low Cactus confidence means cloud verify is worth it.
// ---------------------------------------------------------------------------

/** Return lastCactusConfidence directly. Wrapper keeps dimension interface symmetric. */
export function confidenceScore(ctx: Context): number {
  return ctx.lastCactusConfidence;
}

// ---------------------------------------------------------------------------
// 6. Novelty — is any drug/term in the query outside the local model's DB?
// ---------------------------------------------------------------------------

const STOPWORDS: ReadonlySet<string> = new Set([
  "the",
  "a",
  "an",
  "is",
  "are",
  "am",
  "was",
  "were",
  "be",
  "been",
  "being",
  "have",
  "has",
  "had",
  "do",
  "does",
  "did",
  "will",
  "would",
  "should",
  "could",
  "may",
  "might",
  "must",
  "can",
  "i",
  "you",
  "he",
  "she",
  "it",
  "we",
  "they",
  "my",
  "your",
  "his",
  "her",
  "its",
  "our",
  "their",
  "this",
  "that",
  "these",
  "those",
  "and",
  "or",
  "but",
  "if",
  "then",
  "so",
  "than",
  "as",
  "at",
  "by",
  "for",
  "from",
  "in",
  "into",
  "of",
  "on",
  "to",
  "with",
  "about",
  "after",
  "before",
  "during",
  "while",
  "what",
  "when",
  "where",
  "why",
  "how",
  "who",
  "whom",
  "whose",
  "which",
  "not",
  "no",
  "yes",
  "me",
  "him",
  "them",
  "us",
]);

const MEDICAL_STOPWORDS: ReadonlySet<string> = new Set([
  "doctor",
  "dose",
  "dosage",
  "taking",
  "take",
  "tablet",
  "pill",
  "medication",
  "medicine",
  "drug",
  "prescription",
  "prescribed",
  "symptom",
  "symptoms",
  "pain",
  "headache",
  "nausea",
  "fever",
  "patient",
  "treatment",
  "therapy",
  "day",
  "days",
  "week",
  "weeks",
  "morning",
  "night",
  "evening",
  "milligram",
  "milligrams",
  "mg",
  "ml",
  "tell",
  "tells",
  "told",
  "ask",
  "asks",
  "asked",
  "says",
  "said",
  "know",
  "knows",
  "knew",
  "think",
  "thought",
  "latest",
  "research",
  "about",
  "regarding",
  "concerning",
  "please",
  "thanks",
  "thank",
  "today",
  "tomorrow",
  "yesterday",
  "again",
  "also",
  "always",
  "never",
  "really",
  "maybe",
  "perhaps",
  "something",
  "anything",
  "nothing",
  "everything",
  "someone",
  "anyone",
  "everyone",
  "nobody",
  "somebody",
  "based",
  "hello",
  "hey",
  "diabetes",
  "hypertension",
  "cholesterol",
  "inhibition",
  "inhibitor",
  "therapy",
  "diagnosis",
]);

const DRUG_SUFFIXES: readonly string[] = [
  "mab",
  "nib",
  "olol",
  "pril",
  "sartan",
  "statin",
  "cycline",
  "pine",
  "prazole",
  "azepam",
  "pram",
  "oxetine",
  "zole",
  "tinib",
  "ciclib",
  "parib",
  "vastin",
  "iran",
  "ersen",
  "orsen",
  "parin",
  "zumab",
  "ximab",
  "afenib",
];

/**
 * Extract capitalized tokens and drug-looking words as novelty candidates.
 * Signals treated as "could be a novel compound":
 *   - ALL-CAPS acronyms 3+ letters (CRISPR, PCSK9)
 *   - Mixed-case capitalized non-stopword tokens 4+ chars
 *   - Words ending in pharma drug suffixes (-mab, -nib, -statin, ...)
 */
export function candidateCompounds(text: string): string[] {
  const seen = new Set<string>();
  const candidates: string[] = [];

  function push(low: string): void {
    if (!seen.has(low)) {
      seen.add(low);
      candidates.push(low);
    }
  }

  // 1) ALL-CAPS acronyms (length >= 3), optionally with a trailing digit.
  for (const match of text.matchAll(/\b[A-Z]{3,}[0-9]*\b/g)) {
    const low = match[0].toLowerCase();
    if (!STOPWORDS.has(low) && !MEDICAL_STOPWORDS.has(low)) push(low);
  }

  // 2) Mixed-case capitalized words of length 4+.
  for (const match of text.matchAll(/\b[A-Z][a-zA-Z\-]{3,}\b/g)) {
    const low = match[0].toLowerCase();
    if (!STOPWORDS.has(low) && !MEDICAL_STOPWORDS.has(low)) push(low);
  }

  // 3) Drug / biologic suffix heuristics (lowercase body, 5+ chars).
  const lowered = text.toLowerCase();
  for (const match of lowered.matchAll(/\b[a-zA-Z]{5,}\b/g)) {
    const word = match[0];
    if (STOPWORDS.has(word) || MEDICAL_STOPWORDS.has(word)) continue;
    if (DRUG_SUFFIXES.some((s) => word.endsWith(s))) push(word);
  }

  return candidates;
}

/**
 * Score in [0, 1]. Higher = query mentions compounds the local model doesn't know.
 * Explicitly declared drugs in `query.context.drugs` are checked against drugDb
 * directly — anything missing counts as novel.
 */
export function noveltyScore(
  query: Query,
  drugDb: ReadonlySet<string>,
): number {
  const rawDrugs = query.context["drugs"];
  const declaredRaw: string[] = Array.isArray(rawDrugs)
    ? rawDrugs.filter((d): d is string => typeof d === "string")
    : [];
  const declared = new Set(declaredRaw.map((d) => d.toLowerCase()));
  const drugDbLower = new Set([...drugDb].map((d) => d.toLowerCase()));

  const declaredUnknown = new Set(
    [...declared].filter((d) => !drugDbLower.has(d)),
  );
  const freetextCandidates = candidateCompounds(query.text);
  const freetextUnknown = freetextCandidates.filter((c) => !drugDbLower.has(c));

  if (declared.size > 0) {
    if (declaredUnknown.size > 0) {
      return Math.min(1.0, 0.7 + 0.1 * declaredUnknown.size);
    }
    return Math.min(0.3, 0.1 * freetextUnknown.length);
  }

  if (freetextUnknown.length === 0) return 0.0;
  return Math.min(1.0, 0.5 + 0.15 * freetextUnknown.length);
}

// ---------------------------------------------------------------------------
// 7. Consent — absolute boolean gate mapped onto [0, 1] for symmetry.
// ---------------------------------------------------------------------------

/**
 * 1.0 if the user has consented to cloud usage this session, else 0.0.
 * The router treats this as a hard gate.
 */
export function consentCheck(ctx: Context): number {
  return ctx.cloudConsent ? 1.0 : 0.0;
}
