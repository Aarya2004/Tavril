"""Tests for each of the 7 policy dimensions in isolation."""

from __future__ import annotations

import pytest

from cactus_clinical_router.policies import (
    battery_network_score,
    confidence_score,
    consent_check,
    criticality_score,
    latency_pressure,
    novelty_score,
    pii_density,
)
from cactus_clinical_router.types import Context, Query


# ---------------------------------------------------------------------------
# Criticality
# ---------------------------------------------------------------------------

class TestCriticality:
    def test_tier1_serotonin_syndrome_scores_high(self):
        q = Query(text="Is this a risk for serotonin syndrome?")
        assert criticality_score(q) >= 0.9

    def test_tier1_anaphylaxis_scores_high(self):
        q = Query(text="Could this cause anaphylaxis in my patient?")
        assert criticality_score(q) >= 0.9

    def test_tier2_drug_interaction_scores_medium(self):
        q = Query(text="Is there a drug interaction here?")
        score = criticality_score(q)
        assert 0.4 < score <= 0.8

    def test_tier3_missed_dose_scores_low(self):
        q = Query(text="I missed a dose yesterday, what should I do?")
        score = criticality_score(q)
        assert 0.1 < score <= 0.4

    def test_benign_query_scores_minimal(self):
        q = Query(text="Can you remind me what my appointment is about?")
        assert criticality_score(q) <= 0.2

    def test_sensitivity_override_critical_forces_max(self):
        q = Query(text="Just a routine question.", sensitivity_override="critical")
        assert criticality_score(q) == 1.0


# ---------------------------------------------------------------------------
# PII density
# ---------------------------------------------------------------------------

class TestPIIDensity:
    def test_phone_number_detected(self):
        q = Query(text="Call my wife at 555-123-4567")
        assert pii_density(q) > 0.2

    def test_email_detected(self):
        q = Query(text="Send results to john.doe@example.com")
        assert pii_density(q) > 0.2

    def test_ssn_detected(self):
        q = Query(text="SSN 123-45-6789 on file.")
        assert pii_density(q) >= 0.5

    def test_mrn_detected(self):
        q = Query(text="Patient MRN 1234567 presents with pain.")
        assert pii_density(q) >= 0.5

    def test_dob_detected(self):
        q = Query(text="DOB 03/14/1978, history of hypertension.")
        assert pii_density(q) >= 0.3

    def test_first_name_detected(self):
        q = Query(text="Sarah is wondering about her medication.")
        score = pii_density(q)
        assert score > 0.0

    def test_clean_clinical_query(self):
        q = Query(text="What's the mechanism of metformin?")
        assert pii_density(q) < 0.3

    def test_stack_multiple_pii_saturates(self):
        q = Query(
            text=(
                "Sarah Johnson DOB 03/14/1978 SSN 123-45-6789 at "
                "123 Main Street calls 555-123-4567"
            )
        )
        # Should saturate to near 1.0 with many signals.
        assert pii_density(q) >= 0.9

    def test_override_no_cloud_saturates(self):
        q = Query(text="What's 2+2?", sensitivity_override="no_cloud")
        assert pii_density(q) == 1.0


# ---------------------------------------------------------------------------
# Latency pressure
# ---------------------------------------------------------------------------

class TestLatencyPressure:
    def test_generous_budget_zero_pressure(self):
        ctx = Context(latency_budget_ms=5000)
        assert latency_pressure(ctx) == 0.0

    def test_tight_budget_max_pressure(self):
        ctx = Context(latency_budget_ms=100)
        assert latency_pressure(ctx) == 1.0

    def test_mid_budget_scaled(self):
        ctx = Context(latency_budget_ms=1100)
        score = latency_pressure(ctx)
        assert 0.4 <= score <= 0.6


# ---------------------------------------------------------------------------
# Battery / network
# ---------------------------------------------------------------------------

class TestBatteryNetwork:
    def test_offline_forces_max(self):
        ctx = Context(network_state="offline")
        assert battery_network_score(ctx) == 1.0

    def test_low_battery_high_pressure(self):
        ctx = Context(battery_percent=15, network_state="wifi")
        assert battery_network_score(ctx) == 1.0

    def test_wifi_full_battery_no_pressure(self):
        ctx = Context(battery_percent=95, network_state="wifi")
        assert battery_network_score(ctx) == 0.0

    def test_cellular_mid_pressure(self):
        ctx = Context(battery_percent=80, network_state="cellular")
        assert 0.0 < battery_network_score(ctx) <= 0.4


# ---------------------------------------------------------------------------
# Confidence
# ---------------------------------------------------------------------------

class TestConfidence:
    def test_passthrough(self):
        ctx = Context(last_cactus_confidence=0.42)
        assert confidence_score(ctx) == pytest.approx(0.42)


# ---------------------------------------------------------------------------
# Novelty
# ---------------------------------------------------------------------------

class TestNovelty:
    def test_known_drug_not_novel(self):
        q = Query(text="Tell me about metformin.", context={"drugs": ["metformin"]})
        assert novelty_score(q, {"metformin"}) < 0.1

    def test_unknown_declared_drug_is_novel(self):
        q = Query(text="What about inclisiran?", context={"drugs": ["inclisiran"]})
        score = novelty_score(q, {"metformin", "lisinopril"})
        assert score >= 0.7

    def test_novel_research_compound_in_text(self):
        # CRISPR-based research Q — picks up on capitalized 'CRISPR'-ish
        # candidates and drug-suffix word like 'evolocumab'.
        q = Query(text="What's the latest on evolocumab and inclisiran?")
        score = novelty_score(q, {"metformin"})
        assert score > 0.2

    def test_pure_chitchat_low_novelty(self):
        q = Query(text="hi how are you today")
        assert novelty_score(q, set()) == 0.0


# ---------------------------------------------------------------------------
# Consent
# ---------------------------------------------------------------------------

class TestConsent:
    def test_no_consent_zero(self):
        ctx = Context(cloud_consent=False)
        assert consent_check(ctx) == 0.0

    def test_consent_one(self):
        ctx = Context(cloud_consent=True)
        assert consent_check(ctx) == 1.0
