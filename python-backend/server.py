"""Tavril WebSocket server — port 8000."""
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
import json
from agent import TavrilAgent
from cactus_agent import CactusAgent, CactusSTT, dispatch_tool_calls, cactus_status

app = FastAPI(title="Tavril", version="1.0.0")

# Single shared Cactus/FunctionGemma instance — loads model once at startup
_cactus = CactusAgent()
# On-device STT — whisper-tiny
_stt = CactusSTT()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# One agent per session (in prod: per-user, stored in DB or Redis)
agents: dict[str, TavrilAgent] = {}

DEMO_MEDS = [
    ("sertraline", "prescription", "Depression"),
    ("lisinopril", "prescription", "Hypertension"),
    ("atorvastatin", "prescription", "High cholesterol"),
    ("aspirin", "otc", "Cardiovascular prevention"),
    ("omega-3", "supplement", "Heart health"),
    ("st johns wort", "supplement", "Mood support"),
]


@app.get("/health")
async def health():
    return {"status": "ok", "service": "Tavril"}


@app.get("/stats")
async def stats():
    from interactions_db import DRUG_INTERACTIONS, SUPPLEMENT_INTERACTIONS
    return {
        "drug_drug_pairs": len(DRUG_INTERACTIONS),
        "supplement_pairs": len(SUPPLEMENT_INTERACTIONS),
        "active_sessions": len(agents),
        "cactus": cactus_status(),
    }


@app.post("/voice/transcribe")
async def voice_transcribe(file: UploadFile = File(...)):
    """On-device STT: upload a WAV or PCM file, get back the transcript.

    For raw 16kHz mono PCM: Content-Type application/octet-stream, filename ends in .pcm
    For WAV: any audio/wav or audio/x-wav Content-Type.
    """
    data = await file.read()
    filename = (file.filename or "").lower()
    if filename.endswith(".pcm"):
        result = _stt.transcribe_pcm(data, sample_rate=16000)
    else:
        # Treat as WAV (or attempt — whisper-tiny handles malformed headers gracefully)
        result = _stt._transcribe_wav_bytes(data)
    return {
        "transcript": result.get("text", ""),
        "latency_ms": result.get("latency_ms", 0),
        "on_device": True,
        "model": "whisper-tiny",
        "cactus_stt": _stt.available,
    }


@app.post("/voice/analyze")
async def voice_analyze(body: dict):
    """REST endpoint for voice transcript analysis — same logic as WebSocket text handler."""
    transcript = body.get("transcript", "").strip()
    session_id = body.get("session_id", "voice-default")
    if not transcript:
        return {"error": "transcript required"}
    if session_id not in agents:
        agents[session_id] = TavrilAgent()
    result = agents[session_id].process_text(transcript)
    return result


@app.get("/demo/narrate")
async def demo_narrate():
    """Returns the demo script as a structured JSON for TTS playback."""
    return {
        "steps": [
            {"step": 1, "text": "Loading a demo patient profile with 6 medications: sertraline, lisinopril, atorvastatin, aspirin, omega-3, and St. John's Wort."},
            {"step": 2, "text": "Analyzing all medication combinations. A severe cascade has been detected: sertraline plus St. John's Wort creates serotonin syndrome risk."},
            {"step": 3, "text": "Now adding tramadol for pain. This escalates to a triple serotonin cascade — sertraline, tramadol, and St. John's Wort together carry life-threatening risk."},
            {"step": 4, "text": "Tavril caught this in under 50 milliseconds, entirely on-device. No data left this phone."},
        ]
    }


@app.websocket("/ws/{session_id}")
async def websocket_endpoint(ws: WebSocket, session_id: str):
    await ws.accept()

    if session_id not in agents:
        agents[session_id] = TavrilAgent()
    agent = agents[session_id]

    await ws.send_json({
        "type": "connected",
        "message": "Tavril online. Everything stays on this device.",
    })

    try:
        while True:
            raw = await ws.receive_text()

            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await ws.send_json({
                    "type": "error",
                    "message": "Invalid JSON. Send {type, ...} messages.",
                })
                continue

            msg_type = msg.get("type", "")

            if msg_type == "text":
                content = msg.get("content", "")
                if not content:
                    await ws.send_json({"type": "error", "message": "Empty content."})
                    continue

                # Route through Cactus/FunctionGemma if available, else rule engine
                if _cactus.available:
                    cactus_result = _cactus.run(content)
                    tool_calls = cactus_result.get("function_calls", [])
                    if tool_calls:
                        # Execute tool calls against the rule engine
                        tool_results = dispatch_tool_calls(tool_calls, agent)
                        # Get final analysis from rule engine after tool execution
                        result = agent.process_text(content)
                        result["cactus"] = {
                            "model": "FunctionGemma-270M-IT",
                            "on_device": True,
                            "latency_ms": cactus_result.get("latency_ms", 0),
                            "tool_calls": [c.get("name") for c in tool_calls],
                            "tool_results": tool_results,
                        }
                        # Use Gemma's natural language response if present
                        if cactus_result.get("response"):
                            result["response"] = cactus_result["response"]
                    else:
                        # Gemma produced no tool calls — fall through to rule engine
                        result = agent.process_text(content)
                        result["cactus"] = {
                            "on_device": True,
                            "tool_calls": [],
                            "latency_ms": cactus_result.get("latency_ms", 0),
                        }
                else:
                    result = agent.process_text(content)

                await ws.send_json(result)

            elif msg_type == "add_medication":
                item = msg.get("item", "")
                if not item:
                    await ws.send_json({"type": "error", "message": "Missing 'item'."})
                    continue
                result = agent.add_to_profile(
                    item,
                    msg.get("category", "prescription"),
                    msg.get("reason", ""),
                )
                await ws.send_json({"type": "medication_added", **result})
                await ws.send_json({
                    "type": "profile_update",
                    "medications": agent.profile.medications,
                })

            elif msg_type == "remove_medication":
                item = msg.get("item", "")
                if not item:
                    await ws.send_json({"type": "error", "message": "Missing 'item'."})
                    continue
                result = agent.remove_from_profile(item)
                await ws.send_json({"type": "medication_removed", **result})
                await ws.send_json({
                    "type": "profile_update",
                    "medications": agent.profile.medications,
                })

            elif msg_type == "get_profile":
                await ws.send_json({
                    "type": "profile_update",
                    "medications": agent.profile.medications,
                })

            elif msg_type == "check_interaction":
                drug1 = msg.get("drug1", "")
                drug2 = msg.get("drug2", "")
                if not drug1 or not drug2:
                    await ws.send_json({"type": "error", "message": "Provide drug1 and drug2."})
                    continue
                r = agent.check_interaction(drug1, drug2)
                await ws.send_json({"type": "interaction_result", **vars(r)})

            elif msg_type == "check_all":
                # Check all pairwise interactions across the full profile
                profile_drugs = [
                    m["name"] for m in agent.profile.medications if m.get("status") == "active"
                ]
                if len(profile_drugs) < 2:
                    await ws.send_json({
                        "type": "analysis",
                        "entities_detected": [],
                        "profile_drugs": profile_drugs,
                        "interactions": [],
                        "cascades": [],
                        "response": "Add at least 2 medications to check for interactions.",
                        "severity_summary": "safe",
                    })
                    continue
                result = agent.process_text("Check all my current medications")
                await ws.send_json(result)

            elif msg_type == "load_demo":
                # Seed demo profile for hackathon presentation
                agents[session_id] = TavrilAgent()
                agent = agents[session_id]
                for name, cat, reason in DEMO_MEDS:
                    agent.add_to_profile(name, cat, reason)
                result = agent.process_text("Check all my current medications")
                await ws.send_json({**result, "type": "demo_loaded"})
                await ws.send_json({
                    "type": "profile_update",
                    "medications": agent.profile.medications,
                })

            elif msg_type == "reset":
                agents[session_id] = TavrilAgent()
                agent = agents[session_id]
                await ws.send_json({
                    "type": "reset",
                    "message": "Session reset. Profile cleared.",
                })

            else:
                await ws.send_json({
                    "type": "error",
                    "message": f"Unknown message type: {msg_type!r}",
                })

    except WebSocketDisconnect:
        # Session remains in memory for reconnect; in prod add TTL cleanup
        pass


if __name__ == "__main__":
    import uvicorn
    # `reload=True` requires an import string, or `python3 server.py` exits immediately.
    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=True)
