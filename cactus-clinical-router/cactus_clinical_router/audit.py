"""On-device audit log for Cactus Clinical Router.

Every decision the router makes — especially every query that leaves the
device — is appended to an audit log the user can inspect. This is a HIPAA /
PIPEDA-friendly primitive: user has a right to know what left their phone.

The default implementation keeps entries in memory. A JSONL file-backed mode
is provided for persistence. Entries never contain the raw query after strip.
"""

from __future__ import annotations

import json
import threading
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

from .types import PolicyScores, Query, RouteDecision


@dataclass
class AuditEntry:
    """One audit log entry.

    Importantly, we store the STRIPPED query when a cloud call happened, not
    the original — the log itself must not become a PII leak vector.
    """

    timestamp: float
    decision: str
    criticality: float
    pii_density: float
    confidence: float
    novelty: float
    consent: bool
    network_state: str
    battery_percent: float
    cloud_called: bool
    stripped_query_preview: str | None = None
    rationale: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)


class AuditLog:
    """Thread-safe append-only audit log.

    Example:
        log = AuditLog()
        log.log_decision(query, stripped, RouteDecision.CLOUD_WITH_PII_STRIP, scores, ctx)
        entries = log.export_to_user()
    """

    def __init__(self, *, persist_path: str | Path | None = None, max_in_memory: int = 1000) -> None:
        self._lock = threading.Lock()
        self._entries: list[AuditEntry] = []
        self._persist_path = Path(persist_path) if persist_path else None
        self._max_in_memory = max_in_memory
        if self._persist_path is not None:
            self._persist_path.parent.mkdir(parents=True, exist_ok=True)

    # ------------------------------------------------------------------
    # Recording
    # ------------------------------------------------------------------

    def log_cloud_call(
        self,
        query: Query,
        stripped_query: Query,
        decision: RouteDecision,
        *,
        scores: PolicyScores | None = None,
        rationale: str | None = None,
        battery_percent: float = 100.0,
        network_state: str = "wifi",
    ) -> AuditEntry:
        """Convenience: record a cloud dispatch. Never stores the original text."""
        return self._record(
            decision=decision,
            scores=scores,
            cloud_called=True,
            stripped_preview=stripped_query.text[:200],
            rationale=rationale,
            battery_percent=battery_percent,
            network_state=network_state,
        )

    def log_decision(
        self,
        query: Query,
        stripped_query: Query | None,
        decision: RouteDecision,
        scores: PolicyScores,
        *,
        battery_percent: float = 100.0,
        network_state: str = "wifi",
        cloud_called: bool | None = None,
        rationale: str | None = None,
    ) -> AuditEntry:
        """Record any routing decision (local or cloud)."""
        if cloud_called is None:
            cloud_called = decision == RouteDecision.CLOUD_WITH_PII_STRIP
        preview = stripped_query.text[:200] if (cloud_called and stripped_query) else None
        return self._record(
            decision=decision,
            scores=scores,
            cloud_called=cloud_called,
            stripped_preview=preview,
            rationale=rationale,
            battery_percent=battery_percent,
            network_state=network_state,
        )

    def _record(
        self,
        decision: RouteDecision,
        scores: PolicyScores | None,
        cloud_called: bool,
        stripped_preview: str | None,
        rationale: str | None,
        battery_percent: float,
        network_state: str,
    ) -> AuditEntry:
        entry = AuditEntry(
            timestamp=time.time(),
            decision=decision.value,
            criticality=scores.criticality if scores else 0.0,
            pii_density=scores.pii_density if scores else 0.0,
            confidence=scores.confidence if scores else 0.0,
            novelty=scores.novelty if scores else 0.0,
            consent=bool(scores and scores.consent >= 1.0),
            network_state=network_state,
            battery_percent=battery_percent,
            cloud_called=cloud_called,
            stripped_query_preview=stripped_preview,
            rationale=rationale,
        )
        with self._lock:
            self._entries.append(entry)
            # Bound memory.
            if len(self._entries) > self._max_in_memory:
                self._entries = self._entries[-self._max_in_memory:]
            if self._persist_path is not None:
                with self._persist_path.open("a", encoding="utf-8") as f:
                    f.write(json.dumps(asdict(entry)) + "\n")
        return entry

    # ------------------------------------------------------------------
    # Export
    # ------------------------------------------------------------------

    def export_to_user(self) -> list[dict[str, Any]]:
        """User-facing export: "here's everything the cloud ever saw."""
        with self._lock:
            return [asdict(e) for e in self._entries]

    def export_cloud_only(self) -> list[dict[str, Any]]:
        """Filtered export of just the cloud-touching entries."""
        with self._lock:
            return [asdict(e) for e in self._entries if e.cloud_called]

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()

    def __len__(self) -> int:  # pragma: no cover - trivial
        with self._lock:
            return len(self._entries)
