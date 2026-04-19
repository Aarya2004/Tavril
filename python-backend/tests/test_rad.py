"""
Tests for RAD Shapley + intervention ranking.

Axioms (Shapley 1953):
  efficiency, symmetry, null-player, linearity.
Plus: ground-truth convergence on additive models, Monte Carlo CI scaling,
intervention ranking ordering, and timing.
"""

from __future__ import annotations

import os
import sys
import time

import numpy as np
import pytest

# Allow `python -m pytest backend/tests` from repo root as well as direct pytest
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from rad import (  # noqa: E402
    LinearSurrogate,
    rad_explain,
    rad_intervention_rank,
    rad_shapley,
)


# ---------------------------------------------------------------------------
# Helper risk functions (stand-ins for the real Framingham ODE model)
# ---------------------------------------------------------------------------


def linear_risk(beta: np.ndarray):
    def f(x: np.ndarray) -> float:
        return float(np.dot(beta, x))

    return f


def symmetric_risk(x: np.ndarray) -> float:
    # R(x, y) = x + y — symmetric in x and y.
    return float(x[0] + x[1])


def with_null_feature(beta: np.ndarray):
    # Last feature has zero marginal contribution everywhere.
    def f(x: np.ndarray) -> float:
        return float(np.dot(beta[:-1], x[:-1]))

    return f


# ---------------------------------------------------------------------------
# Axioms
# ---------------------------------------------------------------------------


def test_efficiency_axiom():
    rng = np.random.default_rng(0)
    beta = np.array([0.1, -0.2, 0.05, 0.3, 0.0])
    risk = linear_risk(beta)
    x = np.array([1.0, 2.0, 3.0, 0.5, 1.1])
    ref = np.zeros(5)

    phi, _ = rad_shapley(risk, x, ref, M=80, rng=rng)
    assert abs(phi.sum() - (risk(x) - risk(ref))) < 1e-9


def test_symmetry_axiom():
    rng = np.random.default_rng(1)
    x = np.array([2.5, 2.5])
    ref = np.array([0.0, 0.0])
    phi, _ = rad_shapley(symmetric_risk, x, ref, M=200, rng=rng)
    # Should be equal up to MC noise; at equal-value inputs they must tie.
    assert abs(phi[0] - phi[1]) < 1e-9


def test_null_player_axiom():
    rng = np.random.default_rng(2)
    beta = np.array([0.3, -0.2, 0.4, 0.0])
    risk = with_null_feature(beta)
    x = np.array([1.0, 2.0, 3.0, 99.0])  # last feature is null
    ref = np.zeros(4)
    phi, ci = rad_shapley(risk, x, ref, M=200, rng=rng)
    assert abs(phi[-1]) < 1e-6


def test_linearity_axiom():
    rng = np.random.default_rng(3)
    beta_a = np.array([0.2, -0.1, 0.05])
    beta_b = np.array([-0.05, 0.3, 0.1])
    ra = linear_risk(beta_a)
    rb = linear_risk(beta_b)

    def r_sum(x):
        return ra(x) + rb(x)

    x = np.array([1.0, 2.0, 3.0])
    ref = np.zeros(3)

    rng_a = np.random.default_rng(3)
    rng_b = np.random.default_rng(3)
    rng_s = np.random.default_rng(3)

    phi_a, _ = rad_shapley(ra, x, ref, M=150, rng=rng_a, use_antithetic=False)
    phi_b, _ = rad_shapley(rb, x, ref, M=150, rng=rng_b, use_antithetic=False)
    phi_s, _ = rad_shapley(r_sum, x, ref, M=150, rng=rng_s, use_antithetic=False)

    # After reprojection, each sums-to-total exactly; the decomposition should
    # also approximately match. Tolerance loose since reprojection redistributes.
    assert np.allclose(phi_a + phi_b, phi_s, atol=5e-3)


# ---------------------------------------------------------------------------
# Ground truth — additive models
# ---------------------------------------------------------------------------


def test_additive_ground_truth_convergence():
    rng = np.random.default_rng(42)
    beta = np.array([0.08, 0.15, -0.05, 0.22, 0.01])
    risk = linear_risk(beta)
    x = np.array([1.0, 2.0, 3.0, 0.4, 7.0])
    ref = np.array([0.5, 1.0, 2.0, 0.1, 3.0])
    truth = beta * (x - ref)

    phi, ci = rad_shapley(risk, x, ref, M=400, rng=rng, tol=1e-6)
    # Each estimate should be within its CI (or within 3 sigma-ish).
    for i in range(len(phi)):
        assert abs(phi[i] - truth[i]) < max(ci[i] * 2, 1e-3), (
            f"feature {i}: phi={phi[i]} truth={truth[i]} ci={ci[i]}"
        )


# ---------------------------------------------------------------------------
# Monte Carlo CI scaling
# ---------------------------------------------------------------------------


def test_ci_halfwidth_shrinks_as_sqrt_M():
    # Use a slightly noisy risk (quadratic cross-term) so variance is nonzero.
    def risk(x):
        return float(x[0] * x[1] + 0.3 * x[2])

    x = np.array([1.5, 2.5, 3.0])
    ref = np.array([0.5, 1.0, 1.0])

    rng_small = np.random.default_rng(7)
    rng_big = np.random.default_rng(7)

    _, ci_small = rad_shapley(risk, x, ref, M=40, min_M=40, rng=rng_small,
                              tol=0.0, use_antithetic=False)
    _, ci_big = rad_shapley(risk, x, ref, M=160, min_M=160, rng=rng_big,
                            tol=0.0, use_antithetic=False)
    # 4x the permutations -> roughly 2x tighter (sqrt(M) scaling). Allow slack.
    ratio = ci_small.max() / max(ci_big.max(), 1e-12)
    assert ratio > 1.5, f"expected ~2x tighter, got ratio={ratio:.2f}"


# ---------------------------------------------------------------------------
# Intervention ranking
# ---------------------------------------------------------------------------


def test_intervention_rank_matches_gradient_ordering():
    # For a linear risk R = beta . x, delta_risk for setting x_i := t_i is
    # beta_i * (x_i - t_i). If we set every t_i = 0 and x positive, ordering
    # by |beta_i * x_i| must match the ranking (since costs / qaly all default).
    beta = np.array([0.05, 0.20, 0.10, 0.02])
    risk = linear_risk(beta)
    x = np.array([2.0, 1.5, 4.0, 10.0])

    interventions = {i: 0.0 for i in range(len(x))}
    # No costs, default QALY factor -> ordering is by delta_risk = beta_i * x_i.
    ranked = rad_intervention_rank(risk, x, interventions)
    ranked_idx = [k for (k, *_rest) in ranked]
    analytic = sorted(range(len(x)), key=lambda i: beta[i] * x[i], reverse=True)
    assert ranked_idx == analytic


def test_intervention_rank_bundle():
    beta = np.array([0.10, 0.20, 0.05])
    risk = linear_risk(beta)
    x = np.array([2.0, 2.0, 2.0])
    # Bundle of feature 0 and 1 -> both to 0. Single feature 2 -> 0.
    ranked = rad_intervention_rank(
        risk,
        x,
        interventions={(0, 1): (0.0, 0.0), 2: 0.0},
    )
    # Bundle should rank first (larger delta_risk).
    assert ranked[0][0] == (0, 1)


def test_intervention_rank_cost_penalty_flips_order():
    beta = np.array([0.10, 0.10])
    risk = linear_risk(beta)
    x = np.array([1.0, 1.0])
    # Same delta_risk; one intervention is wildly expensive.
    ranked = rad_intervention_rank(
        risk,
        x,
        interventions={0: 0.0, 1: 0.0},
        costs={0: 1_000_000.0, 1: 0.0},
        lam_wtp=50_000.0,
    )
    assert ranked[0][0] == 1
    assert ranked[1][0] == 0


# ---------------------------------------------------------------------------
# Linear surrogate sanity (control variate enabler)
# ---------------------------------------------------------------------------


def test_linear_surrogate_recovers_coefficients():
    rng = np.random.default_rng(11)
    beta = np.array([0.3, -0.2, 0.1])
    risk = linear_risk(beta)
    ref = np.zeros(3)
    scale = np.ones(3)
    surrogate = LinearSurrogate.fit(risk, ref, scale, n_samples=200, rng=rng)
    assert np.allclose(surrogate.slope, beta, atol=1e-6)


# ---------------------------------------------------------------------------
# Explainer smoke test
# ---------------------------------------------------------------------------


def test_rad_explain_mentions_top_features():
    phi = np.array([0.12, 0.08, 0.06, 0.05, 0.03])
    names = ["LDL", "SBP", "A1c", "BMI", "Smoking"]
    text = rad_explain(phi, names, total_risk=0.34, baseline_risk=0.0,
                       ci_halfwidth=np.array([0.01, 0.008, 0.005, 0.004, 0.003]))
    assert "LDL" in text
    assert "10-year risk" in text
    assert "Top drivers" in text


# ---------------------------------------------------------------------------
# Timing
# ---------------------------------------------------------------------------


def test_timing_under_500ms_10_features_100_pairs():
    rng = np.random.default_rng(99)
    beta = np.linspace(0.01, 0.2, 10)
    risk = linear_risk(beta)
    x = np.linspace(0.5, 5.0, 10)
    ref = np.zeros(10)

    # Warm-up
    rad_shapley(risk, x, ref, M=4, min_M=4, rng=rng, tol=0.0)

    start = time.perf_counter()
    # M=100 with antithetic -> 200 permutations evaluated.
    phi, _ = rad_shapley(
        risk,
        x,
        ref,
        M=100,
        min_M=100,
        rng=rng,
        use_antithetic=True,
        tol=0.0,  # force full budget
    )
    elapsed_ms = (time.perf_counter() - start) * 1000
    print(f"\n[timing] 10 features, M=100 antithetic: {elapsed_ms:.1f} ms")
    assert elapsed_ms < 500, f"too slow: {elapsed_ms:.1f} ms"
    assert abs(phi.sum() - (risk(x) - risk(ref))) < 1e-9
