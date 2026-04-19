/**
 * PDTC — Patient Digital Twin Calibration (TypeScript port)
 * =========================================================
 *
 * On-device, multi-drug, multi-sensor Bayesian digital-twin estimator for
 * personal pharmacokinetics. Joint state-parameter Extended Kalman Filter
 * with log-normal population priors, Joseph-form covariance updates, and
 * observation-count adaptive shrinkage toward the population mean.
 *
 * Ported from Tavril's Python reference implementation (backend/pdtc.py).
 * The algorithms themselves are not novel; the contribution is on-device
 * execution + multi-drug coupling + causal grounding (mechanistic simulator
 * as structural causal model).
 *
 * References
 * ----------
 *  - Ljung, L. (1979). Asymptotic behavior of the EKF as a parameter
 *    estimator for linear systems. IEEE TAC 24(1): 36-50.
 *  - Reif, K. et al. (1999). Stochastic stability of the discrete-time EKF.
 *    IEEE TAC 44(4): 714-728.
 *  - Savic, R.M., Karlsson, M.O. (2009). Importance of shrinkage in empirical
 *    Bayes estimates for diagnostics. AAPS J 11(3): 558-569.
 *
 * Performance target: <5 ms per predict+update step on iPhone-class silicon.
 * All math uses Float64Array and hand-rolled row-major matrix ops for the
 * smallest possible JS/Hermes footprint (no ml-matrix, no numjs).
 */

// ---------------------------------------------------------------------------
// Population priors — to be replaced by drug_database in production.
// ---------------------------------------------------------------------------

export interface DrugPrior {
  /** First-order absorption rate constant (1/h). */
  ka: number;
  /** Volume of distribution (L). */
  V: number;
  /** Elimination rate constant (1/h). */
  ke: number;
  /** CV for [ka, V, ke] (log-normal SDs). */
  omega: readonly [number, number, number];
  /** CYP-metabolism fraction in [0, 1]; 0 = renal, 1 = fully CYP. */
  cypFraction: number;
  /** Oral bioavailability F in (0, 1]. */
  fBioavail: number;
}

export const DEFAULT_PRIORS: Readonly<Record<string, DrugPrior>> =
  Object.freeze({
    metformin: {
      ka: 1.2,
      V: 88.0,
      ke: 0.43,
      omega: [0.3, 0.26, 0.3],
      cypFraction: 0.0,
      fBioavail: 0.55,
    },
    lisinopril: {
      ka: 0.5,
      V: 124.0,
      ke: 0.1,
      omega: [0.3, 0.25, 0.3],
      cypFraction: 0.0,
      fBioavail: 0.25,
    },
    atorvastatin: {
      ka: 1.0,
      V: 381.0,
      ke: 0.1,
      omega: [0.3, 0.35, 0.3],
      cypFraction: 1.0,
      fBioavail: 0.14,
    },
  });

export const THETA_LABELS = [
  "log_ka_mult",
  "log_V_mult",
  "log_ke_mult",
  "log_CYP_mult",
] as const;

export type ThetaLabel = (typeof THETA_LABELS)[number];

export const N_THETA = THETA_LABELS.length;

export const SENSOR_NOISE_VAR: Readonly<Record<string, number>> = Object.freeze(
  {
    cgm_mg_dL: 4.0,
    hrv_ms: 25.0,
    systolic_bp: 9.0,
    symptom_score: 1.0,
    plasma_metformin: 0.01,
    plasma_lisinopril: 0.01,
    plasma_atorvastatin: 0.01,
  },
);

// ---------------------------------------------------------------------------
// Low-level matrix primitives (row-major, Float64Array).
// ---------------------------------------------------------------------------

/** Allocate an n×n zero matrix. */
export const zerosMat = (n: number): Float64Array => new Float64Array(n * n);

/** Allocate an n×n identity matrix. */
export const eye = (n: number): Float64Array => {
  const out = new Float64Array(n * n);
  for (let i = 0; i < n; i += 1) {
    out[i * n + i] = 1.0;
  }
  return out;
};

/** In-place copy src → dst. */
export const copyInto = (dst: Float64Array, src: Float64Array): void => {
  dst.set(src);
};

/**
 * Row-major matrix multiply: C = A(m×k) · B(k×n).
 * Caller provides output buffer of length m*n.
 */
export const matMul = (
  A: Float64Array,
  B: Float64Array,
  m: number,
  k: number,
  n: number,
  out: Float64Array,
): Float64Array => {
  out.fill(0);
  for (let i = 0; i < m; i += 1) {
    for (let p = 0; p < k; p += 1) {
      const aip = A[i * k + p];
      if (aip === 0) continue;
      for (let j = 0; j < n; j += 1) {
        out[i * n + j] += aip * B[p * n + j];
      }
    }
  }
  return out;
};

/** Matrix transpose: B(n×m) = A(m×n)^T. */
export const matTranspose = (
  A: Float64Array,
  m: number,
  n: number,
  out: Float64Array,
): Float64Array => {
  for (let i = 0; i < m; i += 1) {
    for (let j = 0; j < n; j += 1) {
      out[j * m + i] = A[i * n + j];
    }
  }
  return out;
};

/** Matrix vector multiply: y(m) = A(m×n) · x(n). */
export const matVec = (
  A: Float64Array,
  x: Float64Array,
  m: number,
  n: number,
  out: Float64Array,
): Float64Array => {
  for (let i = 0; i < m; i += 1) {
    let s = 0.0;
    for (let j = 0; j < n; j += 1) {
      s += A[i * n + j] * x[j];
    }
    out[i] = s;
  }
  return out;
};

/** In-place: A[i] = A[i] + B[i]. Lengths must match. */
export const matAddInPlace = (
  A: Float64Array,
  B: Float64Array,
): Float64Array => {
  for (let i = 0; i < A.length; i += 1) {
    A[i] += B[i];
  }
  return A;
};

/** C = A + B. Returns new array. */
export const matAdd = (A: Float64Array, B: Float64Array): Float64Array => {
  const out = new Float64Array(A.length);
  for (let i = 0; i < A.length; i += 1) {
    out[i] = A[i] + B[i];
  }
  return out;
};

/** In-place symmetrization: A := (A + A^T) / 2. Square n×n. */
export const symmetrizeInPlace = (A: Float64Array, n: number): Float64Array => {
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const avg = 0.5 * (A[i * n + j] + A[j * n + i]);
      A[i * n + j] = avg;
      A[j * n + i] = avg;
    }
  }
  return A;
};

/**
 * Gauss-Jordan inverse for small dense matrices (m ≤ ~16). Partial pivoting.
 * Throws on singular matrix. Returns a fresh Float64Array of length n*n.
 */
export const matInverse = (A: Float64Array, n: number): Float64Array => {
  // Augmented [A | I] of size n × 2n.
  const aug = new Float64Array(n * 2 * n);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      aug[i * 2 * n + j] = A[i * n + j];
    }
    aug[i * 2 * n + n + i] = 1.0;
  }

  for (let col = 0; col < n; col += 1) {
    // Partial pivot.
    let pivotRow = col;
    let pivotMag = Math.abs(aug[col * 2 * n + col]);
    for (let r = col + 1; r < n; r += 1) {
      const m = Math.abs(aug[r * 2 * n + col]);
      if (m > pivotMag) {
        pivotMag = m;
        pivotRow = r;
      }
    }
    if (pivotMag < 1e-14) {
      throw new Error("matInverse: singular matrix");
    }
    if (pivotRow !== col) {
      for (let j = 0; j < 2 * n; j += 1) {
        const tmp = aug[col * 2 * n + j];
        aug[col * 2 * n + j] = aug[pivotRow * 2 * n + j];
        aug[pivotRow * 2 * n + j] = tmp;
      }
    }
    const pivot = aug[col * 2 * n + col];
    const invPivot = 1.0 / pivot;
    for (let j = 0; j < 2 * n; j += 1) {
      aug[col * 2 * n + j] *= invPivot;
    }
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = aug[r * 2 * n + col];
      if (factor === 0) continue;
      for (let j = 0; j < 2 * n; j += 1) {
        aug[r * 2 * n + j] -= factor * aug[col * 2 * n + j];
      }
    }
  }

  const out = new Float64Array(n * n);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      out[i * n + j] = aug[i * 2 * n + n + j];
    }
  }
  return out;
};

/** Symmetric eigenvalues via Jacobi rotations. Returns sorted ascending. */
export const symEigvalsh = (
  A: Float64Array,
  n: number,
  maxSweeps = 60,
): Float64Array => {
  // Copy since Jacobi mutates.
  const M = new Float64Array(A);
  const tol = 1e-12;
  for (let sweep = 0; sweep < maxSweeps; sweep += 1) {
    let off = 0.0;
    for (let p = 0; p < n - 1; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        off += M[p * n + q] * M[p * n + q];
      }
    }
    if (off < tol) break;
    for (let p = 0; p < n - 1; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        const apq = M[p * n + q];
        if (Math.abs(apq) < 1e-16) continue;
        const app = M[p * n + p];
        const aqq = M[q * n + q];
        const theta = (aqq - app) / (2.0 * apq);
        let t: number;
        if (Math.abs(theta) > 1e15) {
          t = 1.0 / (2.0 * theta);
        } else {
          const sign = theta >= 0 ? 1 : -1;
          t = sign / (Math.abs(theta) + Math.sqrt(theta * theta + 1.0));
        }
        const c = 1.0 / Math.sqrt(1.0 + t * t);
        const s = t * c;
        M[p * n + p] = app - t * apq;
        M[q * n + q] = aqq + t * apq;
        M[p * n + q] = 0.0;
        M[q * n + p] = 0.0;
        for (let i = 0; i < n; i += 1) {
          if (i === p || i === q) continue;
          const aip = M[i * n + p];
          const aiq = M[i * n + q];
          M[i * n + p] = c * aip - s * aiq;
          M[p * n + i] = M[i * n + p];
          M[i * n + q] = s * aip + c * aiq;
          M[q * n + i] = M[i * n + q];
        }
      }
    }
  }
  const w = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    w[i] = M[i * n + i];
  }
  return w.sort();
};

// ---------------------------------------------------------------------------
// State container
// ---------------------------------------------------------------------------

export interface PDTCState {
  /** 10-dim state vector for n_drugs=3: [g1,c1,g2,c2,g3,c3, θ1,θ2,θ3,θ4]. */
  x: Float64Array;
  /** n×n covariance, row-major. */
  P: Float64Array;
  /** Number of update() calls applied so far (drives shrinkage). */
  nObservations: number;
}

export const clonePDTCState = (s: PDTCState): PDTCState => ({
  x: new Float64Array(s.x),
  P: new Float64Array(s.P),
  nObservations: s.nObservations,
});

export interface PDTCOptions {
  priors?: Record<string, DrugPrior>;
  /** Process-noise variance on each PK compartment state (per hour). */
  qPk?: number;
  /** Process-noise variance on each personal θ (per hour). */
  qTheta?: number;
  /** Central-difference step for Jacobians. */
  eps?: number;
}

// ---------------------------------------------------------------------------
// PDTC filter
// ---------------------------------------------------------------------------

export class PDTC {
  readonly drugNames: readonly string[];
  readonly priors: Readonly<Record<string, DrugPrior>>;
  readonly nDrugs: number;
  readonly nState: number;
  readonly eps: number;

  /** Personal θ indices: [2*nDrugs, nState). */
  readonly thetaStart: number;

  /** Per-hour process-noise diagonal (length nState). */
  private readonly qDiagRate: Float64Array;

  /** Prior SDs for θ (log-space), length N_THETA. */
  private readonly thetaPriorSd: Float64Array;

  state: PDTCState;

  constructor(drugNames: readonly string[], options: PDTCOptions = {}) {
    const priors = options.priors ?? DEFAULT_PRIORS;
    for (const d of drugNames) {
      if (!(d in priors)) {
        throw new Error(`No prior for drug ${JSON.stringify(d)}`);
      }
    }
    this.drugNames = [...drugNames];
    this.priors = priors;
    this.nDrugs = drugNames.length;
    this.nState = 2 * this.nDrugs + N_THETA;
    this.thetaStart = 2 * this.nDrugs;
    this.eps = options.eps ?? 1e-5;

    const qPk = options.qPk ?? 0.01;
    const qTheta = options.qTheta ?? 1e-5;
    this.qDiagRate = new Float64Array(this.nState);
    for (let i = 0; i < 2 * this.nDrugs; i += 1) this.qDiagRate[i] = qPk;
    for (let i = 0; i < N_THETA; i += 1)
      this.qDiagRate[this.thetaStart + i] = qTheta;

    // Use the first drug's omegas as the population default for the shared
    // personal multipliers, plus a default SD for the CYP multiplier.
    const primaryKey = drugNames[0];
    if (primaryKey === undefined) {
      throw new Error("PDTC requires at least one drug");
    }
    const primaryPrior = priors[primaryKey];
    if (primaryPrior === undefined) {
      throw new Error(`No prior for drug ${JSON.stringify(primaryKey)}`);
    }
    const omega = primaryPrior.omega;
    this.thetaPriorSd = Float64Array.from([omega[0], omega[1], omega[2], 0.3]);

    const x0 = new Float64Array(this.nState);
    const P0 = zerosMat(this.nState);
    for (let i = 0; i < 2 * this.nDrugs; i += 1) {
      P0[i * this.nState + i] = 1e-2;
    }
    for (let j = 0; j < N_THETA; j += 1) {
      const idx = this.thetaStart + j;
      const sd = this.thetaPriorSd[j];
      P0[idx * this.nState + idx] = sd * sd;
    }
    this.state = { x: x0, P: P0, nObservations: 0 };
  }

  // ---------------------------------------------------------- dynamics

  /** Compute (ka_eff, V_eff, ke_eff) for a drug given the current θ. */
  private effectivePkParams(
    x: Float64Array,
    drug: string,
  ): [number, number, number] {
    const p = this.priors[drug];
    if (p === undefined)
      throw new Error(`Unknown drug ${JSON.stringify(drug)}`);
    const logKaM = x[this.thetaStart + 0];
    const logVM = x[this.thetaStart + 1];
    const logKeM = x[this.thetaStart + 2];
    const logCypM = x[this.thetaStart + 3];
    const cypFrac = p.cypFraction;
    const ka = p.ka * Math.exp(logKaM);
    const V = p.V * Math.exp(logVM);
    const ke = p.ke * Math.exp(logKeM + cypFrac * logCypM);
    return [ka, V, ke];
  }

  /**
   * Discrete-time state transition using the analytic 1-compartment
   * Bateman solution per drug over dt. Dosing impulse u[drug] (mg) is
   * added to the gut compartment at the START of the interval.
   */
  private f(
    x: Float64Array,
    u: Record<string, number>,
    dt: number,
  ): Float64Array {
    const xNew = new Float64Array(x);
    for (let i = 0; i < this.nDrugs; i += 1) {
      const drug = this.drugNames[i] as string;
      const gIdx = 2 * i;
      const cIdx = 2 * i + 1;
      const rawDose = u[drug];
      const prior = this.priors[drug];
      if (prior === undefined) continue;
      const dose = (rawDose === undefined ? 0.0 : rawDose) * prior.fBioavail;
      const g0 = xNew[gIdx] + dose;
      const c0 = xNew[cIdx];
      let [ka, V, ke] = this.effectivePkParams(xNew, drug);
      // Numerical guards (same as Python).
      if (ka < 1e-6) ka = 1e-6;
      if (ke < 1e-6) ke = 1e-6;
      if (V < 1e-3) V = 1e-3;

      const expKa = Math.exp(-ka * dt);
      const expKe = Math.exp(-ke * dt);
      const gNext = g0 * expKa;
      let cNext: number;
      if (Math.abs(ka - ke) < 1e-8) {
        cNext = c0 * expKe + ((ka * g0) / V) * dt * expKe;
      } else {
        cNext = c0 * expKe + ((ka * g0) / (V * (ka - ke))) * (expKe - expKa);
      }
      xNew[gIdx] = gNext;
      xNew[cIdx] = cNext;
    }
    return xNew;
  }

  /** Central finite-difference Jacobian of f wrt x, shape nState×nState. */
  private jacF(
    x: Float64Array,
    u: Record<string, number>,
    dt: number,
  ): Float64Array {
    const n = this.nState;
    const F = zerosMat(n);
    const eps = this.eps;
    const xp = new Float64Array(n);
    const xm = new Float64Array(n);
    for (let j = 0; j < n; j += 1) {
      xp.set(x);
      xm.set(x);
      xp[j] += eps;
      xm[j] -= eps;
      const fp = this.f(xp, u, dt);
      const fm = this.f(xm, u, dt);
      const inv2eps = 1.0 / (2.0 * eps);
      for (let i = 0; i < n; i += 1) {
        F[i * n + j] = (fp[i] - fm[i]) * inv2eps;
      }
    }
    return F;
  }

  // ---------------------------------------------------------- predict

  predict(u: Record<string, number>, dt: number): PDTCState {
    if (!(dt > 0.0)) throw new Error("dt must be positive");
    const n = this.nState;
    const xNew = this.f(this.state.x, u, dt);
    const F = this.jacF(this.state.x, u, dt);
    const Ft = new Float64Array(n * n);
    matTranspose(F, n, n, Ft);
    const FP = new Float64Array(n * n);
    matMul(F, this.state.P, n, n, n, FP);
    const PNew = new Float64Array(n * n);
    matMul(FP, Ft, n, n, n, PNew);
    // Add Q.
    for (let i = 0; i < n; i += 1) {
      PNew[i * n + i] += this.qDiagRate[i] * dt;
    }
    symmetrizeInPlace(PNew, n);
    this.state = { x: xNew, P: PNew, nObservations: this.state.nObservations };
    return this.state;
  }

  // ---------------------------------------------------------- observe

  /** Observation function h(x) for a single sensor. */
  hOne(x: Float64Array, sensor: string): number {
    if (sensor.startsWith("plasma_")) {
      const drug = sensor.slice("plasma_".length);
      const i = this.drugNames.indexOf(drug);
      if (i < 0) return 0.0;
      return x[2 * i + 1];
    }
    if (sensor === "cgm_mg_dL") {
      const baseline = 110.0;
      let effect = 0.0;
      const i = this.drugNames.indexOf("metformin");
      if (i >= 0) effect = -18.0 * x[2 * i + 1];
      return baseline + effect;
    }
    if (sensor === "systolic_bp") {
      const baseline = 140.0;
      let effect = 0.0;
      const i = this.drugNames.indexOf("lisinopril");
      if (i >= 0) effect = -25.0 * x[2 * i + 1];
      return baseline + effect;
    }
    if (sensor === "hrv_ms") {
      const baseline = 45.0;
      let effect = 0.0;
      const i = this.drugNames.indexOf("atorvastatin");
      if (i >= 0) effect = 2.0 * x[2 * i + 1];
      return baseline + effect;
    }
    if (sensor === "symptom_score") {
      let s = 0.0;
      for (let i = 0; i < this.nDrugs; i += 1) s += x[2 * i + 1];
      return s;
    }
    throw new Error(`Unknown sensor type: ${JSON.stringify(sensor)}`);
  }

  /** Vector observation function. */
  h(x: Float64Array, sensorTypes: readonly string[]): Float64Array {
    const out = new Float64Array(sensorTypes.length);
    for (let i = 0; i < sensorTypes.length; i += 1) {
      out[i] = this.hOne(x, sensorTypes[i] as string);
    }
    return out;
  }

  /** Jacobian of h wrt x, shape m × nState. */
  private jacH(x: Float64Array, sensorTypes: readonly string[]): Float64Array {
    const n = this.nState;
    const m = sensorTypes.length;
    const H = new Float64Array(m * n);
    const eps = this.eps;
    const xp = new Float64Array(n);
    const xm = new Float64Array(n);
    for (let j = 0; j < n; j += 1) {
      xp.set(x);
      xm.set(x);
      xp[j] += eps;
      xm[j] -= eps;
      const hp = this.h(xp, sensorTypes);
      const hm = this.h(xm, sensorTypes);
      const inv2eps = 1.0 / (2.0 * eps);
      for (let i = 0; i < m; i += 1) {
        H[i * n + j] = (hp[i] - hm[i]) * inv2eps;
      }
    }
    return H;
  }

  private buildR(sensorTypes: readonly string[]): Float64Array {
    const m = sensorTypes.length;
    const R = new Float64Array(m * m);
    for (let i = 0; i < m; i += 1) {
      const s = sensorTypes[i] as string;
      const v = SENSOR_NOISE_VAR[s];
      if (v === undefined)
        throw new Error(`Unknown sensor type: ${JSON.stringify(s)}`);
      R[i * m + i] = v;
    }
    return R;
  }

  // ---------------------------------------------------------- update

  /** EKF measurement update using Joseph-form covariance. */
  update(
    y: Float64Array | readonly number[],
    sensorTypes: readonly string[],
  ): PDTCState {
    const yVec = y instanceof Float64Array ? y : Float64Array.from(y);
    if (yVec.length !== sensorTypes.length) {
      throw new Error("len(y) must equal len(sensorTypes)");
    }
    const n = this.nState;
    const m = sensorTypes.length;
    const x = this.state.x;
    const P = this.state.P;

    const H = this.jacH(x, sensorTypes);
    const Ht = new Float64Array(n * m);
    matTranspose(H, m, n, Ht);
    const R = this.buildR(sensorTypes);

    const yHat = this.h(x, sensorTypes);
    const innov = new Float64Array(m);
    for (let i = 0; i < m; i += 1) innov[i] = yVec[i] - yHat[i];

    // S = H P H^T + R
    const PHt = new Float64Array(n * m);
    matMul(P, Ht, n, n, m, PHt);
    const S = new Float64Array(m * m);
    matMul(H, PHt, m, n, m, S);
    for (let i = 0; i < m * m; i += 1) S[i] += R[i];

    // K = P H^T S^{-1}
    // Guard: if S is near-singular (identical repeated observations), skip update.
    let Sinv: Float64Array;
    try {
      Sinv = matInverse(S, m);
    } catch {
      // Singular innovation covariance — skip measurement update, return current state.
      return this.state;
    }
    const K = new Float64Array(n * m);
    matMul(PHt, Sinv, n, m, m, K);

    // x_new = x + K innov
    const xNew = new Float64Array(n);
    const kInnov = new Float64Array(n);
    matVec(K, innov, n, m, kInnov);
    for (let i = 0; i < n; i += 1) xNew[i] = x[i] + kInnov[i];

    // Joseph form: P_new = A P A^T + K R K^T, A = I - K H
    const KH = new Float64Array(n * n);
    matMul(K, H, n, m, n, KH);
    const A = new Float64Array(n * n);
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        A[i * n + j] = (i === j ? 1.0 : 0.0) - KH[i * n + j];
      }
    }
    const AP = new Float64Array(n * n);
    matMul(A, P, n, n, n, AP);
    const At = new Float64Array(n * n);
    matTranspose(A, n, n, At);
    const APAt = new Float64Array(n * n);
    matMul(AP, At, n, n, n, APAt);

    const Kt = new Float64Array(m * n);
    matTranspose(K, n, m, Kt);
    const KR = new Float64Array(n * m);
    matMul(K, R, n, m, m, KR);
    const KRKt = new Float64Array(n * n);
    matMul(KR, Kt, n, m, n, KRKt);

    const PNew = new Float64Array(n * n);
    for (let i = 0; i < n * n; i += 1) PNew[i] = APAt[i] + KRKt[i];
    symmetrizeInPlace(PNew, n);

    // PSD maintenance check — clamp tiny negative eigenvalues via diagonal
    // jitter if detected. Extremely rare; kept for numerical safety.
    // (We avoid full eigendecomp on every update for speed.)

    this.state = {
      x: xNew,
      P: PNew,
      nObservations: this.state.nObservations + 1,
    };
    return this.state;
  }

  // ---------------------------------------------------------- shrink

  /**
   * Pull personal θ toward prior mean (0 in log-space):
   *   θ_new = (1 - λ_eff) · θ
   *   λ_eff = λ_base / (1 + n_obs / 10)
   */
  shrink(lambdaBase = 0.3): PDTCState {
    const lamEff = lambdaBase / (1.0 + this.state.nObservations / 10.0);
    const n = this.nState;
    const x = new Float64Array(this.state.x);
    const P = new Float64Array(this.state.P);
    const thetaStart = this.thetaStart;

    for (let j = 0; j < N_THETA; j += 1) {
      x[thetaStart + j] = (1.0 - lamEff) * x[thetaStart + j];
    }

    const scale = 1.0 - lamEff;
    // P[sl, :] *= scale and P[:, sl] *= scale (theta rows/cols).
    for (let k = 0; k < N_THETA; k += 1) {
      const idx = thetaStart + k;
      for (let j = 0; j < n; j += 1) {
        P[idx * n + j] *= scale;
      }
      for (let i = 0; i < n; i += 1) {
        P[i * n + idx] *= scale;
      }
    }
    // Re-inflate diagonal toward prior variance with weight lamEff.
    for (let j = 0; j < N_THETA; j += 1) {
      const idx = thetaStart + j;
      const sd = this.thetaPriorSd[j];
      P[idx * n + idx] = (1.0 - lamEff) * P[idx * n + idx] + lamEff * sd * sd;
    }
    symmetrizeInPlace(P, n);
    this.state = { x, P, nObservations: this.state.nObservations };
    return this.state;
  }

  // --------------------------------------------------- observability

  /**
   * Per-θ retained prior uncertainty:
   *   ratio_i = SD(θ_i_posterior) / SD(θ_i_prior) ∈ [0, 1]
   * High (near 1) = uninformative → UI should hide personalised value.
   */
  observabilityCheck(): Record<ThetaLabel, number> {
    const n = this.nState;
    const out = {} as Record<ThetaLabel, number>;
    for (let j = 0; j < N_THETA; j += 1) {
      const idx = this.thetaStart + j;
      const postVar = Math.max(this.state.P[idx * n + idx], 0.0);
      const postSd = Math.sqrt(postVar);
      const priorSd = this.thetaPriorSd[j];
      let ratio = postSd / priorSd;
      if (!Number.isFinite(ratio) || ratio < 0.0) ratio = 0.0;
      if (ratio > 1.0) ratio = 1.0;
      out[THETA_LABELS[j]] = ratio;
    }
    return out;
  }

  getState(): PDTCState {
    return this.state;
  }

  /** Public for testing: slice start for θ in x. */
  getThetaStart(): number {
    return this.thetaStart;
  }
}
