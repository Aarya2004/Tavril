"""Mechanistic PK engine for Tavril.

The core PK model follows the requested two-compartment oral system:
``dA/dt = -ka*A``
``dC1/dt = (ka*A*F/V1) - (ke+k12)*C1 + k21*C2``
``dC2/dt = k12*C1 - k21*C2``

Competitive DDI coupling uses an unbound hepatic inlet concentration heuristic
based on the current systemic concentration plus current gut absorption flux,
which is a practical state-local approximation of the Ito 1998 / FDA 2020
inlet model. Mechanism-based inhibition (for grapefruit/clarithromycin style
perpetrators) tracks a dynamic enzyme activity state with recovery.

The file also includes a compact Hovorka-style 10-state insulin/glucose model
for future insulin-track work, anchored to Hovorka 2004 and Dalla Man 2007.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import math
from typing import Any

import numpy as np
from scipy.integrate import solve_ivp

from drug_database import DRUG_DATABASE
from food_database import FOOD_DATABASE
from pk_constants import COMPOUND_DATABASE, DEFAULT_HORIZON_H, DEFAULT_STEP_H, Q_HEPATIC_L_H, VALIDATION_CASES, guest_acceptance_limit


def _mg_l_to_uM(concentration_mg_l: float, molecular_weight_g_mol: float) -> float:
    return max(concentration_mg_l, 0.0) * 1000.0 / molecular_weight_g_mol


@dataclass(frozen=True)
class DoseEvent:
    compound: str
    amount_mg: float
    time_h: float = 0.0
    repeat_interval_h: float | None = None
    repeat_count: int = 1

    def expand(self) -> list["DoseEvent"]:
        if not self.repeat_interval_h or self.repeat_count <= 1:
            return [self]
        return [
            DoseEvent(
                compound=self.compound,
                amount_mg=self.amount_mg,
                time_h=self.time_h + index * self.repeat_interval_h,
            )
            for index in range(self.repeat_count)
        ]


@dataclass
class PatientContext:
    """PGx-ready hooks for scaling enzyme-mediated clearance."""

    activity_scores: dict[str, float] = field(default_factory=dict)
    drug_clearance_scalars: dict[str, float] = field(default_factory=dict)


@dataclass
class SimulationResult:
    time_h: np.ndarray
    concentrations: dict[str, np.ndarray]
    peripheral_concentrations: dict[str, np.ndarray]
    depot_amounts: dict[str, np.ndarray]
    enzyme_activity: dict[str, np.ndarray]
    notes: list[str] = field(default_factory=list)

    def auc_between(self, compound: str, start_h: float, end_h: float) -> float:
        mask = (self.time_h >= start_h) & (self.time_h <= end_h)
        if mask.sum() < 2:
            return 0.0
        trapezoid = getattr(np, "trapezoid", None) or getattr(np, "trapz", None)
        return float(trapezoid(self.concentrations[compound][mask], self.time_h[mask]))

    def cmax_between(self, compound: str, start_h: float, end_h: float) -> float:
        mask = (self.time_h >= start_h) & (self.time_h <= end_h)
        if mask.sum() == 0:
            return 0.0
        return float(np.max(self.concentrations[compound][mask]))


@dataclass
class BenchmarkResult:
    name: str
    predicted_aucr: float
    target_aucr: float
    fold_error: float
    acceptance_limit: float
    passed: bool


@dataclass
class InsulinGlucoseState:
    """Hovorka-style 10-state insulin PK / glucose appearance system."""

    S1: float = 0.0
    S2: float = 0.0
    I: float = 12.0
    x1: float = 0.0
    x2: float = 0.0
    x3: float = 0.0
    Qsto1: float = 0.0
    Qsto2: float = 0.0
    Qgut: float = 0.0
    G: float = 5.2


class PKEngine:
    def __init__(
        self,
        *,
        compound_database: dict[str, dict[str, Any]] | None = None,
        q_hepatic_l_h: float = Q_HEPATIC_L_H,
    ) -> None:
        self.drug_database = DRUG_DATABASE
        self.food_database = FOOD_DATABASE
        self.compounds = compound_database or COMPOUND_DATABASE
        self.q_hepatic_l_h = q_hepatic_l_h

    def simulate(
        self,
        events: list[DoseEvent],
        *,
        start_h: float | None = None,
        end_h: float | None = None,
        step_h: float = DEFAULT_STEP_H,
        patient: PatientContext | None = None,
    ) -> SimulationResult:
        expanded = sorted(
            (event for base in events for event in base.expand()),
            key=lambda event: (event.time_h, event.compound),
        )
        if not expanded:
            raise ValueError("At least one dose event is required.")

        patient = patient or PatientContext()
        compound_names = list(dict.fromkeys(event.compound for event in expanded))
        for compound in compound_names:
            if compound not in self.compounds:
                raise KeyError(f"Unknown compound '{compound}'.")

        dynamic_enzymes = sorted(
            {
                enzyme
                for compound in compound_names
                for enzyme in self.compounds[compound].get("kinact_KI_if_MBI", {})
            }
        )

        start = min(0.0, expanded[0].time_h) if start_h is None else start_h
        last_event_time = expanded[-1].time_h
        finish = max(last_event_time + DEFAULT_HORIZON_H, DEFAULT_HORIZON_H) if end_h is None else end_h

        state_index: dict[str, slice] = {
            compound: slice(index * 3, index * 3 + 3) for index, compound in enumerate(compound_names)
        }
        enzyme_index = {
            enzyme: len(compound_names) * 3 + idx for idx, enzyme in enumerate(dynamic_enzymes)
        }
        y0 = np.zeros(len(compound_names) * 3 + len(dynamic_enzymes), dtype=float)
        for enzyme, idx in enzyme_index.items():
            y0[idx] = 1.0

        grouped_events: dict[float, list[DoseEvent]] = {}
        for event in expanded:
            grouped_events.setdefault(event.time_h, []).append(event)
        event_times = sorted(t for t in grouped_events if start <= t <= finish)

        times: list[float] = []
        states: list[np.ndarray] = []

        current_t = start
        y = y0.copy()

        def apply_events(at_time: float, state: np.ndarray) -> None:
            for event in grouped_events.get(at_time, []):
                idx = state_index[event.compound]
                state[idx.start] += event.amount_mg

        if current_t in grouped_events:
            apply_events(current_t, y)

        boundaries = [t for t in event_times if t > current_t] + [finish]
        for boundary in boundaries:
            if boundary > current_t:
                segment_eval = np.arange(current_t, boundary, step_h)
                if segment_eval.size == 0 or not math.isclose(segment_eval[-1], boundary):
                    segment_eval = np.append(segment_eval, boundary)
                elif segment_eval[-1] != boundary:
                    segment_eval[-1] = boundary

                sol = solve_ivp(
                    lambda t, state: self._rhs(
                        t=t,
                        y=state,
                        compound_names=compound_names,
                        state_index=state_index,
                        enzyme_index=enzyme_index,
                        patient=patient,
                    ),
                    (current_t, boundary),
                    y,
                    method="RK45",
                    t_eval=segment_eval,
                    max_step=max(step_h, 0.25),
                    atol=1e-8,
                    rtol=1e-6,
                )
                if not sol.success:
                    raise RuntimeError(sol.message)

                start_idx = 0 if not times else 1
                times.extend(sol.t[start_idx:].tolist())
                states.extend(sol.y[:, start_idx:].T.tolist())
                y = sol.y[:, -1]

            current_t = boundary
            if current_t in grouped_events:
                apply_events(current_t, y)

        state_matrix = np.asarray(states, dtype=float)
        time_h = np.asarray(times, dtype=float)
        concentrations: dict[str, np.ndarray] = {}
        peripheral: dict[str, np.ndarray] = {}
        depot: dict[str, np.ndarray] = {}
        for compound, slc in state_index.items():
            concentrations[compound] = state_matrix[:, slc.start + 1]
            peripheral[compound] = state_matrix[:, slc.start + 2]
            depot[compound] = state_matrix[:, slc.start]

        enzyme_activity = {
            enzyme: state_matrix[:, idx] for enzyme, idx in enzyme_index.items()
        }
        notes = self._collect_pd_notes(expanded)
        return SimulationResult(
            time_h=time_h,
            concentrations=concentrations,
            peripheral_concentrations=peripheral,
            depot_amounts=depot,
            enzyme_activity=enzyme_activity,
            notes=notes,
        )

    def exposure_ratio(
        self,
        *,
        substrate: str,
        substrate_dose_mg: float,
        perpetrators: list[DoseEvent] | None = None,
        substrate_time_h: float = 0.0,
        patient: PatientContext | None = None,
        window_h: float = 24.0,
    ) -> float:
        baseline = self.simulate(
            [DoseEvent(substrate, substrate_dose_mg, time_h=substrate_time_h)],
            end_h=substrate_time_h + window_h,
            patient=patient,
        )
        combo_events = [DoseEvent(substrate, substrate_dose_mg, time_h=substrate_time_h)] + list(perpetrators or [])
        combo = self.simulate(
            combo_events,
            end_h=substrate_time_h + window_h,
            patient=patient,
        )
        auc_baseline = baseline.auc_between(substrate, substrate_time_h, substrate_time_h + window_h)
        auc_combo = combo.auc_between(substrate, substrate_time_h, substrate_time_h + window_h)
        if auc_baseline <= 0:
            raise ZeroDivisionError(f"Baseline AUC for {substrate} was zero.")
        return auc_combo / auc_baseline

    def validate_benchmarks(self) -> list[BenchmarkResult]:
        results: list[BenchmarkResult] = []
        for case in VALIDATION_CASES:
            perpetrators = [DoseEvent(**payload) for payload in case["perpetrators"]]
            predicted = self.exposure_ratio(
                substrate=case["substrate"],
                substrate_dose_mg=float(case["substrate_dose_mg"]),
                perpetrators=perpetrators,
                substrate_time_h=float(case["substrate_time_h"]),
                window_h=24.0,
            )
            target = float(case["target_aucr"])
            fold_error = max(predicted / target, target / predicted)
            acceptance_limit = guest_acceptance_limit(target)
            results.append(
                BenchmarkResult(
                    name=str(case["name"]),
                    predicted_aucr=predicted,
                    target_aucr=target,
                    fold_error=fold_error,
                    acceptance_limit=acceptance_limit,
                    passed=fold_error <= acceptance_limit,
                )
            )
        return results

    def simulate_insulin_glucose(
        self,
        *,
        duration_h: float = 8.0,
        step_h: float = 0.05,
        insulin_bolus_u: float = 0.0,
        meal_carbs_g: float = 0.0,
        state: InsulinGlucoseState | None = None,
    ) -> tuple[np.ndarray, np.ndarray]:
        base = state or InsulinGlucoseState()
        y0 = np.array(
            [base.S1, base.S2, base.I, base.x1, base.x2, base.x3, base.Qsto1, base.Qsto2, base.Qgut, base.G],
            dtype=float,
        )

        def rhs(_: float, y: np.ndarray) -> np.ndarray:
            S1, S2, I, x1, x2, x3, Qsto1, Qsto2, Qgut, G = y
            ka1 = 0.6
            ka2 = 0.25
            ke_i = 0.14
            Vi = 12.0
            p2 = 0.04
            p3 = 1e-3
            Ib = 12.0
            kgri = 1.2
            kempt = 0.18
            kabs = 0.12
            egp0 = 1.2
            f01 = 1.0
            vg = 10.0

            insulin_input = insulin_bolus_u if math.isclose(_, 0.0) else 0.0
            meal_input = meal_carbs_g * 1000.0 if math.isclose(_, 0.0) else 0.0

            dS1 = -ka1 * S1 + insulin_input
            dS2 = ka1 * S1 - ka2 * S2
            dI = ka2 * S2 / Vi - ke_i * I
            dX1 = -p2 * x1 + p3 * max(I - Ib, 0.0)
            dX2 = -p2 * x2 + p3 * max(I - Ib, 0.0)
            dX3 = -p2 * x3 + p3 * max(I - Ib, 0.0)
            dQsto1 = -kgri * Qsto1 + meal_input
            dQsto2 = kgri * Qsto1 - kempt * Qsto2
            dQgut = kempt * Qsto2 - kabs * Qgut
            gut_appearance = kabs * Qgut / vg / 1000.0
            glucose_util = (f01 + x1 + x2) * max(G, 0.0) / vg
            dG = egp0 * (1.0 - x3) + gut_appearance - glucose_util
            return np.array([dS1, dS2, dI, dX1, dX2, dX3, dQsto1, dQsto2, dQgut, dG], dtype=float)

        t_eval = np.arange(0.0, duration_h + step_h, step_h)
        sol = solve_ivp(rhs, (0.0, duration_h), y0, t_eval=t_eval, atol=1e-8, rtol=1e-6)
        if not sol.success:
            raise RuntimeError(sol.message)
        return sol.t, sol.y

    def _rhs(
        self,
        *,
        t: float,
        y: np.ndarray,
        compound_names: list[str],
        state_index: dict[str, slice],
        enzyme_index: dict[str, int],
        patient: PatientContext,
    ) -> np.ndarray:
        dydt = np.zeros_like(y)
        inlet_uM: dict[str, float] = {}
        inhibitor_terms: dict[str, dict[str, float]] = {}
        induction_terms: dict[str, float] = {}

        for compound in compound_names:
            params = self.compounds[compound]
            slc = state_index[compound]
            A = max(y[slc.start], 0.0)
            C1 = max(y[slc.start + 1], 0.0)
            ka = params["ka"]
            oral_f = params["oral_F"]
            flux_mg_l = ka * oral_f * A / self.q_hepatic_l_h
            inlet = params["fu"] * _mg_l_to_uM(
                (C1 + flux_mg_l) * params.get("inlet_multiplier", 1.0),
                params["molecular_weight"],
            )
            inlet_uM[compound] = inlet

            for enzyme, ki in params.get("Ki_values_if_inhibitor", {}).items():
                inhibitor_terms.setdefault(enzyme, {})[compound] = inlet / max(ki, 1e-6)

            for enzyme, spec in params.get("induction", {}).items():
                emax = spec["emax"]
                ec50 = spec["ec50_uM"]
                onset_h = spec["onset_h"]
                induction_terms[enzyme] = induction_terms.get(enzyme, 1.0) + (
                    emax
                    * (inlet / (ec50 + inlet + 1e-9))
                    * (1.0 - math.exp(-max(t, 0.0) / max(onset_h, 1e-6)))
                )

        for compound in compound_names:
            params = self.compounds[compound]
            slc = state_index[compound]
            A = max(y[slc.start], 0.0)
            C1 = max(y[slc.start + 1], 0.0)
            C2 = max(y[slc.start + 2], 0.0)
            V1 = params["V1"]
            V2 = params["V2"]
            ka = params["ka"]
            ke_base = params["ke"]
            oral_f = params["oral_F"]
            k12 = params["Q"] / V1
            k21 = params["Q"] / V2

            fm_map = params.get("fm_per_enzyme", {})
            residual_fraction = max(0.0, 1.0 - sum(fm_map.values()))
            clearance_scaling = residual_fraction
            for enzyme, fm in fm_map.items():
                enzyme_activity = y[enzyme_index[enzyme]] if enzyme in enzyme_index else 1.0
                competitive = 1.0 + sum(
                    term for name, term in inhibitor_terms.get(enzyme, {}).items() if name != compound
                )
                induction = induction_terms.get(enzyme, 1.0)
                activity_score = patient.activity_scores.get(enzyme)
                pgx_factor = activity_score / 2.0 if activity_score is not None else 1.0
                clearance_scaling += fm * enzyme_activity * induction * pgx_factor / competitive

            clearance_scaling *= patient.drug_clearance_scalars.get(compound, 1.0)
            ke_effective = ke_base * max(clearance_scaling, 0.02)

            dydt[slc.start] = -ka * A
            dydt[slc.start + 1] = (ka * A * oral_f / V1) - (ke_effective + k12) * C1 + k21 * C2
            dydt[slc.start + 2] = k12 * C1 - k21 * C2

        for enzyme, idx in enzyme_index.items():
            kdeg = 0.03
            inactivation = 0.0
            for compound in compound_names:
                spec = self.compounds[compound].get("kinact_KI_if_MBI", {}).get(enzyme)
                if not spec:
                    continue
                kdeg = spec.get("kdeg_h", kdeg)
                kinact = spec["kinact_h"]
                KI = spec["KI_uM"]
                inactivation += kinact * inlet_uM[compound] / (KI + inlet_uM[compound] + 1e-9)
            dydt[idx] = kdeg * (1.0 - y[idx]) - inactivation * y[idx]

        return dydt

    def _collect_pd_notes(self, events: list[DoseEvent]) -> list[str]:
        present = {event.compound for event in events}
        notes: list[str] = []
        if "warfarin" in present and "kale" in present:
            notes.append("Kale supplies vitamin K and can reduce warfarin anticoagulant effect.")
        if "metformin" in present and "alcohol" in present:
            notes.append("Alcohol can amplify metformin-associated lactic acidosis risk.")
        if "tramadol" in present and "alcohol" in present:
            notes.append("Alcohol can synergize with tramadol for CNS and respiratory depression.")
        return notes

