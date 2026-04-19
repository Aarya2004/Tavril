/**
 * Jest manual mock for cactus-react-native.
 * Provides no-op stubs so tests can import the module in Node.
 */

export const CactusFileSystem = {
  modelExists: jest.fn<Promise<boolean>, [string]>().mockResolvedValue(false),
  getModelPath: jest.fn<Promise<string>, [string]>().mockResolvedValue(""),
  downloadModel: jest
    .fn<Promise<void>, [string, string, ((p: number) => void)?]>()
    .mockResolvedValue(undefined),
  deleteModel: jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined),
  getCactusDirectory: jest.fn<Promise<string>, []>().mockResolvedValue(""),
  fileExists: jest.fn<Promise<boolean>, [string]>().mockResolvedValue(false),
  writeFile: jest
    .fn<Promise<void>, [string, string]>()
    .mockResolvedValue(undefined),
  readFile: jest.fn<Promise<string>, [string]>().mockResolvedValue(""),
  deleteFile: jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined),
  getIndexPath: jest.fn<Promise<string>, [string]>().mockResolvedValue(""),
};

export class CactusLM {
  async download() {}
  async init() {}
  async complete() {
    return {
      success: true,
      response: "",
      functionCalls: [],
      confidence: 1.0,
      timeToFirstTokenMs: 0,
      totalTimeMs: 0,
      prefillTokens: 0,
      prefillTps: 0,
      decodeTokens: 0,
      decodeTps: 0,
      totalTokens: 0,
    };
  }
  async destroy() {}
  async stop() {}
  async reset() {}
}

export class CactusSTT {
  async download() {}
  async init() {}
  async transcribe() {
    return {
      success: true,
      response: "",
      timeToFirstTokenMs: 0,
      totalTimeMs: 0,
      prefillTokens: 0,
      prefillTps: 0,
      decodeTokens: 0,
      decodeTps: 0,
      totalTokens: 0,
    };
  }
  async destroy() {}
  async stop() {}
  async reset() {}
}

export function useCactusLM() {
  return {
    isDownloaded: false,
    isDownloading: false,
    downloadProgress: 0,
    error: null,
    completion: "",
    download: async () => {},
    complete: async () => ({
      success: true,
      response: "",
      functionCalls: [],
    }),
  };
}
