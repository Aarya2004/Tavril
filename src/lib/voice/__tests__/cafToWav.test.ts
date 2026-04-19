/**
 * Unit tests for the pure CAF→WAV rewrap helpers.
 *
 * These verify we can handle real Apple Core Audio Format files that
 * expo-av writes on iOS when we ask for LinearPCM (it ignores
 * `extension: ".wav"` and produces a CAF container). The helpers are
 * pure — no expo / native deps — so we exercise them directly.
 */

import { extractPcmFromCaf, buildWavFromPcm } from "../cafToWav";

// ---------------------------------------------------------------------------
// CAF synthesizer — builds a minimal but spec-correct CAF byte stream.
// ---------------------------------------------------------------------------

function encodeBinary(bytes: number[]): string {
  let out = "";
  for (const b of bytes) out += String.fromCharCode(b & 0xff);
  return out;
}

function byteCodes(bin: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < bin.length; i++) out.push(bin.charCodeAt(i));
  return out;
}

function int64BE(n: number): number[] {
  // 8-byte big-endian int; we stay inside Number.MAX_SAFE_INTEGER for tests.
  const hi = Math.floor(n / 0x100000000);
  const lo = n >>> 0;
  return [
    (hi >>> 24) & 0xff,
    (hi >>> 16) & 0xff,
    (hi >>> 8) & 0xff,
    hi & 0xff,
    (lo >>> 24) & 0xff,
    (lo >>> 16) & 0xff,
    (lo >>> 8) & 0xff,
    lo & 0xff,
  ];
}

function int64SentinelMinusOne(): number[] {
  return [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
}

function fourcc(s: string): number[] {
  if (s.length !== 4) throw new Error("FourCC must be 4 bytes");
  return [s.charCodeAt(0), s.charCodeAt(1), s.charCodeAt(2), s.charCodeAt(3)];
}

interface CafOptions {
  pcmBytes: number[];
  extraChunksBefore?: { type: string; payload: number[] }[];
  extraChunksAfter?: { type: string; payload: number[] }[];
  /** Use the int64 "-1 = rest of file" sentinel for the data chunk size. */
  dataSizeSentinel?: boolean;
  /** Omit the data chunk entirely (for negative-path tests). */
  omitDataChunk?: boolean;
}

function buildFakeCaf(opts: CafOptions): string {
  const fileHeader = [
    ...fourcc("caff"),
    0x00,
    0x01, // version = 1 BE
    0x00,
    0x00, // flags = 0
  ];

  const chunks: number[][] = [];
  for (const c of opts.extraChunksBefore ?? []) {
    chunks.push([...fourcc(c.type), ...int64BE(c.payload.length), ...c.payload]);
  }

  if (!opts.omitDataChunk) {
    // The CAF "data" chunk payload = 4-byte mEditCount (BE) + raw audio bytes.
    const dataPayload = [0x00, 0x00, 0x00, 0x00, ...opts.pcmBytes];
    chunks.push([
      ...fourcc("data"),
      ...(opts.dataSizeSentinel
        ? int64SentinelMinusOne()
        : int64BE(dataPayload.length)),
      ...dataPayload,
    ]);
  }

  for (const c of opts.extraChunksAfter ?? []) {
    chunks.push([...fourcc(c.type), ...int64BE(c.payload.length), ...c.payload]);
  }

  const all = [...fileHeader, ...chunks.flat()];
  return encodeBinary(all);
}

// ---------------------------------------------------------------------------
// extractPcmFromCaf — correctness
// ---------------------------------------------------------------------------

describe("extractPcmFromCaf", () => {
  it("should extract raw PCM from a minimal CAF with just desc+data chunks", () => {
    const pcmBytes = [0x11, 0x22, 0x33, 0x44, 0x55, 0x66];
    const caf = buildFakeCaf({
      pcmBytes,
      extraChunksBefore: [
        // "desc" chunk — 32 bytes of opaque audio description.
        { type: "desc", payload: new Array(32).fill(0x00) },
      ],
    });

    const pcm = extractPcmFromCaf(caf);
    expect(pcm.length).toBe(pcmBytes.length);
    expect(byteCodes(pcm)).toEqual(pcmBytes);
  });

  it("should throw a descriptive error when the magic is not caff", () => {
    const notCaf = "RIFF\x00\x00\x00\x00WAVEfmt ";
    expect(() => extractPcmFromCaf(notCaf)).toThrow(/Not a CAF file/);
  });

  it("should throw when there is no data chunk", () => {
    const caf = buildFakeCaf({
      pcmBytes: [],
      omitDataChunk: true,
      extraChunksBefore: [
        { type: "desc", payload: new Array(32).fill(0x00) },
        { type: "info", payload: [0x00, 0x00, 0x00, 0x01, 0x41] },
      ],
    });
    expect(() => extractPcmFromCaf(caf)).toThrow(/no data chunk/);
  });

  it("should throw on empty input", () => {
    expect(() => extractPcmFromCaf("")).toThrow(/too short/);
  });

  it(
    "should not be fooled by the literal bytes 'data' appearing inside an " +
      "earlier chunk payload",
    () => {
      // An "info" chunk whose payload happens to contain the ASCII 'data' —
      // a naive indexOf("data") scan would mistake this for the real chunk.
      const realPcm = [0xaa, 0xbb, 0xcc, 0xdd];
      const infoPayloadWithFakeData = [
        ...fourcc("data"), // the trap
        0x00,
        0x00,
        0x00,
        0x00, // fake int64 high
        0x00,
        0x00,
        0x00,
        0x08, // fake int64 low
        0xde,
        0xad,
        0xbe,
        0xef, // fake "PCM" — a lesser impl would return this
        0x01,
        0x02,
        0x03,
        0x04,
      ];
      const caf = buildFakeCaf({
        pcmBytes: realPcm,
        extraChunksBefore: [
          { type: "desc", payload: new Array(32).fill(0x00) },
          { type: "info", payload: infoPayloadWithFakeData },
        ],
      });

      const pcm = extractPcmFromCaf(caf);
      expect(byteCodes(pcm)).toEqual(realPcm);
    },
  );

  it("should respect the declared data chunk size and drop trailing chunks", () => {
    // A CAF with a data chunk followed by a "free" chunk — the free payload
    // must NOT leak into the extracted PCM (would corrupt whisper input).
    const realPcm = [0x10, 0x20, 0x30, 0x40, 0x50];
    const caf = buildFakeCaf({
      pcmBytes: realPcm,
      extraChunksBefore: [
        { type: "desc", payload: new Array(32).fill(0x00) },
      ],
      extraChunksAfter: [
        { type: "free", payload: [0x99, 0x99, 0x99, 0x99, 0x99] },
      ],
    });

    const pcm = extractPcmFromCaf(caf);
    expect(pcm.length).toBe(realPcm.length);
    const extracted = byteCodes(pcm);
    expect(extracted).toEqual(realPcm);
    expect(extracted).not.toContain(0x99);
  });

  it("should handle the -1 (rest-of-file) chunk-size sentinel", () => {
    const realPcm = [0x01, 0x02, 0x03, 0x04, 0x05, 0x06];
    const caf = buildFakeCaf({
      pcmBytes: realPcm,
      extraChunksBefore: [
        { type: "desc", payload: new Array(32).fill(0x00) },
      ],
      dataSizeSentinel: true,
    });

    const pcm = extractPcmFromCaf(caf);
    expect(byteCodes(pcm)).toEqual(realPcm);
  });

  it("should throw when a chunk declares a size past EOF (truncated file)", () => {
    // Build a valid CAF, then lie about the desc chunk size to be huge.
    const fileHeader = [
      ...fourcc("caff"),
      0x00,
      0x01,
      0x00,
      0x00,
    ];
    const corrupted = [
      ...fileHeader,
      ...fourcc("desc"),
      ...int64BE(999999), // claims 999999 bytes, file is much shorter
      0x00,
      0x00,
      0x00,
    ];
    const caf = encodeBinary(corrupted);
    expect(() => extractPcmFromCaf(caf)).toThrow(/past EOF/);
  });

  it("should throw when the data chunk is too small to hold the 4-byte edit count", () => {
    const fileHeader = [
      ...fourcc("caff"),
      0x00,
      0x01,
      0x00,
      0x00,
    ];
    const corruptedDataChunk = [
      ...fileHeader,
      ...fourcc("desc"),
      ...int64BE(32),
      ...new Array(32).fill(0x00),
      ...fourcc("data"),
      ...int64BE(2), // 2 bytes < required 4-byte mEditCount
      0x00,
      0x00,
    ];
    const caf = encodeBinary(corruptedDataChunk);
    expect(() => extractPcmFromCaf(caf)).toThrow(/too small for edit count/);
  });
});

// ---------------------------------------------------------------------------
// buildWavFromPcm — header correctness
// ---------------------------------------------------------------------------

describe("buildWavFromPcm", () => {
  const PCM_16K_MONO_16BIT = [
    0x00, 0x00, 0xff, 0x7f, 0x00, 0x80, 0xff, 0xff, 0x01, 0x00,
  ];

  it("should prepend a 44-byte header and preserve the PCM payload byte-for-byte", () => {
    const pcm = encodeBinary(PCM_16K_MONO_16BIT);
    const wav = buildWavFromPcm(pcm);
    expect(wav.length).toBe(44 + pcm.length);
    expect(wav.slice(44)).toBe(pcm);
  });

  it("should produce a valid RIFF/WAVE/fmt /data chunk layout", () => {
    const pcm = encodeBinary(PCM_16K_MONO_16BIT);
    const wav = buildWavFromPcm(pcm);
    expect(wav.slice(0, 4)).toBe("RIFF");
    expect(wav.slice(8, 12)).toBe("WAVE");
    expect(wav.slice(12, 16)).toBe("fmt ");
    expect(wav.slice(36, 40)).toBe("data");
  });

  it("should encode sampleRate, channels, bitsPerSample as little-endian in fmt ", () => {
    const pcm = encodeBinary(PCM_16K_MONO_16BIT);
    const wav = buildWavFromPcm(pcm, 16000, 1, 16);
    const bytes = byteCodes(wav);
    // numChannels @ offset 22 = 1, little-endian
    expect(bytes[22]).toBe(0x01);
    expect(bytes[23]).toBe(0x00);
    // sampleRate @ offset 24 = 16000 = 0x3e80 LE = 0x80 0x3e 0x00 0x00
    expect(bytes[24]).toBe(0x80);
    expect(bytes[25]).toBe(0x3e);
    expect(bytes[26]).toBe(0x00);
    expect(bytes[27]).toBe(0x00);
    // byteRate @ offset 28 = 16000 * 1 * 2 = 32000 = 0x7d00 LE
    expect(bytes[28]).toBe(0x00);
    expect(bytes[29]).toBe(0x7d);
    // blockAlign @ offset 32 = 2 LE
    expect(bytes[32]).toBe(0x02);
    expect(bytes[33]).toBe(0x00);
    // bitsPerSample @ offset 34 = 16 LE
    expect(bytes[34]).toBe(0x10);
    expect(bytes[35]).toBe(0x00);
  });

  it("should write the data subchunk size in little-endian, equal to pcm byte length", () => {
    const pcm = encodeBinary(PCM_16K_MONO_16BIT);
    const wav = buildWavFromPcm(pcm);
    const bytes = byteCodes(wav);
    const declared =
      bytes[40]! |
      (bytes[41]! << 8) |
      (bytes[42]! << 16) |
      (bytes[43]! << 24);
    expect(declared).toBe(pcm.length);
  });

  it("should set the RIFF chunk size to 36 + pcmByteLen", () => {
    const pcm = encodeBinary(PCM_16K_MONO_16BIT);
    const wav = buildWavFromPcm(pcm);
    const bytes = byteCodes(wav);
    const declared =
      bytes[4]! |
      (bytes[5]! << 8) |
      (bytes[6]! << 16) |
      (bytes[7]! << 24);
    expect(declared).toBe(36 + pcm.length);
  });

  it("should produce a WAV with zero PCM bytes given empty input (header still valid)", () => {
    const wav = buildWavFromPcm("");
    expect(wav.length).toBe(44);
    expect(wav.slice(0, 4)).toBe("RIFF");
    expect(wav.slice(36, 40)).toBe("data");
  });
});

// ---------------------------------------------------------------------------
// Integration — CAF round-trip through both helpers
// ---------------------------------------------------------------------------

describe("CAF → WAV round trip", () => {
  it("should produce a valid WAV whose payload equals the CAF data-chunk audio", () => {
    const realPcm = [0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08];
    const caf = buildFakeCaf({
      pcmBytes: realPcm,
      extraChunksBefore: [
        { type: "desc", payload: new Array(32).fill(0x00) },
      ],
      extraChunksAfter: [
        { type: "free", payload: [0xde, 0xad, 0xbe, 0xef] },
      ],
    });

    const pcm = extractPcmFromCaf(caf);
    const wav = buildWavFromPcm(pcm);

    expect(wav.slice(0, 4)).toBe("RIFF");
    expect(wav.slice(8, 12)).toBe("WAVE");
    expect(wav.length).toBe(44 + realPcm.length);
    expect(byteCodes(wav.slice(44))).toEqual(realPcm);
  });
});
