"""Per-query consent state.

Consent is deliberately separated from Context so it can be managed by a host
application with its own lifecycle (session store, secure cookie, iOS Keychain,
etc.). The router only reads the current boolean; this module is a tiny
reference implementation callers can drop in for quick prototyping.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field


@dataclass
class ConsentStore:
    """Minimal in-memory consent store keyed by session id.

    Production deployments should back this with SecureStore / Keychain /
    a server-side session table — NOT AsyncStorage / LocalStorage.
    """

    _store: dict[str, tuple[bool, float]] = field(default_factory=dict)
    ttl_seconds: int = 60 * 60  # 1h default; per-session consent.

    def grant(self, session_id: str) -> None:
        self._store[session_id] = (True, time.time())

    def revoke(self, session_id: str) -> None:
        self._store[session_id] = (False, time.time())

    def is_granted(self, session_id: str) -> bool:
        entry = self._store.get(session_id)
        if entry is None:
            return False
        granted, ts = entry
        if not granted:
            return False
        if time.time() - ts > self.ttl_seconds:
            # Expired — fail-closed.
            self._store.pop(session_id, None)
            return False
        return True

    def clear(self) -> None:
        self._store.clear()
