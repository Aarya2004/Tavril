/**
 * Barrel exports for the Clinical Router.
 *
 * Import from here in application code:
 *   import { ClinicalRouter, makeQuery, makeContext, RouteDecision } from '@lib/clinicalRouter';
 */

export { AuditLog } from "./audit";
export type { AuditEntry } from "./audit";
export { ConsentStore } from "./consent";
export {
  COMMON_FIRST_NAMES,
  CRITICAL_KEYWORDS_TIER1,
  CRITICAL_KEYWORDS_TIER2,
  CRITICAL_KEYWORDS_TIER3,
  PII_PATTERNS,
  batteryNetworkScore,
  candidateCompounds,
  confidenceScore,
  consentCheck,
  criticalityScore,
  latencyPressure,
  noveltyScore,
  piiDensity,
} from "./policies";
export { PPCRProcessor } from "./ppcr";
export type { PIIMapping } from "./ppcr";
export { ClinicalRouter } from "./router";
export type {
  CactusCompleteFn,
  CloudCompleteFn,
  RouteExplanation,
  RouteResult,
} from "./router";
export {
  RouteDecision,
  makeContext,
  makePolicyScores,
  makeQuery,
  scoresAsDict,
} from "./types";
export type { Context, NetworkState, PolicyScores, Query } from "./types";
