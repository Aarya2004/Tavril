/**
 * usePDTC — React hook wiring the PDTC EKF digital twin into the sensor loop.
 *
 * Module-level singleton: the filter persists across React renders (survives
 * hot-reload but resets on cold start, which is the desired behaviour for an
 * on-device personal twin).
 *
 * Maya's three drugs (metformin, lisinopril, atorvastatin) are hard-wired as
 * the initial drug list; the hook accepts an optional drugNames override so
 * the demo can be reconfigured without a code change.
 */

import { useCallback, useRef, useState } from "react";
import { PDTC, PDTCState, clonePDTCState } from "../lib/algorithms";

// ---------------------------------------------------------------------------
// Default drug list — Maya's formulary from DEMO_USER_PROFILE
// ---------------------------------------------------------------------------

const DEFAULT_DRUGS = ["metformin", "lisinopril", "atorvastatin"] as const;

// ---------------------------------------------------------------------------
// Shrink cadence
// ---------------------------------------------------------------------------

const SHRINK_INTERVAL_MS = 60_000;

// ---------------------------------------------------------------------------
// Public surface
// ---------------------------------------------------------------------------

export interface PDTCHookState {
  /** Snapshot of the current EKF state (immutable — updated on every observe). */
  state: PDTCState;
  /** Number of observations fed so far. */
  nObservations: number;
  /** Whether the filter has received at least one observation. */
  isCalibrated: boolean;
}

export interface PDTCHookReturn {
  pdtcState: PDTCHookState;
  /**
   * Feed a new multi-sensor observation.
   * `y` and `sensorTypes` must be same length.
   * Internally runs predict(dt since last call) → update(y, sensorTypes).
   */
  observe: (y: readonly number[], sensorTypes: readonly string[]) => void;
  /**
   * Run a predict step without an update (advances time, adds process noise).
   * Call explicitly if you want to project the state forward without new data.
   */
  predict: (u?: Record<string, number>, dtHours?: number) => void;
  /**
   * Pull θ toward the population prior. Called automatically every 60 s.
   * Exposed for testing.
   */
  shrink: () => void;
  /**
   * Reset the filter to an untrained state. Useful for demo resets.
   */
  reset: () => void;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function usePDTC(
  drugNames: readonly string[] = DEFAULT_DRUGS,
): PDTCHookReturn {
  // Module-level filter — lives outside React state to avoid re-render overhead
  // on every matrix op. We only push snapshots into React state after updates.
  const filterRef = useRef<PDTC | null>(null);
  const lastObserveTimeRef = useRef<number | null>(null);
  const lastShrinkTimeRef = useRef<number>(Date.now());

  const makeFilter = useCallback((): PDTC => new PDTC(drugNames), [drugNames]);

  const getFilter = useCallback((): PDTC => {
    if (!filterRef.current) {
      filterRef.current = makeFilter();
    }
    return filterRef.current;
  }, [makeFilter]);

  const makeHookState = useCallback(
    (filter: PDTC): PDTCHookState => ({
      state: clonePDTCState(filter.state),
      nObservations: filter.state.nObservations,
      isCalibrated: filter.state.nObservations > 0,
    }),
    [],
  );

  const [pdtcState, setPdtcState] = useState<PDTCHookState>(() =>
    makeHookState(getFilter()),
  );

  const shrink = useCallback(() => {
    const filter = getFilter();
    filter.shrink();
    lastShrinkTimeRef.current = Date.now();
    setPdtcState(makeHookState(filter));
  }, [getFilter, makeHookState]);

  const maybeShrink = useCallback(() => {
    if (Date.now() - lastShrinkTimeRef.current >= SHRINK_INTERVAL_MS) {
      shrink();
    }
  }, [shrink]);

  const predict = useCallback(
    (u: Record<string, number> = {}, dtHours = 1 / 60) => {
      const filter = getFilter();
      filter.predict(u, dtHours);
      setPdtcState(makeHookState(filter));
    },
    [getFilter, makeHookState],
  );

  const observe = useCallback(
    (y: readonly number[], sensorTypes: readonly string[]) => {
      const filter = getFilter();
      const now = Date.now();

      // Compute elapsed time since last observation; default to 1 minute.
      const dtMs =
        lastObserveTimeRef.current !== null
          ? now - lastObserveTimeRef.current
          : 60_000;
      const dtHours = Math.max(dtMs / 3_600_000, 1e-6);
      lastObserveTimeRef.current = now;

      // Predict step advances the state over the elapsed interval.
      filter.predict({}, dtHours);

      // Update step fuses the new measurement.
      filter.update(y, sensorTypes);

      // Opportunistic shrinkage check.
      maybeShrink();

      setPdtcState(makeHookState(filter));
    },
    [getFilter, makeHookState, maybeShrink],
  );

  const reset = useCallback(() => {
    filterRef.current = makeFilter();
    lastObserveTimeRef.current = null;
    lastShrinkTimeRef.current = Date.now();
    setPdtcState(makeHookState(filterRef.current));
  }, [makeFilter, makeHookState]);

  return { pdtcState, observe, predict, shrink, reset };
}
