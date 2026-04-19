/**
 * Per-query consent state.
 *
 * Consent is deliberately separated from Context so it can be managed by
 * the host application with its own lifecycle (session store, SecureStore,
 * iOS Keychain, etc.). The router only reads the current boolean; this
 * module is a tiny reference implementation for quick prototyping.
 *
 * Production: back this with SecureStore / Keychain / a server-side session
 * table — NEVER AsyncStorage / LocalStorage.
 *
 * 1:1 port of cactus-clinical-router/consent.py.
 */

// ---------------------------------------------------------------------------
// ConsentStore
// ---------------------------------------------------------------------------

interface ConsentEntry {
  granted: boolean;
  ts: number; // Date.now() ms
}

export class ConsentStore {
  private readonly _store = new Map<string, ConsentEntry>();

  /**
   * @param ttlMs — TTL for a consent grant in milliseconds.
   *   Default: 1 hour (matches Python's 60*60 seconds).
   *   Fail-closed on expiry.
   */
  constructor(public readonly ttlMs: number = 60 * 60 * 1000) {}

  grant(sessionId: string): void {
    this._store.set(sessionId, { granted: true, ts: Date.now() });
  }

  revoke(sessionId: string): void {
    this._store.set(sessionId, { granted: false, ts: Date.now() });
  }

  isGranted(sessionId: string): boolean {
    const entry = this._store.get(sessionId);
    if (!entry) return false;
    if (!entry.granted) return false;
    if (Date.now() - entry.ts > this.ttlMs) {
      // Expired — fail-closed.
      this._store.delete(sessionId);
      return false;
    }
    return true;
  }

  clear(): void {
    this._store.clear();
  }
}
