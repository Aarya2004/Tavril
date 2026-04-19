/**
 * modelPaths.ts — canonical model definitions for the Tavril 3-model pipeline.
 *
 * Pure data module — no native imports. This makes it safe to import in tests
 * without any native bridging. All Cactus SDK calls are in modelManager.ts.
 *
 * Model slugs MUST match the Cactus Compute HuggingFace registry exactly.
 * Confirmed against src/lib/cactus/models.ts constants.
 */

// ---------------------------------------------------------------------------
// Model definitions
// ---------------------------------------------------------------------------

export const MODELS = {
  gemma4: {
    /** Cactus registry slug — resolved to Cactus CDN by the SDK. */
    cactusSlug: "gemma-4-e2b-it",
    /** Quantization tier — int4 for the large multimodal model (RAM budget). */
    quantization: "int4" as const,
    /** Human-readable name shown in download UI. */
    displayName: "Gemma 4 E2B",
    /** Feature role label shown per card. */
    role: "Multimodal reasoning",
    /** Approximate download size in bytes (int4 quant). Shown as MB in UI. */
    sizeBytes: 1_500_000_000,
  },
  whisper: {
    cactusSlug: "whisper-small",
    quantization: "int8" as const,
    displayName: "Whisper Small",
    role: "Voice transcription",
    sizeBytes: 240_000_000,
  },
  functionGemma: {
    cactusSlug: "functiongemma-270m-it",
    quantization: "int8" as const,
    displayName: "FunctionGemma 270M",
    role: "Tool routing",
    sizeBytes: 200_000_000,
  },
} as const;

export type ModelKey = keyof typeof MODELS;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Derives the Cactus internal model name (e.g. "gemma-4-e2b-it-int4") from
 * the slug + quantization. Mirrors CactusLM.getModelName() logic exactly.
 */
export function cactusModelName(key: ModelKey): string {
  const m = MODELS[key];
  return `${m.cactusSlug}-${m.quantization}`;
}

/**
 * Total estimated download size across all models, in bytes.
 */
export const TOTAL_SIZE_BYTES = Object.values(MODELS).reduce(
  (sum, m) => sum + m.sizeBytes,
  0,
);


/**
 * Checks whether all model weights have been downloaded and are ready.
 * Guards useTavril before calling any Cactus inference.
 * Tests mock this via jest.mock('../lib/modelDownload/modelPaths').
 */
export async function allModelsDownloaded(): Promise<boolean> {
  try {
    const { modelManager } = await import('./modelManager');
    return await modelManager.areAllReady();
  } catch {
    return false;
  }
}
