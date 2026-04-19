"""CYP enzyme competition model."""
from typing import Dict, List, Tuple

from src.pk_engine.drug_data import DRUG_PK_DATA


def cyp_competition_factor(
    active_drugs_with_levels: List[Tuple[str, float]]
) -> Dict[str, float]:
    """
    Calculate concentration multipliers due to CYP enzyme competition.

    When multiple drugs compete for the same CYP enzyme, metabolism slows,
    leading to higher effective concentrations.

    Args:
        active_drugs_with_levels: List of (drug_name, concentration_level) tuples

    Returns:
        Dict mapping drug_name to concentration_multiplier (>= 1.0)
    """
    if not active_drugs_with_levels:
        return {}

    # Group drugs by CYP enzyme
    cyp_users: Dict[str, List[Tuple[str, float]]] = {}
    for drug, level in active_drugs_with_levels:
        drug_data = DRUG_PK_DATA.get(drug, {})
        for cyp in drug_data.get("cyp_enzymes", []):
            if cyp not in cyp_users:
                cyp_users[cyp] = []
            cyp_users[cyp].append((drug, level))

    # Start with base multiplier of 1.0 for all drugs
    multipliers = {drug: 1.0 for drug, _ in active_drugs_with_levels}

    # For each CYP enzyme with multiple drugs, increase multipliers
    for cyp, drugs in cyp_users.items():
        if len(drugs) > 1:
            for drug, level in drugs:
                competitors = len(drugs) - 1
                # Each competitor increases effective concentration ~20-40%
                # scaled by concentration level
                multipliers[drug] *= (1.0 + 0.3 * competitors * level)

    return multipliers
