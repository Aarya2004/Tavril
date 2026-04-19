"""
PDTC — Patient Digital Twin Calibration
=======================================

On-device, multi-drug, multi-sensor Bayesian digital-twin estimator for
personal pharmacokinetics (PK). Implements a joint state-parameter Extended
Kalman Filter (EKF) with log-normal population priors and observation-count
adaptive shrinkage toward the population mean.

State vector (10-dim)
---------------------
For ``n_drugs = 3`` drugs (metformin, lisinopril, atorvastatin):

    x = [g_1, c_1, g_2, c_2, g_3, c_3,              # per-drug PK compartments
         log_ka_mult, log_V_mult, log_ke_mult,      # personal PK multipliers
         log_CYP_mult]                              # personal metabolic mult

Each drug uses a 1-compartment oral model with first-order absorption:

    dg/dt = -ka * g + u(t)          (gut, mg)
    dc/dt = (ka * g) / V - ke * c   (central, mg/L; observed as plasma conc.)

Effective per-patient parameters are

    ka_eff = ka_pop * exp(log_ka_mult)
    V_eff  = V_pop  * exp(log_V_mult)
    ke_eff = ke_pop * exp(log_ke_mult)            # modulated by log_CYP_mult
      -> for CYP-metabolized drugs:
         ke_eff = ke_pop * exp(log_ke_mult + cyp_fraction * log_CYP_mult)

Personal multipliers live in log-space so that the prior (population)
distribution is N(0, omega^2) -- i.e., log-normal on the linear scale,
consistent with the standard NLME parameterisation (Sheiner, Rosenberg &
Melmon 1972).

EKF equations
-------------
Predict:
    x̂_{k|k-1} = f(x̂_{k-1|k-1}, u_{k-1})
    P_{k|k-1} = F_k · P_{k-1|k-1} · F_k^T + Q_k

Update (Joseph form, numerically stable):
    S_k = H_k · P_{k|k-1} · H_k^T + R_k
    K_k = P_{k|k-1} · H_k^T · S_k^{-1}
    x̂_{k|k} = x̂_{k|k-1} + K_k · (y_k - h(x̂_{k|k-1}))
    P_{k|k} = (I - K_k H_k) · P_{k|k-1} · (I - K_k H_k)^T + K_k · R_k · K_k^T

Jacobians ``F_k`` and ``H_k`` are computed by central finite differences
(eps = 1e-5). For a 10-dim state this is ~20 evaluations of ``f`` and
~8 of ``h`` per step — well under the <5 ms budget on M-class silicon.

Shrinkage (observation-count adaptive)
--------------------------------------
After each update, the personal parameter block is pulled toward the prior
mean (0 in log-space) by

    θ_new = (1 - λ_eff) · θ
    λ_eff = λ_base / (1 + n_obs / 10)

This is a discrete analog of a Bayesian random-effects shrinkage estimator.
Early on (n_obs small) the posterior is dominated by the population prior;
as observations accumulate, λ_eff → 0 and the personal estimate takes over.

Observability diagnostic
------------------------
We report per-θ shrinkage (Savic & Karlsson 2009):

    shrinkage_i = 1 - SD(θ_i_posterior) / SD(θ_i_prior)

Values > 0.5 indicate the data were uninformative for that θ — we hide
such personalised values from the UI and fall back to the population mean.

References
----------
* Ljung, L. (1979). *Asymptotic behavior of the extended Kalman filter as
  a parameter estimator for linear systems.* IEEE TAC 24(1): 36-50.
* Reif, K., Günther, S., Yaz, E., Unbehauen, R. (1999). *Stochastic
  stability of the discrete-time extended Kalman filter.* IEEE TAC
  44(4): 714-728.
* Sheiner, L.B., Rosenberg, B., Melmon, K.L. (1972). *Modelling of
  individual pharmacokinetics for computer-aided drug dosage.* Comput
  Biomed Res 5: 411-459.
* Savic, R.M., Karlsson, M.O. (2009). *Importance of shrinkage in
  empirical Bayes estimates for diagnostics.* AAPS J 11(3): 558-569.
* Hovorka, R. (2004). *Continuous glucose monitoring and closed-loop
  systems.* Physiol Meas 25(4): R1-R22.

Novelty statement
-----------------
The filter math is prior art. PDTC's contribution is the **system**:
the first on-device, multi-drug, multi-sensor Bayesian digital-twin
estimator operating within a smartphone compute budget on consumer-grade
sensors (CGM, optical HRV, cuff BP, self-reported symptom scores).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

import numpy as np


# ---------------------------------------------------------------------------
# Population priors (stub — to be replaced by `drug_database.py` in prod)
# ---------------------------------------------------------------------------
# ka, V, ke in (1/h), (L), (1/h). omega = [SD(log_ka), SD(log_V), SD(log_ke)].
PRIOR: dict[str, dict] = {
    'metformin':    {'ka': 1.2, 'V': 88.0,  'ke': 0.43, 'omega': [0.30, 0.26, 0.30]},
    'lisinopril':   {'ka': 0.5, 'V': 124.0, 'ke': 0.10, 'omega': [0.30, 0.25, 0.30]},
    'atorvastatin': {'ka': 1.0, 'V': 381.0, 'ke': 0.10, 'omega': [0.30, 0.35, 0.30]},
}

# CYP-metabolism fraction for log_CYP_mult coupling (0 = not CYP-metabolized,
# 1 = fully CYP-metabolized). Atorvastatin: CYP3A4; lisinopril: renal; metformin: renal.
CYP_FRACTION: dict[str, float] = {
    'metformin': 0.0,
    'lisinopril': 0.0,
    'atorvastatin': 1.0,
}

# Per-drug bioavailability (F). Not estimated in the MVP.
F_BIOAVAIL: dict[str, float] = {
    'metformin': 0.55,
    'lisinopril': 0.25,
    'atorvastatin': 0.14,
}

# Personal-θ indices inside x (last 4 entries of state vector).
THETA_LABELS = ('log_ka_mult', 'log_V_mult', 'log_ke_mult', 'log_CYP_mult')
N_THETA = len(THETA_LABELS)


@dataclass
class PDTCState:
    """Filter state snapshot.

    Attributes
    ----------
    x
        State vector, shape ``(2 * n_drugs + 4,)``.
    P
        State covariance, shape ``(n, n)``. Symmetric positive semi-definite.
    n_observations
        Number of ``update`` calls applied so far (controls shrinkage).
    """

    x: np.ndarray
    P: np.ndarray
    n_observations: int = 0

    def copy(self) -> 'PDTCState':
        return PDTCState(self.x.copy(), self.P.copy(), self.n_observations)


class PDTC:
    """Joint state-parameter EKF for multi-drug PK.

    Parameters
    ----------
    drug_names
        Ordered list of drug names. Each must be present in ``priors``.
    priors
        Population prior dict (see :data:`PRIOR` for the schema).
    q_pk
        Process-noise variance on each PK compartment state (per hour).
    q_theta
        Process-noise variance on each personal-θ (per hour; θ drifts slowly).
    eps
        Finite-difference step size for Jacobians.
    """

    def __init__(
        self,
        drug_names: list[str],
        priors: Optional[dict] = None,
        q_pk: float = 0.01,
        q_theta: float = 1e-5,
        eps: float = 1e-5,
    ) -> None:
        priors = priors if priors is not None else PRIOR
        for d in drug_names:
            if d not in priors:
                raise ValueError(f"No prior for drug {d!r}")
        self.drug_names = list(drug_names)
        self.priors = priors
        self.n_drugs = len(drug_names)
        self.n_state = 2 * self.n_drugs + N_THETA
        self.eps = float(eps)

        # Process noise Q — diag structure, scaled by dt in predict().
        q_diag = np.concatenate([
            np.full(2 * self.n_drugs, q_pk, dtype=float),
            np.full(N_THETA, q_theta, dtype=float),
        ])
        self._q_diag_rate = q_diag  # per-hour variance

        # Prior SDs for θ (log-space) from drug omegas — use the first drug's
        # omegas as the population default for the shared personal multipliers.
        # (All three drugs' omegas are similar; in production we'd use a
        # shrinkage-weighted pool or a dedicated population study.)
        primary = priors[drug_names[0]]['omega']
        self._theta_prior_sd = np.array(
            [primary[0], primary[1], primary[2], 0.30], dtype=float
        )

        # Initial state: PK compartments empty, θ at prior mean (0 in log-space).
        x0 = np.zeros(self.n_state)
        P0 = np.zeros((self.n_state, self.n_state))
        # Small init variance on PK states, prior variance on θ.
        for i in range(2 * self.n_drugs):
            P0[i, i] = 1e-2
        for j, sd in enumerate(self._theta_prior_sd):
            P0[2 * self.n_drugs + j, 2 * self.n_drugs + j] = sd * sd

        self.state = PDTCState(x=x0, P=P0, n_observations=0)

    # ------------------------------------------------------------------ utils

    def _theta_slice(self) -> slice:
        return slice(2 * self.n_drugs, self.n_state)

    def _effective_pk_params(self, x: np.ndarray, drug: str) -> tuple[float, float, float]:
        """Return (ka_eff, V_eff, ke_eff) for ``drug`` given current θ."""
        p = self.priors[drug]
        theta = x[self._theta_slice()]
        log_ka_m, log_V_m, log_ke_m, log_cyp_m = theta
        cyp_frac = CYP_FRACTION.get(drug, 0.0)
        ka = p['ka'] * np.exp(log_ka_m)
        V = p['V'] * np.exp(log_V_m)
        ke = p['ke'] * np.exp(log_ke_m + cyp_frac * log_cyp_m)
        return ka, V, ke

    # --------------------------------------------------------------- dynamics

    def _f(self, x: np.ndarray, u: dict[str, float], dt: float) -> np.ndarray:
        """Discrete-time state transition using analytic 1-compartment solution.

        Uses exact solution of the linear 2-state ODE per drug over ``dt``,
        holding θ constant. Dosing impulse ``u[drug]`` (in mg) is added to the
        gut compartment at the *start* of the interval.

        Analytic flow (Bateman equations):

            g(t) = g0 * exp(-ka*t)
            c(t) = c0 * exp(-ke*t)
                 + (ka * g0 / (V * (ka - ke))) * (exp(-ke*t) - exp(-ka*t))

        Fallback when ``ka ≈ ke`` uses the limiting case with a t * exp term.
        """
        x_new = x.copy()
        for i, drug in enumerate(self.drug_names):
            g_idx, c_idx = 2 * i, 2 * i + 1
            dose = float(u.get(drug, 0.0)) * F_BIOAVAIL.get(drug, 1.0)
            g0 = x_new[g_idx] + dose
            c0 = x_new[c_idx]
            ka, V, ke = self._effective_pk_params(x_new, drug)
            # Numerical guards.
            ka = max(ka, 1e-6)
            ke = max(ke, 1e-6)
            V = max(V, 1e-3)

            exp_ka = np.exp(-ka * dt)
            exp_ke = np.exp(-ke * dt)
            g_next = g0 * exp_ka
            if abs(ka - ke) < 1e-8:
                # Limiting case.
                c_next = c0 * exp_ke + (ka * g0 / V) * dt * exp_ke
            else:
                c_next = (
                    c0 * exp_ke
                    + (ka * g0 / (V * (ka - ke))) * (exp_ke - exp_ka)
                )
            x_new[g_idx] = g_next
            x_new[c_idx] = c_next
        # θ evolves as identity (random walk captured by Q).
        return x_new

    def _jac_f(self, x: np.ndarray, u: dict[str, float], dt: float) -> np.ndarray:
        """Central finite-difference Jacobian of f wrt x."""
        n = self.n_state
        F = np.zeros((n, n))
        eps = self.eps
        f0 = self._f(x, u, dt)
        for j in range(n):
            dx = np.zeros(n)
            dx[j] = eps
            f_plus = self._f(x + dx, u, dt)
            f_minus = self._f(x - dx, u, dt)
            F[:, j] = (f_plus - f_minus) / (2.0 * eps)
        # Silence unused local.
        del f0
        return F

    # ------------------------------------------------------------- predict

    def predict(self, u: dict[str, float], dt: float) -> PDTCState:
        """Forward-propagate the filter by ``dt`` hours with dosing ``u``.

        ``u[drug]`` is the mg delivered at the start of the interval.
        """
        if dt <= 0.0:
            raise ValueError("dt must be positive")
        x_new = self._f(self.state.x, u, dt)
        F = self._jac_f(self.state.x, u, dt)
        Q = np.diag(self._q_diag_rate * dt)
        P_new = F @ self.state.P @ F.T + Q
        # Enforce symmetry (finite-diff asymmetry is tiny but accumulates).
        P_new = 0.5 * (P_new + P_new.T)
        self.state = PDTCState(x_new, P_new, self.state.n_observations)
        return self.state

    # -------------------------------------------------------------- observe

    # Supported sensor types and their default observation variance (R diag).
    SENSOR_NOISE_VAR: dict[str, float] = {
        'cgm_mg_dL': 4.0,          # CGM ±2 mg/dL
        'hrv_ms': 25.0,            # ±5 ms
        'systolic_bp': 9.0,        # cuff ±3 mmHg
        'symptom_score': 1.0,      # 0-10 self-report, ±1
        # For diagnostics/tests we also allow direct plasma-concentration obs.
        'plasma_metformin': 0.01,
        'plasma_lisinopril': 0.01,
        'plasma_atorvastatin': 0.01,
    }

    def _h(self, x: np.ndarray, sensor_types: list[str]) -> np.ndarray:
        """Observation function h(x) for requested sensors."""
        out = []
        for s in sensor_types:
            out.append(self._h_one(x, s))
        return np.array(out, dtype=float)

    def _h_one(self, x: np.ndarray, sensor: str) -> float:
        # Concentrations are central-compartment values (mg/L).
        if sensor.startswith('plasma_'):
            drug = sensor.removeprefix('plasma_')
            if drug not in self.drug_names:
                return 0.0
            i = self.drug_names.index(drug)
            return float(x[2 * i + 1])

        if sensor == 'cgm_mg_dL':
            # Metformin lowers fasting glucose; simple linear surrogate.
            baseline = 110.0
            effect = 0.0
            if 'metformin' in self.drug_names:
                i = self.drug_names.index('metformin')
                effect = -18.0 * float(x[2 * i + 1])  # per mg/L
            return baseline + effect

        if sensor == 'systolic_bp':
            # Lisinopril lowers systolic BP.
            baseline = 140.0
            effect = 0.0
            if 'lisinopril' in self.drug_names:
                i = self.drug_names.index('lisinopril')
                effect = -25.0 * float(x[2 * i + 1])
            return baseline + effect

        if sensor == 'hrv_ms':
            # Surrogate: atorvastatin has small positive HRV effect.
            baseline = 45.0
            effect = 0.0
            if 'atorvastatin' in self.drug_names:
                i = self.drug_names.index('atorvastatin')
                effect = 2.0 * float(x[2 * i + 1])
            return baseline + effect

        if sensor == 'symptom_score':
            # Surrogate: symptom score ~ sum of plasma concentrations.
            s = 0.0
            for i in range(self.n_drugs):
                s += float(x[2 * i + 1])
            return s

        raise ValueError(f"Unknown sensor type: {sensor!r}")

    def _jac_h(self, x: np.ndarray, sensor_types: list[str]) -> np.ndarray:
        n = self.n_state
        m = len(sensor_types)
        H = np.zeros((m, n))
        eps = self.eps
        for j in range(n):
            dx = np.zeros(n)
            dx[j] = eps
            h_plus = self._h(x + dx, sensor_types)
            h_minus = self._h(x - dx, sensor_types)
            H[:, j] = (h_plus - h_minus) / (2.0 * eps)
        return H

    def _build_R(self, sensor_types: list[str]) -> np.ndarray:
        diag = [self.SENSOR_NOISE_VAR[s] for s in sensor_types]
        return np.diag(diag)

    # --------------------------------------------------------------- update

    def update(self, y: np.ndarray, sensor_types: list[str]) -> PDTCState:
        """EKF measurement update using Joseph-form covariance."""
        y = np.asarray(y, dtype=float).ravel()
        if y.shape[0] != len(sensor_types):
            raise ValueError("len(y) must equal len(sensor_types)")
        x = self.state.x
        P = self.state.P

        H = self._jac_h(x, sensor_types)
        R = self._build_R(sensor_types)

        # Innovation.
        y_hat = self._h(x, sensor_types)
        innov = y - y_hat

        # Kalman gain.
        S = H @ P @ H.T + R
        # Solve K = P H^T S^{-1} via linear solve for numerical stability.
        K = np.linalg.solve(S.T, (P @ H.T).T).T

        # State update.
        x_new = x + K @ innov

        # Joseph form covariance update.
        I = np.eye(self.n_state)
        A = I - K @ H
        P_new = A @ P @ A.T + K @ R @ K.T
        # Enforce symmetry.
        P_new = 0.5 * (P_new + P_new.T)

        self.state = PDTCState(
            x=x_new, P=P_new, n_observations=self.state.n_observations + 1
        )
        return self.state

    # -------------------------------------------------------------- shrink

    def shrink(self, lambda_base: float = 0.3) -> PDTCState:
        """Pull personal θ toward prior mean (0 in log-space).

            θ_new = (1 - λ_eff) · θ
            λ_eff = λ_base / (1 + n_obs / 10)

        Covariance on θ is correspondingly contracted and re-inflated toward
        the prior variance (so the filter does not collapse overconfidently).
        """
        lam_eff = lambda_base / (1.0 + self.state.n_observations / 10.0)
        sl = self._theta_slice()
        x = self.state.x.copy()
        P = self.state.P.copy()

        x[sl] = (1.0 - lam_eff) * x[sl]

        # Scale cross-covariance rows/cols and pull variance back toward prior.
        scale = (1.0 - lam_eff)
        P[sl, :] *= scale
        P[:, sl] *= scale
        # Re-inflate diagonal toward prior variance with weight lam_eff.
        for j, sd in enumerate(self._theta_prior_sd):
            idx = 2 * self.n_drugs + j
            P[idx, idx] = (1.0 - lam_eff) * P[idx, idx] + lam_eff * (sd * sd)

        P = 0.5 * (P + P.T)
        self.state = PDTCState(x, P, self.state.n_observations)
        return self.state

    # -------------------------------------------------- diagnostics / UI gate

    def observability_check(self) -> dict[str, float]:
        """Per-θ shrinkage diagnostic (Savic & Karlsson 2009).

        We report the *retained* fraction of prior uncertainty

            shrinkage_i = SD(θ_i_posterior) / SD(θ_i_prior)   ∈ [0, 1]

        A value near 1 means the posterior is as wide as the prior — the
        data were **uninformative** for that θ and the filter fell back on
        the population mean. By spec, callers should hide θ from the UI
        when ``shrinkage > 0.5``. A value near 0 means the data sharply
        identified θ and the personalised value is trustworthy.

        (Note: Savic & Karlsson 2009 define shrinkage across a population
        of empirical Bayes estimates. In a single-subject filter, the
        posterior SD plays the role of the between-subject SD of EBEs:
        if the filter has no traction, the posterior stays near the
        prior, which is the within-subject analog of all EBEs collapsing
        to 0.)
        """
        sl = self._theta_slice()
        post_var = np.diag(self.state.P[sl, sl])
        post_sd = np.sqrt(np.maximum(post_var, 0.0))
        prior_sd = self._theta_prior_sd
        ratio = post_sd / prior_sd
        ratio = np.clip(ratio, 0.0, 1.0)
        return {label: float(ratio[i]) for i, label in enumerate(THETA_LABELS)}


__all__ = ['PDTC', 'PDTCState', 'PRIOR', 'THETA_LABELS']
