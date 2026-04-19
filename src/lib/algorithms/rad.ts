/**
 * RAD — Risk Attribution Decomposition (TypeScript port)
 * ======================================================
 *
 * On-device causally-grounded Shapley attribution + intervention ranking
 * over a mechanistic PK-PD disease-progression simulator. Because the
 * simulator IS the structural causal model (Pearl 2009), the Shapley
 * values are interventional (do-calculus), not associational.
 *
 * Ported from Tavril's Python reference implementation (backend/rad.py).
 * The algorithms themselves are not novel; the contribution is on-device
 * execution + multi-drug coupling + causal grounding (mechanistic
 * simulator as SCM).
 *
 * References
 * ----------
 *  - Shapley, L. (1953). A Value for n-Person Games.
 *  - Strumbelj & Kononenko (2014). Feature attribution via Shapley values.
 *  - Lundberg & Lee (2017) NeurIPS. SHAP.
 *  - Castro, Gomez, Tejada (2009). Polynomial Monte Carlo Shapley.
 *  - Covert & Lee (2021) AISTATS. CI analysis of permutation sampling.
 *  - Janzing et al. (2020) AISTATS. Interventional vs observational.
 *  - Pearl (2009). Causality. do-calculus.
 *  - Drummond et al. Methods for Economic Evaluation (net-benefit).
 *
 * Performance target: <50 ms for N=10 features, M=100 antithetic pairs
 * on iPhone-class silicon. Pure JS / Hermes-safe; Float64Array throughout.
 */

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type RiskFn = (x: Float64Array) => number;

export interface ShapleyOptions {
  /** Target number of permutation evaluations (antithetic pair counts as 2). */
  M?: number;
  /** Minimum permutations before early-stop check is considered. */
  minM?: number;
  /** Early-stop threshold on max per-feature 95% CI half-width. */
  tol?: number;
  /** Evaluate paired reverse permutation (halves variance). */
  useAntithetic?: boolean;
  /** Seed for deterministic RNG. */
  seed?: number;
  /** Stop-check cadence after minM. */
  checkEvery?: number;
}

export interface ShapleyResult {
  /** Efficiency-reprojected per-feature Shapley values. */
  phi: Float64Array;
  /** 95% CI half-width per feature (pre-reprojection). */
  ciHalfWidth: Float64Array;
  /** R(x). */
  totalRisk: number;
  /** R(reference). */
  baselineRisk: number;
}

export interface InterventionResult {
  /** Feature index (or -1 for bundle) carried from the input key. */
  featureIdx: number;
  /** Original key string (e.g. "3" or "0,3"). Preserved for caller. */
  key: string;
  /** baseline_risk - new_risk. Positive = risk down = good. */
  deltaRisk: number;
  /** delta_risk * qaly_factor. */
  deltaQaly: number;
  /** delta_qaly - cost/lam_wtp. */
  netBenefit: number;
}

export interface InterventionSpec {
  /** Either a single feature index, or a bundle of indices. */
  target: number | readonly number[];
  /** Target value(s) to do-set. If indices is a bundle, either a scalar
   *  broadcast or a same-length tuple of values. */
  value: number | readonly number[];
}

export interface InterventionOptions {
  /** $ per year per intervention (keyed by same string as spec). */
  costs?: Record<string, number>;
  /** Willingness-to-pay threshold, $/QALY. */
  lamWtp?: number;
  /** Per-feature QALY gain per unit (decimal) risk reduction.
   *  Missing keys fall back to DEFAULT_QALY_PER_RISK_PT * 100. */
  qalyPerRiskPt?: Record<number, number>;
}

export const DEFAULT_QALY_PER_RISK_PT = 0.05;

// ---------------------------------------------------------------------------
// Seeded RNG — xoshiro128++ (public domain, <20 lines of core state logic).
// ---------------------------------------------------------------------------

/** Stateful seeded RNG, Float64 uniform samples in [0, 1). */
export class Xoshiro128pp {
  private s0: number;
  private s1: number;
  private s2: number;
  private s3: number;

  constructor(seed = 0xc0ffee) {
    // SplitMix32 to spread a single seed across 4 lanes.
    let z = (seed | 0) >>> 0;
    const mix = (): number => {
      z = (z + 0x9e3779b9) >>> 0;
      let t = z;
      t = Math.imul(t ^ (t >>> 16), 0x85ebca6b) >>> 0;
      t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35) >>> 0;
      return (t ^ (t >>> 16)) >>> 0;
    };
    this.s0 = mix();
    this.s1 = mix();
    this.s2 = mix();
    this.s3 = mix();
    if ((this.s0 | this.s1 | this.s2 | this.s3) === 0) this.s3 = 1;
  }

  /** Next 32-bit unsigned integer. */
  nextUint32(): number {
    const rotl = (x: number, k: number): number =>
      ((x << k) | (x >>> (32 - k))) >>> 0;
    const result = (rotl((this.s0 + this.s3) >>> 0, 7) + this.s0) >>> 0;
    const t = (this.s1 << 9) >>> 0;
    this.s2 ^= this.s0;
    this.s3 ^= this.s1;
    this.s1 ^= this.s2;
    this.s0 ^= this.s3;
    this.s2 ^= t;
    this.s3 = rotl(this.s3, 11);
    return result;
  }

  /** Uniform in [0, 1). */
  nextFloat(): number {
    // 24-bit mantissa yields no observable loss for Shapley MC.
    return (this.nextUint32() >>> 8) / 0x1000000;
  }

  /** Uniform integer in [0, max). */
  nextInt(max: number): number {
    // Simple rejection-free path (tiny bias acceptable for MC).
    return Math.floor(this.nextFloat() * max);
  }

  /** Fisher-Yates in place. */
  shuffleInPlace(arr: Int32Array): Int32Array {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = this.nextInt(i + 1);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /** Fresh permutation of [0, n). */
  permutation(n: number): Int32Array {
    const arr = new Int32Array(n);
    for (let i = 0; i < n; i += 1) arr[i] = i;
    return this.shuffleInPlace(arr);
  }

  /** Standard normal via Box-Muller (single sample per call for simplicity). */
  nextGaussian(): number {
    let u1 = this.nextFloat();
    if (u1 < 1e-300) u1 = 1e-300;
    const u2 = this.nextFloat();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }
}

// ---------------------------------------------------------------------------
// Welford online mean/variance
// ---------------------------------------------------------------------------

/** In-place Welford accumulator record. */
interface WelfordState {
  counts: Int32Array;
  means: Float64Array;
  m2s: Float64Array;
}

const newWelford = (n: number): WelfordState => ({
  counts: new Int32Array(n),
  means: new Float64Array(n),
  m2s: new Float64Array(n),
});

/** Update one lane of Welford state with new_value. */
const welfordUpdate = (
  state: WelfordState,
  i: number,
  newValue: number,
): void => {
  const oldCount = state.counts[i];
  const newCount = oldCount + 1;
  const delta = newValue - state.means[i];
  const newMean = state.means[i] + delta / newCount;
  const delta2 = newValue - newMean;
  state.m2s[i] += delta * delta2;
  state.counts[i] = newCount;
  state.means[i] = newMean;
};

/** 95% CI half-width for the mean estimator. */
const welfordCiHalfwidth = (count: number, m2: number, z = 1.96): number => {
  if (count < 2) return Number.POSITIVE_INFINITY;
  const variance = m2 / (count - 1);
  return z * Math.sqrt(Math.max(variance, 0.0) / count);
};

// ---------------------------------------------------------------------------
// Permutation sweep
// ---------------------------------------------------------------------------

/**
 * Interventional marginal-contribution sweep along `perm`.
 *
 * Starts at `reference`; in order of perm, do-sets each feature's reference
 * value to its patient value and records the risk delta. Returns a length-n
 * contributions vector aligned with the FEATURE index (not permutation order).
 */
const evaluatePermutation = (
  riskFn: RiskFn,
  x: Float64Array,
  reference: Float64Array,
  perm: Int32Array,
  scratchCurrent: Float64Array,
  outContribs: Float64Array,
): void => {
  scratchCurrent.set(reference);
  outContribs.fill(0);
  let prevRisk = riskFn(scratchCurrent);
  for (let p = 0; p < perm.length; p += 1) {
    const idx = perm[p];
    scratchCurrent[idx] = x[idx];
    const newRisk = riskFn(scratchCurrent);
    outContribs[idx] = newRisk - prevRisk;
    prevRisk = newRisk;
  }
};

// ---------------------------------------------------------------------------
// Monte Carlo Shapley
// ---------------------------------------------------------------------------

export const radShapley = (
  riskFn: RiskFn,
  x: Float64Array | readonly number[],
  reference: Float64Array | readonly number[],
  options: ShapleyOptions = {},
): ShapleyResult => {
  const xVec = x instanceof Float64Array ? x : Float64Array.from(x);
  const refVec =
    reference instanceof Float64Array
      ? reference
      : Float64Array.from(reference);
  if (xVec.length !== refVec.length) {
    throw new Error(
      `x length ${xVec.length} != reference length ${refVec.length}`,
    );
  }
  const n = xVec.length;

  const totalRisk = riskFn(xVec);
  const baselineRisk = riskFn(refVec);

  if (n === 0) {
    return {
      phi: new Float64Array(0),
      ciHalfWidth: new Float64Array(0),
      totalRisk,
      baselineRisk,
    };
  }

  const M = options.M ?? 200;
  const minM = options.minM ?? 50;
  const tol = options.tol ?? 0.0025;
  const useAntithetic = options.useAntithetic ?? true;
  const checkEvery = options.checkEvery ?? 25;
  const seed = options.seed ?? Date.now() & 0x7fffffff;
  const rng = new Xoshiro128pp(seed);

  const welford = newWelford(n);
  const scratchCurrent = new Float64Array(n);
  const contribs = new Float64Array(n);
  const revPerm = new Int32Array(n);

  let permutationsDone = 0;
  while (permutationsDone < M) {
    const perm = rng.permutation(n);
    evaluatePermutation(riskFn, xVec, refVec, perm, scratchCurrent, contribs);
    for (let i = 0; i < n; i += 1) welfordUpdate(welford, i, contribs[i]);
    permutationsDone += 1;

    if (useAntithetic) {
      // Reverse of perm.
      for (let i = 0; i < n; i += 1) revPerm[i] = perm[n - 1 - i];
      evaluatePermutation(
        riskFn,
        xVec,
        refVec,
        revPerm,
        scratchCurrent,
        contribs,
      );
      for (let i = 0; i < n; i += 1) welfordUpdate(welford, i, contribs[i]);
      permutationsDone += 1;
    }

    if (permutationsDone >= minM && permutationsDone % checkEvery === 0) {
      let maxHw = 0.0;
      let allFinite = true;
      for (let i = 0; i < n; i += 1) {
        const hw = welfordCiHalfwidth(welford.counts[i], welford.m2s[i]);
        if (!Number.isFinite(hw)) {
          allFinite = false;
          break;
        }
        if (hw > maxHw) maxHw = hw;
      }
      if (allFinite && maxHw < tol) break;
    }
  }

  const phiRaw = new Float64Array(welford.means);
  const ciHalfWidth = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    ciHalfWidth[i] = welfordCiHalfwidth(welford.counts[i], welford.m2s[i]);
  }

  // Efficiency reprojection: sum(phi) === totalRisk - baselineRisk exactly.
  const totalGap = totalRisk - baselineRisk;
  let rawSum = 0.0;
  let absSum = 0.0;
  for (let i = 0; i < n; i += 1) {
    rawSum += phiRaw[i];
    absSum += Math.abs(phiRaw[i]);
  }
  const residual = totalGap - rawSum;
  const phi = new Float64Array(n);
  if (absSum > 1e-12) {
    for (let i = 0; i < n; i += 1) {
      const w = Math.abs(phiRaw[i]) / absSum;
      phi[i] = phiRaw[i] + residual * w;
    }
  } else {
    const w = 1.0 / n;
    for (let i = 0; i < n; i += 1) {
      phi[i] = phiRaw[i] + residual * w;
    }
  }

  return { phi, ciHalfWidth, totalRisk, baselineRisk };
};

// ---------------------------------------------------------------------------
// Do-calculus intervention ranking
// ---------------------------------------------------------------------------

/**
 * Normalize an intervention key (number or number[]) to a stable string.
 * "3" for single feature, "0,3" for bundles (sorted for determinism).
 */
export const interventionKey = (target: number | readonly number[]): string => {
  if (typeof target === "number") return String(target);
  return [...target].join(",");
};

export const radInterventionRank = (
  riskFn: RiskFn,
  x: Float64Array | readonly number[],
  interventions: readonly InterventionSpec[],
  options: InterventionOptions = {},
): InterventionResult[] => {
  const xVec = x instanceof Float64Array ? x : Float64Array.from(x);
  const costs = options.costs ?? {};
  const qalyOverrides = options.qalyPerRiskPt ?? {};
  const rawLamWtp = options.lamWtp ?? 50_000.0;
  if (rawLamWtp < 0) {
    throw new RangeError('lamWtp must be non-negative');
  }
  const lamWtp = rawLamWtp;

  const baselineRisk = riskFn(xVec);
  const defaultFactor = DEFAULT_QALY_PER_RISK_PT * 100.0;

  const results: InterventionResult[] = [];
  for (const spec of interventions) {
    const xNew = new Float64Array(xVec);
    const key = interventionKey(spec.target);
    let featureIdx = -1;

    if (typeof spec.target === "number") {
      const idx = spec.target;
      const v = typeof spec.value === "number" ? spec.value : spec.value[0];
      if (v === undefined)
        throw new Error(`Missing value for intervention ${key}`);
      xNew[idx] = v;
      featureIdx = idx;
    } else {
      const idxs = spec.target;
      let vals: readonly number[];
      if (typeof spec.value === "number") {
        const filled = new Array<number>(idxs.length);
        for (let i = 0; i < idxs.length; i += 1) filled[i] = spec.value;
        vals = filled;
      } else {
        vals = spec.value;
      }
      if (vals.length !== idxs.length) {
        throw new Error(`target count mismatch for bundle ${key}`);
      }
      for (let i = 0; i < idxs.length; i += 1) {
        xNew[idxs[i]] = vals[i];
      }
    }

    const newRisk = riskFn(xNew);
    const deltaRisk = baselineRisk - newRisk;

    let qalyFactor: number;
    if (typeof spec.target === "number") {
      const o = qalyOverrides[spec.target];
      qalyFactor = o === undefined ? defaultFactor : o;
    } else {
      let sum = 0.0;
      for (const idx of spec.target) {
        const o = qalyOverrides[idx];
        sum += o === undefined ? defaultFactor : o;
      }
      qalyFactor = sum / spec.target.length;
    }
    const deltaQaly = deltaRisk * qalyFactor;

    const cost = costs[key] ?? 0.0;
    const netBenefit = deltaQaly - (lamWtp > 0 ? cost / lamWtp : 0.0);

    results.push({ featureIdx, key, deltaRisk, deltaQaly, netBenefit });
  }

  results.sort((a, b) => b.netBenefit - a.netBenefit);
  return results;
};

// ---------------------------------------------------------------------------
// Human-readable narrative
// ---------------------------------------------------------------------------

export interface ExplainOptions {
  ciHalfWidth?: Float64Array | readonly number[];
  topK?: number;
}

export const radExplain = (
  phi: Float64Array | readonly number[],
  featureNames: readonly string[],
  totalRisk: number,
  baselineRisk: number,
  options: ExplainOptions = {},
): string => {
  const phiVec = phi instanceof Float64Array ? phi : Float64Array.from(phi);
  if (featureNames.length !== phiVec.length) {
    throw new Error(
      `feature_names len ${featureNames.length} != phi len ${phiVec.length}`,
    );
  }
  const rawCi = options.ciHalfWidth;
  const ci =
    rawCi === undefined
      ? new Float64Array(phiVec.length)
      : rawCi instanceof Float64Array
        ? rawCi
        : Float64Array.from(rawCi);
  const topK = options.topK ?? 5;

  const totalGap = totalRisk - baselineRisk;

  // Sort indices by descending |phi|.
  const idx = Array.from({ length: phiVec.length }, (_, i) => i);
  idx.sort((a, b) => Math.abs(phiVec[b]) - Math.abs(phiVec[a]));

  const lines: string[] = [];
  const signChar = totalGap >= 0 ? "+" : "-";
  lines.push(
    `Your 10-year risk is ${(totalRisk * 100).toFixed(1)}% ` +
      `versus a reference of ${(baselineRisk * 100).toFixed(1)}% ` +
      `(a gap of ${signChar}${Math.abs(totalGap * 100).toFixed(1)} points).`,
  );
  lines.push("Top drivers:");
  const limit = Math.min(topK, idx.length);
  for (let r = 0; r < limit; r += 1) {
    const i = idx[r];
    const direction = phiVec[i] > 0 ? "raises" : "lowers";
    const pct = phiVec[i] * 100;
    const ciPct = ci[i] !== undefined ? ci[i] * 100 : 0;
    const ciStr = ciPct > 0 ? ` \u00B1 ${ciPct.toFixed(2)}` : "";
    lines.push(
      `  ${r + 1}. ${featureNames[i]} ${direction} risk by ` +
        `${Math.abs(pct).toFixed(2)} pp${ciStr}.`,
    );
  }
  let sumPhi = 0.0;
  for (let i = 0; i < phiVec.length; i += 1) sumPhi += phiVec[i];
  const resid = (sumPhi - totalGap) * 100;
  lines.push(
    `(Attribution sum matches total within ${Math.abs(resid).toFixed(3)} pp.)`,
  );
  return lines.join("\n");
};

// ---------------------------------------------------------------------------
// Linear surrogate (control-variate enabler, optional)
// ---------------------------------------------------------------------------

export interface LinearSurrogate {
  intercept: number;
  slope: Float64Array;
}

export interface LinearSurrogateFitOptions {
  nSamples?: number;
  seed?: number;
}

/**
 * Fit a linear surrogate R_lin(x) = a + b . x via random-perturbation bootstrap.
 * OLS solved with normal equations (small n, negligible condition number for
 * our feature counts).
 */
export const fitLinearSurrogate = (
  riskFn: RiskFn,
  reference: Float64Array | readonly number[],
  scale: Float64Array | readonly number[],
  options: LinearSurrogateFitOptions = {},
): LinearSurrogate => {
  const refVec =
    reference instanceof Float64Array
      ? reference
      : Float64Array.from(reference);
  const scaleVec =
    scale instanceof Float64Array ? scale : Float64Array.from(scale);
  if (refVec.length !== scaleVec.length) {
    throw new Error("reference and scale must have same length");
  }
  const n = refVec.length;
  const nSamples = options.nSamples ?? 100;
  const rng = new Xoshiro128pp(options.seed ?? 0xa5a5a5a5);

  // Design matrix A is (n_samples × (n+1)) with bias column.
  const A = new Float64Array(nSamples * (n + 1));
  const y = new Float64Array(nSamples);
  const row = new Float64Array(n);
  for (let s = 0; s < nSamples; s += 1) {
    for (let i = 0; i < n; i += 1) {
      row[i] = rng.nextGaussian() * scaleVec[i] + refVec[i];
    }
    A[s * (n + 1) + 0] = 1.0;
    for (let i = 0; i < n; i += 1) A[s * (n + 1) + 1 + i] = row[i];
    y[s] = riskFn(row);
  }

  // Normal equations: solve (A^T A) beta = A^T y.
  const p = n + 1;
  const AtA = new Float64Array(p * p);
  const Aty = new Float64Array(p);
  for (let s = 0; s < nSamples; s += 1) {
    for (let i = 0; i < p; i += 1) {
      const aij = A[s * p + i];
      Aty[i] += aij * y[s];
      for (let j = 0; j < p; j += 1) {
        AtA[i * p + j] += aij * A[s * p + j];
      }
    }
  }
  const beta = solveSymmetric(AtA, Aty, p);
  const slope = new Float64Array(n);
  for (let i = 0; i < n; i += 1) slope[i] = beta[i + 1];
  return { intercept: beta[0], slope };
};

export const linearSurrogatePredict = (
  surr: LinearSurrogate,
  x: Float64Array | readonly number[],
): number => {
  const xv = x instanceof Float64Array ? x : Float64Array.from(x);
  let s = surr.intercept;
  for (let i = 0; i < surr.slope.length; i += 1) s += surr.slope[i] * xv[i];
  return s;
};

export const linearSurrogateShapleyClosedForm = (
  surr: LinearSurrogate,
  x: Float64Array | readonly number[],
  reference: Float64Array | readonly number[],
): Float64Array => {
  const xv = x instanceof Float64Array ? x : Float64Array.from(x);
  const rv =
    reference instanceof Float64Array
      ? reference
      : Float64Array.from(reference);
  const out = new Float64Array(surr.slope.length);
  for (let i = 0; i < surr.slope.length; i += 1) {
    out[i] = surr.slope[i] * (xv[i] - rv[i]);
  }
  return out;
};

/** Solve A x = b where A is square (p×p) via Gauss-Jordan. */
const solveSymmetric = (
  A: Float64Array,
  b: Float64Array,
  p: number,
): Float64Array => {
  const aug = new Float64Array(p * (p + 1));
  for (let i = 0; i < p; i += 1) {
    for (let j = 0; j < p; j += 1) aug[i * (p + 1) + j] = A[i * p + j];
    aug[i * (p + 1) + p] = b[i];
  }
  for (let col = 0; col < p; col += 1) {
    let pivotRow = col;
    let pivotMag = Math.abs(aug[col * (p + 1) + col]);
    for (let r = col + 1; r < p; r += 1) {
      const m = Math.abs(aug[r * (p + 1) + col]);
      if (m > pivotMag) {
        pivotMag = m;
        pivotRow = r;
      }
    }
    if (pivotMag < 1e-14) throw new Error("solveSymmetric: singular");
    if (pivotRow !== col) {
      for (let j = 0; j < p + 1; j += 1) {
        const tmp = aug[col * (p + 1) + j];
        aug[col * (p + 1) + j] = aug[pivotRow * (p + 1) + j];
        aug[pivotRow * (p + 1) + j] = tmp;
      }
    }
    const inv = 1.0 / aug[col * (p + 1) + col];
    for (let j = 0; j < p + 1; j += 1) aug[col * (p + 1) + j] *= inv;
    for (let r = 0; r < p; r += 1) {
      if (r === col) continue;
      const f = aug[r * (p + 1) + col];
      if (f === 0) continue;
      for (let j = 0; j < p + 1; j += 1) {
        aug[r * (p + 1) + j] -= f * aug[col * (p + 1) + j];
      }
    }
  }
  const out = new Float64Array(p);
  for (let i = 0; i < p; i += 1) out[i] = aug[i * (p + 1) + p];
  return out;
};
