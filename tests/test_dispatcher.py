"""Tests for src/tools/dispatcher.py — verify function call routing logic.

Tests the dispatcher which routes Gemma's function calls to PK engine handlers.
"""
import sys
from pathlib import Path

# Ensure tavril/src is used, not cactus/python/src
_project_root = Path(__file__).resolve().parent.parent
_tavril_src = _project_root / "src"

# Evict wrong 'src' module if cached
if "src" in sys.modules:
    cached_file = getattr(sys.modules["src"], "__file__", "") or ""
    if str(_tavril_src) not in cached_file:
        del sys.modules["src"]
        for k in list(sys.modules):
            if k.startswith("src."):
                del sys.modules[k]

# Insert at front
if str(_project_root) in sys.path:
    sys.path.remove(str(_project_root))
sys.path.insert(0, str(_project_root))


class TestDispatcherImport:
    """Dispatcher module must import cleanly."""

    def test_module_imports(self):
        from src.tools.dispatcher import dispatch, dispatch_all
        assert dispatch is not None
        assert dispatch_all is not None

    def test_dispatch_is_callable(self):
        from src.tools.dispatcher import dispatch
        assert callable(dispatch)


class TestModelInteraction:
    """model_interaction handler tests."""

    def test_known_substance_returns_timeline(self):
        from src.tools.dispatcher import dispatch
        result = dispatch({
            "name": "model_interaction",
            "arguments": {"substance": "ibuprofen", "substance_type": "medication"}
        })
        assert result["success"] is True
        assert "timeline" in result
        assert len(result["timeline"]) == 13  # 0-12 hours

    def test_unknown_substance_returns_error(self):
        from src.tools.dispatcher import dispatch
        result = dispatch({
            "name": "model_interaction",
            "arguments": {"substance": "unobtainium", "substance_type": "medication"}
        })
        assert result["success"] is False
        assert "error" in result

    def test_returns_risk_level(self):
        from src.tools.dispatcher import dispatch
        result = dispatch({
            "name": "model_interaction",
            "arguments": {"substance": "ibuprofen", "substance_type": "medication"}
        })
        assert result["risk_level"] in ("low", "moderate", "high")


class TestUpdateProfile:
    """update_profile handler tests."""

    def test_add_substance(self):
        from src.tools.dispatcher import dispatch, _user_profile
        _user_profile.clear()

        result = dispatch({
            "name": "update_profile",
            "arguments": {"substance": "lisinopril", "action": "add", "dose": "10mg"}
        })
        assert result["success"] is True
        assert result["action"] == "added"
        assert result["substance"] == "lisinopril"

    def test_remove_substance(self):
        from src.tools.dispatcher import dispatch, _user_profile
        _user_profile.clear()

        # Add first
        dispatch({
            "name": "update_profile",
            "arguments": {"substance": "aspirin", "action": "add"}
        })

        # Then remove
        result = dispatch({
            "name": "update_profile",
            "arguments": {"substance": "aspirin", "action": "remove"}
        })
        assert result["success"] is True
        assert result["action"] == "removed"
        assert result["entries_removed"] == 1

    def test_add_unknown_substance_fails(self):
        from src.tools.dispatcher import dispatch
        result = dispatch({
            "name": "update_profile",
            "arguments": {"substance": "unobtainium", "action": "add"}
        })
        assert result["success"] is False


class TestGetCurrentLevels:
    """get_current_levels handler tests."""

    def test_empty_profile_returns_empty(self):
        from src.tools.dispatcher import dispatch, _user_profile
        _user_profile.clear()

        result = dispatch({
            "name": "get_current_levels",
            "arguments": {}
        })
        assert result["count"] == 0
        assert result["active_medications"] == []

    def test_returns_concentration_for_added_drugs(self):
        from src.tools.dispatcher import dispatch, _user_profile
        _user_profile.clear()

        # Add a drug
        dispatch({
            "name": "update_profile",
            "arguments": {"substance": "ibuprofen", "action": "add"}
        })

        result = dispatch({
            "name": "get_current_levels",
            "arguments": {}
        })
        assert result["count"] == 1
        assert result["active_medications"][0]["name"] == "ibuprofen"
        assert "concentration" in result["active_medications"][0]


class TestGetSafeAlternatives:
    """get_safe_alternatives handler tests."""

    def test_returns_alternatives_for_headache(self):
        from src.tools.dispatcher import dispatch, _user_profile
        _user_profile.clear()

        result = dispatch({
            "name": "get_safe_alternatives",
            "arguments": {"flagged_substance": "ibuprofen", "purpose": "headache"}
        })
        assert "safe_alternatives" in result
        assert result["recommendation"] is not None


class TestDispatchAll:
    """dispatch_all processes multiple function calls."""

    def test_empty_list_returns_empty(self):
        from src.tools.dispatcher import dispatch_all
        results = dispatch_all([])
        assert results == []

    def test_processes_multiple_calls(self):
        from src.tools.dispatcher import dispatch_all, _user_profile
        _user_profile.clear()

        function_calls = [
            {"name": "model_interaction", "arguments": {"substance": "ibuprofen", "substance_type": "medication"}},
            {"name": "get_current_levels", "arguments": {}},
        ]
        results = dispatch_all(function_calls)
        assert len(results) == 2
        assert all("result" in r for r in results)

    def test_captures_errors(self):
        from src.tools.dispatcher import dispatch_all
        function_calls = [
            {"name": "unknown_tool", "arguments": {}},
        ]
        results = dispatch_all(function_calls)
        assert len(results) == 1
        assert "error" in results[0]


class TestDispatchInputValidation:
    """dispatch() validates function_call structure."""

    def test_missing_name_raises_key_error(self):
        import pytest
        from src.tools.dispatcher import dispatch
        with pytest.raises((KeyError, ValueError)):
            dispatch({"arguments": {}})

    def test_missing_arguments_raises_key_error(self):
        import pytest
        from src.tools.dispatcher import dispatch
        with pytest.raises((KeyError, ValueError)):
            dispatch({"name": "get_current_levels"})

    def test_unknown_tool_raises_value_error(self):
        import pytest
        from src.tools.dispatcher import dispatch
        with pytest.raises(ValueError, match="Unknown tool"):
            dispatch({"name": "nonexistent_tool", "arguments": {}})

    def test_none_function_call_raises(self):
        import pytest
        from src.tools.dispatcher import dispatch
        with pytest.raises((TypeError, ValueError, KeyError)):
            dispatch(None)
