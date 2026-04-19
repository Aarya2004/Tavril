"""Tests for risk assessment model - written FIRST per TDD."""
import pytest
from datetime import datetime, timedelta


class TestRiskAssessment:
    """Test time-aware risk assessment."""

    def test_returns_12_hour_timeline(self):
        """Should return risk assessment for 0-12 hours."""
        from src.pk_engine.risk import assess_risk_at_time

        profile = [{
            "name": "lisinopril",
            "dose_mg": 10,
            "taken_at": datetime.now() - timedelta(hours=2)
        }]

        timeline = assess_risk_at_time(
            profile=profile,
            new_drug="ibuprofen",
            new_dose=400,
            current_time=datetime.now()
        )

        assert len(timeline) == 13  # hours 0-12 inclusive
        assert timeline[0]["hour"] == 0
        assert timeline[12]["hour"] == 12

    def test_timeline_contains_required_fields(self):
        """Each timeline entry should have hour, risk, and levels."""
        from src.pk_engine.risk import assess_risk_at_time

        profile = [{
            "name": "lisinopril",
            "dose_mg": 10,
            "taken_at": datetime.now() - timedelta(hours=2)
        }]

        timeline = assess_risk_at_time(profile, "ibuprofen", 400, datetime.now())

        for entry in timeline:
            assert "hour" in entry
            assert "risk" in entry
            assert "levels" in entry

    def test_lisinopril_ibuprofen_high_risk(self):
        """Lisinopril + ibuprofen should flag elevated risk (kidney damage)."""
        from src.pk_engine.risk import assess_risk_at_time

        # Lisinopril taken 6 hours ago (closer to peak at tmax=7h)
        profile = [{
            "name": "lisinopril",
            "dose_mg": 10,
            "taken_at": datetime.now() - timedelta(hours=6)
        }]

        timeline = assess_risk_at_time(profile, "ibuprofen", 400, datetime.now())

        # Risk should be elevated (>0.3) when both drugs have significant levels
        peak_risk_hours = [t for t in timeline if 1 <= t["hour"] <= 3]
        assert any(t["risk"] > 0.3 for t in peak_risk_hours)

        # And higher than baseline (no interaction) scenario
        no_interaction_timeline = assess_risk_at_time(profile, "atorvastatin", 20, datetime.now())
        max_risk_with_ibu = max(t["risk"] for t in peak_risk_hours)
        max_risk_no_interaction = max(t["risk"] for t in no_interaction_timeline if 1 <= t["hour"] <= 3)
        assert max_risk_with_ibu > max_risk_no_interaction

    def test_no_interaction_low_risk(self):
        """Drugs without known interaction should have low risk."""
        from src.pk_engine.risk import assess_risk_at_time

        # Lisinopril alone (no CYP metabolism)
        profile = [{
            "name": "lisinopril",
            "dose_mg": 10,
            "taken_at": datetime.now() - timedelta(hours=2)
        }]

        # Atorvastatin doesn't interact with lisinopril
        timeline = assess_risk_at_time(profile, "atorvastatin", 20, datetime.now())

        # Base risk only, no dangerous interaction
        assert all(t["risk"] < 0.5 for t in timeline)

    def test_empty_profile_baseline_risk(self):
        """Adding drug to empty profile should have baseline risk only."""
        from src.pk_engine.risk import assess_risk_at_time

        timeline = assess_risk_at_time([], "ibuprofen", 400, datetime.now())

        # No interactions, just baseline drug risk
        assert all(t["risk"] < 0.3 for t in timeline)

    def test_levels_include_new_drug(self):
        """Drug levels should include the proposed new drug."""
        from src.pk_engine.risk import assess_risk_at_time

        profile = [{
            "name": "lisinopril",
            "dose_mg": 10,
            "taken_at": datetime.now() - timedelta(hours=2)
        }]

        timeline = assess_risk_at_time(profile, "ibuprofen", 400, datetime.now())

        # Check that levels include both drugs
        for entry in timeline:
            drug_names = [level[0] for level in entry["levels"]]
            assert "lisinopril" in drug_names
            assert "ibuprofen" in drug_names

    def test_cyp_competition_elevates_risk(self):
        """CYP competition should elevate risk vs no competition."""
        from src.pk_engine.risk import assess_risk_at_time

        # Sertraline uses CYP2C9 among others
        profile = [{
            "name": "sertraline",
            "dose_mg": 50,
            "taken_at": datetime.now() - timedelta(hours=4)
        }]

        # Ibuprofen also uses CYP2C9 - should have elevated risk due to competition
        timeline_ibuprofen = assess_risk_at_time(profile, "ibuprofen", 400, datetime.now())

        # Compare to lisinopril which has no CYP metabolism - no competition
        timeline_lisinopril = assess_risk_at_time(profile, "lisinopril", 10, datetime.now())

        # CYP competition should produce higher risk than no competition
        peak_risk_ibu = max(t["risk"] for t in timeline_ibuprofen if 1 <= t["hour"] <= 3)
        peak_risk_lis = max(t["risk"] for t in timeline_lisinopril if 1 <= t["hour"] <= 3)
        assert peak_risk_ibu > peak_risk_lis
