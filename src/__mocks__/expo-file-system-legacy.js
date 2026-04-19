module.exports = {
  documentDirectory: "/mock/document/",
  cacheDirectory: "/mock/cache/",
  getInfoAsync: jest.fn(async () => ({ exists: false })),
  deleteAsync: jest.fn(async () => undefined),
  readAsStringAsync: jest.fn(async () => ""),
  writeAsStringAsync: jest.fn(async () => undefined),
  File: class {
    constructor(uri) {
      this.uri = uri;
      this.exists = false;
      this.size = 0;
    }
  },
  Directory: class {
    constructor(...parts) {
      this.uri = parts.join("/");
      this.exists = false;
    }
    delete() {}
  },
  Paths: { document: "/mock/document/" },
};
