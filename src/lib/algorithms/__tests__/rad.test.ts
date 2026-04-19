/**
 * Port of backend/tests/test_rad.py — 12 tests.
 *
 * Axioms: efficiency, symmetry, null player, linearity.
 * Plus: additive ground-truth convergence, Monte Carlo CI scaling,
 * intervention ranking ordering, cost penalty inversion, bundles,
 * linear-surrogate recovery, explain smoke test, timing.
 */

import {
  radShapley,
  radInterventionRank,
  radExplain,
  fitLinearSurrogate,
  type RiskFn,
} from "../index";

// ---------------------------------------------------------------------------
// Helper risk functions (stand-ins for the Framingham ODE model).
// ---------------------------------------------------------------------------

const linearRisk = (beta: ArrayLike<number>): RiskFn => {
  const b = Float64Array.from(beta as Float64Array);
  return (x: Float64Array): number => {
    let s = 0.0;
    for (let i = 0; i < b.length; i += 1) s += b[i] * x[i];
    return s;
  };
};

const symmetricRisk: RiskFn = (x: Float64Array): number => x[0] + x[1];

const withNullFeature = (beta: ArrayLike<number>): RiskFn => {
  const b = Float64Array.from(beta as Float64Array);
  return (x: Float64Array): number => {
    let s = 0.0;
    for (let i = 0; i < b.length - 1; i += 1) s += b[i] * x[i];
    return s;
  };
};

// ---------------------------------------------------------------------------
// Axioms
// ---------------------------------------------------------------------------

describe("RAD — Shapley axioms", () => {
  test("efficiency axiom", () => {
    const beta = [0.1, -0.2, 0.05, 0.3, 0.0];
    const risk = linearRisk(beta);
    const x = Float64Array.from([1.0, 2.0, 3.0, 0.5, 1.1]);
    const ref = new Float64Array(5);
    const { phi, totalRisk, baselineRisk } = radShapley(risk, x, ref, {
      M: 80,
      seed: 0,
    });
    let sumPhi = 0.0;
    for (let i = 0; i < phi.length; i += 1) sumPhi += phi[i];
    expect(Math.abs(sumPhi - (totalRisk - baselineRisk))).toBeLessThan(1e-9);
  });

  test("symmetry axiom", () => {
    const x = Float64Array.from([2.5, 2.5]);
    const ref = Float64Array.from([0.0, 0.0]);
    const { phi } = radShapley(symmetricRisk, x, ref, {
      M: 200,
      seed: 1,
    });
    // Equal inputs and symmetric risk → exactly equal attribution.
    expect(Math.abs(phi[0] - phi[1])).toBeLessThan(1e-9);
  });

  test("null player axiom", () => {
    const beta = [0.3, -0.2, 0.4, 0.0];
    const risk = withNullFeature(beta);
    const x = Float64Array.from([1.0, 2.0, 3.0, 99.0]);
    const ref = new Float64Array(4);
    const { phi } = radShapley(risk, x, ref, {
      M: 200,
      seed: 2,
    });
    expect(Math.abs(phi[phi.length - 1])).toBeLessThan(1e-6);
  });

  test("linearity axiom", () => {
    const betaA = [0.2, -0.1, 0.05];
    const betaB = [-0.05, 0.3, 0.1];
    const ra = linearRisk(betaA);
    const rb = linearRisk(betaB);
    const rSum: RiskFn = (x) => ra(x) + rb(x);

    const x = Float64Array.from([1.0, 2.0, 3.0]);
    const ref = new Float64Array(3);

    const phiA = radShapley(ra, x, ref, {
      M: 150,
      seed: 3,
      useAntithetic: false,
    }).phi;
    const phiB = radShapley(rb, x, ref, {
      M: 150,
      seed: 3,
      useAntithetic: false,
    }).phi;
    const phiS = radShapley(rSum, x, ref, {
      M: 150,
      seed: 3,
      useAntithetic: false,
    }).phi;

    for (let i = 0; i < 3; i += 1) {
      expect(Math.abs(phiA[i] + phiB[i] - phiS[i])).toBeLessThan(5e-3);
    }
  });
});

// ---------------------------------------------------------------------------
// Ground truth — additive models
// ---------------------------------------------------------------------------

describe("RAD — ground truth", () => {
  test("additive ground truth convergence", () => {
    const beta = [0.08, 0.15, -0.05, 0.22, 0.01];
    const risk = linearRisk(beta);
    const x = Float64Array.from([1.0, 2.0, 3.0, 0.4, 7.0]);
    const ref = Float64Array.from([0.5, 1.0, 2.0, 0.1, 3.0]);
    const truth = new Float64Array(beta.length);
    for (let i = 0; i < beta.length; i += 1)
      truth[i] = beta[i] * (x[i] - ref[i]);

    const { phi, ciHalfWidth } = radShapley(risk, x, ref, {
      M: 400,
      seed: 42,
      tol: 1e-6,
    });
    for (let i = 0; i < phi.length; i += 1) {
      const tol = Math.max(ciHalfWidth[i] * 2, 1e-3);
      expect(Math.abs(phi[i] - truth[i])).toBeLessThan(tol);
    }
  });
});

// ---------------------------------------------------------------------------
// Monte Carlo CI scaling
// ---------------------------------------------------------------------------

describe("RAD — CI scaling", () => {
  test("CI half-width shrinks roughly as sqrt(M)", () => {
    const risk: RiskFn = (x) => x[0] * x[1] + 0.3 * x[2];
    const x = Float64Array.from([1.5, 2.5, 3.0]);
    const ref = Float64Array.from([0.5, 1.0, 1.0]);

    const ciSmall = radShapley(risk, x, ref, {
      M: 40,
      minM: 40,
      seed: 7,
      tol: 0.0,
      useAntithetic: false,
    }).ciHalfWidth;
    const ciBig = radShapley(risk, x, ref, {
      M: 160,
      minM: 160,
      seed: 7,
      tol: 0.0,
      useAntithetic: false,
    }).ciHalfWidth;

    let maxSmall = 0;
    let maxBig = 0;
    for (let i = 0; i < ciSmall.length; i += 1)
      if (ciSmall[i] > maxSmall) maxSmall = ciSmall[i];
    for (let i = 0; i < ciBig.length; i += 1)
      if (ciBig[i] > maxBig) maxBig = ciBig[i];
    const ratio = maxSmall / Math.max(maxBig, 1e-12);
    expect(ratio).toBeGreaterThan(1.5);
  });
});

// ---------------------------------------------------------------------------
// Intervention ranking
// ---------------------------------------------------------------------------

describe("RAD — intervention rank", () => {
  test("ranking matches analytic gradient order for linear risk", () => {
    const beta = [0.05, 0.2, 0.1, 0.02];
    const risk = linearRisk(beta);
    const x = Float64Array.from([2.0, 1.5, 4.0, 10.0]);
    const interventions = [
      { target: 0, value: 0.0 },
      { target: 1, value: 0.0 },
      { target: 2, value: 0.0 },
      { target: 3, value: 0.0 },
    ];
    const ranked = radInterventionRank(risk, x, interventions);
    const gotIdx = ranked.map((r) => Number(r.key));

    const analytic = [0, 1, 2, 3]
      .slice()
      .sort((a, b) => beta[b] * x[b] - beta[a] * x[a]);
    expect(gotIdx).toEqual(analytic);
  });

  test("bundle intervention ranks above single when delta is larger", () => {
    const beta = [0.1, 0.2, 0.05];
    const risk = linearRisk(beta);
    const x = Float64Array.from([2.0, 2.0, 2.0]);
    const ranked = radInterventionRank(risk, x, [
      { target: [0, 1], value: [0.0, 0.0] },
      { target: 2, value: 0.0 },
    ]);
    expect(ranked[0].key).toBe("0,1");
  });

  test("cost penalty flips ranking order", () => {
    const beta = [0.1, 0.1];
    const risk = linearRisk(beta);
    const x = Float64Array.from([1.0, 1.0]);
    const ranked = radInterventionRank(
      risk,
      x,
      [
        { target: 0, value: 0.0 },
        { target: 1, value: 0.0 },
      ],
      {
        costs: { "0": 1_000_000.0, "1": 0.0 },
        lamWtp: 50_000.0,
      },
    );
    expect(ranked[0].key).toBe("1");
    expect(ranked[1].key).toBe("0");
  });
});

// ---------------------------------------------------------------------------
// Linear surrogate
// ---------------------------------------------------------------------------

describe("RAD — linear surrogate", () => {
  test("recovers coefficients of a linear risk", () => {
    const beta = [0.3, -0.2, 0.1];
    const risk = linearRisk(beta);
    const ref = new Float64Array(3);
    const scale = Float64Array.from([1.0, 1.0, 1.0]);
    const surr = fitLinearSurrogate(risk, ref, scale, {
      nSamples: 200,
      seed: 11,
    });
    for (let i = 0; i < beta.length; i += 1) {
      expect(Math.abs(surr.slope[i] - beta[i])).toBeLessThan(1e-6);
    }
  });
});

// ---------------------------------------------------------------------------
// Explain smoke test
// ---------------------------------------------------------------------------

describe("RAD — explain", () => {
  test("narrative mentions top feature and headline numbers", () => {
    const phi = Float64Array.from([0.12, 0.08, 0.06, 0.05, 0.03]);
    const names = ["LDL", "SBP", "A1c", "BMI", "Smoking"];
    const text = radExplain(phi, names, 0.34, 0.0, {
      ciHalfWidth: Float64Array.from([0.01, 0.008, 0.005, 0.004, 0.003]),
    });
    expect(text).toContain("LDL");
    expect(text).toContain("10-year risk");
    expect(text).toContain("Top drivers");
  });
});

// ---------------------------------------------------------------------------
// Timing
// ---------------------------------------------------------------------------

describe("RAD — timing", () => {
  test("10 features, M=100 antithetic under 500 ms", () => {
    const beta = new Float64Array(10);
    for (let i = 0; i < 10; i += 1) beta[i] = 0.01 + (i * (0.2 - 0.01)) / 9;
    const risk = linearRisk(beta);
    const x = new Float64Array(10);
    for (let i = 0; i < 10; i += 1) x[i] = 0.5 + (i * (5.0 - 0.5)) / 9;
    const ref = new Float64Array(10);

    // Warm-up.
    radShapley(risk, x, ref, { M: 4, minM: 4, seed: 99, tol: 0.0 });

    const start = performance.now();
    const { phi, totalRisk, baselineRisk } = radShapley(risk, x, ref, {
      M: 100,
      minM: 100,
      seed: 99,
      useAntithetic: true,
      tol: 0.0,
    });
    const elapsedMs = performance.now() - start;
    console.log(
      `[timing] RAD 10f M=100 antithetic: ${elapsedMs.toFixed(1)} ms`,
    );
    expect(elapsedMs).toBeLessThan(500);
    let sumPhi = 0;
    for (let i = 0; i < phi.length; i += 1) sumPhi += phi[i];
    expect(Math.abs(sumPhi - (totalRisk - baselineRisk))).toBeLessThan(1e-9);
  });
});

// ---------------------------------------------------------------------------
// Regression: negative lamWtp validation (fix: throw RangeError)
// ---------------------------------------------------------------------------

describe('radInterventionRank — lamWtp validation regression', () => {
  const linearRisk: RiskFn = (x) => x[0] * 0.3 + x[1] * 0.2;
  const x = Float64Array.from([0.8, 0.6]);

  test('should throw RangeError when lamWtp is negative', () => {
    expect(() =>
      radInterventionRank(linearRisk, x, [{ target: 0, value: 0.0 }], {
        lamWtp: -1,
      }),
    ).toThrow(RangeError);
  });

  test('should NOT throw when lamWtp is zero', () => {
    expect(() =>
      radInterventionRank(linearRisk, x, [{ target: 0, value: 0.0 }], {
        lamWtp: 0,
      }),
    ).not.toThrow();
  });

  test('should NOT throw when lamWtp is a large positive value', () => {
    expect(() =>
      radInterventionRank(linearRisk, x, [{ target: 0, value: 0.0 }], {
        lamWtp: 100_000,
      }),
    ).not.toThrow();
  });
});
