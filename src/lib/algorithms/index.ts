/**
 * Tavril on-device algorithms — TypeScript ports of the Python reference
 * implementations under Tavril/backend/. The filter and Shapley math are
 * prior art; the contribution is on-device execution, multi-drug coupling,
 * and causal grounding (mechanistic simulator as SCM).
 */

export {
  PDTC,
  DEFAULT_PRIORS,
  THETA_LABELS,
  N_THETA,
  SENSOR_NOISE_VAR,
  clonePDTCState,
  eye,
  zerosMat,
  matMul,
  matVec,
  matTranspose,
  matAdd,
  matAddInPlace,
  matInverse,
  symEigvalsh,
  symmetrizeInPlace,
} from "./pdtc";
export type { PDTCState, PDTCOptions, DrugPrior, ThetaLabel } from "./pdtc";

export {
  radShapley,
  radInterventionRank,
  radExplain,
  interventionKey,
  fitLinearSurrogate,
  linearSurrogatePredict,
  linearSurrogateShapleyClosedForm,
  Xoshiro128pp,
  DEFAULT_QALY_PER_RISK_PT,
} from "./rad";
export type {
  RiskFn,
  ShapleyOptions,
  ShapleyResult,
  InterventionSpec,
  InterventionOptions,
  InterventionResult,
  ExplainOptions,
  LinearSurrogate,
  LinearSurrogateFitOptions,
} from "./rad";
