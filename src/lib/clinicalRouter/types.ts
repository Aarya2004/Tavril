/**
 * Core types for the 7D Clinical Router.
 *
 * 1:1 port of cactus-clinical-router/types.py. Every field, every doc-string,
 * every constraint preserved. TypeScript strict mode throughout.
 */

// ---------------------------------------------------------------------------
// RouteDecision
// ---------------------------------------------------------------------------

export enum RouteDecision {
  /** Run fully on-device via Cactus. No cloud contact. */
  LOCAL = "local",
  /** Strip PII with PPCR, send to cloud, re-personalize response. */
  CLOUD_WITH_PII_STRIP = "cloud_stripped",
  /** Run local first; optionally verify in cloud. */
  LOCAL_WITH_CLOUD_VERIFY = "local_verify",
  /** Hard refuse. Policy or consent disallows any answer. */
  REFUSE = "refuse",
}

// ---------------------------------------------------------------------------
// Query
// ---------------------------------------------------------------------------

/** A clinical query to route. */
export interface Query {
  /** Raw user input. */
  text: string;
  /** Optional structured context (drugs, diagnoses, etc.). */
  context: Record<string, unknown>;
  /**
   * Explicit user override.
   * "force_local" — keep on-device unconditionally.
   * "critical"    — treat as tier-1 clinical emergency.
   * "no_cloud"    — maximise PII score (same effect as force_local for cloud gate).
   */
  sensitivityOverride?: string;
}

export function makeQuery(
  text: string,
  context: Record<string, unknown> = {},
  sensitivityOverride?: string,
): Query {
  if (typeof text !== "string") {
    throw new TypeError("Query.text must be a string");
  }
  return { text, context, sensitivityOverride };
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

export type NetworkState = "offline" | "cellular" | "wifi";

/** Runtime device/session state used by policies. */
export interface Context {
  /** 0-100. */
  batteryPercent: number;
  /** "offline" | "cellular" | "wifi". */
  networkState: NetworkState;
  /** Deadline for responding to the user (ms). */
  latencyBudgetMs: number;
  /**
   * Confidence score from the previous local inference, if available.
   * Used to decide whether cloud verify is worth the privacy cost.
   */
  lastCactusConfidence: number;
  /** Has the user opted in to cloud LLM usage this session? */
  cloudConsent: boolean;
  /** Set of drug names the local model knows about. Used for novelty detection. */
  drugDb: ReadonlySet<string>;
}

export function makeContext(partial: Partial<Context> = {}): Context {
  const ctx: Context = {
    batteryPercent: partial.batteryPercent ?? 100.0,
    networkState: partial.networkState ?? "wifi",
    latencyBudgetMs: partial.latencyBudgetMs ?? 5000,
    lastCactusConfidence: partial.lastCactusConfidence ?? 1.0,
    cloudConsent: partial.cloudConsent ?? false,
    drugDb: partial.drugDb ?? new Set<string>(),
  };

  if (!["offline", "cellular", "wifi"].includes(ctx.networkState)) {
    throw new Error(
      `networkState must be offline/cellular/wifi, got ${ctx.networkState}`,
    );
  }
  if (ctx.batteryPercent < 0 || ctx.batteryPercent > 100) {
    throw new RangeError("batteryPercent must be in [0, 100]");
  }
  if (ctx.latencyBudgetMs < 0) {
    throw new RangeError("latencyBudgetMs must be non-negative");
  }
  if (ctx.lastCactusConfidence < 0.0 || ctx.lastCactusConfidence > 1.0) {
    throw new RangeError("lastCactusConfidence must be in [0.0, 1.0]");
  }

  return ctx;
}

// ---------------------------------------------------------------------------
// PolicyScores
// ---------------------------------------------------------------------------

/**
 * Per-dimension scores from a single route() call.
 * Every field is in [0.0, 1.0]. Higher = "more significant" along that axis.
 */
export interface PolicyScores {
  criticality: number;
  piiDensity: number;
  latencyPressure: number;
  batteryNetwork: number;
  confidence: number;
  novelty: number;
  consent: number;
}

export function makePolicyScores(
  partial: Partial<PolicyScores> = {},
): PolicyScores {
  return {
    criticality: partial.criticality ?? 0.0,
    piiDensity: partial.piiDensity ?? 0.0,
    latencyPressure: partial.latencyPressure ?? 0.0,
    batteryNetwork: partial.batteryNetwork ?? 0.0,
    confidence: partial.confidence ?? 1.0,
    novelty: partial.novelty ?? 0.0,
    consent: partial.consent ?? 0.0,
  };
}

export function scoresAsDict(s: PolicyScores): Record<string, number> {
  return {
    criticality: s.criticality,
    pii_density: s.piiDensity,
    latency_pressure: s.latencyPressure,
    battery_network: s.batteryNetwork,
    confidence: s.confidence,
    novelty: s.novelty,
    consent: s.consent,
  };
}

// ---------------------------------------------------------------------------
// PIIProfile
// ---------------------------------------------------------------------------

/**
 * Structured PII fields extracted from or associated with a query.
 *
 * `fine_locations` replaces the earlier `locations` field (upstream Cactus PR #1).
 * Only specific medical facilities are captured here — hospital names, clinics,
 * and medical centers — so formulary / regional context (city, state) is
 * preserved for the cloud LLM.
 *
 * Facility-matching regex:
 *   /\b([A-Z][a-z]+\s+)+(Hospital|Clinic|Medical Center|Medical Centre|Health System)\b/g
 *
 * @see https://github.com/Aarya2004/cactus/pull/1
 */
export interface PIIProfile {
  /** Patient or caregiver first names detected in the query. */
  names: string[];
  /**
   * Specific healthcare facilities only (hospitals, clinics, medical centers).
   * City and state tokens are intentionally excluded — they are regionally
   * relevant for formulary lookups and do not uniquely identify a patient.
   *
   * Replaces the earlier `locations` field (upstream Cactus PR #1).
   */
  fine_locations: string[];
  /** Raw phone strings matched by the E.164+NANP regex. */
  phones: string[];
  /** Email addresses detected. */
  emails: string[];
  /** SSN strings. */
  ssns: string[];
}

export function makePIIProfile(partial: Partial<PIIProfile> = {}): PIIProfile {
  return {
    names: partial.names ?? [],
    fine_locations: partial.fine_locations ?? [],
    phones: partial.phones ?? [],
    emails: partial.emails ?? [],
    ssns: partial.ssns ?? [],
  };
}

// ---------------------------------------------------------------------------
// RoutingContext — used by Policy implementations
// ---------------------------------------------------------------------------

/**
 * Per-call routing context passed into Policy.score().
 *
 * `defaultConfidenceThreshold` is surfaced from the Cactus complete() config
 * so policies like ThresholdPolicy can defer to a caller-set default instead
 * of hard-coding a value.
 *
 * @see https://github.com/Aarya2004/cactus/pull/1
 */
export interface RoutingContext {
  /** Model confidence for the current query (0.0–1.0). */
  confidence: number;
  /**
   * Caller-supplied default confidence threshold.
   * ThresholdPolicy defers to this when no explicit threshold was set in its
   * constructor.  Falls back to 0.7 if neither is provided.
   */
  defaultConfidenceThreshold?: number;
}

// ---------------------------------------------------------------------------
// Policy interface + ThresholdPolicy
// ---------------------------------------------------------------------------

/** Single-dimension policy score — subset of PolicyScores. */
export interface SinglePolicyScore {
  confidence: number;
}

/**
 * Minimal Policy interface used by pluggable policy implementations.
 */
export interface Policy {
  score(ctx: RoutingContext): SinglePolicyScore;
}

/**
 * ThresholdPolicy — gates on model confidence.
 *
 * When `confidenceThreshold` is not set in the constructor, the policy defers
 * to `ctx.defaultConfidenceThreshold` (from the Cactus complete() config), and
 * falls back to 0.7 if neither is provided.
 *
 * This allows callers to configure the threshold centrally (e.g. in a Cactus
 * model config) without having to reconstruct the policy object.
 *
 * @see https://github.com/Aarya2004/cactus/pull/1
 */
export class ThresholdPolicy implements Policy {
  /**
   * @param confidenceThreshold — If provided, this threshold is used directly.
   *   If omitted, the policy defers to `ctx.defaultConfidenceThreshold ?? 0.7`.
   */
  constructor(private readonly confidenceThreshold?: number) {}

  score(ctx: RoutingContext): SinglePolicyScore {
    const threshold =
      this.confidenceThreshold ?? ctx.defaultConfidenceThreshold ?? 0.7;
    return {
      confidence: ctx.confidence >= threshold ? 1.0 : 0.0,
    };
  }
}
