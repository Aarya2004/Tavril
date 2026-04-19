/**
 * modelManager.test.ts — unit tests for ModelManager orchestration.
 *
 * The Cactus native layer is mocked via jest.mock so tests run in Node.
 * CactusFileSystem.modelExists controls the "already downloaded" gate.
 * CactusLM/CactusSTT download() stubs record call counts and fire progress.
 */

import { ModelManager } from "../modelManager";
import { MODELS, ModelKey, TOTAL_SIZE_BYTES } from "../modelPaths";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockModelExists = jest.fn<Promise<boolean>, [string]>();
const mockLMDownload = jest.fn<
  Promise<void>,
  [{ onProgress?: (p: number) => void }]
>();
const mockSTTDownload = jest.fn<
  Promise<void>,
  [{ onProgress?: (p: number) => void }]
>();

jest.mock("cactus-react-native", () => ({
  CactusLM: jest.fn().mockImplementation(() => ({
    download: (params: { onProgress?: (p: number) => void }) =>
      mockLMDownload(params),
  })),
  CactusSTT: jest.fn().mockImplementation(() => ({
    download: (params: { onProgress?: (p: number) => void }) =>
      mockSTTDownload(params),
  })),
}));

// modelManager.ts imports CactusFileSystem from the native sub-path.
// We route it through the same mockModelExists so tests control existence checks.
jest.mock("cactus-react-native/lib/module/native", () => ({
  CactusFileSystem: {
    modelExists: (...args: [string]) => mockModelExists(...args),
  },
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function allMissing() {
  mockModelExists.mockResolvedValue(false);
}

function allReady() {
  mockModelExists.mockResolvedValue(true);
}

function modelReady(slug: string) {
  mockModelExists.mockImplementation(async (name) =>
    name.startsWith(slug) ? true : false,
  );
}

function noopDownload(
  mock: jest.MockedFunction<
    (params: { onProgress?: (p: number) => void }) => Promise<void>
  >,
) {
  mock.mockImplementation(async ({ onProgress } = {}) => {
    onProgress?.(0.5);
    onProgress?.(1.0);
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  jest.clearAllMocks();
  noopDownload(mockLMDownload);
  noopDownload(mockSTTDownload);
});

describe("ModelManager.getStatusAll", () => {
  it("should report all models as missing when none are on-device", async () => {
    allMissing();
    const mgr = new ModelManager();
    const snapshot = await mgr.getStatusAll();

    expect(snapshot.gemma4).toBe("missing");
    expect(snapshot.whisper).toBe("missing");
    expect(snapshot.functionGemma).toBe("missing");
  });

  it("should report all models as ready when all are on-device", async () => {
    allReady();
    const mgr = new ModelManager();
    const snapshot = await mgr.getStatusAll();

    expect(snapshot.gemma4).toBe("ready");
    expect(snapshot.whisper).toBe("ready");
    expect(snapshot.functionGemma).toBe("ready");
  });

  it("should preserve downloading status mid-flight without re-checking disk", async () => {
    allMissing();
    const mgr = new ModelManager();
    // Manually inject a mid-flight status.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (mgr as any).statusMap.set("gemma4", "downloading");

    const snapshot = await mgr.getStatusAll();
    // Should remain downloading, not flip to missing.
    expect(snapshot.gemma4).toBe("downloading");
  });
});

describe("ModelManager.downloadAll", () => {
  it("should skip models that are already on-device", async () => {
    allReady();
    const mgr = new ModelManager();
    const progressCalls: ModelKey[] = [];

    await mgr.downloadAll((p) => progressCalls.push(p.modelKey));

    // download() on CactusLM/STT should never be called.
    expect(mockLMDownload).not.toHaveBeenCalled();
    expect(mockSTTDownload).not.toHaveBeenCalled();
    // But onProgress should fire once per model (100% for cached).
    expect(progressCalls).toEqual(["whisper", "functionGemma", "gemma4"]);
  });

  it("should download all models when all are missing", async () => {
    allMissing();
    const mgr = new ModelManager();

    await mgr.downloadAll(() => {});

    // STT for whisper, LM for the other two.
    expect(mockSTTDownload).toHaveBeenCalledTimes(1);
    expect(mockLMDownload).toHaveBeenCalledTimes(2);
  });

  it("should fire progress callbacks with correct modelKey and bytesTotal", async () => {
    allMissing();
    const mgr = new ModelManager();
    const received: Array<{
      key: ModelKey;
      fraction: number;
      bytesTotal: number;
    }> = [];

    await mgr.downloadAll((p) => {
      received.push({
        key: p.modelKey,
        fraction: p.fraction,
        bytesTotal: p.bytesTotal,
      });
    });

    // Each missing model fires at least a 0.5 and 1.0 update.
    const whisperUpdates = received.filter((r) => r.key === "whisper");
    expect(whisperUpdates.length).toBeGreaterThanOrEqual(1);
    expect(whisperUpdates[whisperUpdates.length - 1].fraction).toBe(1.0);
    expect(whisperUpdates[0].bytesTotal).toBe(MODELS.whisper.sizeBytes);

    const gemmaUpdates = received.filter((r) => r.key === "gemma4");
    expect(gemmaUpdates[0].bytesTotal).toBe(MODELS.gemma4.sizeBytes);
  });

  it("should mark model as error and re-throw when download fails", async () => {
    allMissing();
    mockSTTDownload.mockRejectedValueOnce(new Error("Network timeout"));
    const mgr = new ModelManager();

    await expect(mgr.downloadAll(() => {})).rejects.toThrow("Network timeout");

    const snapshot = await mgr.getStatusAll();
    // Whisper (STT) was the first in sequence — it should be errored.
    expect(snapshot.whisper).toBe("error");
  });

  it("should report bytesDownloaded as fraction * sizeBytes", async () => {
    allMissing();
    const mgr = new ModelManager();
    const received: number[] = [];

    // Override LM download to fire a mid-point progress.
    mockSTTDownload.mockImplementation(async ({ onProgress } = {}) => {
      onProgress?.(0.25);
    });
    mockLMDownload.mockImplementation(async () => {});

    await mgr.downloadAll((p) => {
      if (p.modelKey === "whisper") received.push(p.bytesDownloaded);
    });

    expect(received[0]).toBe(Math.round(0.25 * MODELS.whisper.sizeBytes));
  });
});

describe("ModelManager.areAllReady", () => {
  it("should return true when all models exist on-device", async () => {
    allReady();
    const mgr = new ModelManager();
    expect(await mgr.areAllReady()).toBe(true);
  });

  it("should return false when any model is missing", async () => {
    // whisper missing, others present
    mockModelExists.mockImplementation(async (name) =>
      name.startsWith("whisper") ? false : true,
    );
    const mgr = new ModelManager();
    expect(await mgr.areAllReady()).toBe(false);
  });
});

describe("TOTAL_SIZE_BYTES", () => {
  it("should equal the sum of all model sizeByes", () => {
    const expected =
      MODELS.gemma4.sizeBytes +
      MODELS.whisper.sizeBytes +
      MODELS.functionGemma.sizeBytes;
    expect(TOTAL_SIZE_BYTES).toBe(expected);
  });
});
