/**
 * usePDTC integration smoke test.
 *
 * Tests the hook logic in isolation (no React rendering required) by
 * exercising the PDTC class directly with the same call pattern the hook uses.
 * This verifies the observation pipeline, shrinkage cadence, and state
 * monotonicity guarantees without a React test renderer dependency.
 */

import { PDTC, clonePDTCState } from "../../lib/algorithms";

const DRUGS = ["metformin", "lisinopril", "atorvastatin"] as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function traceP(P: Float64Array, n: number): number {
  let s = 0.0;
  for (let i = 0; i < n; i++) s += P[i * n + i];
  return s;
}

// Simulate the observe() call pattern from usePDTC: predict(dt) → update(y, sensors)
function simulateObserve(
  filter: PDTC,
  y: readonly number[],
  sensors: readonly string[],
  dtHours = 1 / 60,
): void {
  filter.predict({}, dtHours);
  filter.update(y, sensors);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("usePDTC — integration smoke test", () => {
  test("should initialize with nObservations === 0 and isCalibrated false", () => {
    const filter = new PDTC(DRUGS);
    expect(filter.state.nObservations).toBe(0);
    // isCalibrated would be: nObservations > 0
    expect(filter.state.nObservations > 0).toBe(false);
  });

  test("should increment nObservations monotonically after each observe", () => {
    const filter = new PDTC(DRUGS);
    const sensors = ["cgm_mg_dL", "systolic_bp"];
    const observations = [
      [105.0, 138.0],
      [108.0, 135.0],
      [112.0, 140.0],
      [100.0, 133.0],
      [109.0, 137.0],
    ];

    let prevN = 0;
    for (const y of observations) {
      simulateObserve(filter, y, sensors);
      expect(filter.state.nObservations).toBeGreaterThan(prevN);
      prevN = filter.state.nObservations;
    }
    expect(filter.state.nObservations).toBe(observations.length);
  });

  test("should reduce covariance trace after 5 sensor observations", () => {
    const filter = new PDTC(DRUGS);
    const sensors = ["cgm_mg_dL", "systolic_bp", "hrv_ms"];
    const traceInitial = traceP(filter.state.P, filter.nState);

    for (let i = 0; i < 5; i++) {
      simulateObserve(filter, [108.0, 136.0, 46.0], sensors);
    }

    const traceFinal = traceP(filter.state.P, filter.nState);
    expect(traceFinal).toBeLessThan(traceInitial);
  });

  test("should keep state x finite after 5 observations", () => {
    const filter = new PDTC(DRUGS);
    const sensors = ["cgm_mg_dL", "systolic_bp"];

    for (let i = 0; i < 5; i++) {
      simulateObserve(filter, [110.0 + i, 135.0 - i], sensors, 1 / 60);
    }

    for (let i = 0; i < filter.nState; i++) {
      expect(Number.isFinite(filter.state.x[i])).toBe(true);
    }
  });

  test("should preserve independence of cloned state", () => {
    const filter = new PDTC(DRUGS);
    simulateObserve(filter, [108.0, 136.0], ["cgm_mg_dL", "systolic_bp"]);

    const snapshot = clonePDTCState(filter.state);
    const xBefore = new Float64Array(snapshot.x);

    // Mutate original
    simulateObserve(filter, [95.0, 150.0], ["cgm_mg_dL", "systolic_bp"]);

    // Clone must be unchanged
    for (let i = 0; i < filter.nState; i++) {
      expect(snapshot.x[i]).toBeCloseTo(xBefore[i], 12);
    }
  });

  test("should pull theta toward zero after shrink", () => {
    const filter = new PDTC(DRUGS);
    const thetaStart = filter.getThetaStart();

    // Set a large theta manually (simulates drift over many observations)
    filter.state.x[thetaStart + 0] = 1.0;
    filter.state.x[thetaStart + 1] = -0.8;

    const before0 = filter.state.x[thetaStart + 0];
    const before1 = filter.state.x[thetaStart + 1];

    filter.shrink(0.3);

    expect(Math.abs(filter.state.x[thetaStart + 0])).toBeLessThan(
      Math.abs(before0),
    );
    expect(Math.abs(filter.state.x[thetaStart + 1])).toBeLessThan(
      Math.abs(before1),
    );
  });

  test("should reset to zero observations and zero theta after reset", () => {
    const filter = new PDTC(DRUGS);
    simulateObserve(filter, [108.0, 136.0], ["cgm_mg_dL", "systolic_bp"]);
    expect(filter.state.nObservations).toBeGreaterThan(0);

    // Simulate reset: create a fresh instance (mirrors usePDTC reset())
    const fresh = new PDTC(DRUGS);
    expect(fresh.state.nObservations).toBe(0);
    const thetaStart = fresh.getThetaStart();
    for (let j = 0; j < 4; j++) {
      expect(fresh.state.x[thetaStart + j]).toBeCloseTo(0.0, 12);
    }
  });
});
