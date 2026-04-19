/**
 * speak() — unified voice output with cloud-TTS upgrade + offline fallback.
 *
 * Priority chain:
 *   1. OpenAI TTS (voice="nova") via /v1/audio/speech — saves mp3 to cache,
 *      plays via expo-av. Demo-quality. Requires EXPO_PUBLIC_OPENAI_API_KEY.
 *   2. expo-speech with best available iOS voice (Ava/Evan Enhanced if
 *      downloaded, else Samantha-compact).
 *
 * The chain is robust: if OpenAI call fails (no key, offline, rate limit),
 * we transparently fall back to expo-speech. Cache avoids re-downloading
 * the same mp3 on repeated speaks.
 */

import * as Speech from "expo-speech";
import { Audio, AVPlaybackStatus } from "expo-av";
import { resolveBestVoiceId, getCachedVoiceId } from "./selectVoice";
import { emit } from "../diag/diag";

const OPENAI_TTS_URL = "https://api.openai.com/v1/audio/speech";
const OPENAI_VOICE = "nova"; // warm female; alternatives: shimmer, alloy, echo
const OPENAI_MODEL = "tts-1"; // 'tts-1-hd' is higher quality but 2x latency
const CACHE_PREFIX = "tavril-tts-";

type SpeakOptions = {
  onStart?: () => void;
  onDone?: () => void;
  onError?: (err: unknown) => void;
  /** Force offline voice. Useful for background ambient messages. */
  preferOffline?: boolean;
};

/**
 * Active sound reference so stop() can interrupt cleanly.
 */
let activeSound: Audio.Sound | null = null;
let activeWasCloud = false;

async function getOpenAIApiKey(): Promise<string | null> {
  // Expo resolves EXPO_PUBLIC_* vars at bundle time into process.env.
  const key =
    (globalThis as unknown as { process?: { env?: Record<string, string> } })
      .process?.env?.EXPO_PUBLIC_OPENAI_API_KEY ?? null;
  // OpenAI secret keys are 51+ chars and start with "sk-". Accept only values
  // that match this shape — prevents placeholder strings like "your-key-here"
  // from triggering a doomed API call (and surfacing raw 401 bodies in logs).
  if (!key) return null;
  if (!key.startsWith("sk-") || key.length < 20) return null;
  return key;
}

/**
 * Hash a string into a short, filesystem-safe cache key. Combines a 32-bit
 * rolling hash with the string length to dramatically reduce collision
 * probability — two different strings sharing both hash AND length is
 * vanishingly unlikely for the volume of TTS we generate in a session.
 */
function hashText(text: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  return `${Math.abs(hash)}-${text.length}`;
}

async function fetchOpenAITTS(text: string): Promise<string | null> {
  const apiKey = await getOpenAIApiKey();
  if (!apiKey) return null;

  try {
    const FileSystem = await import("expo-file-system/legacy");
    const cacheDir =
      (FileSystem as { cacheDirectory?: string }).cacheDirectory ?? "";
    const filename = `${CACHE_PREFIX}${hashText(text)}.mp3`;
    const cachePath = `${cacheDir}${filename}`;

    // Cache hit — skip network.
    const existing = await FileSystem.getInfoAsync(cachePath);
    if (
      existing.exists &&
      "size" in existing &&
      existing.size &&
      existing.size > 1024
    ) {
      return cachePath;
    }

    const resp = await fetch(OPENAI_TTS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        voice: OPENAI_VOICE,
        input: text,
        response_format: "mp3",
      }),
    });

    if (!resp.ok) {
      console.warn(
        "[speak] OpenAI TTS failed:",
        resp.status,
        await resp.text(),
      );
      return null;
    }

    // React Native fetch returns Blob-less body — read as base64 via arrayBuffer.
    const arr = await resp.arrayBuffer();
    const bytes = new Uint8Array(arr);
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode.apply(null, Array.from(chunk) as number[]);
    }
    const b64 = globalThis.btoa
      ? globalThis.btoa(binary)
      : Buffer.from(binary, "binary").toString("base64");

    await FileSystem.writeAsStringAsync(cachePath, b64, {
      encoding: "base64",
    });
    return cachePath;
  } catch (err) {
    console.warn("[speak] OpenAI TTS error:", err);
    return null;
  }
}

async function playMp3(
  path: string,
  onDone?: () => void,
  onError?: (err: unknown) => void,
): Promise<void> {
  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
    });
    const { sound } = await Audio.Sound.createAsync(
      { uri: path },
      { shouldPlay: true },
    );
    activeSound = sound;
    activeWasCloud = true;
    let settled = false;
    const settle = (ok: boolean, err?: unknown): void => {
      if (settled) return;
      settled = true;
      void sound.unloadAsync();
      if (activeSound === sound) {
        activeSound = null;
        activeWasCloud = false;
      }
      if (ok) onDone?.();
      else onError?.(err);
    };
    sound.setOnPlaybackStatusUpdate((status: AVPlaybackStatus) => {
      if (!status.isLoaded) {
        // Unload-error variant: the sound became un-loaded with an error.
        // Treat this as playback failure so the caller can fall back.
        const maybeErr = (status as { error?: string }).error;
        if (maybeErr) settle(false, new Error(maybeErr));
        return;
      }
      if (status.didJustFinish) {
        settle(true);
      }
    });
  } catch (err) {
    onError?.(err);
  }
}

function speakOffline(text: string, options?: SpeakOptions): void {
  const voice = getCachedVoiceId() ?? undefined;
  emit("tts:offline", "info", {
    voiceId: voice ?? "system-default",
    len: text.length,
  });
  // Slightly brighter pitch + natural rate — best tuning for compact iOS
  // voices on stage (less "robot", more "assistant"). Enhanced voices
  // auto-adjust so these values are safe across the quality tiers.
  Speech.speak(text, {
    language: "en-US",
    voice,
    pitch: 1.05,
    rate: 0.92,
    onStart: () => {
      emit("tts:start", "ok");
      options?.onStart?.();
    },
    onDone: () => {
      emit("tts:done", "ok");
      options?.onDone?.();
    },
    onError: (err) => {
      emit("tts:error", "error", {
        message: err instanceof Error ? err.message : String(err),
      });
      options?.onError?.(err);
    },
  });
}

/**
 * Main entrypoint. Prefers cloud-TTS (nova voice), falls back to expo-speech.
 *
 * Overlap policy: each call stops any currently-playing speech before
 * starting. Without this a rapid re-invocation (e.g. during user input
 * changes) would stack multiple voices on top of each other.
 */
export async function speak(
  text: string,
  options: SpeakOptions = {},
): Promise<void> {
  if (!text || !text.trim()) return;

  // Stop any in-flight speech so rapid speak() calls don't overlap.
  await stopSpeaking();

  // Warm cache of best iOS voice (no-op if already warmed).
  void resolveBestVoiceId();

  if (options.preferOffline) {
    // onStart is fired by Speech.speak on the offline path.
    speakOffline(text, options);
    return;
  }

  const mp3Path = await fetchOpenAITTS(text);
  if (mp3Path) {
    // Only fire onStart for the cloud path — the offline fallback inside
    // the error callback below will route onStart through Speech.speak so
    // it fires exactly once per successful speak() invocation.
    options.onStart?.();
    await playMp3(mp3Path, options.onDone, (err) => {
      console.warn(
        "[speak] mp3 play failed, falling back to expo-speech:",
        err,
      );
      // Do NOT re-fire options.onStart here — we already fired it above.
      // Pass a slimmed options with onStart removed so Speech.speak doesn't
      // trigger a second onStart.
      const { onStart: _unused, ...rest } = options;
      speakOffline(text, rest);
    });
    return;
  }

  // Cloud unavailable → offline (onStart will fire inside Speech.speak).
  speakOffline(text, options);
}

/**
 * Stop any active speech (cloud mp3 OR expo-speech).
 */
export async function stopSpeaking(): Promise<void> {
  try {
    Speech.stop();
  } catch {
    // expo-speech throws if nothing is playing on some platforms; ignore.
  }
  if (activeSound) {
    const snapshot = activeSound;
    activeSound = null;
    activeWasCloud = false;
    try {
      await snapshot.stopAsync();
      await snapshot.unloadAsync();
    } catch {
      // swallow — may already be unloaded.
    }
  }
}

/** Expose whether the last speak used cloud TTS (for telemetry / debug). */
export function lastSpeakUsedCloud(): boolean {
  return activeWasCloud;
}
