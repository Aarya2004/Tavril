/**
 * Ambient declaration for the Cactus native sub-path.
 * CactusFileSystem is used internally by CactusLM/CactusSTT but is not
 * re-exported from the cactus-react-native public index. This declaration
 * gives TypeScript the shape it needs without importing from an untyped path.
 */
declare module "cactus-react-native/lib/module/native" {
  export const CactusFileSystem: {
    modelExists(model: string): Promise<boolean>;
    getModelPath(model: string): Promise<string>;
    downloadModel(
      model: string,
      url: string,
      onProgress?: (progress: number) => void,
    ): Promise<void>;
    deleteModel(model: string): Promise<void>;
    getCactusDirectory(): Promise<string>;
    fileExists(path: string): Promise<boolean>;
    writeFile(path: string, content: string): Promise<void>;
    readFile(path: string): Promise<string>;
    deleteFile(path: string): Promise<void>;
    getIndexPath(name: string): Promise<string>;
  };
}
