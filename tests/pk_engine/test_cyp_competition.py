"""Tests for CYP enzyme competition model - written FIRST per TDD."""
import pytest


class TestCYPCompetition:
    """Test CYP enzyme competition factor calculation."""

    def test_single_drug_no_competition(self):
        """Single drug should have multiplier of 1.0."""
        from src.pk_engine.cyp_competition import cyp_competition_factor

        active_drugs = [("ibuprofen", 0.8)]
        multipliers = cyp_competition_factor(active_drugs)

        assert multipliers["ibuprofen"] == 1.0

    def test_no_shared_cyp_no_competition(self):
        """Drugs with different CYP enzymes don't compete."""
        from src.pk_engine.cyp_competition import cyp_competition_factor

        # Lisinopril has no CYP, atorvastatin uses CYP3A4
        active_drugs = [("lisinopril", 0.5), ("atorvastatin", 0.5)]
        multipliers = cyp_competition_factor(active_drugs)

        assert multipliers["lisinopril"] == 1.0
        assert multipliers["atorvastatin"] == 1.0

    def test_shared_cyp_increases_multiplier(self):
        """Drugs sharing CYP2C9 should have elevated multipliers."""
        from src.pk_engine.cyp_competition import cyp_competition_factor

        # Both ibuprofen and aspirin use CYP2C9
        active_drugs = [("ibuprofen", 0.8), ("aspirin", 0.5)]
        multipliers = cyp_competition_factor(active_drugs)

        assert multipliers["ibuprofen"] > 1.0
        assert multipliers["aspirin"] > 1.0

    def test_more_competitors_higher_multiplier(self):
        """More drugs sharing enzyme = higher multiplier."""
        from src.pk_engine.cyp_competition import cyp_competition_factor

        # Sertraline uses CYP2C9 - competes with both ibuprofen and aspirin
        two_drugs = [("ibuprofen", 0.5), ("aspirin", 0.5)]
        three_drugs = [("ibuprofen", 0.5), ("aspirin", 0.5), ("sertraline", 0.5)]

        mult_two = cyp_competition_factor(two_drugs)
        mult_three = cyp_competition_factor(three_drugs)

        # With 3 drugs competing for CYP2C9, multipliers should be higher
        assert mult_three["ibuprofen"] > mult_two["ibuprofen"]

    def test_higher_level_higher_impact(self):
        """Higher drug levels should create more competition impact."""
        from src.pk_engine.cyp_competition import cyp_competition_factor

        low_level = [("ibuprofen", 0.2), ("aspirin", 0.2)]
        high_level = [("ibuprofen", 0.9), ("aspirin", 0.9)]

        mult_low = cyp_competition_factor(low_level)
        mult_high = cyp_competition_factor(high_level)

        assert mult_high["ibuprofen"] > mult_low["ibuprofen"]

    def test_returns_dict_with_all_drugs(self):
        """Should return multipliers for all input drugs."""
        from src.pk_engine.cyp_competition import cyp_competition_factor

        active_drugs = [
            ("ibuprofen", 0.5),
            ("lisinopril", 0.7),
            ("atorvastatin", 0.6)
        ]
        multipliers = cyp_competition_factor(active_drugs)

        assert set(multipliers.keys()) == {"ibuprofen", "lisinopril", "atorvastatin"}

    def test_empty_input_returns_empty(self):
        """Empty drug list should return empty dict."""
        from src.pk_engine.cyp_competition import cyp_competition_factor

        multipliers = cyp_competition_factor([])
        assert multipliers == {}
