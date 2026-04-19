/**
 * Per-stage latency recorder for the LatencyBreakdown HUD.
 *
 * Tracks four discrete pipeline stages:
 *   whisper       — Whisper STT transcription (Cactus on-device)
 *   functionGemma — FunctionGemma routing / intent classification
 *   gemma4        — Gemma 4 synthesis / completion
 *   pkEngine      — PK pharmacokinetics physics calculation
 *
 * Usage:
 *   const stop = stageTimer.start('whisper');
 *   await transcribe(...);
 *   stop();
 *   const snap = stageTimer.snapshot(); // { whisper: 182, ... }
 */

export type Stage = "whisper" | "functionGemma" | "gemma4" | "pkEngine";

export const ALL_STAGES: Stage[] = [
  "whisper",
  "functionGemma",
  "gemma4",
  "pkEngine",
];

export type StageTimings = Record<Stage, number>;

export interface HistoryEntry {
  ts: number;
  timings: StageTimings;
}

/** Maximum number of historical query snapshots retained in memory. */
const MAX_HISTORY = 20;

const ZERO_TIMINGS: StageTimings = {
  whisper: 0,
  functionGemma: 0,
  gemma4: 0,
  pkEngine: 0,
};

export class StageTimer {
  private _current: StageTimings = { ...ZERO_TIMINGS };
  private _startTimes: Partial<Record<Stage, number>> = {};

  /** Circular history buffer — newest entries at the end. */
  readonly history: HistoryEntry[] = [];

  /**
   * Starts timing a stage.
   * Returns a `stop` function that must be called when the stage finishes.
   * Concurrent calls for the same stage restart the timer for that stage.
   */
  start(stage: Stage): () => void {
    this._startTimes[stage] = Date.now();
    return () => {
      const startMs = this._startTimes[stage];
      if (startMs === undefined) return;
      this._current[stage] = Date.now() - startMs;
      delete this._startTimes[stage];
    };
  }

  /**
   * Returns a snapshot of the accumulated timings for the current query.
   * Stages that have not been measured yet are reported as 0.
   */
  snapshot(): StageTimings {
    return { ...this._current };
  }

  /**
   * Commits the current snapshot to history and resets accumulators.
   * Call this once per completed query cycle.
   */
  commit(): void {
    const entry: HistoryEntry = {
      ts: Date.now(),
      timings: this.snapshot(),
    };
    this.history.push(entry);
    if (this.history.length > MAX_HISTORY) {
      this.history.shift();
    }
    this.reset();
  }

  /**
   * Resets current-query accumulators without touching history.
   * Called automatically by commit().
   */
  reset(): void {
    this._current = { ...ZERO_TIMINGS };
    this._startTimes = {};
  }

  /** Returns total ms across all stages for the current (unsaved) snapshot. */
  total(): number {
    return ALL_STAGES.reduce((sum, s) => sum + this._current[s], 0);
  }

  /**
   * Returns the last N committed history entries (newest first).
   * Defaults to returning all history.
   */
  lastN(n: number = MAX_HISTORY): HistoryEntry[] {
    return this.history.slice(-n).reverse();
  }
}

/** Singleton instance shared across the app. */
export const stageTimer = new StageTimer();
