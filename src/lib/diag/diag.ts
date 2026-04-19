/**
 * diag — lightweight in-app event log for end-to-end pipeline tracing.
 *
 * Why: production builds don't show Metro logs to the user, and dev-reload
 * wipes them. When the demo fails on stage, we can't diff what actually
 * happened vs what we expected. This module is a 30-event ring buffer
 * with a React subscribe hook, plus a floating overlay component.
 *
 * Contract: every emit() is a synchronous, append-only, side-effect-free
 * write to an in-memory ring. UI subscribers re-render on notify. No
 * network, no disk, no PII — events only contain what we choose to log.
 *
 * Event naming: `<domain>:<verb>` — keeps grep-ability consistent:
 *   - models:check   models:ready   models:missing
 *   - stt:prewarm    stt:start      stt:result   stt:error
 *   - rec:start      rec:stop       rec:file
 *   - tts:start      tts:voice      tts:done     tts:fallback
 *   - dispatch:start dispatch:result
 *   - router:pick    router:fallback
 */

export type DiagLevel = "info" | "ok" | "warn" | "error";

export interface DiagEvent {
  /** Monotonic sequence — cheaper than Date.now() for ordering. */
  seq: number;
  /** Wall-clock ms for rendering. */
  at: number;
  /** `<domain>:<verb>` — grep-friendly namespace. */
  event: string;
  /** Severity for color-coding in the overlay. */
  level: DiagLevel;
  /** Arbitrary structured payload. Must be JSON-serializable. */
  meta?: Record<string, unknown>;
}

const MAX_EVENTS = 30;

let seqCounter = 0;
const buffer: DiagEvent[] = [];
const subscribers: Set<() => void> = new Set();

function notify(): void {
  for (const fn of subscribers) {
    try {
      fn();
    } catch {
      // subscriber errors must never kill the emitter.
    }
  }
}

/**
 * Append a diagnostic event. Call from anywhere in the pipeline. Safe to
 * call on every code path — overlay only renders when visible.
 */
export function emit(
  event: string,
  level: DiagLevel = "info",
  meta?: Record<string, unknown>,
): void {
  seqCounter += 1;
  const evt: DiagEvent = {
    seq: seqCounter,
    at: Date.now(),
    event,
    level,
    meta,
  };
  buffer.push(evt);
  if (buffer.length > MAX_EVENTS) buffer.shift();
  notify();
  // Also mirror to console so Metro logs still capture the trace.
  if (level === "error") {
    // eslint-disable-next-line no-console
    console.error(`[diag] ${event}`, meta ?? "");
  } else if (level === "warn") {
    console.warn(`[diag] ${event}`, meta ?? "");
  } else {
    // eslint-disable-next-line no-console
    console.log(`[diag] ${event}`, meta ?? "");
  }
}

/** Read a snapshot of the current event buffer (newest last). */
export function getEvents(): DiagEvent[] {
  return buffer.slice();
}

/** Clear the buffer. Useful between demo takes. */
export function clearDiag(): void {
  buffer.length = 0;
  notify();
}

/**
 * Subscribe to buffer changes. Returns an unsubscribe function.
 */
export function subscribe(fn: () => void): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}
