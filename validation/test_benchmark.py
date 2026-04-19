"""
Unit tests for the MedBuddy DDI benchmark runner.

Tests cover:
  1. All engine cases produce a numeric AUCR (no errors / no zero AUC).
  2. Guest 2011 acceptance limit function returns correct thresholds.
  3. fold_error is symmetric and always >= 1.
  4. CSV output contains exactly 20 rows with required columns.
  5. Warfarin + sertraline (ddi_15) passes Guest 2011 (known pass case).

Run:
    pytest validation/test_benchmark.py -v
"""

from __future__ import annotations

import csv
import sys
from pathlib import Path

import pytest

# Resolve project paths.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = PROJECT_ROOT / "python-backend"
sys.path.insert(0, str(BACKEND_DIR))

from pk_constants import guest_acceptance_limit  # noqa: E402

# Import benchmark runner (adds BACKEND_DIR to sys.path internally).
sys.path.insert(0, str(PROJECT_ROOT / "validation"))
from run_benchmark import run_benchmark, write_csv, ENGINE_CASES, NON_ENGINE_CASES  # noqa: E402


# ---------------------------------------------------------------------------
# Fixture: run benchmark once per session (it takes ~5s for the ODE solves).
# ---------------------------------------------------------------------------


@pytest.fixture(scope="session")
def benchmark_rows():
    return run_benchmark(verbose=False)


# ---------------------------------------------------------------------------
# Test 1: All engine cases produce a finite numeric AUCR.
# ---------------------------------------------------------------------------


class TestEngineSimulation:
    def test_all_engine_cases_produce_numeric_aucr(self, benchmark_rows):
        simulated = [r for r in benchmark_rows if r.simulated]
        for row in simulated:
            assert row.medbuddy_predicted_aucr is not None, (
                f"{row.case_id}: expected numeric AUCR, got None"
            )
            assert row.medbuddy_predicted_aucr > 0, (
                f"{row.case_id}: predicted AUCR must be positive, got {row.medbuddy_predicted_aucr}"
            )
            assert row.fold_error is not None, (
                f"{row.case_id}: fold_error must not be None for simulated cases"
            )

    def test_non_engine_cases_marked_not_simulated(self, benchmark_rows):
        not_sim = [r for r in benchmark_rows if not r.simulated]
        for row in not_sim:
            assert row.guest_2011_pass == "NOT_SIMULATED", (
                f"{row.case_id}: expected NOT_SIMULATED, got {row.guest_2011_pass}"
            )
            assert row.medbuddy_predicted_aucr is None
            assert row.fold_error is None

    def test_non_engine_case_ids_match_expected_set(self, benchmark_rows):
        not_sim_ids = {r.case_id for r in benchmark_rows if not r.simulated}
        assert not_sim_ids == NON_ENGINE_CASES, (
            f"Non-simulated case IDs mismatch.\n"
            f"Expected: {sorted(NON_ENGINE_CASES)}\n"
            f"Got:      {sorted(not_sim_ids)}"
        )


# ---------------------------------------------------------------------------
# Test 2: Guest 2011 acceptance limits are correct per the paper.
# ---------------------------------------------------------------------------


class TestGuest2011AcceptanceLimits:
    def test_near_unity_aucr_limit_is_1_25(self):
        # Any AUCR in [0.80, 1.25] => limit 1.25
        for aucr in [0.80, 0.90, 1.00, 1.10, 1.25]:
            assert guest_acceptance_limit(aucr) == pytest.approx(1.25), (
                f"Near-unity AUCR {aucr} should have limit 1.25"
            )

    def test_large_interaction_aucr_limit_is_2_00(self):
        # AUCR > 5.0 => limit 2.00
        for aucr in [5.01, 10.0, 16.0, 27.0]:
            assert guest_acceptance_limit(aucr) == pytest.approx(2.00), (
                f"High AUCR {aucr} should have limit 2.00"
            )

    def test_intermediate_aucr_limit_is_1_50(self):
        # All other values => limit 1.50
        for aucr in [1.3, 2.0, 2.4, 3.5, 4.6, 5.0]:
            assert guest_acceptance_limit(aucr) == pytest.approx(1.50), (
                f"Intermediate AUCR {aucr} should have limit 1.50"
            )


# ---------------------------------------------------------------------------
# Test 3: fold_error is symmetric and always >= 1.
# ---------------------------------------------------------------------------


class TestFoldErrorSymmetry:
    def test_fold_error_always_gte_1(self, benchmark_rows):
        simulated = [r for r in benchmark_rows if r.simulated and r.fold_error is not None]
        for row in simulated:
            assert row.fold_error >= 1.0 - 1e-9, (
                f"{row.case_id}: fold_error {row.fold_error:.4f} < 1.0 — must be symmetric"
            )

    def test_fold_error_symmetry_formula(self):
        """fold_error = max(p/t, t/p) is symmetric by construction."""
        for p, t in [(7.35, 16.0), (1.0, 2.4), (4.3, 10.0), (0.89, 0.04)]:
            fe = max(p / t, t / p)
            fe_reversed = max(t / p, p / t)
            assert fe == pytest.approx(fe_reversed, rel=1e-9), (
                f"fold_error not symmetric for predicted={p}, target={t}"
            )
            assert fe >= 1.0


# ---------------------------------------------------------------------------
# Test 4: CSV output has exactly 20 rows with required columns.
# ---------------------------------------------------------------------------


class TestCSVOutput:
    REQUIRED_COLUMNS = {
        "case_id",
        "victim",
        "perpetrator",
        "mechanism",
        "published_aucr",
        "medbuddy_predicted_aucr",
        "fold_error",
        "guest_2011_pass",
        "opus_4_7_response_type",
        "gpt_5_4_response_type",
        "medgemma_response_type",
        "citation",
    }

    def test_csv_has_20_rows(self, benchmark_rows, tmp_path):
        out = tmp_path / "test_results.csv"
        write_csv(benchmark_rows, out)
        with open(out) as f:
            reader = csv.DictReader(f)
            rows = list(reader)
        assert len(rows) == 20, f"Expected 20 rows, got {len(rows)}"

    def test_csv_has_required_columns(self, benchmark_rows, tmp_path):
        out = tmp_path / "test_results.csv"
        write_csv(benchmark_rows, out)
        with open(out) as f:
            reader = csv.DictReader(f)
            actual_cols = set(reader.fieldnames or [])
        missing = self.REQUIRED_COLUMNS - actual_cols
        assert not missing, f"CSV missing columns: {missing}"

    def test_csv_case_ids_are_ddi_01_through_ddi_20(self, benchmark_rows, tmp_path):
        out = tmp_path / "test_results.csv"
        write_csv(benchmark_rows, out)
        with open(out) as f:
            reader = csv.DictReader(f)
            ids = [row["case_id"] for row in reader]
        expected = [f"ddi_{i:02d}" for i in range(1, 21)]
        assert ids == expected, f"Case ID order mismatch: {ids}"


# ---------------------------------------------------------------------------
# Test 5: ddi_15 (warfarin + sertraline) passes Guest 2011.
# ---------------------------------------------------------------------------


class TestKnownPassCase:
    def test_warfarin_sertraline_passes_guest_2011(self, benchmark_rows):
        """warfarin + sertraline is the one known PASS case at current engine state."""
        row = next((r for r in benchmark_rows if r.case_id == "ddi_15"), None)
        assert row is not None, "ddi_15 missing from benchmark output"
        assert row.simulated, "ddi_15 should be engine-simulated"
        assert row.guest_2011_pass == "PASS", (
            f"ddi_15 expected PASS, got {row.guest_2011_pass} "
            f"(predicted={row.medbuddy_predicted_aucr}, published={row.published_aucr}, "
            f"fold_error={row.fold_error})"
        )
        # Published AUCR is 1.2 (near-unity) — acceptance limit is 1.25
        assert row.fold_error is not None
        assert row.fold_error <= 1.25, (
            f"ddi_15 fold_error {row.fold_error:.3f} exceeds near-unity limit 1.25"
        )

    def test_total_pass_count_is_at_least_one(self, benchmark_rows):
        """Regression guard: engine must pass at least 1 case."""
        pass_count = sum(1 for r in benchmark_rows if r.guest_2011_pass == "PASS")
        assert pass_count >= 1, (
            f"Engine passes 0 cases — regression in PK engine parameters"
        )
