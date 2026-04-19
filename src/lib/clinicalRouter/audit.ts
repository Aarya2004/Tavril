/**
 * On-device audit log for the Clinical Router.
 *
 * Every decision the router makes — especially every query that leaves the
 * device — is appended here. The user has a right to know what left their
 * phone (HIPAA / PIPEDA).
 *
 * The default implementation keeps entries in memory (capped at maxInMemory).
 * Entries NEVER contain the raw query after PII stripping.
 *
 * 1:1 port of cactus-clinical-router/audit.py.
 */

import { PolicyScores, Query, RouteDecision } from "./types";

// ---------------------------------------------------------------------------
// AuditEntry
// ---------------------------------------------------------------------------

export interface AuditEntry {
  timestamp: number; // Unix ms (Date.now())
  decision: string;
  criticality: number;
  piiDensity: number;
  confidence: number;
  novelty: number;
  consent: boolean;
  networkState: string;
  batteryPercent: number;
  cloudCalled: boolean;
  /** Stripped query preview (first 200 chars). Never the original text. */
  strippedQueryPreview: string | null;
  rationale: string | null;
  extra: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// AuditLog
// ---------------------------------------------------------------------------

export class AuditLog {
  private readonly _entries: AuditEntry[] = [];
  private readonly _maxInMemory: number;

  constructor({ maxInMemory = 1000 }: { maxInMemory?: number } = {}) {
    this._maxInMemory = maxInMemory;
  }

  // ------------------------------------------------------------------
  // Recording
  // ------------------------------------------------------------------

  /** Convenience: record a cloud dispatch. Never stores the original text. */
  logCloudCall(
    _query: Query,
    strippedQuery: Query,
    decision: RouteDecision,
    opts: {
      scores?: PolicyScores;
      rationale?: string;
      batteryPercent?: number;
      networkState?: string;
    } = {},
  ): AuditEntry {
    return this._record({
      decision,
      scores: opts.scores,
      cloudCalled: true,
      strippedPreview: strippedQuery.text.slice(0, 200),
      rationale: opts.rationale ?? null,
      batteryPercent: opts.batteryPercent ?? 100.0,
      networkState: opts.networkState ?? "wifi",
    });
  }

  /** Record any routing decision (local or cloud). */
  logDecision(
    _query: Query,
    strippedQuery: Query | null,
    decision: RouteDecision,
    scores: PolicyScores,
    opts: {
      batteryPercent?: number;
      networkState?: string;
      cloudCalled?: boolean;
      rationale?: string;
    } = {},
  ): AuditEntry {
    const cloudCalled =
      opts.cloudCalled ?? decision === RouteDecision.CLOUD_WITH_PII_STRIP;
    const preview =
      cloudCalled && strippedQuery ? strippedQuery.text.slice(0, 200) : null;
    return this._record({
      decision,
      scores,
      cloudCalled,
      strippedPreview: preview,
      rationale: opts.rationale ?? null,
      batteryPercent: opts.batteryPercent ?? 100.0,
      networkState: opts.networkState ?? "wifi",
    });
  }

  private _record(params: {
    decision: RouteDecision;
    scores: PolicyScores | undefined;
    cloudCalled: boolean;
    strippedPreview: string | null;
    rationale: string | null;
    batteryPercent: number;
    networkState: string;
  }): AuditEntry {
    const {
      decision,
      scores,
      cloudCalled,
      strippedPreview,
      rationale,
      batteryPercent,
      networkState,
    } = params;

    const entry: AuditEntry = {
      timestamp: Date.now(),
      decision: decision as string,
      criticality: scores?.criticality ?? 0.0,
      piiDensity: scores?.piiDensity ?? 0.0,
      confidence: scores?.confidence ?? 0.0,
      novelty: scores?.novelty ?? 0.0,
      consent: Boolean(scores && scores.consent >= 1.0),
      networkState,
      batteryPercent,
      cloudCalled,
      strippedQueryPreview: strippedPreview,
      rationale,
      extra: {},
    };

    this._entries.push(entry);
    // Bound memory — keep only the most recent entries.
    if (this._entries.length > this._maxInMemory) {
      this._entries.splice(0, this._entries.length - this._maxInMemory);
    }

    return entry;
  }

  // ------------------------------------------------------------------
  // Export
  // ------------------------------------------------------------------

  /** User-facing export: everything the cloud ever saw. */
  exportToUser(): AuditEntry[] {
    return [...this._entries];
  }

  /** Filtered export of just the cloud-touching entries. */
  exportCloudOnly(): AuditEntry[] {
    return this._entries.filter((e) => e.cloudCalled);
  }

  clear(): void {
    this._entries.splice(0, this._entries.length);
  }

  get length(): number {
    return this._entries.length;
  }
}
