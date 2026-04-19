"""Cactus + FunctionGemma + Whisper integration layer for Tavril.

Two on-device models:
  1. FunctionGemma-270M-IT  — intent parsing + tool calling
  2. openai/whisper-tiny     — on-device STT via cactus_transcribe

Zero external API calls — fully on-device.
"""
from __future__ import annotations

import json
import os
import struct
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

# ---------------------------------------------------------------------------
# Cactus SDK bootstrap
# ---------------------------------------------------------------------------

CACTUS_PYTHON = Path("/Users/aravkekane/Desktop/cactus/python")
WEIGHTS_DIR = Path(__file__).parent / "weights" / "functiongemma-270m-it"
# whisper-tiny lives in the cactus source weights dir (shared, read-only)
STT_WEIGHTS_DIR = Path("/Users/aravkekane/Desktop/cactus/weights/whisper-tiny")

_sdk_loaded = False
_cactus_available = False
_cactus_init = None
_cactus_complete = None
_cactus_destroy = None
_cactus_transcribe = None


def _load_cactus_sdk() -> bool:
    global _sdk_loaded, _cactus_available, _cactus_init, _cactus_complete
    global _cactus_destroy, _cactus_transcribe
    if _sdk_loaded:
        return _cactus_available
    _sdk_loaded = True
    if not CACTUS_PYTHON.exists():
        return False
    if str(CACTUS_PYTHON) not in sys.path:
        sys.path.insert(0, str(CACTUS_PYTHON))
    try:
        from src.cactus import (
            cactus_init,
            cactus_complete,
            cactus_destroy,
            cactus_transcribe,
        )
        _cactus_init = cactus_init
        _cactus_complete = cactus_complete
        _cactus_destroy = cactus_destroy
        _cactus_transcribe = cactus_transcribe
        _cactus_available = True
        return True
    except Exception as e:
        print(f"[cactus] SDK load failed: {e}")
        return False


# ---------------------------------------------------------------------------
# Tool definitions — Cactus/FunctionGemma JSON schema
# ---------------------------------------------------------------------------

TAVRIL_TOOLS = [
    {
        "name": "check_drug_interaction",
        "description": "Check for a known interaction between two drugs or supplements. Returns severity, mechanism, and safe alternatives.",
        "parameters": {
            "type": "object",
            "properties": {
                "drug1": {"type": "string", "description": "First drug or supplement name (generic preferred)"},
                "drug2": {"type": "string", "description": "Second drug or supplement name (generic preferred)"},
            },
            "required": ["drug1", "drug2"],
        },
    },
    {
        "name": "add_to_profile",
        "description": "Add a medication or supplement to the patient's active profile.",
        "parameters": {
            "type": "object",
            "properties": {
                "medication": {"type": "string", "description": "Name of the medication or supplement"},
                "category": {
                    "type": "string",
                    "enum": ["prescription", "otc", "supplement"],
                    "description": "Category of the medication",
                },
                "reason": {"type": "string", "description": "Reason for taking (optional)"},
            },
            "required": ["medication"],
        },
    },
    {
        "name": "remove_from_profile",
        "description": "Remove a medication or supplement from the patient's active profile.",
        "parameters": {
            "type": "object",
            "properties": {
                "medication": {"type": "string", "description": "Name of the medication to remove"},
            },
            "required": ["medication"],
        },
    },
    {
        "name": "query_profile",
        "description": "List all medications currently in the patient's profile and check all pairwise interactions.",
        "parameters": {
            "type": "object",
            "properties": {},
        },
    },
    {
        "name": "check_all_interactions",
        "description": "Run a full pairwise interaction check across the entire patient profile and detect cascade patterns.",
        "parameters": {
            "type": "object",
            "properties": {},
        },
    },
]

SYSTEM_PROMPT = """You are Tavril, a medication safety assistant running entirely on-device.
Your job is to help patients understand drug interactions and manage their medication profile.

When a user tells you about medications they take, use the available tools to:
1. Add medications to their profile (add_to_profile)
2. Check interactions between specific pairs (check_drug_interaction)
3. Run a full profile scan (check_all_interactions)
4. Answer questions about their profile (query_profile)

Always call the most appropriate tool. Prioritize patient safety — flag severe interactions immediately.
Be concise. Use plain language. Never make up drug information — rely only on the tool results."""


# ---------------------------------------------------------------------------
# CactusAgent
# ---------------------------------------------------------------------------

class CactusAgent:
    """On-device FunctionGemma agent wired to Tavril's rule engine."""

    def __init__(self):
        self._model = None
        self._ready = False
        self._load()

    def _load(self) -> None:
        if not _load_cactus_sdk():
            print("[cactus] SDK unavailable — falling back to rule engine only")
            return
        if not WEIGHTS_DIR.exists() or not any(WEIGHTS_DIR.iterdir()):
            print(f"[cactus] Weights not found at {WEIGHTS_DIR} — run: cactus download google/functiongemma-270m-it")
            return
        try:
            config_path = WEIGHTS_DIR / "config.txt"
            config_str = str(config_path) if config_path.exists() else None
            self._model = _cactus_init(str(WEIGHTS_DIR), config_str, False)
            self._ready = True
            print(f"[cactus] FunctionGemma-270M loaded from {WEIGHTS_DIR}")
        except Exception as e:
            print(f"[cactus] Model init failed: {e}")

    @property
    def available(self) -> bool:
        return self._ready and self._model is not None

    def run(self, user_text: str, conversation_history: list[dict] | None = None) -> dict:
        """Parse user intent via FunctionGemma and return tool call + NL response.

        Returns a dict with keys:
            function_calls: list of {name, arguments} dicts
            response: natural language response from the model
            on_device: True (always — Cactus never hits the cloud for Tavril)
            latency_ms: inference time in milliseconds
        """
        if not self.available:
            return {"function_calls": [], "response": "", "on_device": True, "latency_ms": 0}

        messages = [{"role": "system", "content": SYSTEM_PROMPT}]
        if conversation_history:
            messages.extend(conversation_history[-6:])  # last 3 turns
        messages.append({"role": "user", "content": user_text})

        t0 = time.perf_counter()
        try:
            raw = _cactus_complete(
                self._model,
                json.dumps(messages),
                json.dumps(TAVRIL_TOOLS),
                None,   # grammar
                None,   # stop sequences
            )
            latency_ms = int((time.perf_counter() - t0) * 1000)
            result = json.loads(raw) if isinstance(raw, str) else raw
        except Exception as e:
            print(f"[cactus] Inference error: {e}")
            return {"function_calls": [], "response": "", "on_device": True, "latency_ms": 0}

        return {
            "function_calls": result.get("function_calls", []),
            "response": result.get("response", ""),
            "on_device": True,
            "latency_ms": latency_ms,
            "cloud_handoff": result.get("cloud_handoff", False),
        }

    def destroy(self) -> None:
        if self._model and _cactus_destroy:
            try:
                _cactus_destroy(self._model)
            except Exception:
                pass
        self._model = None
        self._ready = False


# ---------------------------------------------------------------------------
# Cactus STT — on-device speech-to-text via whisper-tiny
# ---------------------------------------------------------------------------

WHISPER_PROMPT = "<|startoftranscript|><|en|><|transcribe|><|notimestamps|>"


class CactusSTT:
    """On-device Whisper-tiny STT. Accepts raw 16kHz mono PCM bytes or WAV file."""

    def __init__(self):
        self._model = None
        self._ready = False
        self._load()

    def _load(self) -> None:
        if not _load_cactus_sdk():
            print("[cactus-stt] SDK unavailable")
            return
        if not STT_WEIGHTS_DIR.exists() or not any(STT_WEIGHTS_DIR.iterdir()):
            print(f"[cactus-stt] Weights not found at {STT_WEIGHTS_DIR}")
            return
        try:
            self._model = _cactus_init(str(STT_WEIGHTS_DIR), None, False)
            self._ready = True
            print(f"[cactus-stt] whisper-tiny loaded from {STT_WEIGHTS_DIR}")
        except Exception as e:
            print(f"[cactus-stt] init failed: {e}")

    @property
    def available(self) -> bool:
        return self._ready and self._model is not None

    def transcribe_pcm(self, pcm_bytes: bytes, sample_rate: int = 16000) -> dict:
        """Transcribe raw 16-bit signed mono PCM bytes. Returns {text, latency_ms}."""
        if not self.available:
            return {"text": "", "latency_ms": 0, "on_device": True}
        wav_bytes = _pcm_to_wav(pcm_bytes, sample_rate)
        return self._transcribe_wav_bytes(wav_bytes)

    def transcribe_wav(self, wav_path: str) -> dict:
        """Transcribe a WAV file. Returns {text, latency_ms}."""
        if not self.available:
            return {"text": "", "latency_ms": 0, "on_device": True}
        t0 = time.perf_counter()
        try:
            raw = _cactus_transcribe(self._model, wav_path, WHISPER_PROMPT, None, None, None)
            ms = int((time.perf_counter() - t0) * 1000)
            result = json.loads(raw) if isinstance(raw, str) else raw
            text = " ".join(s.get("text", "") for s in result.get("segments", [])).strip()
            return {"text": text, "latency_ms": ms, "on_device": True}
        except Exception as e:
            print(f"[cactus-stt] transcribe error: {e}")
            return {"text": "", "latency_ms": 0, "on_device": True}

    def _transcribe_wav_bytes(self, wav_bytes: bytes) -> dict:
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
            f.write(wav_bytes)
            tmp_path = f.name
        try:
            return self.transcribe_wav(tmp_path)
        finally:
            try:
                Path(tmp_path).unlink()
            except Exception:
                pass

    def destroy(self) -> None:
        if self._model and _cactus_destroy:
            try:
                _cactus_destroy(self._model)
            except Exception:
                pass
        self._model = None
        self._ready = False


def _pcm_to_wav(pcm_bytes: bytes, sample_rate: int = 16000) -> bytes:
    """Wrap raw 16-bit signed mono PCM in a minimal WAV container."""
    num_channels = 1
    bits_per_sample = 16
    byte_rate = sample_rate * num_channels * bits_per_sample // 8
    block_align = num_channels * bits_per_sample // 8
    data_size = len(pcm_bytes)
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,
        1,  # PCM
        num_channels,
        sample_rate,
        byte_rate,
        block_align,
        bits_per_sample,
        b"data",
        data_size,
    )
    return header + pcm_bytes


# ---------------------------------------------------------------------------
# Tool dispatcher — routes FunctionGemma tool calls to Tavril rule engine
# ---------------------------------------------------------------------------

def dispatch_tool_calls(
    tool_calls: list[dict],
    tavril_agent: Any,  # TavrilAgent instance
) -> list[dict]:
    """Execute each FunctionGemma tool call against the Tavril rule engine.

    Returns a list of tool result dicts for injecting back into the model context.
    """
    results = []
    for call in tool_calls:
        name = call.get("name", "")
        args = call.get("arguments", {})
        if isinstance(args, str):
            try:
                args = json.loads(args)
            except Exception:
                args = {}

        try:
            if name == "check_drug_interaction":
                r = tavril_agent.check_interaction(args.get("drug1", ""), args.get("drug2", ""))
                content = json.dumps({
                    "severity": r.severity,
                    "description": r.description,
                    "citation": r.citation,
                    "safe_alternative": r.safe_alternative,
                })
            elif name == "add_to_profile":
                content = json.dumps(tavril_agent.add_to_profile(
                    args.get("medication", ""),
                    args.get("category", "prescription"),
                    args.get("reason", ""),
                ))
            elif name == "remove_from_profile":
                content = json.dumps(tavril_agent.remove_from_profile(args.get("medication", "")))
            elif name == "query_profile":
                content = json.dumps({"medications": tavril_agent.profile.medications})
            elif name == "check_all_interactions":
                content = json.dumps(tavril_agent.process_text("Check all my current medications"))
            else:
                content = json.dumps({"error": f"Unknown tool: {name}"})
        except Exception as e:
            content = json.dumps({"error": str(e)})

        results.append({"tool": name, "result": content})

    return results


# ---------------------------------------------------------------------------
# Availability check for server startup
# ---------------------------------------------------------------------------

def cactus_status() -> dict:
    """Return Cactus availability info for /stats endpoint."""
    sdk_ok = _load_cactus_sdk()
    weights_ok = WEIGHTS_DIR.exists() and any(WEIGHTS_DIR.iterdir()) if WEIGHTS_DIR.exists() else False
    stt_ok = STT_WEIGHTS_DIR.exists() and any(STT_WEIGHTS_DIR.iterdir()) if STT_WEIGHTS_DIR.exists() else False
    return {
        "cactus_sdk": sdk_ok,
        "model": "FunctionGemma-270M-IT",
        "stt_model": "whisper-tiny",
        "weights_ready": weights_ok,
        "stt_weights_ready": stt_ok,
        "weights_path": str(WEIGHTS_DIR),
        "on_device": True,
    }
