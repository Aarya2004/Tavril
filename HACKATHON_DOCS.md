# Tavril Hackathon Documentation Reference

> Last updated: April 18, 2026 - YC Voice Agents Hackathon

## Version Matrix

| Package                 | Installed    | Latest            | Status                           |
| ----------------------- | ------------ | ----------------- | -------------------------------- |
| **Cactus Source**       | v1.14        | v1.14             | ✅ Use source build              |
| **cactus-react-native** | 1.12.0 (npm) | 1.12.0            | ⚠️ Update to source              |
| **Expo SDK**            | 54.0.33      | 55.0.15           | ✅ Stay on 54 (last Legacy Arch) |
| **React Native**        | 0.81.5       | 0.83 (via SDK 55) | ✅ Stay on 0.81                  |
| **React**               | 19.1.0       | 19.1.0            | ✅ Current                       |
| **TypeScript**          | 5.9.2        | 5.9.2             | ✅ Current                       |

### Action Item

Link to local Cactus v1.14 source instead of npm package v1.12.0:

```bash
# In tavril directory
npm link ../cactus/react-native
# OR update package.json to use file: reference
```

---

## Cactus React Native SDK v1.12 API

### CactusLM (Language Model)

```typescript
import { CactusLM, useCactusLM } from "cactus-react-native";

// Class usage
const lm = new CactusLM({
  model: "gemma-4-E2B-it", // Gemma 4 E2B for Tavril
  options: {
    quantization: "int4", // or 'int8'
    pro: true, // NPU acceleration (Apple)
  },
});

// Hook usage
const cactusLM = useCactusLM({ model: "gemma-4-E2B-it" });
```

#### Key Methods

| Method                                   | Description                                            |
| ---------------------------------------- | ------------------------------------------------------ |
| `download({ onProgress })`               | Download model weights. Returns immediately if cached. |
| `init()`                                 | Initialize model for inference. Idempotent.            |
| `complete({ messages, tools, onToken })` | Generate completion with optional tool calling         |
| `embed(text, normalize?)`                | Generate text embeddings                               |
| `stop()`                                 | Halt ongoing generation                                |
| `reset()`                                | Clear KV cache                                         |
| `destroy()`                              | Release all resources                                  |

#### Complete Options

```typescript
{
  temperature?: number;      // 0.0 = deterministic
  topP?: number;
  topK?: number;
  maxTokens?: number;        // Default: 512
  stopSequences?: string[];
  forceTools?: boolean;      // Force tool call output
  toolRagTopK?: number;      // Default: 2 (select relevant tools)
  confidenceThreshold?: number; // Default: 0.7 (cloud handoff trigger)
  enableThinking?: boolean;  // Chain-of-thought for reasoning models
}
```

#### Tool Definition Format

```typescript
const tools: CactusLMTool[] = [
  {
    name: "check_interactions",
    description: "Check drug-drug interactions",
    parameters: {
      type: "object",
      properties: {
        medications: {
          type: "array",
          description: "List of medication names",
        },
      },
      required: ["medications"],
    },
  },
];
```

#### Complete Result

```typescript
{
  success: boolean;
  response: string;
  thinking?: string;           // If enableThinking: true
  functionCalls?: Array<{
    name: string;
    arguments: Record<string, any>;
  }>;
  cloudHandoff?: boolean;      // True if routed to cloud
  confidence?: number;
  timeToFirstTokenMs: number;
  totalTimeMs: number;
  prefillTps: number;
  decodeTps: number;
  ramUsageMb?: number;
}
```

#### Hook State

```typescript
const {
  completion, // Accumulated text
  isGenerating,
  isInitializing,
  isDownloaded,
  isDownloading,
  downloadProgress, // 0-1
  error,
  // ...methods
} = useCactusLM();
```

---

### CactusSTT (Speech-to-Text)

```typescript
import { CactusSTT, useCactusSTT } from "cactus-react-native";

const stt = new CactusSTT({
  model: "parakeet-tdt-0.6b-v3", // Best accuracy/speed balance
  options: { quantization: "int4", pro: true },
});
```

#### Key Methods

| Method                                           | Description                         |
| ------------------------------------------------ | ----------------------------------- |
| `transcribe(audio, prompt?, options?, onToken?)` | Transcribe audio file or PCM buffer |
| `streamTranscribeStart(options?)`                | Start streaming session             |
| `streamTranscribeProcess(audio: number[])`       | Process audio chunk                 |
| `streamTranscribeStop()`                         | End session, get final text         |
| `detectLanguage(audio)`                          | Detect spoken language              |

#### Streaming Options

```typescript
{
  minChunkSize?: number;       // Default: 32000 samples (2s at 16kHz)
  language?: string;           // ISO 639-1 code
  customVocabulary?: string[]; // Boost recognition of specific words
  vocabularyBoost?: number;    // Default: 5.0
}
```

#### Stream Process Result

```typescript
{
  confirmed: string;   // Finalized text
  pending: string;     // In-progress text
  bufferDurationMs?: number;
  cloudHandoff?: boolean;
}
```

---

### Supported Models (Cactus v1.14)

#### Language Models

| Model             | Features                                 | RAM    | Notes                    |
| ----------------- | ---------------------------------------- | ------ | ------------------------ |
| `gemma-4-E2B-it`  | completion, tools, embed, vision, speech | ~1GB   | **USE THIS** - Apple NPU |
| `gemma-4-E4B-it`  | completion, tools, embed, vision, speech | ~1.5GB | Larger variant           |
| `gemma-3n-E2B-it` | completion, tools                        | ~800MB | Nano variant             |
| `qwen3-0.6b`      | completion, tools, embed                 | ~400MB | Default fallback         |
| `lfm2-vl-450m`    | vision, embed                            | ~300MB | Vision-only              |

#### Transcription Models

| Model                  | Latency (20s audio) | WER    | NPU |
| ---------------------- | ------------------- | ------ | --- |
| `parakeet-tdt-0.6b-v3` | 718ms               | 4.65%  | Yes |
| `parakeet-ctc-0.6b`    | 201ms               | 9.3%   | Yes |
| `whisper-small`        | 856ms               | 9.3%   | Yes |
| `moonshine-base`       | 361ms               | 13.95% | Yes |

#### Benchmarks (iPhone 13 - 4GB RAM)

| Model       | Prefill TPS  | Decode TPS | RAM |
| ----------- | ------------ | ---------- | --- |
| LFM 1.2B    | 148          | 34         | 1GB |
| LFM-VL 450M | 0.3s latency | 35         | 1GB |

---

## Cactus Engine C API (for reference)

### Tool Calling Format

```json
{
  "type": "function",
  "function": {
    "name": "get_weather",
    "description": "Get weather for a location",
    "parameters": {
      "type": "object",
      "properties": {
        "location": { "type": "string", "description": "City, State" }
      },
      "required": ["location"]
    }
  }
}
```

### Response with Function Call

```json
{
  "success": true,
  "response": "",
  "function_calls": [
    {
      "name": "check_interactions",
      "arguments": { "medications": ["warfarin", "aspirin"] }
    }
  ],
  "confidence": 0.92
}
```

### Cloud Handoff

When `confidence < confidenceThreshold` (default 0.7), Cactus can route to cloud:

```json
{
  "cloud_handoff": true,
  "response": "Cloud-provided answer"
}
```

---

## Expo SDK 54 Reference

### expo-speech

```typescript
import * as Speech from "expo-speech";

// Speak text
Speech.speak(text, {
  language: "en-US",
  pitch: 1.0, // Normal
  rate: 1.0, // Normal speed
  volume: 1.0,
  onStart: () => {},
  onDone: () => {},
  onError: (error) => {},
});

// Control
await Speech.stop();
await Speech.pause(); // iOS/Web only
await Speech.resume(); // iOS/Web only

// Status
const speaking = await Speech.isSpeakingAsync();
const voices = await Speech.getAvailableVoicesAsync();
```

### expo-sqlite

```typescript
import * as SQLite from "expo-sqlite";

// Open database
const db = await SQLite.openDatabaseAsync("tavril.db");

// Query methods
const user = await db.getFirstAsync("SELECT * FROM users WHERE id = ?", [1]);
const all = await db.getAllAsync("SELECT * FROM medications");
const result = await db.runAsync("INSERT INTO meds (name) VALUES (?)", [
  "Aspirin",
]);

// Transaction
await db.withTransactionAsync(async () => {
  await db.runAsync("INSERT ...");
  await db.runAsync("UPDATE ...");
});

// Tagged template (safe from injection)
const meds = await db.sql`SELECT * FROM medications WHERE name = ${name}`;

// Close
await db.closeAsync();
```

### expo-av (DEPRECATED in SDK 54)

> Migrate to expo-audio for recording. Will be removed in SDK 55.

```typescript
import { Audio } from "expo-av";

// Recording
const { recording } = await Audio.Recording.createAsync(
  Audio.RecordingOptionsPresets.HIGH_QUALITY,
);
await recording.stopAndUnloadAsync();
const uri = recording.getURI();

// Get PCM data for Cactus
// Need to convert to 16-bit PCM at 16kHz mono
```

---

## Expo SDK 54 Breaking Changes

1. **Legacy Architecture EOL** - SDK 54 is the LAST to support Legacy Architecture
2. **expo-av deprecated** - Migrate to expo-audio/expo-video for SDK 55
3. **expo-file-system** - New API is default, use `expo-file-system/legacy` for old API
4. **Xcode 16.1+ required** - Xcode 26 recommended
5. **Node 20.19.4+ required**

---

## React Native 0.81 Notes

- Ships with React 19.1
- New Architecture is default but Legacy still supported
- 0.82+ will ONLY support New Architecture
- Precompiled iOS frameworks (10s builds vs 120s)

---

## Tavril-Specific Implementation Notes

### Voice Pipeline

```
Audio Capture → Cactus STT (Parakeet) → Gemma 4 E2B + Tools → TTS (expo-speech)
```

### Function Calling Chain

1. `extract_health_entities` - Parse user speech for medications/supplements
2. `update_health_profile` - Add/remove from SQLite
3. `check_interactions` - Query drug interaction database
4. `calibrate_severity` - Risk assessment with patient factors
5. `generate_response` - Create spoken response

### Demo Interactions (High Severity)

| Combo                         | Risk               | Citation |
| ----------------------------- | ------------------ | -------- |
| Warfarin + Aspirin + Fish Oil | Triple bleed risk  | DrugBank |
| Lisinopril + Ibuprofen        | Kidney damage      | DailyMed |
| Simvastatin + Grapefruit      | 9x statin levels   | DrugBank |
| Sertraline + St. John's Wort  | Serotonin syndrome | DrugBank |

### Memory Constraints (iPhone 13 - 4GB RAM)

- Close all other apps during demo
- Use INT4 quantization
- Pre-download model night before
- Keep phone plugged in (thermal management)

---

## Quick Commands

```bash
# Run app
npx expo start
npx expo run:ios --device  # Full native build

# Check versions
npm ls cactus-react-native expo react-native

# Link local Cactus
cd /Users/aaryaprakash/Development/random_projs/cactus
npm link
cd /Users/aaryaprakash/Development/random_projs/tavril
npm link cactus-react-native

# Download model via CLI
cd ../cactus
cactus download google/gemma-4-E2B-it --precision INT4
```

---

## Sources

- [Cactus GitHub](https://github.com/cactus-compute/cactus)
- [Cactus React Native](https://github.com/cactus-compute/cactus-react-native)
- [Cactus Docs v1.12](https://docs.cactuscompute.com/v1.12/)
- [Expo SDK 54 Changelog](https://expo.dev/changelog/sdk-54)
- [Expo Speech Docs](https://docs.expo.dev/versions/latest/sdk/speech/)
- [Expo SQLite Docs](https://docs.expo.dev/versions/latest/sdk/sqlite/)
