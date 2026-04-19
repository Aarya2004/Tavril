"""Tests for drug PK data model - written FIRST per TDD."""
import pytest


class TestDrugPKData:
    """Test the drug pharmacokinetic data dictionary."""

    def test_required_drugs_exist(self):
        """Demo drugs from AARYA_BUILD_SPEC must exist."""
        from src.pk_engine.drug_data import DRUG_PK_DATA

        required_drugs = ["ibuprofen", "lisinopril", "atorvastatin", "sertraline", "aspirin"]
        for drug in required_drugs:
            assert drug in DRUG_PK_DATA, f"Missing required drug: {drug}"

    def test_drug_has_required_fields(self):
        """Each drug must have all required PK parameters."""
        from src.pk_engine.drug_data import DRUG_PK_DATA

        required_fields = [
            "half_life_hours",
            "tmax_hours",
            "cyp_enzymes",
            "protein_binding",
            "typical_dose_mg",
            "mechanism",
            "category"
        ]

        for drug_name, drug_data in DRUG_PK_DATA.items():
            for field in required_fields:
                assert field in drug_data, f"{drug_name} missing field: {field}"

    def test_half_life_is_positive(self):
        """Half-life must be positive."""
        from src.pk_engine.drug_data import DRUG_PK_DATA

        for drug_name, drug_data in DRUG_PK_DATA.items():
            assert drug_data["half_life_hours"] > 0, f"{drug_name} has invalid half_life"

    def test_tmax_is_positive(self):
        """Time to max concentration must be positive."""
        from src.pk_engine.drug_data import DRUG_PK_DATA

        for drug_name, drug_data in DRUG_PK_DATA.items():
            assert drug_data["tmax_hours"] > 0, f"{drug_name} has invalid tmax"

    def test_protein_binding_is_fraction(self):
        """Protein binding must be between 0 and 1."""
        from src.pk_engine.drug_data import DRUG_PK_DATA

        for drug_name, drug_data in DRUG_PK_DATA.items():
            pb = drug_data["protein_binding"]
            assert 0.0 <= pb <= 1.0, f"{drug_name} has invalid protein_binding: {pb}"

    def test_cyp_enzymes_is_list(self):
        """CYP enzymes must be a list."""
        from src.pk_engine.drug_data import DRUG_PK_DATA

        for drug_name, drug_data in DRUG_PK_DATA.items():
            assert isinstance(drug_data["cyp_enzymes"], list), f"{drug_name} cyp_enzymes not a list"

    def test_ibuprofen_values_match_spec(self):
        """Ibuprofen values must match AARYA_BUILD_SPEC."""
        from src.pk_engine.drug_data import DRUG_PK_DATA

        ibu = DRUG_PK_DATA["ibuprofen"]
        assert ibu["half_life_hours"] == 2.0
        assert ibu["tmax_hours"] == 1.5
        assert ibu["cyp_enzymes"] == ["CYP2C9"]
        assert ibu["protein_binding"] == 0.99
        assert ibu["typical_dose_mg"] == 400
        assert ibu["mechanism"] == "COX-1/COX-2 inhibitor"
        assert ibu["category"] == "NSAID"

    def test_sertraline_has_multiple_cyp_enzymes(self):
        """Sertraline should have 5 CYP enzymes per spec."""
        from src.pk_engine.drug_data import DRUG_PK_DATA

        sert = DRUG_PK_DATA["sertraline"]
        expected_cyps = ["CYP2B6", "CYP2C9", "CYP2C19", "CYP2D6", "CYP3A4"]
        assert sert["cyp_enzymes"] == expected_cyps
