/**
 * Centralized model manager for the Tavril 3-model on-device pipeline.
 *
 * Pipeline order (must stay sequential — 4 GB RAM is tight on iPhone 13):
 *   1. Whisper-small  — STT
 *   2. FunctionGemma-270M — fast tool routing (~50 ms)
 *   3. Gemma 4 E2B   — response generation + vision
 *
 * Only one model is initialised at a time to avoid OOM. Models are lazily
 * init'd on first use but downloaded eagerly via initializeModels().
 */

import { CactusLM } from 'cactus-react-native';
import { CactusSTT } from 'cactus-react-native';

// ---------------------------------------------------------------------------
// Model identifiers — Cactus registry uses the slug (no org prefix).
// ---------------------------------------------------------------------------

/** Cactus registry slug for Whisper-small. */
export const WHISPER_MODEL_ID = 'whisper-small';

/**
 * Cactus registry slug for FunctionGemma-270M.
 * The exact slug that resolves in the Cactus Compute HuggingFace registry.
 */
export const FUNCTION_GEMMA_MODEL_ID = 'functiongemma-270m-it';

/** Cactus registry slug for Gemma 4 E2B. */
export const GEMMA4_MODEL_ID = 'gemma-4-e2b-it';

// ---------------------------------------------------------------------------
// Download-progress callback shape
// ---------------------------------------------------------------------------

export type ModelDownloadProgress = {
  modelId: string;
  progress: number; // 0.0 – 1.0
};

export type ProgressCallback = (update: ModelDownloadProgress) => void;

// ---------------------------------------------------------------------------
// Singleton handles
// ---------------------------------------------------------------------------

let _whisper: CactusSTT | null = null;
let _functionGemma: CactusLM | null = null;
let _gemma4: CactusLM | null = null;

let _initialized = false;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Downloads all 3 models sequentially and marks the manager as ready.
 * Must be called once at app startup before any inference.
 *
 * Downloads are sequential (not parallel) to stay within iPhone 13 RAM
 * and bandwidth constraints during a live demo.
 */
export async function initializeModels(
  onProgress?: ProgressCallback
): Promise<void> {
  // --- Whisper-small ---
  _whisper = new CactusSTT({ model: WHISPER_MODEL_ID });
  await _whisper.download({
    onProgress: (p) =>
      onProgress?.({ modelId: WHISPER_MODEL_ID, progress: p }),
  });

  // --- FunctionGemma-270M ---
  // int8 quantization is the correct size for this model per Cactus exceptions list.
  _functionGemma = new CactusLM({
    model: FUNCTION_GEMMA_MODEL_ID,
    options: { quantization: 'int8' },
  });
  await _functionGemma.download({
    onProgress: (p) =>
      onProgress?.({ modelId: FUNCTION_GEMMA_MODEL_ID, progress: p }),
  });

  // --- Gemma 4 E2B ---
  _gemma4 = new CactusLM({
    model: GEMMA4_MODEL_ID,
    options: { quantization: 'int4' },
  });
  await _gemma4.download({
    onProgress: (p) =>
      onProgress?.({ modelId: GEMMA4_MODEL_ID, progress: p }),
  });

  _initialized = true;
}

/** Returns the Whisper-small STT handle.  Throws if not yet initialized. */
export function getWhisper(): CactusSTT {
  if (!_whisper) {
    throw new Error(
      'Model manager not initialized. Call initializeModels() first.'
    );
  }
  return _whisper;
}

/** Returns the FunctionGemma-270M routing handle. Throws if not yet initialized. */
export function getFunctionGemma(): CactusLM {
  if (!_functionGemma) {
    throw new Error(
      'Model manager not initialized. Call initializeModels() first.'
    );
  }
  return _functionGemma;
}

/** Returns the Gemma 4 E2B generation handle. Throws if not yet initialized. */
export function getGemma4(): CactusLM {
  if (!_gemma4) {
    throw new Error(
      'Model manager not initialized. Call initializeModels() first.'
    );
  }
  return _gemma4;
}

/** Whether initializeModels() has completed successfully. */
export function isModelsReady(): boolean {
  return _initialized;
}

/**
 * Destroys all model instances and frees native memory.
 * Call when the app is backgrounded or torn down.
 */
export async function destroyAll(): Promise<void> {
  const cleanups: Promise<void>[] = [];

  if (_whisper) {
    cleanups.push(_whisper.destroy());
    _whisper = null;
  }
  if (_functionGemma) {
    cleanups.push(_functionGemma.destroy());
    _functionGemma = null;
  }
  if (_gemma4) {
    cleanups.push(_gemma4.destroy());
    _gemma4 = null;
  }

  await Promise.all(cleanups);
  _initialized = false;
}
