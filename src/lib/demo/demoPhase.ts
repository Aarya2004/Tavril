/**
 * Demo phase state machine — the "narrative spine" powering Arav's
 * keynote live-demo.
 *
 * The presenter walks the audience through Tavril's value curve by advancing
 * one of six phases: new-patient → week-1 → week-3 → month-3 → year-1 →
 * decade. Every screen in the app reads {@link useDemoPhase} and swaps in
 * pre-built profiles/PDTC state/insights for the current phase.
 *
 * Design notes:
 * - Deterministic: tapping the same phase always yields the same demo state.
 * - Zero network: all data comes from the bundle (see `phaseProfiles.ts`).
 * - Zero mutation: the provider stores only the enum — screens read-only.
 * - Reset-safe: `reset()` jumps back to "new-patient" for a clean re-run.
 *
 * This module is intentionally UI-free so it can be unit-tested in Node.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

// ---------------------------------------------------------------------------
// Phase enum — ordered tuple drives scrubber + advance().
// ---------------------------------------------------------------------------

export const DEMO_PHASES = [
  "new-patient",
  "week-1",
  "week-3",
  "month-3",
  "year-1",
  "decade",
] as const;

export type DemoPhase = (typeof DEMO_PHASES)[number];

/** User-facing short label for each phase (used by scrubber + badge). */
export const DEMO_PHASE_LABELS: Record<DemoPhase, string> = {
  "new-patient": "Day 0",
  "week-1": "Week 1",
  "week-3": "Week 3",
  "month-3": "Month 3",
  "year-1": "Year 1",
  decade: "Decade",
};

/**
 * Return the phase that comes after `current`, or `null` if already the last
 * phase in the sequence.
 */
export function nextPhase(current: DemoPhase): DemoPhase | null {
  const idx = DEMO_PHASES.indexOf(current);
  if (idx < 0 || idx >= DEMO_PHASES.length - 1) return null;
  return DEMO_PHASES[idx + 1];
}

/**
 * Return the phase that comes before `current`, or `null` if already the
 * first phase.
 */
export function prevPhase(current: DemoPhase): DemoPhase | null {
  const idx = DEMO_PHASES.indexOf(current);
  if (idx <= 0) return null;
  return DEMO_PHASES[idx - 1];
}

/**
 * Zero-based index of the phase. Undefined phase defensively returns 0
 * (avoids `-1` propagating into scrubber width math).
 */
export function phaseIndex(phase: DemoPhase): number {
  const idx = DEMO_PHASES.indexOf(phase);
  return idx < 0 ? 0 : idx;
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

export interface DemoPhaseState {
  /** Current phase. */
  phase: DemoPhase;
  /** Phase index (0…5). */
  index: number;
  /** Advance to the next phase. No-op at the last phase. */
  advance: () => void;
  /** Step backward. No-op at `new-patient`. */
  regress: () => void;
  /** Jump directly to a phase (scrubber tap, deep-link). */
  setPhase: (p: DemoPhase) => void;
  /** Jump back to `new-patient` for a fresh run. */
  reset: () => void;
  /** True if currently at the final phase. */
  isLast: boolean;
  /** True if currently at the first phase. */
  isFirst: boolean;
}

// The default export fires console warnings in dev if a consumer is rendered
// outside of a provider — we surface that clearly rather than silently
// showing "Day 0" for every screen.
const WARNED_NO_PROVIDER = { flag: false };

const defaultState: DemoPhaseState = {
  phase: "new-patient",
  index: 0,
  advance: () => {
    if (!WARNED_NO_PROVIDER.flag && __DEV__) {
      // eslint-disable-next-line no-console
      console.warn(
        "[demoPhase] advance() called outside DemoPhaseProvider — no-op.",
      );
      WARNED_NO_PROVIDER.flag = true;
    }
  },
  regress: () => undefined,
  setPhase: () => undefined,
  reset: () => undefined,
  isLast: false,
  isFirst: true,
};

export const DemoPhaseContext = createContext<DemoPhaseState>(defaultState);

/**
 * Hook — read the current phase + imperative controls.
 *
 * Usage:
 *   const { phase, advance } = useDemoPhase();
 *   const bundle = getProfileForPhase(phase);
 */
export function useDemoPhase(): DemoPhaseState {
  return useContext(DemoPhaseContext);
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export interface DemoPhaseProviderProps {
  children: ReactNode;
  /** Initial phase. Defaults to `'new-patient'`. */
  initialPhase?: DemoPhase;
  /**
   * Fired whenever the phase changes. Useful for telemetry / parent state
   * that needs to sync (e.g. resetting the scribe log).
   */
  onChange?: (phase: DemoPhase) => void;
}

export function DemoPhaseProvider({
  children,
  initialPhase = "new-patient",
  onChange,
}: DemoPhaseProviderProps): React.ReactElement {
  const [phase, setPhaseState] = useState<DemoPhase>(initialPhase);

  const setPhase = useCallback(
    (p: DemoPhase) => {
      setPhaseState((prev) => {
        if (prev === p) return prev;
        onChange?.(p);
        return p;
      });
    },
    [onChange],
  );

  const advance = useCallback(() => {
    setPhaseState((prev) => {
      const nxt = nextPhase(prev);
      if (!nxt) return prev;
      onChange?.(nxt);
      return nxt;
    });
  }, [onChange]);

  const regress = useCallback(() => {
    setPhaseState((prev) => {
      const prv = prevPhase(prev);
      if (!prv) return prev;
      onChange?.(prv);
      return prv;
    });
  }, [onChange]);

  const reset = useCallback(() => {
    setPhaseState((prev) => {
      if (prev === "new-patient") return prev;
      onChange?.("new-patient");
      return "new-patient";
    });
  }, [onChange]);

  const value = useMemo<DemoPhaseState>(() => {
    const idx = phaseIndex(phase);
    return {
      phase,
      index: idx,
      advance,
      regress,
      setPhase,
      reset,
      isLast: idx === DEMO_PHASES.length - 1,
      isFirst: idx === 0,
    };
  }, [phase, advance, regress, setPhase, reset]);

  return React.createElement(DemoPhaseContext.Provider, { value }, children);
}
