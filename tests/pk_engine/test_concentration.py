"""Tests for drug concentration model - written FIRST per TDD."""
import pytest
import math


class TestDrugConcentration:
    """Test the 1-compartment PK concentration model."""

    def test_concentration_at_time_zero_is_zero(self):
        """Drug hasn't been absorbed yet at t=0."""
        from src.pk_engine.concentration import drug_concentration

        conc = drug_concentration(
            dose_mg=400,
            half_life_hours=2.0,
            tmax_hours=1.5,
            hours_since_dose=0
        )
        assert conc == 0.0

    def test_concentration_negative_time_is_zero(self):
        """Before dose taken, concentration is 0."""
        from src.pk_engine.concentration import drug_concentration

        conc = drug_concentration(
            dose_mg=400,
            half_life_hours=2.0,
            tmax_hours=1.5,
            hours_since_dose=-1
        )
        assert conc == 0.0

    def test_concentration_peaks_near_tmax(self):
        """Concentration should be highest around tmax."""
        from src.pk_engine.concentration import drug_concentration

        tmax = 1.5
        conc_at_tmax = drug_concentration(400, 2.0, tmax, tmax)
        conc_before = drug_concentration(400, 2.0, tmax, tmax * 0.5)
        conc_after = drug_concentration(400, 2.0, tmax, tmax * 2)

        assert conc_at_tmax > conc_before
        assert conc_at_tmax > conc_after

    def test_concentration_decays_after_peak(self):
        """Concentration should decrease after tmax due to elimination."""
        from src.pk_engine.concentration import drug_concentration

        conc_2h = drug_concentration(400, 2.0, 1.5, 2)
        conc_4h = drug_concentration(400, 2.0, 1.5, 4)
        conc_8h = drug_concentration(400, 2.0, 1.5, 8)

        assert conc_2h > conc_4h > conc_8h

    def test_concentration_bounded_zero_to_one(self):
        """Concentration should always be between 0 and 1."""
        from src.pk_engine.concentration import drug_concentration

        for hours in [0, 0.5, 1, 2, 4, 8, 12, 24]:
            conc = drug_concentration(400, 2.0, 1.5, hours)
            assert 0.0 <= conc <= 1.0

    def test_shorter_half_life_decays_faster(self):
        """Aspirin (t1/2=0.25h) should decay faster than ibuprofen (t1/2=2h)."""
        from src.pk_engine.concentration import drug_concentration

        # At 2 hours post-dose
        aspirin_conc = drug_concentration(81, 0.25, 0.5, 2)
        ibuprofen_conc = drug_concentration(400, 2.0, 1.5, 2)

        assert aspirin_conc < ibuprofen_conc
