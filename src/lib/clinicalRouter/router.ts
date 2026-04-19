/**
 * ClinicalRouter — glues the 7 policies, PPCR, and the audit log together.
 *
 * Usage:
 *   const router = new ClinicalRouter();
 *   const decision = router.route(query, ctx);
 *   // or end-to-end:
 *   const result = router.complete(query, ctx, cactusCompleteFn, cloudFn);
 *
 * The router does NOT import Cactus. `cactusCompleteFn` is injected so this
 * module is usable without a Cactus installation — for tests and for other
 * on-device runtimes.
 *
 * 1:1 port of cactus-clinical-router/router.py. Decision graph matches
 * Python exactly, including all rationale strings.
 */

import { AuditLog } from "./audit";
import {
  batteryNetworkScore,
  confidenceScore,
  consentCheck,
  criticalityScore,
  latencyPressure,
  noveltyScore,
  piiDensity,
} from "./policies";
import { PIIMapping, PPCRProcessor } from "./ppcr";
import {
  Context,
  PolicyScores,
  Query,
  RouteDecision,
  makePolicyScores,
  scoresAsDict,
} from "./types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CactusCompleteFn = (prompt: string) => string;
export type CloudCompleteFn = (prompt: string) => string;

/** A single policy dimension: (query, ctx) → float in [0,1]. */
export type PolicyFn = (query: Query, ctx: Context) => number;

/** Full result of `complete()` — decision + scores + response. */
export interface RouteResult {
  decision: RouteDecision;
  response: string;
  scores: PolicyScores;
  rationale: string;
  cloudCalled: boolean;
  latencyMs: number;
}

/** Explain return — for introspection / UI display. */
export interface RouteExplanation {
  decision: string;
  scores: Record<string, number>;
  rationale: string;
}

// ---------------------------------------------------------------------------
// ClinicalRouter
// ---------------------------------------------------------------------------

export class ClinicalRouter {
  private readonly policies: Record<string, PolicyFn>;
  private readonly ppcrEnabled: boolean;
  private readonly ppcr: PPCRProcessor;
  readonly audit: AuditLog;

  /**
   * @param opts.policies — Optional override for the 7 default policies.
   *   Each policy is a (query, ctx) → float callable. Useful for injecting a
   *   custom criticality classifier in production.
   * @param opts.ppcrEnabled — If false, queries are sent verbatim to cloud
   *   (not recommended; present for benchmarking). Default true.
   * @param opts.ppcr — Optional pre-configured PPCRProcessor.
   * @param opts.audit — Optional pre-configured AuditLog.
   */
  constructor(
    opts: {
      policies?: Record<string, PolicyFn>;
      ppcrEnabled?: boolean;
      ppcr?: PPCRProcessor;
      audit?: AuditLog;
    } = {},
  ) {
    this.policies = opts.policies ?? {
      criticality: (q, _c) => criticalityScore(q),
      pii_density: (q, _c) => piiDensity(q),
      latency_pressure: (_q, c) => latencyPressure(c),
      battery_network: (_q, c) => batteryNetworkScore(c),
      confidence: (_q, c) => confidenceScore(c),
      novelty: (q, c) => noveltyScore(q, c.drugDb),
      consent: (_q, c) => consentCheck(c),
    };
    this.ppcrEnabled = opts.ppcrEnabled ?? true;
    this.ppcr = opts.ppcr ?? new PPCRProcessor();
    this.audit = opts.audit ?? new AuditLog();
  }

  // ------------------------------------------------------------------
  // Scoring
  // ------------------------------------------------------------------

  private _score(query: Query, ctx: Context): PolicyScores {
    return makePolicyScores({
      criticality: this.policies["criticality"](query, ctx),
      piiDensity: this.policies["pii_density"](query, ctx),
      latencyPressure: this.policies["latency_pressure"](query, ctx),
      batteryNetwork: this.policies["battery_network"](query, ctx),
      confidence: this.policies["confidence"](query, ctx),
      novelty: this.policies["novelty"](query, ctx),
      consent: this.policies["consent"](query, ctx),
    });
  }

  // ------------------------------------------------------------------
  // route()
  // ------------------------------------------------------------------

  /** Evaluate the 7D policy and return a RouteDecision. */
  route(query: Query, ctx: Context): RouteDecision {
    const [decision] = this._routeWithRationale(query, ctx);
    return decision;
  }

  private _routeWithRationale(
    query: Query,
    ctx: Context,
  ): [RouteDecision, PolicyScores, string] {
    const scores = this._score(query, ctx);

    // Explicit override: user said no cloud.
    if (query.sensitivityOverride === "force_local") {
      return [RouteDecision.LOCAL, scores, "User override: force_local."];
    }

    // Hard gates (fail-closed). Most absolute first.

    // 1. Offline = local.
    if (ctx.networkState === "offline") {
      return [RouteDecision.LOCAL, scores, "Offline: no cloud path available."];
    }

    // 2. No consent = local.
    if (scores.consent < 1.0) {
      return [RouteDecision.LOCAL, scores, "No cloud consent this session."];
    }

    // 3. Battery critically low = local.
    if (ctx.batteryPercent < 10) {
      return [
        RouteDecision.LOCAL,
        scores,
        `Battery ${ctx.batteryPercent.toFixed(0)}% < 10%.`,
      ];
    }

    // 4. Critical clinical + tight latency = local (accuracy + speed > verification).
    if (scores.criticality > 0.8 && ctx.latencyBudgetMs < 1000) {
      return [
        RouteDecision.LOCAL,
        scores,
        "Critical query + tight latency budget.",
      ];
    }

    // 5. Very high PII density and only mid criticality = REFUSE. We don't want
    //    to leak, and we can't produce reliable guidance locally either.
    if (scores.piiDensity >= 0.95 && scores.confidence < 0.3) {
      return [
        RouteDecision.REFUSE,
        scores,
        "PII density extreme and local confidence too low to answer safely.",
      ];
    }

    // 6. Critical + high PII + good confidence = LOCAL. Never leak critical +
    //    identifying context to the cloud; we already know enough locally.
    if (scores.criticality > 0.8 && scores.piiDensity > 0.5) {
      return [
        RouteDecision.LOCAL,
        scores,
        "Critical clinical query with PII; keep on-device.",
      ];
    }

    // 7. Critical clinical query (any PII level) with generous latency: prefer LOCAL.
    if (scores.criticality > 0.8) {
      return [
        RouteDecision.LOCAL,
        scores,
        `Critical clinical query (criticality=${scores.criticality.toFixed(2)}); kept on-device.`,
      ];
    }

    // Soft candidates for cloud:
    //   - novelty high → cloud for literature lookup
    //   - local confidence low → cloud verify
    const cloudCandidate = scores.novelty > 0.6 || scores.confidence < 0.5;

    if (cloudCandidate) {
      // Extremely high PII → prefer LOCAL_WITH_CLOUD_VERIFY (answer locally,
      // strip and verify externally) rather than raw cloud dispatch.
      if (scores.piiDensity > 0.6) {
        return [
          RouteDecision.LOCAL_WITH_CLOUD_VERIFY,
          scores,
          "High PII — answer locally, verify stripped version with cloud.",
        ];
      }
      return [
        RouteDecision.CLOUD_WITH_PII_STRIP,
        scores,
        `Cloud candidate (novelty=${scores.novelty.toFixed(2)}, conf=${scores.confidence.toFixed(2)}); PII stripped before dispatch.`,
      ];
    }

    // Default: local is always the safer answer.
    return [RouteDecision.LOCAL, scores, "Default: local path preferred."];
  }

  // ------------------------------------------------------------------
  // complete()
  // ------------------------------------------------------------------

  /**
   * End-to-end route + execute. Returns a RouteResult with the response.
   *
   * @param query — User query.
   * @param ctx — Runtime context.
   * @param cactusCompleteFn — Callable that takes a string prompt and returns
   *   the local model's response. In production this is Cactus's complete().
   *   In tests we inject a fake.
   * @param cloudFn — Optional callable for the cloud path. If null and the
   *   decision calls for cloud, we fall back to local and record that in the
   *   rationale.
   */
  complete(
    query: Query,
    ctx: Context,
    cactusCompleteFn: CactusCompleteFn,
    cloudFn?: CloudCompleteFn,
  ): RouteResult {
    const t0 = Date.now();
    let [decision, scores, rationale] = this._routeWithRationale(query, ctx);

    let cloudCalled = false;
    let response: string;

    if (decision === RouteDecision.REFUSE) {
      response =
        "I can't safely answer that — it contains too much personal " +
        "information and I'm not confident enough locally. Please ask " +
        "a licensed clinician.";
    } else if (decision === RouteDecision.LOCAL) {
      response = cactusCompleteFn(query.text);
    } else if (decision === RouteDecision.CLOUD_WITH_PII_STRIP) {
      if (!cloudFn) {
        // Downgrade to local — no cloud_fn provided.
        rationale += " (Downgraded to local: no cloud_fn provided.)";
        decision = RouteDecision.LOCAL;
        response = cactusCompleteFn(query.text);
      } else {
        cloudCalled = true;
        let strippedQuery: Query;
        let mapping: PIIMapping | null;

        if (this.ppcrEnabled) {
          const stripped = this.ppcr.stripPII(query);
          strippedQuery = stripped.anonymizedQuery;
          mapping = stripped.mapping;
        } else {
          strippedQuery = query;
          mapping = null;
        }

        const rawCloud = cloudFn(strippedQuery.text);
        response =
          mapping !== null
            ? this.ppcr.repersonalize(rawCloud, mapping)
            : rawCloud;

        // Audit the stripped query, never the original.
        this.audit.logCloudCall(query, strippedQuery, decision, {
          scores,
          rationale,
          batteryPercent: ctx.batteryPercent,
          networkState: ctx.networkState,
        });
      }
    } else if (decision === RouteDecision.LOCAL_WITH_CLOUD_VERIFY) {
      const localResp = cactusCompleteFn(query.text);
      response = localResp;

      if (cloudFn && this.ppcrEnabled) {
        try {
          const { anonymizedQuery: strippedQuery, mapping } =
            this.ppcr.stripPII(query);
          const rawVerify = cloudFn(strippedQuery.text);
          const verify = this.ppcr.repersonalize(rawVerify, mapping);
          // Return local; attach cloud verification as supplementary context.
          response = localResp + "\n\n[cloud-verified-supplement]\n" + verify;
          cloudCalled = true;
          this.audit.logCloudCall(query, strippedQuery, decision, {
            scores,
            rationale: rationale + " (verify path)",
            batteryPercent: ctx.batteryPercent,
            networkState: ctx.networkState,
          });
        } catch (_err) {
          // Cloud verify failed. Keep local response; don't surface internals.
          rationale += " (cloud verify failed)";
        }
      }
    } else {
      // Defensive — all enum values handled above.
      response = cactusCompleteFn(query.text);
    }

    // Always record non-cloud decisions too — audit log is the full decision
    // trail, not just the sensitive subset.
    if (!cloudCalled) {
      this.audit.logDecision(query, null, decision, scores, {
        batteryPercent: ctx.batteryPercent,
        networkState: ctx.networkState,
        cloudCalled: false,
        rationale,
      });
    }

    const latencyMs = Date.now() - t0;
    return { decision, response, scores, rationale, cloudCalled, latencyMs };
  }

  // ------------------------------------------------------------------
  // Introspection — useful for demos and debugging.
  // ------------------------------------------------------------------

  /** Return a dict explaining what the router would do for this query. */
  explain(query: Query, ctx: Context): RouteExplanation {
    const [decision, scores, rationale] = this._routeWithRationale(query, ctx);
    return {
      decision: decision as string,
      scores: scoresAsDict(scores),
      rationale,
    };
  }
}
