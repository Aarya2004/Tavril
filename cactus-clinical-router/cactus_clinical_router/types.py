"""Core types for cactus-clinical-router.

Defines the data structures that flow through the router:
- `RouteDecision`: the final routing verdict.
- `Query`: user/agent input wrapped with optional clinical context.
- `Context`: runtime device/session state the policies need to see.
- `PolicyScores`: per-dimension scores recorded on every decision.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any


class RouteDecision(str, Enum):
    """Final routing verdict returned by the 7-dimensional policy.

    - LOCAL: Run fully on-device via Cactus. No cloud contact.
    - CLOUD_WITH_PII_STRIP: Strip PII with PPCR, send to cloud, re-personalize.
    - LOCAL_WITH_CLOUD_VERIFY: Run local first; optionally verify in cloud.
    - REFUSE: Hard refuse. Policy or consent disallows any answer.
    """

    LOCAL = "local"
    CLOUD_WITH_PII_STRIP = "cloud_stripped"
    LOCAL_WITH_CLOUD_VERIFY = "local_verify"
    REFUSE = "refuse"


@dataclass
class Query:
    """A clinical query to route.

    Attributes:
        text: Raw user input.
        context: Optional structured context (drugs, diagnoses, etc.).
        sensitivity_override: Explicit user override, e.g. "force_local".
    """

    text: str
    context: dict[str, Any] = field(default_factory=dict)
    sensitivity_override: str | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.text, str):
            raise TypeError("Query.text must be a string")
        if self.context is None:
            self.context = {}


@dataclass
class Context:
    """Runtime device/session state used by policies.

    Attributes:
        battery_percent: 0-100.
        network_state: "offline" | "cellular" | "wifi".
        latency_budget_ms: Deadline for responding to the user.
        last_cactus_confidence: Confidence score from the previous local
            inference, if available. Used to decide whether cloud verify is
            worth the privacy cost.
        cloud_consent: Has the user opted in to cloud LLM usage this session?
        drug_db: Set of drug names the local model knows about. Used for
            novelty detection.
    """

    battery_percent: float = 100.0
    network_state: str = "wifi"
    latency_budget_ms: int = 5000
    last_cactus_confidence: float = 1.0
    cloud_consent: bool = False
    drug_db: set[str] = field(default_factory=set)

    def __post_init__(self) -> None:
        if self.network_state not in {"offline", "cellular", "wifi"}:
            raise ValueError(
                f"network_state must be one of offline/cellular/wifi, got {self.network_state!r}"
            )
        if not (0 <= self.battery_percent <= 100):
            raise ValueError("battery_percent must be in [0, 100]")
        if self.latency_budget_ms < 0:
            raise ValueError("latency_budget_ms must be non-negative")
        if not (0.0 <= self.last_cactus_confidence <= 1.0):
            raise ValueError("last_cactus_confidence must be in [0.0, 1.0]")


@dataclass
class PolicyScores:
    """Per-dimension scores from a single route() call.

    Every field is in [0.0, 1.0]. Higher = "more significant" along that axis.
    Used by the router to explain WHY it routed a particular way, and by the
    audit log for compliance review.
    """

    criticality: float = 0.0
    pii_density: float = 0.0
    latency_pressure: float = 0.0
    battery_network: float = 0.0
    confidence: float = 1.0
    novelty: float = 0.0
    consent: float = 0.0

    def as_dict(self) -> dict[str, float]:
        return {
            "criticality": self.criticality,
            "pii_density": self.pii_density,
            "latency_pressure": self.latency_pressure,
            "battery_network": self.battery_network,
            "confidence": self.confidence,
            "novelty": self.novelty,
            "consent": self.consent,
        }
