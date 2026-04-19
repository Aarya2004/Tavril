"""The ClinicalRouter — glues the 7 policies, PPCR, and the audit log together.

Intended usage:

    from cactus_clinical_router import ClinicalRouter, Query, Context

    router = ClinicalRouter()
    decision = router.route(query, ctx)
    # or:
    result = router.complete(query, ctx, cactus_complete_fn=my_local_fn, cloud_fn=my_cloud_fn)

The router does NOT import Cactus. `cactus_complete_fn` is injected so this
package is usable without a Cactus installation, for tests and for other
on-device runtimes.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any, Callable, Protocol

from .audit import AuditLog
from .policies import (
    battery_network_score,
    confidence_score,
    consent_check,
    criticality_score,
    latency_pressure,
    novelty_score,
    pii_density,
)
from .ppcr import PPCRProcessor
from .types import Context, PolicyScores, Query, RouteDecision

CactusCompleteFn = Callable[[str], str]
CloudCompleteFn = Callable[[str], str]


@dataclass
class RouteResult:
    """Full result of `complete()` — decision + scores + response."""

    decision: RouteDecision
    response: str
    scores: PolicyScores
    rationale: str
    cloud_called: bool
    latency_ms: float


class Policy(Protocol):
    """Any callable that accepts (query, ctx) and returns a float in [0,1]."""

    def __call__(self, query: Query, ctx: Context) -> float: ...


class ClinicalRouter:
    """7-dimensional policy evaluator for clinical healthcare LLM routing.

    Wraps any cactus_complete()-like function to add:
      - Clinical criticality awareness
      - PII density detection
      - Latency / battery / network adaptation
      - Query novelty assessment
      - User consent checks
      - PII stripping on cloud handoff (PPCR)
      - On-device audit log

    Args:
        policies: Optional override for the 7 default policies. Each policy is
            a callable (query, ctx) -> float. Useful for injecting a custom
            criticality classifier in production.
        ppcr_enabled: If True, cloud routes run through PPCRProcessor. If False
            (not recommended), queries are sent verbatim. Present mostly for
            benchmarking the privacy-cost tradeoff.
        ppcr: Optional pre-configured PPCRProcessor.
        audit: Optional pre-configured AuditLog.
    """

    def __init__(
        self,
        policies: dict[str, Policy] | None = None,
        *,
        ppcr_enabled: bool = True,
        ppcr: PPCRProcessor | None = None,
        audit: AuditLog | None = None,
    ) -> None:
        # Defaults. Each entry wraps the function to fit the (query, ctx) signature.
        self.policies: dict[str, Policy] = policies or {
            "criticality": lambda q, c: criticality_score(q),
            "pii_density": lambda q, c: pii_density(q),
            "latency_pressure": lambda q, c: latency_pressure(c),
            "battery_network": lambda q, c: battery_network_score(c),
            "confidence": lambda q, c: confidence_score(c),
            "novelty": lambda q, c: novelty_score(q, c.drug_db),
            "consent": lambda q, c: consent_check(c),
        }
        self.ppcr_enabled = ppcr_enabled
        self.ppcr = ppcr or PPCRProcessor()
        self.audit = audit or AuditLog()

    # ------------------------------------------------------------------
    # Scoring
    # ------------------------------------------------------------------

    def _score(self, query: Query, ctx: Context) -> PolicyScores:
        return PolicyScores(
            criticality=self.policies["criticality"](query, ctx),
            pii_density=self.policies["pii_density"](query, ctx),
            latency_pressure=self.policies["latency_pressure"](query, ctx),
            battery_network=self.policies["battery_network"](query, ctx),
            confidence=self.policies["confidence"](query, ctx),
            novelty=self.policies["novelty"](query, ctx),
            consent=self.policies["consent"](query, ctx),
        )

    # ------------------------------------------------------------------
    # route()
    # ------------------------------------------------------------------

    def route(self, query: Query, ctx: Context) -> RouteDecision:
        """Evaluate the 7D policy and return a RouteDecision."""
        decision, _, _ = self._route_with_rationale(query, ctx)
        return decision

    def _route_with_rationale(
        self, query: Query, ctx: Context
    ) -> tuple[RouteDecision, PolicyScores, str]:
        scores = self._score(query, ctx)

        # Explicit override: user said no cloud, period.
        if query.sensitivity_override == "force_local":
            return RouteDecision.LOCAL, scores, "User override: force_local."

        # Hard gates (fail-closed). Order matters — most absolute first.

        # 1. Offline = local.
        if ctx.network_state == "offline":
            return RouteDecision.LOCAL, scores, "Offline: no cloud path available."

        # 2. No consent = local.
        if scores.consent < 1.0:
            return RouteDecision.LOCAL, scores, "No cloud consent this session."

        # 3. Battery critically low = local.
        if ctx.battery_percent < 10:
            return RouteDecision.LOCAL, scores, f"Battery {ctx.battery_percent:.0f}% < 10%."

        # 4. Critical clinical + tight latency = local (accuracy + speed > verification).
        if scores.criticality > 0.8 and ctx.latency_budget_ms < 1000:
            return (
                RouteDecision.LOCAL,
                scores,
                "Critical query + tight latency budget.",
            )

        # 5. Very high PII density and only mid criticality = refuse. We don't
        # want to leak, and we don't want to produce possibly-wrong guidance on
        # a heavily personalized question that the local model isn't confident
        # about.
        if scores.pii_density >= 0.95 and scores.confidence < 0.3:
            return (
                RouteDecision.REFUSE,
                scores,
                "PII density extreme and local confidence too low to answer safely.",
            )

        # 6. Critical + high PII + good confidence = LOCAL. Never leak critical
        #    + identifying context to the cloud; we already know enough locally.
        if scores.criticality > 0.8 and scores.pii_density > 0.5:
            return (
                RouteDecision.LOCAL,
                scores,
                "Critical clinical query with PII; keep on-device.",
            )

        # 7. Critical clinical query (any PII level) with generous latency:
        #    prefer LOCAL. The local model is safety-trained and we don't want
        #    to round-trip critical guidance.
        if scores.criticality > 0.8:
            return (
                RouteDecision.LOCAL,
                scores,
                f"Critical clinical query (criticality={scores.criticality:.2f}); kept on-device.",
            )

        # Soft candidates for cloud:
        # - novelty high → cloud for literature lookup
        # - local confidence low → cloud verify
        cloud_candidate = (scores.novelty > 0.6) or (scores.confidence < 0.5)

        # But cloud is only safe if PII is low enough post-strip.
        # (We rely on PPCR to neutralize what it can.)
        if cloud_candidate:
            # If we're going to strip, PII density is less of a blocker — but
            # extremely high PII still suggests LOCAL_WITH_CLOUD_VERIFY rather
            # than raw cloud dispatch.
            if scores.pii_density > 0.6:
                return (
                    RouteDecision.LOCAL_WITH_CLOUD_VERIFY,
                    scores,
                    "High PII — answer locally, verify stripped version with cloud.",
                )
            return (
                RouteDecision.CLOUD_WITH_PII_STRIP,
                scores,
                f"Cloud candidate (novelty={scores.novelty:.2f}, conf={scores.confidence:.2f}); PII stripped before dispatch.",
            )

        # Default: local is always the safer answer.
        return RouteDecision.LOCAL, scores, "Default: local path preferred."

    # ------------------------------------------------------------------
    # complete()
    # ------------------------------------------------------------------

    def complete(
        self,
        query: Query,
        ctx: Context,
        cactus_complete_fn: CactusCompleteFn,
        cloud_fn: CloudCompleteFn | None = None,
    ) -> RouteResult:
        """End-to-end route + execute. Returns a RouteResult with the response.

        Args:
            query: User query.
            ctx: Runtime context.
            cactus_complete_fn: Callable that takes a string prompt and returns
                the local model's response. In production this is Cactus's
                `cactus_complete()`. In tests we inject a fake.
            cloud_fn: Optional callable for the cloud path. If None and the
                decision calls for cloud, we fall back to local and record a
                rationale explaining the downgrade.
        """
        t0 = time.perf_counter()
        decision, scores, rationale = self._route_with_rationale(query, ctx)

        cloud_called = False
        response: str

        if decision == RouteDecision.REFUSE:
            response = (
                "I can't safely answer that — it contains too much personal "
                "information and I'm not confident enough locally. Please ask "
                "a licensed clinician."
            )
        elif decision == RouteDecision.LOCAL:
            response = cactus_complete_fn(query.text)
        elif decision == RouteDecision.CLOUD_WITH_PII_STRIP:
            if cloud_fn is None:
                # Downgrade to local — we promised cloud but no cloud_fn provided.
                rationale += " (Downgraded to local: no cloud_fn provided.)"
                decision = RouteDecision.LOCAL
                response = cactus_complete_fn(query.text)
            else:
                cloud_called = True
                if self.ppcr_enabled:
                    stripped_query, mapping = self.ppcr.strip_pii(query)
                else:
                    stripped_query, mapping = query, None  # type: ignore[assignment]
                raw_cloud = cloud_fn(stripped_query.text)
                if mapping is not None:
                    response = self.ppcr.repersonalize(raw_cloud, mapping)
                else:
                    response = raw_cloud
                # Audit the stripped query, never the original.
                self.audit.log_cloud_call(
                    query,
                    stripped_query,
                    decision,
                    scores=scores,
                    rationale=rationale,
                    battery_percent=ctx.battery_percent,
                    network_state=ctx.network_state,
                )
        elif decision == RouteDecision.LOCAL_WITH_CLOUD_VERIFY:
            local_resp = cactus_complete_fn(query.text)
            response = local_resp
            if cloud_fn is not None and self.ppcr_enabled:
                try:
                    stripped_query, mapping = self.ppcr.strip_pii(query)
                    verify = cloud_fn(stripped_query.text)
                    verify = self.ppcr.repersonalize(verify, mapping)
                    # Policy decision: return local; attach cloud verification
                    # as supplementary context for the caller.
                    response = local_resp + "\n\n[cloud-verified-supplement]\n" + verify
                    cloud_called = True
                    self.audit.log_cloud_call(
                        query,
                        stripped_query,
                        decision,
                        scores=scores,
                        rationale=rationale + " (verify path)",
                        battery_percent=ctx.battery_percent,
                        network_state=ctx.network_state,
                    )
                except Exception as exc:  # pragma: no cover - defensive
                    # Cloud verify failed. Keep local response; don't surface
                    # internal errors to the user.
                    rationale += f" (cloud verify failed: {type(exc).__name__})"
        else:  # pragma: no cover - defensive, all enum values handled above
            response = cactus_complete_fn(query.text)

        # Always record a non-cloud decision too, so the audit log is the full
        # decision trail — not just the sensitive subset.
        if not cloud_called:
            self.audit.log_decision(
                query,
                None,
                decision,
                scores,
                battery_percent=ctx.battery_percent,
                network_state=ctx.network_state,
                cloud_called=False,
                rationale=rationale,
            )

        latency_ms = (time.perf_counter() - t0) * 1000.0
        return RouteResult(
            decision=decision,
            response=response,
            scores=scores,
            rationale=rationale,
            cloud_called=cloud_called,
            latency_ms=latency_ms,
        )

    # ------------------------------------------------------------------
    # Introspection — useful for demos and debugging.
    # ------------------------------------------------------------------

    def explain(self, query: Query, ctx: Context) -> dict[str, Any]:
        """Return a dict explaining what the router would do for this query."""
        decision, scores, rationale = self._route_with_rationale(query, ctx)
        return {
            "decision": decision.value,
            "scores": scores.as_dict(),
            "rationale": rationale,
        }
