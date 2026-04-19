export interface Medication {
  name: string;
  dose?: string;
  frequency?: string;
  prescriber?: string;
  startDate?: string;
}

export interface Supplement {
  name: string;
  dose?: string;
  frequency?: string;
}

export interface FoodItem {
  name: string;
  frequency: 'daily' | 'weekly' | 'occasionally';
}

export interface HealthProfile {
  userId: string;
  medications: Medication[];
  supplements: Supplement[];
  foods: FoodItem[];
  conditions: string[];
  allergies: string[];
  lastUpdated: string;
}

export type InteractionSeverity =
  | 'critical'
  | 'warning'
  | 'info'
  | 'HIGH'
  | 'MAJOR'
  | 'MODERATE'
  | 'MINOR';

export interface DrugInteraction {
  drug1: string;
  drug2: string;
  severity: InteractionSeverity;
  description?: string;
  mechanism?: string;
  effect?: string;
  recommendation?: string;
  citation?: string;
  sourceUrl?: string;
}

export interface FoodDrugInteraction {
  food: string;
  drug: string;
  severity: InteractionSeverity;
  description?: string;
  mechanism?: string;
  effect?: string;
  recommendation?: string;
  citation?: string;
  sourceUrl?: string;
  drug1?: string;
  drug2?: string;
}

export interface VoiceMetrics {
  timestamp: number;
  speakingRate: number;
  pitchMean: number;
  pitchVariability: number;
  energy: number;
  pauseDuration: number;
}

export interface FunctionCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
  timestamp: number;
  duration?: number;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  functionCalls?: FunctionCall[];
}

export type RoutingDecision = {
  target: 'on-device' | 'cloud';
  reason: string;
  latencyMs?: number;
};
