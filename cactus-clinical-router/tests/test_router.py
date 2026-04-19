"""Full decision-table tests for the ClinicalRouter.

Twenty scenarios covering the main routing branches:
- offline forced local
- no consent forced local
- low battery forced local
- critical + tight latency forced local
- critical + high PII forced local
- novel drug + consent → cloud with PII strip
- extreme PII + low confidence → refuse
- high PII + novelty → local_with_cloud_verify
- default benign query → local
- user override force_local
- cloud route with no cloud_fn downgrades to local
- audit log records cloud calls
- audit log records local calls
- PPCR disabled passes query through verbatim
- end-to-end round-trip repersonalizes cloud response
- explain() returns scores + rationale
- latency is measured and returned
- LOCAL decision doesn't consult cloud_fn
- REFUSE decision produces a user-safe response string
- response from local path comes from cactus_complete_fn
"""

from __future__ import annotations

import pytest

from cactus_clinical_router import (
    ClinicalRouter,
    Context,
    Query,
    RouteDecision,
)


# ---------------------------------------------------------------------------
# Fakes
# ---------------------------------------------------------------------------

def fake_cactus(prompt: str) -> str:
    return f"[LOCAL]{prompt[:60]}"


def fake_cloud(prompt: str) -> str:
    return f"[CLOUD]{prompt[:60]}"


def fake_cloud_preserves_tokens(prompt: str) -> str:
    # Cloud "knows" to echo tokens back in the response — this is what a real
    # cloud LLM would do when handed "PATIENT_1 should watch for QT prolongation".
    return f"Advice for {prompt}"


# ---------------------------------------------------------------------------
# Decision table
# ---------------------------------------------------------------------------

class TestDecisionTable:
    def setup_method(self):
        self.router = ClinicalRouter()

    def test_offline_forces_local(self):
        q = Query(text="benign question")
        ctx = Context(cloud_consent=True, network_state="offline")
        assert self.router.route(q, ctx) == RouteDecision.LOCAL

    def test_no_consent_forces_local(self):
        q = Query(text="benign question")
        ctx = Context(cloud_consent=False, network_state="wifi")
        assert self.router.route(q, ctx) == RouteDecision.LOCAL

    def test_low_battery_forces_local(self):
        q = Query(text="benign question")
        ctx = Context(cloud_consent=True, battery_percent=5, network_state="wifi")
        assert self.router.route(q, ctx) == RouteDecision.LOCAL

    def test_critical_tight_latency_forces_local(self):
        q = Query(text="Risk of serotonin syndrome with this combo?")
        ctx = Context(cloud_consent=True, latency_budget_ms=500)
        assert self.router.route(q, ctx) == RouteDecision.LOCAL

    def test_critical_and_pii_forces_local(self):
        q = Query(
            text=(
                "Sarah Johnson DOB 03/14/1978 is on sertraline 50mg. "
                "Starting tramadol. Serotonin syndrome risk?"
            )
        )
        ctx = Context(cloud_consent=True, latency_budget_ms=3000)
        assert self.router.route(q, ctx) == RouteDecision.LOCAL

    def test_novel_benign_research_goes_cloud(self):
        q = Query(
            text=(
                "What's the latest research on CRISPR-based PCSK9 inhibition "
                "via inclisiran for hypercholesterolemia?"
            ),
        )
        ctx = Context(
            cloud_consent=True,
            drug_db={"metformin", "lisinopril", "atorvastatin"},
            latency_budget_ms=4000,
        )
        assert self.router.route(q, ctx) == RouteDecision.CLOUD_WITH_PII_STRIP

    def test_extreme_pii_low_confidence_refuses(self):
        q = Query(
            text=(
                "John Smith SSN 123-45-6789 DOB 03/14/1978 MRN 1234567 at "
                "123 Main Street phone 555-123-4567 email john@example.com "
                "zip 90210 — vague question about something"
            )
        )
        ctx = Context(cloud_consent=True, last_cactus_confidence=0.2)
        assert self.router.route(q, ctx) == RouteDecision.REFUSE

    def test_high_pii_plus_novelty_verifies(self):
        q = Query(
            text=(
                "Sarah Johnson phone 555-123-4567 email sarah@example.com "
                "asks about evolocumab and inclisiran."
            )
        )
        ctx = Context(
            cloud_consent=True,
            drug_db={"metformin"},
            last_cactus_confidence=0.4,
            latency_budget_ms=4000,
        )
        assert self.router.route(q, ctx) == RouteDecision.LOCAL_WITH_CLOUD_VERIFY

    def test_default_benign_goes_local(self):
        q = Query(text="What time is my appointment?")
        ctx = Context(cloud_consent=True, latency_budget_ms=4000)
        assert self.router.route(q, ctx) == RouteDecision.LOCAL

    def test_user_override_force_local(self):
        q = Query(
            text="Latest research on inclisiran?",
            sensitivity_override="force_local",
        )
        ctx = Context(
            cloud_consent=True,
            drug_db={"metformin"},
            latency_budget_ms=4000,
        )
        assert self.router.route(q, ctx) == RouteDecision.LOCAL


class TestCompletePath:
    def setup_method(self):
        self.router = ClinicalRouter()

    def test_cloud_decision_without_cloud_fn_downgrades(self):
        q = Query(text="Latest research on inclisiran?")
        ctx = Context(cloud_consent=True, drug_db={"metformin"}, latency_budget_ms=4000)
        result = self.router.complete(q, ctx, fake_cactus, cloud_fn=None)
        assert result.decision == RouteDecision.LOCAL
        assert result.response.startswith("[LOCAL]")
        assert "Downgraded to local" in result.rationale

    def test_cloud_call_logs_to_audit(self):
        q = Query(text="Latest research on inclisiran?")
        ctx = Context(cloud_consent=True, drug_db={"metformin"}, latency_budget_ms=4000)
        result = self.router.complete(q, ctx, fake_cactus, fake_cloud)
        assert result.cloud_called is True
        entries = self.router.audit.export_cloud_only()
        assert len(entries) == 1
        assert entries[0]["decision"] == "cloud_stripped"

    def test_local_call_logs_to_audit(self):
        q = Query(text="benign")
        ctx = Context(cloud_consent=False)
        self.router.complete(q, ctx, fake_cactus, fake_cloud)
        entries = self.router.audit.export_to_user()
        assert len(entries) == 1
        assert entries[0]["cloud_called"] is False

    def test_ppcr_disabled_skips_stripping(self):
        router = ClinicalRouter(ppcr_enabled=False)
        q = Query(text="Latest research on inclisiran?")
        ctx = Context(cloud_consent=True, drug_db={"metformin"}, latency_budget_ms=4000)
        result = router.complete(q, ctx, fake_cactus, fake_cloud)
        assert result.cloud_called is True
        # Raw query bytes should reach cloud_fn — we reflected first 60 chars.
        assert "inclisiran" in result.response.lower()

    def test_round_trip_repersonalization(self):
        q = Query(text="Sarah has a question about evolocumab research.")
        ctx = Context(cloud_consent=True, drug_db={"metformin"}, latency_budget_ms=4000)
        result = self.router.complete(q, ctx, fake_cactus, fake_cloud_preserves_tokens)
        # Name must reappear in the final response.
        assert "Sarah" in result.response
        assert "PATIENT_1" not in result.response

    def test_explain_returns_shape(self):
        q = Query(text="benign")
        ctx = Context(cloud_consent=False)
        explained = self.router.explain(q, ctx)
        assert "decision" in explained
        assert "scores" in explained
        assert "rationale" in explained
        assert set(explained["scores"].keys()) >= {
            "criticality", "pii_density", "latency_pressure",
            "battery_network", "confidence", "novelty", "consent",
        }

    def test_latency_is_measured(self):
        q = Query(text="benign")
        ctx = Context(cloud_consent=True)
        result = self.router.complete(q, ctx, fake_cactus)
        assert result.latency_ms >= 0.0

    def test_local_decision_does_not_call_cloud_fn(self):
        calls = {"cloud": 0}

        def tracking_cloud(prompt: str) -> str:
            calls["cloud"] += 1
            return "should not be called"

        q = Query(text="benign")
        ctx = Context(cloud_consent=False)
        self.router.complete(q, ctx, fake_cactus, tracking_cloud)
        assert calls["cloud"] == 0

    def test_refuse_produces_safe_message(self):
        q = Query(
            text=(
                "John Smith SSN 123-45-6789 DOB 03/14/1978 MRN 1234567 at "
                "123 Main Street phone 555-123-4567 email john@example.com "
                "zip 90210 — what should I do?"
            )
        )
        ctx = Context(cloud_consent=True, last_cactus_confidence=0.2)
        result = self.router.complete(q, ctx, fake_cactus, fake_cloud)
        assert result.decision == RouteDecision.REFUSE
        assert "can't safely answer" in result.response

    def test_response_from_local_uses_cactus_fn(self):
        q = Query(text="What's my appointment time?")
        ctx = Context(cloud_consent=True)
        result = self.router.complete(q, ctx, fake_cactus)
        assert result.response.startswith("[LOCAL]")


class TestPerformance:
    """Route() must stay fast — it runs on every voice turn."""

    def test_route_under_5ms(self):
        router = ClinicalRouter()
        q = Query(
            text="Sarah is on sertraline 50mg, starting tramadol. Serotonin risk?"
        )
        ctx = Context(cloud_consent=True, drug_db={"sertraline", "tramadol"})
        import time
        t0 = time.perf_counter()
        for _ in range(100):
            router.route(q, ctx)
        elapsed_ms = (time.perf_counter() - t0) * 1000 / 100
        # Allow headroom on slow CI; real target is <5ms.
        assert elapsed_ms < 15, f"route() avg {elapsed_ms:.2f}ms"
