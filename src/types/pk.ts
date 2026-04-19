/**
 * Tavril Integration Types — shared contract between:
 *   - PK engine (src/lib/pk/)
 *   - Tool dispatcher (src/lib/tools/)
 *   - React Native UI (src/components/)
 *
 * Both Aarya (backend) and Arav (frontend) import from this file.
 * DO NOT modify shapes without coordinating.
 */

// ============================================================================
// DRUG + PROFILE
// ============================================================================

export type SubstanceType = 'medication' | 'supplement' | 'food';

export type CYPEnzyme =
  | 'CYP3A4'
  | 'CYP2C9'
  | 'CYP2C19'
  | 'CYP2D6'
  | 'CYP2B6'
  | 'CYP2E1'
  | 'CYP1A2';

export interface DrugPKParams {
  name: string;
  halfLifeHours: number;
  tmaxHours: number;
  cypEnzymes: CYPEnzyme[];
  proteinBinding: number;
  typicalDoseMg: number;
  mechanism: string;
  category: string;
  // Optional inhibitor constants for CYP competition math
  cypInhibition?: Partial<Record<CYPEnzyme, number>>;
}

export interface ProfileEntry {
  name: string;
  substanceType: SubstanceType;
  doseMg: number;
  takenAtIso: string;
}

export interface HealthProfile {
  userId: string;
  patient: {
    name: string;
    age: number;
  };
  medications: ProfileEntry[];
  supplements: ProfileEntry[];
  foods: string[];
  conditions: string[];
  allergies: string[];
  lastUpdatedIso: string;
  /** True if self-calibrating model has learned personal PK parameters. */
  isCalibrated?: boolean;
  /** Per-drug calibration multipliers applied on top of population PK params. */
  calibration?: Record<string, { halfLifeMultiplier: number; tmaxMultiplier: number }>;
}

// ============================================================================
// PK SIMULATION
// ============================================================================

export interface ConcentrationPoint {
  tMinutes: number;
  /** Plasma concentration as fraction of Cmax (0.0 - 1.0+). */
  concentration: number;
}

export interface DrugCurve {
  name: string;
  curve: ConcentrationPoint[];
  tmaxMinutes: number;
  currentLevelPct: number;
}

export type InteractionMechanism =
  | 'kidney_perfusion'
  | 'cox1_antagonism'
  | 'cyp_competition'
  | 'serotonin_syndrome'
  | 'bleeding_risk'
  | 'qt_prolongation'
  | 'cns_depression'
  | 'cyp3a4_inhibition'
  | 'cyp3a4_induction';

export type InteractionSeverity = 'MAJOR' | 'MODERATE' | 'MINOR';

export interface RiskPoint {
  tMinutes: number;
  /** Normalized risk score 0.0 - 1.0. */
  riskScore: number;
}

export interface InteractionDetail {
  drugs: [string, string] | [string, string, string];
  mechanism: InteractionMechanism;
  severity: InteractionSeverity;
  riskCurve: RiskPoint[];
  peakRiskTimeMinutes: number;
  peakRiskScore: number;
  /** Minutes from now after which risk drops below threshold, null if always risky. */
  safeAfterMinutes: number | null;
  humanExplanation: string;
}

export interface CascadeAlert {
  id: string;
  severity: InteractionSeverity;
  headline: string;
  mechanism: InteractionMechanism;
  drugs: string[];
  peakRiskTimeMinutes: number;
  safeAfterMinutes: number | null;
  detail: string;
}

export interface PKSimulationResult {
  queriedSubstance: string;
  queriedDose: string | null;
  horizonHours: number;
  drugs: DrugCurve[];
  interactions: InteractionDetail[];
  cascadeAlerts: CascadeAlert[];
  /** Time window during which it's safe to take the queried substance, if any. */
  safeWindow: {
    startMinutesFromNow: number;
    label: string;
  } | null;
  computeTimeMs: number;
}

// ============================================================================
// TOOL CALLING
// ============================================================================

export type ToolName =
  | 'model_interaction'
  | 'get_safe_alternatives'
  | 'update_profile'
  | 'get_current_levels';

export interface ToolCallTrace {
  id: string;
  tool: ToolName;
  args: Record<string, string>;
  latencyMs: number;
  resultSummary: string;
  timestampMs: number;
  result?: PKSimulationResult | SafeAlternativesResult | CurrentLevelsResult | ProfileUpdateResult;
}

export interface SafeAlternativesResult {
  flaggedSubstance: string;
  purpose: string;
  alternatives: Array<{
    name: string;
    doseMg: number;
    severity: InteractionSeverity | 'SAFE';
    rationale: string;
  }>;
}

export interface CurrentLevelsResult {
  nowIso: string;
  drugs: Array<{
    name: string;
    currentLevelPct: number;
    concentration: number;
    hoursSinceDose: number;
  }>;
}

export interface ProfileUpdateResult {
  success: boolean;
  action: 'add' | 'remove';
  substance: string;
  updatedProfile: HealthProfile;
}

// ============================================================================
// ROUTING + LATENCY
// ============================================================================

export type RoutingTarget = 'on-device' | 'cloud';

export interface RoutingDecision {
  target: RoutingTarget;
  reason: string;
  confidence: number;
  cloudHandoff: boolean;
  latencyMs?: number;
  /** PII-stripped query actually sent to cloud (if applicable). */
  anonymizedQuery?: string;
}

export interface LatencyBreakdown {
  sttMs: number;
  routingMs: number;
  pkComputeMs: number;
  responseGenMs: number;
  ttsMs: number;
  totalMs: number;
}

// ============================================================================
// CONVERSATION
// ============================================================================

export interface ConversationTurn {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  toolCalls?: ToolCallTrace[];
  latency?: LatencyBreakdown;
  routing?: RoutingDecision;
}

// ============================================================================
// VOICE METRICS (existing — kept for compat)
// ============================================================================

export interface VoiceMetrics {
  timestamp: number;
  speakingRate: number;
  pitchMean: number;
  pitchVariability: number;
  energy: number;
  pauseDuration: number;
}
