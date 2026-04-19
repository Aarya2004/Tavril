/**
 * modelManager.ts — orchestrates the 3-model download flow for Tavril.
 *
 * Uses the Cactus SDK's native download API (CactusLM.download /
 * CactusSTT.download) so downloads go through Cactus's CDN with native
 * resume, integrity verification, and on-device storage management.
 * No raw HuggingFace URLs needed — the SDK resolves them from its registry.
 *
 * CactusFileSystem is imported from cactus-react-native's internal native
 * module. It is the same object used internally by CactusLM/CactusSTT and
 * is the authoritative source for on-device model existence.
 *
 * Download order: Whisper → FunctionGemma → Gemma 4
 * Sequential to respect RAM constraints on iPhone 13 (matching models.ts).
 */

import { CactusLM, CactusSTT } from "cactus-react-native";
// CactusFileSystem is not re-exported from the public index but IS available
// as a named export from the native sub-path used internally by the SDK.
// We use the same module alias that CactusLM uses at runtime.
import { CactusFileSystem } from "cactus-react-native/lib/module/native";
import {
  documentDirectory,
  deleteAsync,
  getInfoAsync,
} from "expo-file-system/legacy";
import {
  MODELS,
  ModelKey,
  cactusModelName,
  TOTAL_SIZE_BYTES,
} from "./modelPaths";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ModelStatus = "missing" | "downloading" | "ready" | "error";

export interface DownloadProgress {
  /** Which model this update is for. */
  modelKey: ModelKey;
  /** 0.0 – 1.0 as reported by the Cactus SDK. */
  fraction: number;
  /** Estimated bytes downloaded (derived from known size × fraction). */
  bytesDownloaded: number;
  /** Total bytes for this model. */
  bytesTotal: number;
}

export type StatusSnapshot = Record<ModelKey, ModelStatus>;

// Re-export so callers don't need a second import.
export { TOTAL_SIZE_BYTES };

// ---------------------------------------------------------------------------
// Download order — sequential (RAM budget).
// ---------------------------------------------------------------------------

const DOWNLOAD_ORDER: ModelKey[] = ["whisper", "functionGemma", "gemma4"];

// ---------------------------------------------------------------------------
// ModelManager
// ---------------------------------------------------------------------------

export class ModelManager {
  private statusMap = new Map<ModelKey, ModelStatus>();

  /**
   * Checks the Cactus on-device store for each model and returns a snapshot.
   * Mid-flight "downloading" status is preserved without hitting disk.
   */
  async getStatusAll(): Promise<StatusSnapshot> {
    const entries = await Promise.all(
      (Object.keys(MODELS) as ModelKey[]).map(async (key) => {
        const current = this.statusMap.get(key);
        // Preserve transient states without re-hitting disk.
        if (current === "downloading" || current === "error") {
          return [key, current] as const;
        }
        const exists = await this.checkExists(key);
        const status: ModelStatus = exists ? "ready" : "missing";
        this.statusMap.set(key, status);
        return [key, status] as const;
      }),
    );
    return Object.fromEntries(entries) as StatusSnapshot;
  }

  /**
   * Downloads all models that are not yet on-device, in the fixed order.
   * Fires `onProgress` for each progress tick from the Cactus native layer.
   * Skips models that are already present (100% progress fired immediately).
   * Throws on the first failure — callers should surface the error to users.
   */
  async downloadAll(
    onProgress: (progress: DownloadProgress) => void,
  ): Promise<void> {
    for (const key of DOWNLOAD_ORDER) {
      const alreadyReady = await this.checkExists(key);
      if (alreadyReady) {
        this.statusMap.set(key, "ready");
        onProgress({
          modelKey: key,
          fraction: 1,
          bytesDownloaded: MODELS[key].sizeBytes,
          bytesTotal: MODELS[key].sizeBytes,
        });
        continue;
      }

      this.statusMap.set(key, "downloading");
      try {
        await this.downloadOne(key, onProgress);
        this.statusMap.set(key, "ready");
      } catch (err) {
        this.statusMap.set(key, "error");
        throw err;
      }
    }
  }

  /**
   * Returns true when every model is present on-device.
   * Cheap to call on app launch.
   */
  async areAllReady(): Promise<boolean> {
    const checks = await Promise.all(
      (Object.keys(MODELS) as ModelKey[]).map((key) => this.checkExists(key)),
    );
    return checks.every(Boolean);
  }

  /**
   * Nuke ALL on-device Cactus models (Documents/cactus/).
   *
   * CRITICAL: Cactus's native `modelExists` only checks whether the folder
   * exists, NOT whether all model files are present + valid. A previous
   * crashed unzip leaves a partial folder that Cactus then treats as
   * "already downloaded" — subsequent downloads are skipped, subsequent
   * inits crash with NSCocoaErrorDomain 516 or similar.
   *
   * This method lets users force a clean re-download from a failed state.
   * Called by the "Force re-download" button in ModelDownload.
   */
  async forceCleanReinstall(): Promise<void> {
    this.statusMap.clear();
    if (!documentDirectory) return;
    const cactusDir = `${documentDirectory}cactus`;
    try {
      const info = await getInfoAsync(cactusDir);
      if (info.exists) {
        await deleteAsync(cactusDir, { idempotent: true });
      }
    } catch {
      // Best-effort — if the wipe fails the user can still manually
      // uninstall the app to reset.
    }
  }

  // -------------------------------------------------------------------------
  // Private
  // -------------------------------------------------------------------------

  private async checkExists(key: ModelKey): Promise<boolean> {
    try {
      return await CactusFileSystem.modelExists(cactusModelName(key));
    } catch {
      // Treat native errors on fresh install as "not downloaded".
      return false;
    }
  }

  private async downloadOne(
    key: ModelKey,
    onProgress: (progress: DownloadProgress) => void,
  ): Promise<void> {
    const model = MODELS[key];

    const progressHandler = (fraction: number) => {
      onProgress({
        modelKey: key,
        fraction,
        bytesDownloaded: Math.round(fraction * model.sizeBytes),
        bytesTotal: model.sizeBytes,
      });
    };

    if (key === "whisper") {
      const stt = new CactusSTT({
        model: model.cactusSlug,
        options: { quantization: model.quantization },
      });
      await stt.download({ onProgress: progressHandler });
    } else {
      const lm = new CactusLM({
        model: model.cactusSlug,
        options: { quantization: model.quantization },
      });
      await lm.download({ onProgress: progressHandler });
    }
  }
}

// Singleton — one manager instance shared across the app.
export const modelManager = new ModelManager();
