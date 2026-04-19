"""Tests for src/tools/schemas.py — verify the 4 tool definitions match
the AARYA_BUILD_SPEC.md specification exactly.

TDD: written before implementation. Confirm failure first, then pass after
implementing schemas.py.
"""
import sys
import importlib
from pathlib import Path


def _import_schemas():
    src_dir = Path(__file__).resolve().parent.parent / "src"
    if str(src_dir) not in sys.path:
        sys.path.insert(0, str(src_dir))
    if "tools.schemas" in sys.modules:
        return sys.modules["tools.schemas"]
    return importlib.import_module("tools.schemas")


class TestToolSchemasStructure:
    """TOOLS list must exist and contain exactly 4 tools."""

    def test_tools_exported(self):
        schemas = _import_schemas()
        assert hasattr(schemas, "TOOLS"), "schemas.py must export TOOLS"

    def test_tools_is_a_list(self):
        schemas = _import_schemas()
        assert isinstance(schemas.TOOLS, list), "TOOLS must be a list"

    def test_tools_has_four_entries(self):
        schemas = _import_schemas()
        assert len(schemas.TOOLS) == 4, f"TOOLS must contain exactly 4 tools, got {len(schemas.TOOLS)}"

    def test_all_tools_have_type_function(self):
        schemas = _import_schemas()
        for tool in schemas.TOOLS:
            assert tool.get("type") == "function", f"Tool {tool} must have type='function'"

    def test_all_tools_have_function_key(self):
        schemas = _import_schemas()
        for tool in schemas.TOOLS:
            assert "function" in tool, f"Tool {tool} must have 'function' key"

    def test_all_tools_have_name(self):
        schemas = _import_schemas()
        for tool in schemas.TOOLS:
            assert "name" in tool["function"], f"Tool function must have 'name'"

    def test_all_tools_have_description(self):
        schemas = _import_schemas()
        for tool in schemas.TOOLS:
            assert "description" in tool["function"], \
                f"Tool {tool['function']['name']} must have 'description'"
            assert len(tool["function"]["description"]) > 0, \
                f"Tool {tool['function']['name']} description must not be empty"

    def test_all_tools_have_parameters(self):
        schemas = _import_schemas()
        for tool in schemas.TOOLS:
            assert "parameters" in tool["function"], \
                f"Tool {tool['function']['name']} must have 'parameters'"


class TestModelInteractionTool:
    """model_interaction tool must match spec exactly."""

    def _get_tool(self):
        schemas = _import_schemas()
        tools_by_name = {t["function"]["name"]: t for t in schemas.TOOLS}
        assert "model_interaction" in tools_by_name, "TOOLS must include 'model_interaction'"
        return tools_by_name["model_interaction"]

    def test_name(self):
        assert self._get_tool()["function"]["name"] == "model_interaction"

    def test_has_substance_property(self):
        params = self._get_tool()["function"]["parameters"]
        assert "substance" in params["properties"], "model_interaction needs 'substance' property"
        assert params["properties"]["substance"]["type"] == "string"

    def test_has_substance_type_property_with_enum(self):
        params = self._get_tool()["function"]["parameters"]
        assert "substance_type" in params["properties"]
        assert "enum" in params["properties"]["substance_type"]
        valid_types = {"medication", "supplement", "food"}
        assert set(params["properties"]["substance_type"]["enum"]) == valid_types

    def test_has_dose_property(self):
        params = self._get_tool()["function"]["parameters"]
        assert "dose" in params["properties"], "model_interaction needs 'dose' property"

    def test_required_fields(self):
        params = self._get_tool()["function"]["parameters"]
        assert "required" in params
        required = set(params["required"])
        assert "substance" in required
        assert "substance_type" in required
        # dose is optional
        assert "dose" not in required


class TestGetSafeAlternativesTool:
    """get_safe_alternatives tool must match spec exactly."""

    def _get_tool(self):
        schemas = _import_schemas()
        tools_by_name = {t["function"]["name"]: t for t in schemas.TOOLS}
        assert "get_safe_alternatives" in tools_by_name, "TOOLS must include 'get_safe_alternatives'"
        return tools_by_name["get_safe_alternatives"]

    def test_name(self):
        assert self._get_tool()["function"]["name"] == "get_safe_alternatives"

    def test_has_flagged_substance(self):
        params = self._get_tool()["function"]["parameters"]
        assert "flagged_substance" in params["properties"]
        assert params["properties"]["flagged_substance"]["type"] == "string"

    def test_has_purpose(self):
        params = self._get_tool()["function"]["parameters"]
        assert "purpose" in params["properties"]
        assert params["properties"]["purpose"]["type"] == "string"

    def test_required_fields(self):
        params = self._get_tool()["function"]["parameters"]
        required = set(params["required"])
        assert "flagged_substance" in required
        assert "purpose" in required


class TestUpdateProfileTool:
    """update_profile tool must match spec exactly."""

    def _get_tool(self):
        schemas = _import_schemas()
        tools_by_name = {t["function"]["name"]: t for t in schemas.TOOLS}
        assert "update_profile" in tools_by_name, "TOOLS must include 'update_profile'"
        return tools_by_name["update_profile"]

    def test_name(self):
        assert self._get_tool()["function"]["name"] == "update_profile"

    def test_has_substance(self):
        params = self._get_tool()["function"]["parameters"]
        assert "substance" in params["properties"]

    def test_has_action_with_enum(self):
        params = self._get_tool()["function"]["parameters"]
        assert "action" in params["properties"]
        assert "enum" in params["properties"]["action"]
        assert set(params["properties"]["action"]["enum"]) == {"add", "remove"}

    def test_has_dose(self):
        params = self._get_tool()["function"]["parameters"]
        assert "dose" in params["properties"]

    def test_has_time_taken(self):
        params = self._get_tool()["function"]["parameters"]
        assert "time_taken" in params["properties"]

    def test_required_fields(self):
        params = self._get_tool()["function"]["parameters"]
        required = set(params["required"])
        assert "substance" in required
        assert "action" in required
        # dose and time_taken are optional
        assert "dose" not in required
        assert "time_taken" not in required


class TestGetCurrentLevelsTool:
    """get_current_levels tool must match spec exactly."""

    def _get_tool(self):
        schemas = _import_schemas()
        tools_by_name = {t["function"]["name"]: t for t in schemas.TOOLS}
        assert "get_current_levels" in tools_by_name, "TOOLS must include 'get_current_levels'"
        return tools_by_name["get_current_levels"]

    def test_name(self):
        assert self._get_tool()["function"]["name"] == "get_current_levels"

    def test_parameters_have_empty_properties(self):
        params = self._get_tool()["function"]["parameters"]
        assert params["properties"] == {}, "get_current_levels takes no parameters"

    def test_required_is_empty_list(self):
        params = self._get_tool()["function"]["parameters"]
        assert params["required"] == [], "get_current_levels has no required params"


class TestToolsJsonSerializable:
    """TOOLS must be JSON-serializable for passing to cactus_complete."""

    def test_tools_json_serializable(self):
        import json
        schemas = _import_schemas()
        # Should not raise
        serialized = json.dumps(schemas.TOOLS)
        # Should round-trip cleanly
        parsed = json.loads(serialized)
        assert len(parsed) == 4

    def test_tools_as_json_string_exported(self):
        """schemas.py should also export TOOLS_JSON as a pre-serialized string."""
        schemas = _import_schemas()
        assert hasattr(schemas, "TOOLS_JSON"), "schemas.py must export TOOLS_JSON (pre-serialized string)"
        import json
        parsed = json.loads(schemas.TOOLS_JSON)
        assert len(parsed) == 4
