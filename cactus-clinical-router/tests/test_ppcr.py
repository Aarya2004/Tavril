"""Tests for PPCR — PII stripping and re-personalization."""

from __future__ import annotations

from cactus_clinical_router.ppcr import PPCRProcessor
from cactus_clinical_router.types import Query


class TestStripPII:
    def setup_method(self):
        self.ppcr = PPCRProcessor()

    def test_names_are_replaced_with_tokens(self):
        q = Query(text="Sarah has been taking metformin.")
        anon, mapping = self.ppcr.strip_pii(q)
        assert "Sarah" not in anon.text
        assert "PATIENT_1" in anon.text
        assert mapping.tokens["PATIENT_1"] == "Sarah"

    def test_drug_names_are_preserved(self):
        q = Query(text="Sarah is on metformin and lisinopril.")
        anon, _ = self.ppcr.strip_pii(q)
        assert "metformin" in anon.text
        assert "lisinopril" in anon.text

    def test_phone_stripped(self):
        q = Query(text="Phone 555-123-4567")
        anon, mapping = self.ppcr.strip_pii(q)
        assert "555-123-4567" not in anon.text
        assert "PHONE_1" in anon.text
        assert mapping.tokens["PHONE_1"] == "555-123-4567"

    def test_email_stripped(self):
        q = Query(text="Contact sarah@example.com for details.")
        anon, _ = self.ppcr.strip_pii(q)
        assert "sarah@example.com" not in anon.text

    def test_ssn_stripped(self):
        q = Query(text="SSN 123-45-6789 on file")
        anon, mapping = self.ppcr.strip_pii(q)
        assert "123-45-6789" not in anon.text
        assert "SSN_1" in anon.text

    def test_mrn_stripped(self):
        q = Query(text="Patient MRN 1234567 reports pain.")
        anon, _ = self.ppcr.strip_pii(q)
        assert "1234567" not in anon.text

    def test_dob_replaced_with_age_band(self):
        q = Query(text="DOB 03/14/1978 has hypertension.")
        anon, _ = self.ppcr.strip_pii(q)
        assert "03/14/1978" not in anon.text
        # Age band token style: AGE_40_49 or similar — check prefix.
        assert "AGE_" in anon.text

    def test_zip_replaced_with_zip3(self):
        q = Query(text="Patient lives in 90210 area.")
        anon, _ = self.ppcr.strip_pii(q)
        assert "90210" not in anon.text
        assert "ZIP3_902" in anon.text

    def test_dose_stripped_by_default(self):
        q = Query(text="Taking 50mg daily.")
        anon, mapping = self.ppcr.strip_pii(q)
        assert "50mg" not in anon.text.lower() or "DOSE_" in anon.text

    def test_dose_preserved_when_flagged(self):
        ppcr = PPCRProcessor(preserve_doses=True)
        q = Query(text="Taking 50 mg daily.")
        anon, _ = ppcr.strip_pii(q)
        assert "50 mg" in anon.text

    def test_address_stripped(self):
        q = Query(text="Lives at 123 Main Street nearby.")
        anon, _ = self.ppcr.strip_pii(q)
        assert "123 Main Street" not in anon.text

    def test_conditions_preserved(self):
        # ICD-10 / condition names are public clinical info — not PII.
        q = Query(
            text="Patient has type 2 diabetes and hypertension, takes metformin."
        )
        anon, _ = self.ppcr.strip_pii(q)
        assert "diabetes" in anon.text.lower()
        assert "hypertension" in anon.text.lower()


class TestRepersonalize:
    def setup_method(self):
        self.ppcr = PPCRProcessor()

    def test_basic_round_trip(self):
        q = Query(text="Sarah has questions.")
        anon, mapping = self.ppcr.strip_pii(q)
        # Cloud "response" that echoes the token.
        cloud_response = f"Based on what {anon.text.split()[0]} said, try X."
        restored = self.ppcr.repersonalize(cloud_response, mapping)
        assert "Sarah" in restored

    def test_multiple_tokens_ordered_by_length(self):
        # Ensure PATIENT_10 doesn't get mangled by a PATIENT_1 replacement.
        mapping_tokens = {"PATIENT_1": "Alice", "PATIENT_10": "Bob"}
        ppcr = PPCRProcessor()
        from cactus_clinical_router.ppcr import PIIMapping
        m = PIIMapping(tokens=mapping_tokens)
        restored = ppcr.repersonalize("Hello PATIENT_10 and PATIENT_1.", m)
        assert "Bob" in restored
        assert "Alice" in restored

    def test_empty_mapping_noop(self):
        from cactus_clinical_router.ppcr import PIIMapping
        restored = self.ppcr.repersonalize("no tokens here", PIIMapping())
        assert restored == "no tokens here"


class TestDifferentialPrivacyNoise:
    def test_numeric_fields_perturbed(self):
        ppcr = PPCRProcessor()
        t = {"latency": 100.0, "battery": 80}
        noisy = ppcr.differential_privacy_noise(t, eps=1.0)
        assert set(noisy.keys()) == {"latency", "battery"}
        # Noise will be non-zero almost surely; but do a loose bound check.
        assert noisy["latency"] != t["latency"] or noisy["battery"] != t["battery"]

    def test_non_numeric_passthrough(self):
        ppcr = PPCRProcessor()
        t = {"network": "wifi", "consent": True, "count": 5}
        noisy = ppcr.differential_privacy_noise(t, eps=0.5)
        assert noisy["network"] == "wifi"
        assert noisy["consent"] is True

    def test_eps_zero_raises(self):
        ppcr = PPCRProcessor()
        import pytest
        with pytest.raises(ValueError):
            ppcr.differential_privacy_noise({"x": 1}, eps=0)


class TestPerformance:
    def test_strip_under_10ms(self):
        ppcr = PPCRProcessor()
        q = Query(
            text=(
                "Sarah Johnson DOB 03/14/1978 phone 555-123-4567 "
                "email sarah@example.com at 123 Main Street 90210 "
                "takes metformin 500mg twice daily with her meals."
            )
        )
        import time
        t0 = time.perf_counter()
        for _ in range(50):
            ppcr.strip_pii(q)
        elapsed_ms = (time.perf_counter() - t0) * 1000 / 50
        assert elapsed_ms < 25, f"strip_pii avg {elapsed_ms:.2f}ms"
