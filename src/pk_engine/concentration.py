"""1-compartment pharmacokinetic concentration model."""
import math


def drug_concentration(
    dose_mg: float,
    half_life_hours: float,
    tmax_hours: float,
    hours_since_dose: float
) -> float:
    """
    Calculate relative drug concentration using 1-compartment PK model.

    Args:
        dose_mg: Dose in mg (kept for API compatibility, normalized out)
        half_life_hours: Drug elimination half-life
        tmax_hours: Time to peak concentration
        hours_since_dose: Hours elapsed since dose

    Returns concentration as a value between 0 and 1, where 1 is peak.
    """
    if hours_since_dose <= 0:
        return 0.0

    if half_life_hours <= 0 or tmax_hours <= 0:
        return 0.0

    elimination_rate = math.log(2) / half_life_hours
    absorption_rate = math.log(2) / (tmax_hours * 0.5)

    # Bateman equation for 1-compartment model
    if abs(absorption_rate - elimination_rate) < 1e-10:
        # Edge case: rates are equal
        conc = hours_since_dose * elimination_rate * math.exp(-elimination_rate * hours_since_dose)
    else:
        conc = (absorption_rate / (absorption_rate - elimination_rate)) * \
               (math.exp(-elimination_rate * hours_since_dose) -
                math.exp(-absorption_rate * hours_since_dose))

    return max(0.0, min(1.0, conc))
