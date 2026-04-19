"""Tool dispatcher for Tavril.

Routes function_call entries from a cactus_complete() response to their
handler implementations using the PK engine.

Usage:
    from tools.dispatcher import dispatch, dispatch_all

    # Single call
    result = dispatch({"name": "model_interaction", "arguments": {...}})

    # All calls from a cactus_complete response
    results = dispatch_all(response["function_calls"])
    # results = [{"name": ..., "result": ...} | {"name": ..., "error": ...}]
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from src.pk_engine.concentration import drug_concentration
from src.pk_engine.cyp_competition import cyp_competition_factor
from src.pk_engine.drug_data import DRUG_PK_DATA
from src.pk_engine.risk import assess_risk_at_time

# In-memory user profile (would be SQLite in production)
_user_profile: list[dict[str, Any]] = []


def _parse_dose(dose_str: str | None) -> float:
    """Parse dose string like '400mg' to float."""
    if not dose_str:
        return 0.0
    dose_str = dose_str.lower().replace("mg", "").strip()
    try:
        return float(dose_str)
    except ValueError:
        return 0.0


def _parse_time(time_str: str | None) -> datetime:
    """Parse time string like '8am today' to datetime."""
    if not time_str:
        return datetime.now()
    time_str = time_str.lower()
    now = datetime.now()
    if "8am" in time_str or "8 am" in time_str:
        return now.replace(hour=8, minute=0, second=0, microsecond=0)
    if "2pm" in time_str or "2 pm" in time_str:
        return now.replace(hour=14, minute=0, second=0, microsecond=0)
    return now


def _handle_model_interaction(arguments: dict[str, Any]) -> dict[str, Any]:
    """Model PK interaction between new substance and current medications."""
    substance = arguments.get("substance", "").lower()
    dose_str = arguments.get("dose")

    if substance not in DRUG_PK_DATA:
        return {
            "success": False,
            "error": f"Unknown substance: {substance}",
            "known_substances": list(DRUG_PK_DATA.keys())
        }

    dose = _parse_dose(dose_str) or DRUG_PK_DATA[substance]["typical_dose_mg"]
    timeline = assess_risk_at_time(_user_profile, substance, dose, datetime.now())

    max_risk = max(t["risk"] for t in timeline)
    peak_hour = next(t["hour"] for t in timeline if t["risk"] == max_risk)

    return {
        "success": True,
        "substance": substance,
        "dose_mg": dose,
        "max_risk": round(max_risk, 3),
        "peak_risk_hour": peak_hour,
        "risk_level": "high" if max_risk > 0.6 else "moderate" if max_risk > 0.3 else "low",
        "timeline": [
            {"hour": t["hour"], "risk": round(t["risk"], 3)}
            for t in timeline
        ]
    }


def _handle_get_safe_alternatives(arguments: dict[str, Any]) -> dict[str, Any]:
    """Suggest safe alternatives for a flagged substance."""
    flagged = arguments.get("flagged_substance", "").lower()
    purpose = arguments.get("purpose", "").lower()

    alternatives = {
        "headache": ["acetaminophen"],
        "pain": ["acetaminophen"],
        "inflammation": ["acetaminophen"],  # safer but less effective
    }

    safe_options = []
    for alt in alternatives.get(purpose, ["acetaminophen"]):
        if alt in DRUG_PK_DATA:
            timeline = assess_risk_at_time(_user_profile, alt, DRUG_PK_DATA[alt]["typical_dose_mg"], datetime.now())
            max_risk = max(t["risk"] for t in timeline)
            if max_risk < 0.3:
                safe_options.append({
                    "name": alt,
                    "dose_mg": DRUG_PK_DATA[alt]["typical_dose_mg"],
                    "risk": round(max_risk, 3)
                })

    return {
        "flagged_substance": flagged,
        "purpose": purpose,
        "safe_alternatives": safe_options,
        "recommendation": safe_options[0]["name"] if safe_options else None
    }


def _handle_update_profile(arguments: dict[str, Any]) -> dict[str, Any]:
    """Add or remove substance from user profile."""
    global _user_profile

    substance = arguments.get("substance", "").lower()
    action = arguments.get("action", "add")
    dose_str = arguments.get("dose")
    time_str = arguments.get("time_taken")

    if action == "add":
        if substance not in DRUG_PK_DATA:
            return {"success": False, "error": f"Unknown substance: {substance}"}

        dose = _parse_dose(dose_str) or DRUG_PK_DATA[substance]["typical_dose_mg"]
        taken_at = _parse_time(time_str)

        _user_profile.append({
            "name": substance,
            "dose_mg": dose,
            "taken_at": taken_at
        })
        return {
            "success": True,
            "action": "added",
            "substance": substance,
            "dose_mg": dose,
            "taken_at": taken_at.isoformat(),
            "profile_count": len(_user_profile)
        }

    elif action == "remove":
        initial_len = len(_user_profile)
        _user_profile = [p for p in _user_profile if p["name"] != substance]
        removed = initial_len - len(_user_profile)
        return {
            "success": True,
            "action": "removed",
            "substance": substance,
            "entries_removed": removed,
            "profile_count": len(_user_profile)
        }

    return {"success": False, "error": f"Unknown action: {action}"}


def _handle_get_current_levels(arguments: dict[str, Any]) -> dict[str, Any]:
    """Get current concentration levels for all active medications."""
    now = datetime.now()
    levels = []

    for entry in _user_profile:
        drug_name = entry["name"]
        if drug_name not in DRUG_PK_DATA:
            continue

        drug_data = DRUG_PK_DATA[drug_name]
        hours_since = (now - entry["taken_at"]).total_seconds() / 3600

        level = drug_concentration(
            entry["dose_mg"],
            drug_data["half_life_hours"],
            drug_data["tmax_hours"],
            hours_since
        )

        levels.append({
            "name": drug_name,
            "dose_mg": entry["dose_mg"],
            "taken_at": entry["taken_at"].isoformat(),
            "hours_since_dose": round(hours_since, 1),
            "concentration": round(level, 3),
            "status": "peak" if abs(hours_since - drug_data["tmax_hours"]) < 1 else
                     "rising" if hours_since < drug_data["tmax_hours"] else "declining"
        })

    # Calculate CYP competition
    active_levels = [(l["name"], l["concentration"]) for l in levels]
    multipliers = cyp_competition_factor(active_levels)

    for level in levels:
        level["cyp_multiplier"] = round(multipliers.get(level["name"], 1.0), 2)
        level["effective_concentration"] = round(
            level["concentration"] * level["cyp_multiplier"], 3
        )

    return {
        "timestamp": now.isoformat(),
        "active_medications": levels,
        "count": len(levels)
    }


# Map tool names to handler functions.
_HANDLERS: dict[str, Any] = {
    "model_interaction": _handle_model_interaction,
    "get_safe_alternatives": _handle_get_safe_alternatives,
    "update_profile": _handle_update_profile,
    "get_current_levels": _handle_get_current_levels,
}


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def dispatch(function_call: dict[str, Any]) -> Any:
    """Route a single function_call dict to the appropriate handler.

    Args:
        function_call: Dict with keys "name" (str) and "arguments" (dict).
                       This is the shape returned in cactus_complete's
                       response["function_calls"] list.

    Returns:
        Whatever the handler returns.

    Raises:
        ValueError: If the tool name is not recognised.
        KeyError:   If "name" or "arguments" are missing from function_call.
        NotImplementedError: If the handler stub has not been implemented yet.
        TypeError:  If function_call is not a dict.
    """
    if not isinstance(function_call, dict):
        raise TypeError(f"function_call must be a dict, got {type(function_call).__name__}")

    name: str = function_call["name"]
    arguments: dict[str, Any] = function_call["arguments"]

    if name not in _HANDLERS:
        raise ValueError(f"Unknown tool: '{name}'. Valid tools: {list(_HANDLERS)}")

    return _HANDLERS[name](arguments)


def dispatch_all(function_calls: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Process every function_call in a cactus_complete response list.

    Catches errors from each individual dispatch so one failing tool does not
    abort the rest.  Errors from NotImplementedError stubs are recorded as
    {"name": ..., "error": "NotImplementedError: ..."} rather than propagated.

    Args:
        function_calls: The list from response["function_calls"]. May be empty.

    Returns:
        List of result dicts, one per input call:
          - {"name": <str>, "result": <any>}   on success
          - {"name": <str>, "error": <str>}    on any exception
    """
    results: list[dict[str, Any]] = []

    for call in function_calls:
        name = call.get("name", "<unknown>") if isinstance(call, dict) else "<unknown>"
        try:
            result = dispatch(call)
            results.append({"name": name, "result": result})
        except Exception as exc:
            results.append({"name": name, "error": f"{type(exc).__name__}: {exc}"})

    return results


__all__ = ["dispatch", "dispatch_all"]
