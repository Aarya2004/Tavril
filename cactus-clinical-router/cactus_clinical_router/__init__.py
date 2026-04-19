"""cactus-clinical-router — clinical-aware routing for the Cactus SDK.

Public API:
    ClinicalRouter — the 7D policy evaluator + PPCR + audit log.
    RouteDecision  — enum of routing verdicts.
    Query, Context, PolicyScores — data types.
    PPCRProcessor — Privacy-Preserving Cloud Routing.
    AuditLog — on-device audit trail.
    ConsentStore — tiny reference consent store.

Example:
    from cactus_clinical_router import ClinicalRouter, Query, Context

    router = ClinicalRouter()
    q = Query(text="What's the usual starting dose of metformin?")
    ctx = Context(cloud_consent=True, drug_db={"metformin"})
    result = router.complete(q, ctx, cactus_complete_fn=my_local_llm)
"""

from .audit import AuditEntry, AuditLog
from .consent import ConsentStore
from .policies import (
    battery_network_score,
    confidence_score,
    consent_check,
    criticality_score,
    latency_pressure,
    novelty_score,
    pii_density,
)
from .ppcr import PIIMapping, PPCRProcessor
from .router import ClinicalRouter, RouteResult
from .types import Context, PolicyScores, Query, RouteDecision

__version__ = "0.1.0"

__all__ = [
    "ClinicalRouter",
    "RouteDecision",
    "RouteResult",
    "Query",
    "Context",
    "PolicyScores",
    "PPCRProcessor",
    "PIIMapping",
    "AuditLog",
    "AuditEntry",
    "ConsentStore",
    "criticality_score",
    "pii_density",
    "latency_pressure",
    "battery_network_score",
    "confidence_score",
    "novelty_score",
    "consent_check",
    "__version__",
]
