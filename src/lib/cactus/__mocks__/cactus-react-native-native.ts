/**
 * Jest mock for cactus-react-native/lib/module/native
 * Maps to the same CactusFileSystem stub used by the main mock.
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
