"""Tool schemas for Tavril's Cactus/Gemma 4 function calling.

Defines the 4 tools passed as tools_json to cactus_complete().
Matches AARYA_BUILD_SPEC.md exactly.

Usage:
    from tools.schemas import TOOLS, TOOLS_JSON
    response = json.loads(cactus_complete(model, messages, None, TOOLS_JSON, None))
"""
import json

TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "model_interaction",
            "description": (
                "Model pharmacokinetic interaction between a new substance and the "
                "user's current medications. Returns time-based risk assessment with "
                "concentration curves."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "substance": {
                        "type": "string",
                        "description": "name of drug/supplement/food",
                    },
                    "substance_type": {
                        "type": "string",
                        "enum": ["medication", "supplement", "food"],
                    },
                    "dose": {
                        "type": "string",
                        "description": "dosage if mentioned, e.g. '400mg'",
                    },
                },
                "required": ["substance", "substance_type"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_safe_alternatives",
            "description": (
                "Get safe alternative medications given the user's current profile "
                "and a flagged substance."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "flagged_substance": {
                        "type": "string",
                    },
                    "purpose": {
                        "type": "string",
                        "description": "what the user needs it for, e.g. 'headache'",
                    },
                },
                "required": ["flagged_substance", "purpose"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_profile",
            "description": "Add or remove a substance from the user's health profile.",
            "parameters": {
                "type": "object",
                "properties": {
                    "substance": {
                        "type": "string",
                    },
                    "action": {
                        "type": "string",
                        "enum": ["add", "remove"],
                    },
                    "dose": {
                        "type": "string",
                    },
                    "time_taken": {
                        "type": "string",
                        "description": "when it was taken, e.g. '8am today'",
                    },
                },
                "required": ["substance", "action"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_current_levels",
            "description": (
                "Get estimated current concentration levels for all active medications "
                "in the user's profile."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
]

# Pre-serialized for direct use with cactus_complete()
TOOLS_JSON: str = json.dumps(TOOLS)

__all__ = ["TOOLS", "TOOLS_JSON"]
