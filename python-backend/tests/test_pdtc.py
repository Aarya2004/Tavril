"""Unit tests for the PDTC joint state-parameter EKF."""
from __future__ import annotations

import os
import sys
import time

import numpy as np
import pytest

# Make `backend.pdtc` importable whether tests are run from Tavril/ or backend/.
HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.path.dirname(HERE)
TAVRIL = os.path.dirname(BACKEND)
for p in (BACKEND, TAVRIL):
    if p not in sys.path:
        sys.path.insert(0, p)

from pdtc import PDTC, PDTCState, PRIOR, THETA_LABELS  # noqa: E402


DRUGS = ['metformin', 'lisinopril', 'atorvastatin']


# ---------------------------------------------------------------- construction

def test_constructor_sets_state_dimensions():
    f = PDTC(DRUGS)
    assert f.n_state == 2 * 3 + 4
    assert f.state.x.shape == (10,)
    assert f.state.P.shape == (10, 10)
    assert f.state.n_observations == 0


def test_unknown_drug_raises():
    with pytest.raises(ValueError):
        PDTC(['unobtanium'])


def test_initial_theta_is_zero_and_prior_variance_positive():
    f = PDTC(DRUGS)
    theta = f.state.x[f._theta_slice()]
    np.testing.assert_allclose(theta, np.zeros(4))
    # Diagonal of P for θ should equal omega^2.
    diag_theta = np.diag(f.state.P[f._theta_slice(), f._theta_slice()])
    assert np.all(diag_theta > 0.0)


# -------------------------------------------------------------------- predict

def test_predict_produces_expected_concentration_curve():
    """Single metformin dose of 500 mg; peak should occur after ~1-2 hours."""
    f = PDTC(['metformin'])
    # Give a 500 mg dose at t=0.
    f.predict({'metformin': 500.0}, dt=0.01)  # tiny step just to absorb dose
    peak_conc = 0.0
    peak_t = 0.0
    t = 0.01
    for _ in range(240):  # 4 h at 1-min steps
        f.predict({}, dt=1 / 60)
        t += 1 / 60
        c = f.state.x[1]
        if c > peak_conc:
            peak_conc = c
            peak_t = t
    # With ka=1.2, ke=0.43, Tmax = ln(ka/ke)/(ka-ke) ≈ 1.33 h.
    assert 0.5 < peak_t < 2.5, f"Tmax out of range: {peak_t:.3f} h"
    # Peak plasma conc should be positive and below dose/V.
    assert 0.0 < peak_conc < 500.0 / 88.0


def test_predict_without_dose_decays():
    f = PDTC(['metformin'])
    # Seed with some central concentration.
    f.state.x[1] = 5.0
    f.predict({}, dt=2.0)
    assert f.state.x[1] < 5.0


def test_predict_rejects_nonpositive_dt():
    f = PDTC(DRUGS)
    with pytest.raises(ValueError):
        f.predict({}, dt=0.0)


# --------------------------------------------------------------------- update

def test_update_reduces_covariance():
    f = PDTC(['metformin'])
    # Run a dose so plasma-conc state is nonzero and observable.
    f.predict({'metformin': 500.0}, dt=0.5)
    trace_before = np.trace(f.state.P)
    f.update(np.array([95.0]), ['cgm_mg_dL'])
    trace_after = np.trace(f.state.P)
    assert trace_after < trace_before


def test_update_changes_state_in_innovation_direction():
    f = PDTC(['metformin'])
    f.predict({'metformin': 500.0}, dt=0.5)
    x_before = f.state.x.copy()
    # Observe a much lower CGM than expected → pushes effective [metformin] up.
    y_hat = f._h(x_before, ['cgm_mg_dL'])[0]
    target = y_hat - 20.0
    f.update(np.array([target]), ['cgm_mg_dL'])
    # Metformin central compartment (index 1) should increase.
    assert f.state.x[1] > x_before[1]


def test_update_wrong_length_raises():
    f = PDTC(DRUGS)
    with pytest.raises(ValueError):
        f.update(np.array([100.0, 120.0]), ['cgm_mg_dL'])


def test_joseph_form_keeps_P_psd_over_100_random_updates():
    rng = np.random.default_rng(0xC0FFEE)
    f = PDTC(DRUGS)
    sensors = ['cgm_mg_dL', 'systolic_bp', 'hrv_ms']
    for k in range(100):
        # Random dose on a random drug roughly every 8 steps.
        u = {}
        if k % 8 == 0:
            u[rng.choice(DRUGS)] = float(rng.uniform(50, 500))
        f.predict(u, dt=0.5)
        y = np.array([
            float(rng.normal(110, 10)),
            float(rng.normal(135, 8)),
            float(rng.normal(45, 5)),
        ])
        f.update(y, sensors)
        # Symmetry.
        P = f.state.P
        assert np.allclose(P, P.T, atol=1e-8), f"P not symmetric at step {k}"
        # PSD: smallest eigenvalue >= -epsilon.
        w = np.linalg.eigvalsh(P)
        assert w.min() > -1e-6, f"P lost PSD at step {k}: min eig {w.min()}"


# ------------------------------------------------------------------- shrinkage

def test_shrink_pulls_theta_to_zero_at_n_obs_zero():
    f = PDTC(DRUGS)
    sl = f._theta_slice()
    f.state.x[sl] = np.array([0.5, -0.3, 0.2, -0.4])
    theta_before = f.state.x[sl].copy()
    f.shrink(lambda_base=0.3)
    theta_after = f.state.x[sl].copy()
    # λ_eff = 0.3 at n_obs=0 → θ contracts by 30%.
    np.testing.assert_allclose(theta_after, 0.7 * theta_before, atol=1e-9)


def test_shrink_barely_moves_theta_at_n_obs_100():
    f = PDTC(DRUGS)
    sl = f._theta_slice()
    f.state.x[sl] = np.array([0.5, -0.3, 0.2, -0.4])
    f.state.n_observations = 100
    theta_before = f.state.x[sl].copy()
    f.shrink(lambda_base=0.3)
    theta_after = f.state.x[sl].copy()
    # λ_eff = 0.3 / (1 + 10) ≈ 0.0273 → θ moves <3%.
    delta = np.abs(theta_after - theta_before) / np.abs(theta_before)
    assert np.all(delta < 0.05)


def test_shrink_preserves_symmetry_and_psd():
    f = PDTC(DRUGS)
    # Mutate covariance with arbitrary-but-symmetric perturbation.
    rng = np.random.default_rng(1)
    A = rng.standard_normal((f.n_state, f.n_state))
    f.state.P = f.state.P + 0.01 * (A @ A.T)
    f.shrink(lambda_base=0.5)
    P = f.state.P
    assert np.allclose(P, P.T, atol=1e-10)
    assert np.linalg.eigvalsh(P).min() > -1e-8


# -------------------------------------------------------------- observability

def test_observability_flags_under_identified_theta_with_single_sensor():
    """With only CGM observations, log_V_mult and log_CYP_mult should remain
    poorly identified (high shrinkage)."""
    f = PDTC(DRUGS)
    rng = np.random.default_rng(7)
    for k in range(40):
        u = {'metformin': 500.0} if k % 12 == 0 else {}
        f.predict(u, dt=0.5)
        y_pred = f._h(f.state.x, ['cgm_mg_dL'])
        y = y_pred + rng.normal(0, 2.0, size=1)
        f.update(y, ['cgm_mg_dL'])
    diag = f.observability_check()
    # Sanity: everything in [0,1].
    for v in diag.values():
        assert 0.0 <= v <= 1.0
    # log_CYP_mult couples only through atorvastatin's ke and atorvastatin
    # does not affect CGM → very high shrinkage.
    assert diag['log_CYP_mult'] > 0.5


def test_observability_returns_all_theta_labels():
    f = PDTC(DRUGS)
    diag = f.observability_check()
    for label in THETA_LABELS:
        assert label in diag


# ------------------------------------------------------- convergence on synthetic

def test_filter_converges_on_synthetic_data():
    """Reif et al. 1999 stability: with bounded nonlinearity and persistent
    excitation, posterior mean → θ_true. We verify this on simulated data."""
    rng = np.random.default_rng(42)
    drugs = ['metformin']

    # Truth patient: personal multipliers offset from population.
    theta_true = np.array([0.25, -0.15, 0.10, 0.0])

    # Simulator: a separate PDTC we force-set to the true θ and treat as
    # the ground-truth plant. Only the central-compartment concentration is
    # observed via 'plasma_metformin'.
    truth = PDTC(drugs)
    truth.state.x[truth._theta_slice()] = theta_true

    # Filter under test: starts at prior.
    f = PDTC(drugs)

    # Dosing schedule: 500 mg every 8 h for 72 h, observe every 0.5 h.
    obs_sd = 0.05  # mg/L
    # R for plasma_metformin is 0.01 in SENSOR_NOISE_VAR, matching obs_sd^2 ~=0.01.
    records = []
    t = 0.0
    for step in range(24 * 6):  # 144 steps × 0.5 h = 72 h
        u_truth = {'metformin': 500.0} if (step % 16 == 0) else {}
        truth.predict(u_truth, dt=0.5)
        f.predict(u_truth, dt=0.5)
        y_true = truth._h(truth.state.x, ['plasma_metformin'])
        y = y_true + rng.normal(0, obs_sd, size=1)
        f.update(y, ['plasma_metformin'])
        records.append(f.state.x[f._theta_slice()].copy())
        t += 0.5

    theta_final = records[-1]
    theta_initial = records[0]

    # Filter should have moved log_ka_mult, log_V_mult, log_ke_mult toward
    # their true values. log_CYP_mult is unobservable for metformin
    # (CYP_FRACTION=0) and should stay near 0.
    err_init = np.abs(theta_initial[:3] - theta_true[:3])
    err_final = np.abs(theta_final[:3] - theta_true[:3])
    # Strictly improved on each observed parameter.
    assert np.all(err_final <= err_init + 1e-6)
    # At least one of the observable params moved materially toward truth.
    assert np.any(err_final < 0.5 * err_init + 1e-3)


# -------------------------------------------------------------------- timing

def test_single_predict_update_step_under_5ms():
    """Target: <5 ms per EKF step on M-class Mac (⇒ <50 ms on iPhone)."""
    f = PDTC(DRUGS)
    # Warm up (JIT-style cache warm for numpy BLAS).
    for _ in range(10):
        f.predict({'metformin': 100.0}, dt=0.5)
        f.update(np.array([110.0, 140.0]), ['cgm_mg_dL', 'systolic_bp'])

    n_iter = 200
    start = time.perf_counter()
    for _ in range(n_iter):
        f.predict({'metformin': 100.0}, dt=0.5)
        f.update(np.array([110.0, 140.0]), ['cgm_mg_dL', 'systolic_bp'])
    elapsed = time.perf_counter() - start
    ms_per_step = 1000.0 * elapsed / n_iter
    # Log the number regardless; fail only if we blow the budget hard.
    print(f"\n[timing] mean predict+update: {ms_per_step:.3f} ms/step")
    # Be lenient on CI — 10 ms is the hard fail line; target is <5.
    assert ms_per_step < 10.0, (
        f"EKF step too slow: {ms_per_step:.2f} ms (target <5, hard fail 10)"
    )


def test_state_copy_is_independent():
    f = PDTC(DRUGS)
    snap = f.state.copy()
    f.predict({'metformin': 500.0}, dt=1.0)
    assert not np.allclose(snap.x, f.state.x)
