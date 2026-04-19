import { useState, useCallback, useRef, useEffect } from "react";
import { Audio } from "expo-av";
// Static imports of expo-file-system legacy API. Using dynamic
// `import("expo-file-system/legacy")` breaks under Metro hot-reload with
// "Requiring unknown module 991" — an ID race between lazy bundler
// registration and the JS bridge. Static imports get inlined in the main
// bundle and resolve deterministically.
import {
  documentDirectory,
  getInfoAsync,
  deleteAsync,
  readAsStringAsync,
  writeAsStringAsync,
  copyAsync,
  makeDirectoryAsync,
} from "expo-file-system/legacy";
import { extractPcmFromCaf, buildWavFromPcm } from "../lib/voice/cafToWav";
import { emit } from "../lib/diag/diag";

// Cactus STT singleton — instantiated once on first transcribe call.
// Creating a new CactusSTT per-recording triggers re-download + re-init,
// which can fail or mask real transcription errors.
type CactusSTTInstance = {
  transcribe: (args: {
    audio: string | number[];
    prompt?: string;
    options?: {
      temperature?: number;
      topP?: number;
      topK?: number;
      maxTokens?: number;
      useVad?: boolean;
      confidenceThreshold?: number;
    };
  }) => Promise<{
    success: boolean;
    response?: string;
    confidence?: number;
    [k: string]: unknown;
  }>;
  init?: () => Promise<unknown>;
  download?: () => Promise<unknown>;
  destroy?: () => Promise<unknown>;
};
type CactusAudioInstance = {
  vad: (args: {
    audio: string | number[];
    options?: {
      threshold?: number;
      negThreshold?: number;
      minSpeechDurationMs?: number;
      maxSpeechDurationS?: number;
      minSilenceDurationMs?: number;
      speechPadMs?: number;
      windowSizeSamples?: number;
      samplingRate?: number;
      minSilenceAtMaxSpeech?: number;
      useMaxPossSilAtMaxSpeech?: boolean;
    };
  }) => Promise<{
    segments: Array<{ start: number; end: number }>;
    totalTime: number;
    ramUsage: number;
  }>;
  init?: () => Promise<unknown>;
  download?: () => Promise<unknown>;
  destroy?: () => Promise<unknown>;
};
let sttInstance: CactusSTTInstance | null = null;
let sttInitPromise: Promise<CactusSTTInstance> | null = null;
let audioInstance: CactusAudioInstance | null = null;
let audioInitPromise: Promise<CactusAudioInstance> | null = null;
let retriedAfterCleanup = false;
let sttUsePcmOnly = false;

// Feature flag: when true, skip Whisper and use Gemma 4's audio-in path.
// Mutable at runtime via setUseGemmaAudio() so DiagOverlay can toggle
// without a rebuild. Defaults to false so we don't change behavior until
// the user opts in.
let useGemmaAudio = false;

export function setUseGemmaAudio(enabled: boolean): void {
  useGemmaAudio = enabled;
  emit('stt:mode', 'info', {
    mode: enabled ? 'gemma4-audio-in' : 'whisper',
  });
}

export function isUsingGemmaAudio(): boolean {
  return useGemmaAudio;
}
// Self-healing config waterfall: on each mic press we try configs in ascending
// complexity. First success latches `sttConfigTier` so subsequent calls skip
// straight to the known-good tier. Resets on module reload.
//   0 = audio only (no prompt, no options) — simplest call Cactus supports
//   1 = audio + prompt
//   2 = audio + prompt + minimal safe options (useVad off, default maxTokens)
let sttConfigTier: 0 | 1 | 2 = 0;

const STT_PROMPT = "<|startoftranscript|><|en|><|transcribe|><|notimestamps|>";
// Minimal-safe options. Avoids topK/topP (restrictive sampling can poke
// untested paths in Cactus whisper), keeps maxTokens at the library default
// 384 so long utterances don't truncate, and disables VAD preprocessing
// (candidate suspect for crash-on-loud-input).
const STT_MINIMAL_OPTIONS = {
  useVad: false,
  maxTokens: 384,
} as const;

function isDegenerateTranscript(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) return false;

  // Reject punctuation/symbol-only outputs like "-----" that Whisper can emit
  // on low-information audio despite high confidence.
  const alnumCount = (trimmed.match(/[a-z0-9]/gi) ?? []).length;
  if (alnumCount === 0) return true;
  if (trimmed.length >= 12 && alnumCount < 3) return true;

  const collapsed = trimmed.replace(/\s+/g, "");
  if (/^([^\w\s])\1{8,}$/.test(collapsed)) return true;

  const normalized = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (normalized.length < 40) return false;

  const uniqueChars = new Set(normalized).size;
  if (uniqueChars / normalized.length < 0.08) return true;

  // Repeated short n-grams like "anananan..." or "hahaha..."
  if (/^(.{1,3})\1{10,}$/.test(normalized)) return true;

  return false;
}

/**
 * Detect the classic Cactus partial-download error:
 *   "Failed to download and unzip model: Error Domain=NSCocoaErrorDomain
 *    Code=516 'The file decoder.layer... couldn't be saved ... because a
 *    file with the same name already exists'"
 *
 * This fires when a previous session's download crashed mid-unzip and left
 * stale `decoder.layer*` files in Documents/cactus/. The SDK's next attempt
 * refuses to overwrite them (NSFileWriteFileExistsError). The only fix is
 * to nuke the stale model directory and re-download.
 */
function isCactusStaleFileError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    /Failed to download and unzip model/i.test(msg) ||
    /NSCocoaErrorDomain Code=516/i.test(msg) ||
    /already exists/i.test(msg)
  );
}

/**
 * Wipe the Cactus model directory (Documents/cactus/) so the next init
 * starts from a clean slate. Used as recovery from partial-download
 * corruption (NSCocoaErrorDomain 516 — stale decoder.layer* files left
 * by a previous crashed unzip).
 */
async function wipeCactusModelsDir(): Promise<void> {
  if (!documentDirectory) {
    emit("stt:cactus_wipe_fail", "warn", {
      reason: "no documentDirectory from expo-file-system",
    });
    return;
  }
  const cactusDir = `${documentDirectory}cactus`;
  try {
    const info = await getInfoAsync(cactusDir);
    if (info.exists) {
      await deleteAsync(cactusDir, { idempotent: true });
      emit("stt:cactus_wiped", "ok", { path: cactusDir });
    } else {
      emit("stt:cactus_wipe_skip", "info", {
        reason: "directory did not exist",
      });
    }
  } catch (wipeErr) {
    emit("stt:cactus_wipe_fail", "warn", {
      message: wipeErr instanceof Error ? wipeErr.message : String(wipeErr),
    });
  }
}

async function buildSttInstance(): Promise<CactusSTTInstance> {
  const cactus = (await import("cactus-react-native")) as unknown as {
    CactusSTT: new (config: {
      model: string;
      options: { quantization: "int4" | "int8" };
    }) => CactusSTTInstance;
  };
  const stt = new cactus.CactusSTT({
    model: "whisper-small",
    options: { quantization: "int8" },
  });
  if (typeof stt.download === "function") {
    emit("stt:download", "info");
    await stt.download();
  }
  if (typeof stt.init === "function") {
    emit("stt:model_init", "info");
    await stt.init();
  }
  return stt;
}

async function buildAudioInstance(): Promise<CactusAudioInstance> {
  const cactus = (await import("cactus-react-native")) as unknown as {
    CactusAudio: new (config: {
      model: string;
      options: { quantization: "int4" | "int8" };
    }) => CactusAudioInstance;
  };
  const audio = new cactus.CactusAudio({
    model: "silero-vad",
    options: { quantization: "int8" },
  });
  if (typeof audio.download === "function") {
    emit("stt:vad_download", "info");
    await audio.download();
  }
  if (typeof audio.init === "function") {
    emit("stt:vad_init", "info");
    await audio.init();
  }
  return audio;
}

async function getSTT(): Promise<CactusSTTInstance> {
  if (sttInstance) return sttInstance;
  if (sttInitPromise) return sttInitPromise;

  emit("stt:init_start", "info");
  sttInitPromise = (async () => {
    try {
      const stt = await buildSttInstance();
      sttInstance = stt;
      emit("stt:ready", "ok");
      return stt;
    } catch (firstErr) {
      // Auto-recovery: if this is the classic 516 "stale decoder.layer*"
      // bug from a partial previous download, wipe Documents/cactus/ and
      // try ONCE more. Retry is latched so a genuinely broken network
      // doesn't wedge the app in a download loop.
      if (isCactusStaleFileError(firstErr) && !retriedAfterCleanup) {
        retriedAfterCleanup = true;
        emit("stt:stale_detected", "warn", {
          message:
            firstErr instanceof Error ? firstErr.message : String(firstErr),
        });
        await wipeCactusModelsDir();
        emit("stt:retry_after_wipe", "info");
        const stt = await buildSttInstance();
        sttInstance = stt;
        emit("stt:ready_after_wipe", "ok");
        return stt;
      }
      throw firstErr;
    }
  })();

  try {
    return await sttInitPromise;
  } catch (err) {
    // Clear the rejected promise so the NEXT transcribe attempt can retry.
    // Without this a single transient init failure permanently breaks STT
    // for the session (dev reload, flaky download, etc).
    sttInitPromise = null;
    emit("stt:init_error", "error", {
      message: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

async function getAudio(): Promise<CactusAudioInstance> {
  if (audioInstance) return audioInstance;
  if (audioInitPromise) return audioInitPromise;

  audioInitPromise = (async () => {
    const audio = await buildAudioInstance();
    audioInstance = audio;
    emit("stt:vad_ready", "ok");
    return audio;
  })();

  try {
    return await audioInitPromise;
  } catch (err) {
    audioInitPromise = null;
    emit("stt:vad_init_error", "warn", {
      message: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

/**
 * Fire-and-forget STT pre-warm. Call this on app launch (before any mic
 * press) so Cactus whisper finishes downloading + init-ing while the user
 * is reading the intro. Without this the FIRST transcribe races a cold
 * model load — users see "Listening…" for 10+ seconds and think STT is
 * broken when it's actually just booting.
 *
 * Safe to call multiple times — the singleton + init-promise dedupe it.
 */
export function prewarmSTT(): void {
  void getSTT().catch((err) => {
    console.warn("[prewarmSTT] init failed — will retry on first use:", err);
  });
  void getAudio().catch((err) => {
    console.warn("[prewarmSTT] VAD init failed — will retry on first use:", err);
  });
}

/**
 * Nuke the Cactus models directory + reset the STT singleton.
 *
 * Exposed for UI: when users hit the "lied about ready" bug (transcribe
 * failing fast with empty error because partial files fooled the native
 * modelExists check), they can tap a Reset button in Day 0 to force a
 * clean re-download without having to uninstall the whole app.
 */
export async function resetModelsAndSttState(): Promise<void> {
  sttInstance = null;
  sttInitPromise = null;
  audioInstance = null;
  audioInitPromise = null;
  retriedAfterCleanup = false;
  sttUsePcmOnly = false;
  await wipeCactusModelsDir();
  emit("stt:user_reset", "warn");
}

// Persisted copy of the most recent recording. iOS caches the raw file under
// Library/Caches/AV/ which gets purged; we mirror it to Documents/captures/
// so the DiagOverlay "share last capture" button can AirDrop it for
// desktop playback. This is diagnostic-only — transcribe still runs against
// the original URI, the copy is fire-and-forget.
const CAPTURE_DIR_NAME = "captures";
const CAPTURE_FILE_NAME = "last-recording.wav";
let lastPersistedCaptureUri: string | null = null;

async function persistLastCapture(sourceUri: string): Promise<string | null> {
  if (!documentDirectory) return null;
  const dir = `${documentDirectory}${CAPTURE_DIR_NAME}`;
  const dest = `${dir}/${CAPTURE_FILE_NAME}`;
  try {
    const dirInfo = await getInfoAsync(dir);
    if (!dirInfo.exists) {
      await makeDirectoryAsync(dir, { intermediates: true });
    }
    const existing = await getInfoAsync(dest);
    if (existing.exists) {
      await deleteAsync(dest, { idempotent: true });
    }
    await copyAsync({ from: sourceUri, to: dest });
    lastPersistedCaptureUri = dest;
    emit("rec:persisted", "ok", { dest });
    return dest;
  } catch (err) {
    emit("rec:persist_fail", "warn", {
      message: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

export function getLastPersistedCaptureUri(): string | null {
  return lastPersistedCaptureUri;
}

/**
 * Rewrap a CAF file on disk as a minimal WAV file whisper.cpp can decode.
 * Returns the new file's path (without file:// prefix).
 *
 * The byte-level parsing lives in `lib/voice/cafToWav.ts` so it can be
 * unit-tested without expo / native dependencies.
 */
async function rewrapCafAsWav(sourceUri: string): Promise<string> {
  const sourceB64 = await readAsStringAsync(sourceUri, {
    encoding: "base64",
  });
  const atob = globalThis.atob
    ? globalThis.atob
    : (s: string): string => Buffer.from(s, "base64").toString("binary");
  const btoa = globalThis.btoa
    ? globalThis.btoa
    : (s: string): string => Buffer.from(s, "binary").toString("base64");

  const cafBin = atob(sourceB64);
  const pcm = extractPcmFromCaf(cafBin);
  if (pcm.length === 0) {
    throw new Error("CAF data chunk contained no audio payload");
  }
  const wavBin = buildWavFromPcm(pcm);
  const wavB64 = btoa(wavBin);

  const wavUri = sourceUri.replace(/\.\w+$/, "") + ".rewrapped.wav";
  await writeAsStringAsync(wavUri, wavB64, { encoding: "base64" });
  return wavUri.replace(/^file:\/\//, "");
}

function readUint16LE(bin: string, offset: number): number {
  return bin.charCodeAt(offset) | (bin.charCodeAt(offset + 1) << 8);
}

function readUint32LE(bin: string, offset: number): number {
  return (
    bin.charCodeAt(offset) |
    (bin.charCodeAt(offset + 1) << 8) |
    (bin.charCodeAt(offset + 2) << 16) |
    (bin.charCodeAt(offset + 3) << 24)
  ) >>> 0;
}

type WavPcmExtract = {
  pcmBytes: number[];
  fmt?: {
    audioFormat: number;
    channels: number;
    sampleRate: number;
    bitsPerSample: number;
  };
  dataChunkOffset?: number;
};

/**
 * Extract PCM bytes from a WAV file for Cactus byte-buffer transcription.
 */
async function extractPcmBytesFromWavUri(wavPathOrUri: string): Promise<WavPcmExtract> {
  const wavUri = wavPathOrUri.startsWith("file://")
    ? wavPathOrUri
    : `file://${wavPathOrUri}`;
  const b64 = await readAsStringAsync(wavUri, { encoding: "base64" });
  const wavBin = globalThis.atob
    ? globalThis.atob(b64)
    : Buffer.from(b64, "base64").toString("binary");

  if (wavBin.length < 12) {
    throw new Error("WAV too short");
  }
  if (wavBin.slice(0, 4) !== "RIFF" || wavBin.slice(8, 12) !== "WAVE") {
    throw new Error("Not a RIFF/WAVE file");
  }

  let offset = 12;
  let fmt: WavPcmExtract["fmt"];
  let pcmBytes: number[] | null = null;
  let dataChunkOffset: number | undefined;

  while (offset + 8 <= wavBin.length) {
    const chunkId = wavBin.slice(offset, offset + 4);
    const chunkSize = readUint32LE(wavBin, offset + 4);
    const payloadStart = offset + 8;
    const payloadEnd = payloadStart + chunkSize;
    if (payloadEnd > wavBin.length) {
      throw new Error(`WAV chunk ${chunkId} exceeds file bounds`);
    }

    if (chunkId === "fmt " && chunkSize >= 16) {
      fmt = {
        audioFormat: readUint16LE(wavBin, payloadStart),
        channels: readUint16LE(wavBin, payloadStart + 2),
        sampleRate: readUint32LE(wavBin, payloadStart + 4),
        bitsPerSample: readUint16LE(wavBin, payloadStart + 14),
      };
    } else if (chunkId === "data") {
      dataChunkOffset = payloadStart;
      pcmBytes = new Array(payloadEnd - payloadStart);
      for (let i = payloadStart, out = 0; i < payloadEnd; i++, out++) {
        pcmBytes[out] = wavBin.charCodeAt(i) & 0xff;
      }
      break;
    }

    offset = payloadEnd + (chunkSize % 2);
  }

  if (!pcmBytes || pcmBytes.length === 0) {
    throw new Error("WAV had no data chunk");
  }

  return { pcmBytes, fmt, dataChunkOffset };
}

function diagnosePcm(pcmBytes: number[]): {
  firstBytesHex: string;
  peakAbs: number;
  rms: number;
  rmsFirstSec: number;
  rmsMidSec: number;
  rmsLastSec: number;
  sampleCount: number;
} {
  const sampleCount = Math.floor(pcmBytes.length / 2);
  const sampleAt = (idx: number): number => {
    const lo = pcmBytes[idx * 2] ?? 0;
    const hi = pcmBytes[idx * 2 + 1] ?? 0;
    let v = lo | (hi << 8);
    if (v & 0x8000) v -= 0x10000;
    return v;
  };

  let peakAbs = 0;
  let sumSq = 0;
  for (let i = 0; i < sampleCount; i++) {
    const v = Math.abs(sampleAt(i));
    if (v > peakAbs) peakAbs = v;
    sumSq += v * v;
  }
  const rms = sampleCount > 0 ? Math.sqrt(sumSq / sampleCount) : 0;

  const oneSec = 16000;
  const rmsWindow = (startIdx: number, endIdx: number) => {
    const s = Math.max(0, Math.min(startIdx, sampleCount));
    const e = Math.max(0, Math.min(endIdx, sampleCount));
    if (e <= s) return 0;
    let ss = 0;
    for (let i = s; i < e; i++) {
      const v = sampleAt(i);
      ss += v * v;
    }
    return Math.sqrt(ss / (e - s));
  };
  const rmsFirstSec = rmsWindow(0, oneSec);
  const rmsLastSec = rmsWindow(Math.max(0, sampleCount - oneSec), sampleCount);
  const midStart = Math.max(0, Math.floor(sampleCount / 2) - oneSec / 2);
  const rmsMidSec = rmsWindow(midStart, midStart + oneSec);

  const firstBytesHex = pcmBytes
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(" ");

  return {
    firstBytesHex,
    peakAbs,
    rms: Math.round(rms),
    rmsFirstSec: Math.round(rmsFirstSec),
    rmsMidSec: Math.round(rmsMidSec),
    rmsLastSec: Math.round(rmsLastSec),
    sampleCount,
  };
}

type PcmTrimResult = {
  bytes: number[];
  originalSamples: number;
  trimmedSamples: number;
};

type PcmNormalizeResult = {
  bytes: number[];
  gain: number;
  prePeakAbs: number;
  postPeakAbs: number;
};

/**
 * Peak-normalize 16-bit mono PCM so the loudest sample hits ~80% of full
 * scale. iOS voice-processing often attenuates the mic input 4–6x below
 * normal gain; Whisper then reads a mostly-silent clip and hallucinates
 * fillers ("ananana", "---"). Boosting the signal before trim/VAD lets the
 * downstream thresholds actually find the speech, and gives whisper.cpp
 * a cleaner SNR to decode.
 *
 * Uses a ceiling of 26214 (~80% of 32767) to leave headroom — clipping
 * int16 hard (32767) produces audible distortion that Whisper also dislikes.
 * If the clip is effectively silent (peak < 200) we skip normalization —
 * amplifying pure noise just makes louder noise.
 */
function normalizePcm16(
  pcmBytes: number[],
  targetPeak = 26214,
  silenceFloor = 200,
): PcmNormalizeResult {
  const sampleCount = Math.floor(pcmBytes.length / 2);
  if (sampleCount === 0) {
    return { bytes: pcmBytes, gain: 1, prePeakAbs: 0, postPeakAbs: 0 };
  }

  const sampleAt = (idx: number): number => {
    const lo = pcmBytes[idx * 2] ?? 0;
    const hi = pcmBytes[idx * 2 + 1] ?? 0;
    let v = lo | (hi << 8);
    if (v & 0x8000) v -= 0x10000;
    return v;
  };

  let prePeakAbs = 0;
  for (let i = 0; i < sampleCount; i++) {
    const v = Math.abs(sampleAt(i));
    if (v > prePeakAbs) prePeakAbs = v;
  }

  if (prePeakAbs < silenceFloor) {
    return { bytes: pcmBytes, gain: 1, prePeakAbs, postPeakAbs: prePeakAbs };
  }

  const rawGain = targetPeak / prePeakAbs;
  // Cap gain at 12x so we don't amplify near-silence into a noise wall.
  const gain = Math.min(rawGain, 12);
  if (gain <= 1.05) {
    return { bytes: pcmBytes, gain: 1, prePeakAbs, postPeakAbs: prePeakAbs };
  }

  const out = new Array<number>(pcmBytes.length);
  let postPeakAbs = 0;
  for (let i = 0; i < sampleCount; i++) {
    let v = Math.round(sampleAt(i) * gain);
    if (v > 32767) v = 32767;
    else if (v < -32768) v = -32768;
    const absV = v < 0 ? -v : v;
    if (absV > postPeakAbs) postPeakAbs = absV;
    const u = v < 0 ? v + 0x10000 : v;
    out[i * 2] = u & 0xff;
    out[i * 2 + 1] = (u >> 8) & 0xff;
  }

  return { bytes: out, gain, prePeakAbs, postPeakAbs };
}

type PcmSegment = {
  start: number; // inclusive sample index
  end: number; // exclusive sample index
};

/**
 * Trim leading/trailing silence from PCM16 mono bytes.
 * Keeps a small padding around detected speech to avoid clipping phonemes.
 */
function trimPcmSilence(
  pcmBytes: number[],
  sampleRate = 16000,
): PcmTrimResult {
  const sampleCount = Math.floor(pcmBytes.length / 2);
  if (sampleCount < 2) {
    return {
      bytes: pcmBytes,
      originalSamples: sampleCount,
      trimmedSamples: sampleCount,
    };
  }

  const sampleAtLocal = (idx: number): number => {
    const lo = pcmBytes[idx * 2] ?? 0;
    const hi = pcmBytes[idx * 2 + 1] ?? 0;
    let v = lo | (hi << 8);
    if (v & 0x8000) v -= 0x10000;
    return v;
  };

  // Compute noise floor: mean abs amplitude of quietest 10% of 50ms windows.
  // Threshold = max(noiseFloor * 5, peakAbs * 0.05, 120). The peak floor
  // makes trimming robust when a short speech burst is followed by long silence:
  // noise-floor-only thresholds can otherwise be too low and keep the whole clip.
  const winSamples = Math.max(1, Math.floor(sampleRate * 0.05));
  const winCount = Math.floor(sampleCount / winSamples);
  const winEnergies: number[] = [];
  let peakAbs = 0;
  for (let w = 0; w < winCount; w++) {
    let sum = 0;
    const base = w * winSamples;
    for (let i = 0; i < winSamples; i++) {
      const abs = Math.abs(sampleAtLocal(base + i));
      sum += abs;
      if (abs > peakAbs) peakAbs = abs;
    }
    winEnergies.push(sum / winSamples);
  }
  // If the clip is shorter than one analysis window, we still need peakAbs.
  if (winCount === 0) {
    for (let i = 0; i < sampleCount; i++) {
      const abs = Math.abs(sampleAtLocal(i));
      if (abs > peakAbs) peakAbs = abs;
    }
  }
  winEnergies.sort((a, b) => a - b);
  const quietCount = Math.max(1, Math.floor(winEnergies.length * 0.1));
  let noiseFloor = 0;
  for (let i = 0; i < quietCount; i++) noiseFloor += winEnergies[i];
  noiseFloor = winEnergies.length > 0 ? noiseFloor / quietCount : 0;
  const threshold = Math.max(
    Math.round(noiseFloor * 5),
    Math.round(peakAbs * 0.05),
    120,
  );

  // 3 ms above threshold. 10 ms was too strict for AEC-gated speech whose
  // peaks come in short bursts — trim was failing to find start/end and
  // returning the whole clip (padding included). 3 ms still excludes single
  // sample clicks / DC transients while catching legitimate brief consonants.
  const runNeeded = Math.floor(sampleRate * 0.003);
  const pad = Math.floor(sampleRate * 0.25); // 250ms safety padding

  const sampleAt = (idx: number): number => {
    const lo = pcmBytes[idx * 2] ?? 0;
    const hi = pcmBytes[idx * 2 + 1] ?? 0;
    let v = lo | (hi << 8);
    if (v & 0x8000) v -= 0x10000;
    return v;
  };

  let start = -1;
  let run = 0;
  for (let i = 0; i < sampleCount; i++) {
    if (Math.abs(sampleAt(i)) >= threshold) {
      run++;
      if (run >= runNeeded) {
        start = i - run + 1;
        break;
      }
    } else {
      run = 0;
    }
  }

  let end = -1;
  run = 0;
  for (let i = sampleCount - 1; i >= 0; i--) {
    if (Math.abs(sampleAt(i)) >= threshold) {
      run++;
      if (run >= runNeeded) {
        end = i + run - 1;
        break;
      }
    } else {
      run = 0;
    }
  }

  if (start < 0 || end < 0 || end <= start) {
    return {
      bytes: pcmBytes,
      originalSamples: sampleCount,
      trimmedSamples: sampleCount,
    };
  }

  const trimmedStart = Math.max(0, start - pad);
  const trimmedEnd = Math.min(sampleCount - 1, end + pad);
  const trimmedSamples = trimmedEnd - trimmedStart + 1;
  if (trimmedSamples < Math.floor(sampleRate * 0.12)) {
    return {
      bytes: pcmBytes,
      originalSamples: sampleCount,
      trimmedSamples: sampleCount,
    };
  }

  return {
    bytes: pcmBytes.slice(trimmedStart * 2, (trimmedEnd + 1) * 2),
    originalSamples: sampleCount,
    trimmedSamples,
  };
}

function normalizeVadSegments(
  segments: Array<{ start: number; end: number }>,
  totalSamples: number,
  sampleRate = 16000,
): PcmSegment[] {
  if (totalSamples <= 0 || segments.length === 0) return [];

  const normalized: PcmSegment[] = [];
  for (const seg of segments) {
    const start = Math.max(0, Math.min(totalSamples - 1, Math.floor(seg.start)));
    const end = Math.max(start + 1, Math.min(totalSamples, Math.floor(seg.end)));
    if (end > start) normalized.push({ start, end });
  }
  if (normalized.length === 0) return [];

  normalized.sort((a, b) => a.start - b.start);
  const merged: PcmSegment[] = [];
  const mergeGapSamples = Math.floor(sampleRate * 0.12); // merge close chunks
  for (const seg of normalized) {
    const last = merged[merged.length - 1];
    if (!last || seg.start > last.end + mergeGapSamples) {
      merged.push({ ...seg });
    } else {
      last.end = Math.max(last.end, seg.end);
    }
  }
  return merged;
}

function extractPcmBySegments(
  pcmBytes: number[],
  segments: PcmSegment[],
): number[] {
  if (segments.length === 0) return pcmBytes;

  const slices: number[][] = [];
  let totalBytes = 0;
  for (const seg of segments) {
    const part = pcmBytes.slice(seg.start * 2, seg.end * 2);
    if (part.length === 0) continue;
    slices.push(part);
    totalBytes += part.length;
  }
  if (slices.length === 0) return pcmBytes;

  const out = new Array<number>(totalBytes);
  let write = 0;
  for (const part of slices) {
    for (let i = 0; i < part.length; i++) out[write++] = part[i];
  }
  return out;
}

type TranscribeResult = {
  success: boolean;
  response?: string;
  confidence?: number;
  [k: string]: unknown;
};

/**
 * Self-healing transcribe with a config waterfall. Tries (in order):
 *   tier 0 = bare audio (no prompt, no options)
 *   tier 1 = audio + prompt
 *   tier 2 = audio + prompt + minimal safe options
 *
 * Starts at the latched `sttConfigTier` (default 0), promotes on failure.
 * First success latches that tier for all subsequent calls this session so
 * we don't re-try known-bad configs every mic press.
 */
async function transcribeWithWaterfall(
  stt: CactusSTTInstance,
  audio: string | number[],
  label: "file" | "pcm",
): Promise<TranscribeResult> {
  let lastErr: unknown;
  for (let tier = sttConfigTier; tier <= 2; tier++) {
    try {
      let result: TranscribeResult;
      if (tier === 0) {
        result = await stt.transcribe({ audio });
      } else if (tier === 1) {
        result = await stt.transcribe({ audio, prompt: STT_PROMPT });
      } else {
        result = await stt.transcribe({
          audio,
          prompt: STT_PROMPT,
          options: STT_MINIMAL_OPTIONS,
        });
      }
      if (tier !== sttConfigTier) {
        emit("stt:tier_promoted", "info", { from: sttConfigTier, to: tier, label });
        sttConfigTier = tier as 0 | 1 | 2;
      } else {
        emit("stt:tier_ok", "info", { tier, label });
      }
      return result;
    } catch (err) {
      lastErr = err;
      emit("stt:tier_fail", "warn", {
        tier,
        label,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error("All STT config tiers failed");
}

async function transcribeViaPcm(
  stt: CactusSTTInstance,
  wavPathOrUri: string,
  t0: number,
): Promise<{
  success: boolean;
  response?: string;
  confidence?: number;
  [k: string]: unknown;
}> {
  const { pcmBytes: rawPcmBytes, fmt, dataChunkOffset } =
    await extractPcmBytesFromWavUri(wavPathOrUri);
  emit("stt:wav_fmt", "info", fmt ?? {});
  const diag = diagnosePcm(rawPcmBytes);
  emit("stt:pcm_diag", "info", {
    dataChunkOffset,
    firstBytesHex: diag.firstBytesHex,
    peakAbs: diag.peakAbs,
    rms: diag.rms,
    rmsFirstSec: diag.rmsFirstSec,
    rmsMidSec: diag.rmsMidSec,
    rmsLastSec: diag.rmsLastSec,
    sampleCount: diag.sampleCount,
  });

  // Peak-normalize BEFORE VAD/trim. iOS voice-processing AEC frequently drops
  // the mic level 4–6x below normal, so the raw clip looks like silence to
  // whisper.cpp. Boosting to ~80% full-scale gives downstream thresholds a
  // signal they can actually segment.
  const normalized = normalizePcm16(rawPcmBytes);
  emit("stt:pcm_normalized", "info", {
    gain: Number(normalized.gain.toFixed(2)),
    prePeakAbs: normalized.prePeakAbs,
    postPeakAbs: normalized.postPeakAbs,
  });
  const pcmBytes = normalized.bytes;

  let vadFocusedBytes = pcmBytes;
  try {
    const audio = await getAudio();
    const vad = await audio.vad({
      audio: pcmBytes,
      options: {
        samplingRate: 16000,
        threshold: 0.5,
        negThreshold: 0.35,
        minSpeechDurationMs: 120,
        minSilenceDurationMs: 120,
        speechPadMs: 120,
        windowSizeSamples: 512,
      },
    });
    const totalSamples = Math.floor(pcmBytes.length / 2);
    const segments = normalizeVadSegments(vad.segments, totalSamples);
    if (segments.length > 0) {
      vadFocusedBytes = extractPcmBySegments(pcmBytes, segments);
    }
    const focusedSamples = Math.floor(vadFocusedBytes.length / 2);
    const speechSamples = segments.reduce((acc, s) => acc + (s.end - s.start), 0);
    emit("stt:vad", "info", {
      segments: segments.length,
      totalSamples,
      focusedSamples,
      speechMs: Math.round((speechSamples / 16000) * 1000),
      totalTimeMs:
        typeof vad.totalTime === "number" ? Math.round(vad.totalTime) : undefined,
      ramUsageMb:
        typeof vad.ramUsage === "number" ? Math.round(vad.ramUsage) : undefined,
    });
  } catch (vadErr) {
    emit("stt:vad_fail", "warn", {
      message: vadErr instanceof Error ? vadErr.message : String(vadErr),
    });
  }

  const trimmed = trimPcmSilence(vadFocusedBytes);
  emit("stt:pcm_trim", "info", {
    sourceSamples: Math.floor(vadFocusedBytes.length / 2),
    originalSamples: trimmed.originalSamples,
    trimmedSamples: trimmed.trimmedSamples,
    removedMs: Math.round(
      ((trimmed.originalSamples - trimmed.trimmedSamples) / 16000) * 1000,
    ),
  });

  if (trimmed.trimmedSamples < Math.floor(16000 * 0.12)) {
    emit("stt:no_speech_after_trim", "warn", {
      trimmedSamples: trimmed.trimmedSamples,
    });
    return { success: true, response: "", confidence: 0 };
  }

  emit("stt:transcribe_pcm", "info", {
    bytes: trimmed.bytes.length,
  });

  const result = await transcribeWithWaterfall(stt, trimmed.bytes, "pcm");
  emit("stt:transcribe_pcm_ok", "ok", {
    elapsedMs: Date.now() - t0,
  });
  return result;
}

// Whisper requires 16 kHz mono PCM. iOS HIGH_QUALITY preset records 44.1 kHz
// stereo m4a/AAC, which Cactus cannot decode → empty transcription every time.
// These options force the correct Whisper-compatible format.
const WHISPER_RECORDING_OPTIONS: Audio.RecordingOptions = {
  isMeteringEnabled: true,
  android: {
    extension: ".wav",
    outputFormat: Audio.AndroidOutputFormat.DEFAULT,
    audioEncoder: Audio.AndroidAudioEncoder.DEFAULT,
    sampleRate: 16000,
    numberOfChannels: 1,
    bitRate: 256000,
  },
  ios: {
    extension: ".wav",
    audioQuality: Audio.IOSAudioQuality.HIGH,
    sampleRate: 16000,
    numberOfChannels: 1,
    bitRate: 256000,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
    outputFormat: Audio.IOSOutputFormat.LINEARPCM,
  },
  web: {
    mimeType: "audio/wav",
    bitsPerSecond: 128000,
  },
};

interface UseAudioCaptureReturn {
  isRecording: boolean;
  audioLevel: number;
  transcript: string;
  error: string | null;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<string>;
}

export function useAudioCapture(): UseAudioCaptureReturn {
  const [isRecording, setIsRecording] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);

  const recordingRef = useRef<Audio.Recording | null>(null);
  const levelIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const startInFlightRef = useRef<boolean>(false);
  const stopInFlightRef = useRef<boolean>(false);

  const transcribeAudio = useCallback(async (uri: string): Promise<string> => {
    const t0 = Date.now();
    emit("stt:start", "info", {
      uri,
      mode: useGemmaAudio ? "gemma4-audio-in" : "whisper",
    });

    // Feature-flagged alternate path: skip Whisper entirely and pass the raw
    // WAV bytes to Gemma 4 E2B via cactus-react-native 1.13.1's audio param.
    // Dynamic import so the symbol doesn't drag Gemma's transcribe module into
    // the Whisper code path's bundle on every hot reload.
    if (useGemmaAudio) {
      try {
        const { transcribeWithGemma4 } = await import(
          "../lib/cactus/transcribeGemma"
        );
        const result = await transcribeWithGemma4(uri);
        const elapsedMs = Date.now() - t0;
        if (!result.success) {
          emit("stt:gemma_fail", "error", { elapsedMs });
          return "";
        }
        if (!result.text) {
          emit("stt:gemma_empty", "warn", { elapsedMs });
          return "";
        }
        if (isDegenerateTranscript(result.text)) {
          emit("stt:gemma_degenerate", "warn", {
            elapsedMs,
            preview: result.text.slice(0, 60),
          });
          return "";
        }
        emit("stt:gemma_ok", "ok", {
          elapsedMs,
          responseLen: result.text.length,
          preview: result.text.slice(0, 60),
        });
        return result.text;
      } catch (err) {
        emit("stt:gemma_exception", "error", {
          elapsedMs: Date.now() - t0,
          message: err instanceof Error ? err.message : String(err),
        });
        return "";
      }
    }

    try {
      const stt = await getSTT();
      const path = uri.replace(/^file:\/\//, "");

      // Diagnostic: verify the audio file actually exists + has a WAV header.
      // expo-av with IOSOutputFormat.LINEARPCM can write a CAF container even
      // with extension:".wav" — whisper.cpp then fails with an empty error
      // string because the file doesn't start with "RIFF".
      //
      // Expo SDK 54+ moved getInfoAsync/readAsStringAsync to the /legacy
      // subpath; the default export is the new File/Directory API.
      let headerIsWav = false;
      let headerIsCaf = false;
      let fileSizeBytes = 0;
      try {
        const info = await getInfoAsync(uri);
        fileSizeBytes =
          info.exists && "size" in info && typeof info.size === "number"
            ? info.size
            : 0;

        if (info.exists && fileSizeBytes > 4) {
          const headerB64 = await readAsStringAsync(uri, {
            encoding: "base64",
            length: 12,
            position: 0,
          });
          const headerBin = globalThis.atob
            ? globalThis.atob(headerB64)
            : Buffer.from(headerB64, "base64").toString("binary");
          const first4 = headerBin.slice(0, 4);
          const at8 = headerBin.slice(8, 12);
          headerIsWav = first4 === "RIFF" && at8 === "WAVE";
          headerIsCaf = first4 === "caff";
        }
      } catch (diagErr) {
        console.warn("[transcribeAudio] diagnostic read failed:", diagErr);
      }

      emit("stt:file", "info", {
        size: fileSizeBytes,
        isWav: headerIsWav,
        isCaf: headerIsCaf,
      });

      // Reject zero-length / absurdly small recordings before invoking STT —
      // whisper.cpp will return success=true with response="" for silence,
      // which is indistinguishable from a real failure downstream.
      if (fileSizeBytes > 0 && fileSizeBytes < 1024) {
        emit("stt:too_small", "warn", { size: fileSizeBytes });
        return "";
      }

      // If iOS wrote CAF instead of WAV, wrap a minimal RIFF header around
      // the raw PCM data and write a new .wav file. whisper.cpp's wav reader
      // needs "RIFF" + "WAVE" + "fmt " + "data" chunks.
      let effectivePath = path;
      if (headerIsCaf) {
        try {
          const wavPath = await rewrapCafAsWav(uri);
          effectivePath = wavPath;
          emit("stt:caf_rewrap", "ok", { wavPath });
        } catch (wrapErr) {
          emit("stt:caf_rewrap_fail", "warn", {
            message:
              wrapErr instanceof Error ? wrapErr.message : String(wrapErr),
          });
        }
      }

      let result;
      if (sttUsePcmOnly) {
        emit("stt:pcm_mode", "info", { reason: "prior fast file-path failure" });
        try {
          result = await transcribeViaPcm(stt, effectivePath, t0);
        } catch (pcmErr) {
          emit("stt:transcribe_pcm_fail", "warn", {
            message: pcmErr instanceof Error ? pcmErr.message : String(pcmErr),
          });
          return "";
        }
      } else {
        try {
          result = await transcribeWithWaterfall(stt, effectivePath, "file");
        } catch (transcribeErr) {
          const errMsg =
            transcribeErr instanceof Error
              ? transcribeErr.message
              : String(transcribeErr);
          const elapsedMs = Date.now() - t0;
          const looksLikeFastFilePathFail =
            elapsedMs < 100 ||
            /Cactus transcribe failed:\s*$/i.test(errMsg) ||
            /missing/i.test(errMsg) ||
            /no such file/i.test(errMsg);

          if (!looksLikeFastFilePathFail) {
            throw transcribeErr;
          }

          emit("stt:transcribe_fast_fail", "warn", {
            elapsedMs,
            message: errMsg,
            note: "Switching to PCM-only STT path for this session",
          });
          sttUsePcmOnly = true;
          try {
            result = await transcribeViaPcm(stt, effectivePath, t0);
          } catch (pcmErr) {
            emit("stt:transcribe_pcm_fail", "warn", {
              message: pcmErr instanceof Error ? pcmErr.message : String(pcmErr),
            });
            return "";
          }
        }
      }

      if (!result) {
        emit("stt:no_result", "warn", { elapsedMs: Date.now() - t0 });
        return "";
      }

      const elapsedMs = Date.now() - t0;
      const responseLen = result.response?.length ?? 0;
      const confidence =
        typeof result.confidence === "number" ? result.confidence : undefined;

      if (!result.success) {
        emit("stt:fail", "error", {
          elapsedMs,
          responseLen,
          confidence,
          result: result as unknown as Record<string, unknown>,
        });
        return "";
      }

      const transcript = result.response ?? "";
      if (
        (confidence !== undefined && confidence < 0.7) ||
        isDegenerateTranscript(transcript)
      ) {
        emit("stt:low_quality", "warn", {
          elapsedMs,
          responseLen,
          confidence,
          preview: transcript.slice(0, 60),
        });
        return "";
      }

      if (responseLen === 0) {
        emit("stt:empty", "warn", { elapsedMs });
      } else {
        emit("stt:ok", "ok", {
          elapsedMs,
          responseLen,
          confidence,
          preview: transcript.slice(0, 60),
        });
      }
      return transcript;
    } catch (err) {
      emit("stt:exception", "error", {
        elapsedMs: Date.now() - t0,
        message: err instanceof Error ? err.message : String(err),
      });
      return "";
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (levelIntervalRef.current) {
        clearInterval(levelIntervalRef.current);
        levelIntervalRef.current = null;
      }
      if (recordingRef.current) {
        // Unmount cleanup: fire-and-forget with suppressed error — recording
        // may already be stopped, and we cannot await in a sync cleanup.
        void recordingRef.current.stopAndUnloadAsync().catch(() => {});
        recordingRef.current = null;
      }
    };
  }, []);

  const startRecording = useCallback(async () => {
    emit("rec:start_request", "info");
    if (startInFlightRef.current || recordingRef.current) {
      emit("rec:start_noop", "warn", { reason: "already recording or starting" });
      return;
    }
    startInFlightRef.current = true;
    try {
      setError(null);
      setAudioLevel(0);

      // Request permissions
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== "granted") {
        emit("rec:permission_denied", "error", { status });
        setError("Microphone permission denied");
        return;
      }
      emit("rec:permission_ok", "ok");

      // Force AVAudioSession deactivation between any prior TTS playback and
      // the upcoming recording. expo-av's API can only set PlayAndRecord
      // category when recording, so we can't avoid that; instead we toggle
      // the whole AV subsystem off+on to tear down the voice-processed output
      // unit iOS Samantha (expo-speech) leaves active. Without this, the
      // input chain inherits AEC/ducking state and gates out the user's voice
      // → Whisper receives near-silent PCM → silence-attractor garbage
      // ("ananana", "---"). Short pause gives the AU graph time to drain.
      await Audio.setIsEnabledAsync(false);
      await new Promise((r) => setTimeout(r, 100));
      await Audio.setIsEnabledAsync(true);

      // Configure audio mode
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      // Start recording — 16 kHz mono PCM (Whisper-required format).
      const { recording } = await Audio.Recording.createAsync(
        WHISPER_RECORDING_OPTIONS,
      );
      emit("rec:recording", "ok");

      // If the component unmounted while createAsync was in flight, stop the
      // recording we just created and bail out — otherwise we leak a native
      // recorder that nothing will ever stop.
      if (!isMountedRef.current) {
        void recording.stopAndUnloadAsync().catch(() => {});
        return;
      }

      recordingRef.current = recording;
      setIsRecording(true);

      // Monitor audio levels for waveform visualization
      levelIntervalRef.current = setInterval(async () => {
        if (recordingRef.current) {
          const status = await recordingRef.current.getStatusAsync();
          if (status.isRecording && status.metering !== undefined) {
            // Convert dB to 0-1 scale
            const normalized = Math.max(
              0,
              Math.min(1, (status.metering + 60) / 60),
            );
            setAudioLevel(normalized);
          }
        }
      }, 100);
    } catch (err) {
      emit("rec:start_error", "error", {
        message: err instanceof Error ? err.message : String(err),
      });
      setError(
        err instanceof Error ? err.message : "Failed to start recording",
      );
    } finally {
      startInFlightRef.current = false;
    }
  }, []);

  const stopRecording = useCallback(async (): Promise<string> => {
    emit("rec:stop_request", "info");
    if (stopInFlightRef.current) {
      emit("rec:stop_noop", "warn", { reason: "stop already in flight" });
      return "";
    }
    stopInFlightRef.current = true;
    try {
      const stopRequestedAt = Date.now();
      if (levelIntervalRef.current) {
        clearInterval(levelIntervalRef.current);
        levelIntervalRef.current = null;
      }

      const recording = recordingRef.current;
      if (!recording) {
        emit("rec:stop_noop", "warn", { reason: "no active recording" });
        return "";
      }
      // Null the ref BEFORE the async stop so a concurrent unmount cleanup or
      // repeated stopRecording() call can't double-stop the same native object.
      recordingRef.current = null;

      setIsRecording(false);
      setAudioLevel(0);

      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      emit("rec:stopped", "info", {
        stopLatencyMs: Date.now() - stopRequestedAt,
      });

      // Restore playback-capable audio session so Speech.speak() is audible.
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
      });

      if (!uri) {
        setError("No audio recorded");
        return "";
      }

      // Fire-and-forget: mirror the capture into Documents/captures/ so the
      // DiagOverlay share button can AirDrop it for desktop playback. Failure
      // must not block transcription.
      void persistLastCapture(uri);

      // Transcribe using Cactus STT
      const text = await transcribeAudio(uri);

      if (!text.trim()) {
        setError(
          "Didn't catch that — tap and hold the mic, then speak clearly.",
        );
        return "";
      }

      setTranscript(text);
      return text;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stop recording");
      return "";
    } finally {
      stopInFlightRef.current = false;
    }
  }, [transcribeAudio]);

  return {
    isRecording,
    audioLevel,
    transcript,
    error,
    startRecording,
    stopRecording,
  };
}
