"""
RAD — Risk Attribution Decomposition for Tavril.

RAD's filter math is Shapley — not novel. RAD's contribution is causally-grounded
attribution + intervention ranking on a mechanistic PK-PD + disease-progression
simulator. Because the simulator IS the structural causal model (Pearl 2009),
our Shapley values are interventional (do-calculus), not associational — closing
the "SHAP is not causal" gap Janzing et al. 2020 flagged. First such combination
delivered on-device, patient-facing.

References
----------
- Shapley (1953). A Value for n-Person Games.
- Strumbelj & Kononenko (2014) KAIS. Feature attribution via Shapley values.
- Lundberg & Lee (2017) NeurIPS. A Unified Approach to Interpreting Model
  Predictions (SHAP).
- Castro, Gomez, Tejada (2009) Computers & OR. Polynomial Monte Carlo estimator
  of the Shapley value.
- Covert & Lee (2021) AISTATS. Confidence-interval analysis of permutation
  sampling for Shapley.
- Janzing, Minorics, Blobaum (2020) AISTATS. Feature relevance quantification
  in explainable AI (interventional vs observational).
- Pearl (2009). Causality. do-calculus.
- Drummond et al. Methods for Economic Evaluation (net-benefit framework).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Iterable

import numpy as np


# ---------------------------------------------------------------------------
# Monte Carlo Shapley — antithetic permutations + Welford + early stop
# ---------------------------------------------------------------------------


def _welford_update(count: int, mean: float, m2: float, new_value: float):
    """Welford online mean/variance. Returns (count, mean, m2)."""
    count += 1
    delta = new_value - mean
    mean += delta / count
    delta2 = new_value - mean
    m2 += delta * delta2
    return count, mean, m2


def _welford_ci_halfwidth(count: int, m2: float, z: float = 1.96) -> float:
    """95% CI half-width for the mean estimator given Welford state."""
    if count < 2:
        return float("inf")
    var = m2 / (count - 1)
    return float(z * np.sqrt(max(var, 0.0) / count))


def _evaluate_permutation(
    risk_fn: Callable[[np.ndarray], float],
    x: np.ndarray,
    reference: np.ndarray,
    perm: np.ndarray,
) -> np.ndarray:
    """
    Interventional marginal-contribution sweep along a permutation.

    Starts at the reference vector; in order of `perm`, swaps each feature's
    reference value for its patient value and records the risk delta.
    This is interventional because features NOT in S are *set* to the
    reference value (do-operator), not marginalized over P(X).

    Returns a length-n contributions vector aligned with the feature index
    (not the permutation index).
    """
    n = x.shape[0]
    contribs = np.zeros(n, dtype=np.float64)
    current = reference.copy()
    prev_risk = float(risk_fn(current))
    for idx in perm:
        current[idx] = x[idx]
        new_risk = float(risk_fn(current))
        contribs[idx] = new_risk - prev_risk
        prev_risk = new_risk
    return contribs


def rad_shapley(
    risk_fn: Callable[[np.ndarray], float],
    x: np.ndarray,
    reference: np.ndarray,
    M: int = 200,
    min_M: int = 50,
    tol: float = 0.0025,
    use_antithetic: bool = True,
    rng: np.random.Generator | None = None,
    check_every: int = 25,
) -> tuple[np.ndarray, np.ndarray]:
    """
    Monte Carlo Shapley on a mechanistic simulator.

    Parameters
    ----------
    risk_fn : callable
        R(x) -> float. Typically Framingham ASCVD 10-year risk in [0, 1],
        driven by the ODE-based PK-PD simulator.
    x : np.ndarray, shape (n,)
        Patient feature vector.
    reference : np.ndarray, shape (n,)
        Baseline vector — cohort mean ("population") or pre-event self history.
    M : int
        Target number of permutations (antithetic pairs count as 2 each).
    min_M : int
        Minimum permutations before early-stop check kicks in.
    tol : float
        Early-stop threshold on the max per-feature 95% CI half-width.
    use_antithetic : bool
        If True, for each permutation also evaluate its reverse — halves variance
        on monotone-ish simulators.
    rng : np.random.Generator
        Seeded generator (None = fresh default_rng).
    check_every : int
        Check the stop criterion every k permutations after `min_M`.

    Returns
    -------
    phi : np.ndarray, shape (n,)
        Shapley values, efficiency-reprojected so sum(phi) == R(x) - R(reference).
    ci_halfwidth : np.ndarray, shape (n,)
        Per-feature 95% CI half-width BEFORE reprojection. Use as uncertainty bars.

    Semantics
    ---------
    INTERVENTIONAL. Features outside coalition S are do-set to the reference value,
    not marginalized over a conditional distribution. Valid here because the
    mechanistic simulator is itself the structural causal model.
    """
    if rng is None:
        rng = np.random.default_rng()
    x = np.asarray(x, dtype=np.float64).ravel()
    reference = np.asarray(reference, dtype=np.float64).ravel()
    if x.shape != reference.shape:
        raise ValueError(f"x shape {x.shape} != reference shape {reference.shape}")

    n = x.shape[0]
    if n == 0:
        return np.zeros(0), np.zeros(0)

    # Welford state per feature
    counts = np.zeros(n, dtype=np.int64)
    means = np.zeros(n, dtype=np.float64)
    m2s = np.zeros(n, dtype=np.float64)

    def accumulate(contribs: np.ndarray):
        for i in range(n):
            c, m, v = _welford_update(
                int(counts[i]), float(means[i]), float(m2s[i]), float(contribs[i])
            )
            counts[i] = c
            means[i] = m
            m2s[i] = v

    permutations_done = 0
    # Each antithetic pair draws one permutation but evaluates two.
    while permutations_done < M:
        perm = rng.permutation(n)
        contribs = _evaluate_permutation(risk_fn, x, reference, perm)
        accumulate(contribs)
        permutations_done += 1

        if use_antithetic:
            contribs_anti = _evaluate_permutation(risk_fn, x, reference, perm[::-1])
            accumulate(contribs_anti)
            permutations_done += 1

        # Early stopping — check CI half-width
        if permutations_done >= min_M and permutations_done % check_every == 0:
            halfwidths = np.array(
                [_welford_ci_halfwidth(int(counts[i]), float(m2s[i])) for i in range(n)]
            )
            if np.all(np.isfinite(halfwidths)) and halfwidths.max() < tol:
                break

    phi_raw = means.copy()
    ci_halfwidth = np.array(
        [_welford_ci_halfwidth(int(counts[i]), float(m2s[i])) for i in range(n)]
    )

    # Efficiency reprojection: enforce sum(phi) == R(x) - R(reference) exactly.
    # Allocate the residual proportionally to |phi_raw| (falls back to uniform
    # if all are zero). This preserves sign and rank structure.
    total_gap = float(risk_fn(x)) - float(risk_fn(reference))
    raw_sum = float(phi_raw.sum())
    residual = total_gap - raw_sum
    abs_sum = float(np.abs(phi_raw).sum())
    if abs_sum > 1e-12:
        weights = np.abs(phi_raw) / abs_sum
    else:
        weights = np.ones(n) / n
    phi = phi_raw + residual * weights

    return phi, ci_halfwidth


# ---------------------------------------------------------------------------
# Do-calculus intervention ranking
# ---------------------------------------------------------------------------


DEFAULT_QALY_PER_RISK_PT = 0.05  # ~5 QALYs per ASCVD event avoided * 1 pp risk unit


def rad_intervention_rank(
    risk_fn: Callable[[np.ndarray], float],
    x: np.ndarray,
    interventions: dict,
    costs: dict | None = None,
    lam_wtp: float = 50_000.0,
    qaly_per_risk_pt: dict | None = None,
) -> list[tuple]:
    """
    Do-calculus intervention ranking on a mechanistic simulator.

    Because the simulator is a structural causal model (SCM), setting
    x_i := xi_star and re-solving IS the do(X_i = xi_star) operator.

    Parameters
    ----------
    risk_fn : callable
        R(x) -> float.
    x : np.ndarray
        Current patient feature vector.
    interventions : dict[int | tuple[int, ...], float | tuple[float, ...]]
        Mapping feature_idx (or tuple of feature_idx for bundles) -> target value(s).
        e.g. {2: 100.0} or {(0, 3): (25.0, 130.0)}.
    costs : dict, optional
        Same keys as `interventions`, values = $ per year. Missing = 0.
    lam_wtp : float
        Willingness-to-pay threshold, $/QALY. Default $50k (WHO / ICER low bound).
    qaly_per_risk_pt : dict, optional
        Feature-specific QALY gain per unit risk reduction (e.g. 1.0 decimal risk).
        Defaults to DEFAULT_QALY_PER_RISK_PT * 100 (so .01 risk drop -> 0.05 QALY)
        scaled: delta_qaly = delta_risk * 100 * DEFAULT_QALY_PER_RISK_PT.
        Missing keys fall back to the default.

    Returns
    -------
    ranked : list of tuples
        [(key, delta_risk, delta_qaly, net_benefit), ...] sorted desc by net_benefit.
        `key` is the original intervention key (int or tuple).
    """
    x = np.asarray(x, dtype=np.float64).ravel()
    costs = costs or {}
    qaly_per_risk_pt = qaly_per_risk_pt or {}
    baseline_risk = float(risk_fn(x))

    results = []
    for key, target in interventions.items():
        x_new = x.copy()
        if isinstance(key, tuple):
            targets = target if isinstance(target, tuple) else (target,) * len(key)
            if len(targets) != len(key):
                raise ValueError(f"target count mismatch for bundle {key}")
            for idx, val in zip(key, targets):
                x_new[idx] = float(val)
        else:
            x_new[int(key)] = float(target)

        new_risk = float(risk_fn(x_new))
        delta_risk = baseline_risk - new_risk  # positive = risk down = good

        # QALY conversion: delta_risk is a probability delta in [0, 1].
        # Per-feature override, else ~5 QALYs per ASCVD event avoided.
        if isinstance(key, tuple):
            # Average the per-feature factors in the bundle.
            factors = [
                qaly_per_risk_pt.get(k, DEFAULT_QALY_PER_RISK_PT * 100.0)
                for k in key
            ]
            qaly_factor = float(np.mean(factors))
        else:
            qaly_factor = qaly_per_risk_pt.get(
                int(key), DEFAULT_QALY_PER_RISK_PT * 100.0
            )
        delta_qaly = delta_risk * qaly_factor

        cost = float(costs.get(key, 0.0))
        net_benefit = delta_qaly - (cost / lam_wtp if lam_wtp > 0 else 0.0)
        results.append((key, delta_risk, delta_qaly, net_benefit))

    results.sort(key=lambda r: r[3], reverse=True)
    return results


# ---------------------------------------------------------------------------
# Human-readable narrative
# ---------------------------------------------------------------------------


def rad_explain(
    phi: np.ndarray,
    feature_names: Iterable[str],
    total_risk: float,
    baseline_risk: float,
    ci_halfwidth: np.ndarray | None = None,
    top_k: int = 5,
) -> str:
    """
    Produce a waterfall-style natural-language narrative of the attribution.

    Suitable for voice output (Cactus) or text dashboards. Keeps numbers in
    percentage points, explains sign, and lists the top-k drivers with CIs.
    """
    names = list(feature_names)
    phi = np.asarray(phi, dtype=np.float64)
    if ci_halfwidth is None:
        ci_halfwidth = np.zeros_like(phi)
    ci_halfwidth = np.asarray(ci_halfwidth, dtype=np.float64)

    if len(names) != len(phi):
        raise ValueError(
            f"feature_names len {len(names)} != phi len {len(phi)}"
        )

    total_gap = total_risk - baseline_risk
    order = np.argsort(-np.abs(phi))

    lines = []
    lines.append(
        f"Your 10-year risk is {total_risk * 100:.1f}% "
        f"versus a reference of {baseline_risk * 100:.1f}% "
        f"(a gap of {total_gap * 100:+.1f} points)."
    )
    lines.append("Top drivers:")
    for rank, i in enumerate(order[:top_k], start=1):
        direction = "raises" if phi[i] > 0 else "lowers"
        pct = phi[i] * 100
        ci = ci_halfwidth[i] * 100
        ci_str = f" \u00B1 {ci:.2f}" if ci > 0 else ""
        lines.append(
            f"  {rank}. {names[i]} {direction} risk by "
            f"{abs(pct):.2f} pp{ci_str}."
        )
    # Efficiency sanity line
    resid = (phi.sum() - total_gap) * 100
    lines.append(f"(Attribution sum matches total within {abs(resid):.3f} pp.)")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Optional: linear control-variate surrogate (v2 enhancement)
# ---------------------------------------------------------------------------


@dataclass
class LinearSurrogate:
    """
    Fit a quick linear surrogate R_lin(x) = a + b . x via random-perturbation
    bootstrap. Linear models have closed-form Shapley:
        phi_lin_i = b_i * (x_i - reference_i)
    The residual game R - R_lin typically has much smaller variance, so Monte
    Carlo on residuals converges faster. (Currently exposed for callers that
    want it; rad_shapley stays pure MC by default for simplicity.)
    """

    intercept: float
    slope: np.ndarray

    @classmethod
    def fit(
        cls,
        risk_fn: Callable[[np.ndarray], float],
        reference: np.ndarray,
        scale: np.ndarray,
        n_samples: int = 100,
        rng: np.random.Generator | None = None,
    ) -> "LinearSurrogate":
        if rng is None:
            rng = np.random.default_rng()
        reference = np.asarray(reference, dtype=np.float64).ravel()
        scale = np.asarray(scale, dtype=np.float64).ravel()
        n = reference.shape[0]
        X = rng.normal(loc=0.0, scale=1.0, size=(n_samples, n)) * scale + reference
        y = np.array([float(risk_fn(row)) for row in X])
        # OLS via numpy — add bias column
        A = np.hstack([np.ones((n_samples, 1)), X])
        coef, *_ = np.linalg.lstsq(A, y, rcond=None)
        return cls(intercept=float(coef[0]), slope=coef[1:])

    def predict(self, x: np.ndarray) -> float:
        return float(self.intercept + np.dot(self.slope, x))

    def shapley_closed_form(
        self, x: np.ndarray, reference: np.ndarray
    ) -> np.ndarray:
        return self.slope * (x - reference)
