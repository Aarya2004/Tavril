/**
 * CAF → WAV rewrap (pure, dependency-free).
 *
 * Background
 * ──────────
 * When we ask expo-av for `outputFormat: IOSOutputFormat.LINEARPCM` on iOS
 * it writes a Core Audio Format (CAF) container even if the file extension
 * is `.wav`. whisper.cpp's WAV reader requires a RIFF/WAVE file — it fails
 * with an empty error string on CAF input.
 *
 * These helpers let us read the raw PCM payload out of a CAF file and wrap
 * it in a minimal 44-byte RIFF/WAVE/fmt /data header so whisper can decode
 * it. Everything here is pure: strings-in / strings-out (Latin1 binary
 * strings, i.e. the output of `atob`) so the functions are trivially
 * unit-testable without expo / native deps.
 *
 * Apple CAF file format (abbreviated)
 * ───────────────────────────────────
 *   [0..4)   "caff"                       magic
 *   [4..6)   version   (UInt16 BE, usually 1)
 *   [6..8)   flags     (UInt16 BE, usually 0)
 *   then one or more chunks, each with a 12-byte header:
 *     [0..4)   ChunkType (FourCC ASCII, e.g. "desc", "data", "free")
 *     [4..12)  ChunkSize (Int64 BIG-endian; -1 = "rest of file")
 *     [12..)   payload, length = ChunkSize
 *
 * The "data" chunk's payload has a 4-byte big-endian UInt32 `mEditCount`
 * followed by the raw audio frames. For 16 kHz mono 16-bit PCM with
 * `linearPCMIsBigEndian: false`, the PCM samples inside the CAF are already
 * little-endian — matching what WAV expects, so no byte-swap is needed.
 *
 * We walk the chunk list rather than scanning for the literal bytes
 * "data", because:
 *   1) an `info` or `free` chunk could coincidentally contain the byte
 *      sequence 'd','a','t','a' inside its payload, and
 *   2) additional chunks may follow the data chunk — if we naively take
 *      "everything after 'data'" we'd include trailing bytes as audio and
 *      feed whisper.cpp a buffer with garbage tail samples.
 */

const CAF_MAGIC = "caff";
const CAF_HEADER_BYTES = 8; // "caff"(4) + version(2) + flags(2)
const CAF_CHUNK_HEADER_BYTES = 12; // type(4) + size-int64(8)
const CAF_DATA_EDIT_COUNT_BYTES = 4;

function readInt64BE(bin: string, offset: number): number {
  // JS numbers safely represent integers up to 2^53-1; CAF sizes for audio
  // recordings are well within this range (1 hr @ 16 kHz mono 16-bit = 115 MB).
  let hi = 0;
  let lo = 0;
  for (let i = 0; i < 4; i++) {
    hi = hi * 256 + bin.charCodeAt(offset + i);
  }
  for (let i = 4; i < 8; i++) {
    lo = lo * 256 + bin.charCodeAt(offset + i);
  }
  // Handle signed -1 sentinel (0xFFFFFFFFFFFFFFFF) as "rest of file".
  if (hi === 0xffffffff && lo === 0xffffffff) return -1;
  return hi * 0x100000000 + lo;
}

/**
 * Parse a CAF binary string and extract the PCM payload from the "data"
 * chunk. Input is the Latin1 binary string produced by `atob(base64)`.
 *
 * @throws if the file is not a CAF, is truncated, or has no data chunk.
 */
export function extractPcmFromCaf(cafBin: string): string {
  if (cafBin.length < CAF_HEADER_BYTES) {
    throw new Error("CAF file too short to contain header");
  }
  if (cafBin.slice(0, 4) !== CAF_MAGIC) {
    throw new Error(`Not a CAF file (magic="${cafBin.slice(0, 4)}")`);
  }

  let offset = CAF_HEADER_BYTES;
  while (offset + CAF_CHUNK_HEADER_BYTES <= cafBin.length) {
    const chunkType = cafBin.slice(offset, offset + 4);
    const chunkSize = readInt64BE(cafBin, offset + 4);
    const payloadStart = offset + CAF_CHUNK_HEADER_BYTES;

    // A chunk size of -1 is legal only for the LAST chunk; it means the
    // payload extends to EOF.
    const payloadEnd =
      chunkSize < 0 ? cafBin.length : payloadStart + chunkSize;

    if (payloadEnd > cafBin.length) {
      throw new Error(
        `CAF chunk "${chunkType}" declares size past EOF ` +
          `(start=${payloadStart}, end=${payloadEnd}, file=${cafBin.length})`,
      );
    }

    if (chunkType === "data") {
      const audioStart = payloadStart + CAF_DATA_EDIT_COUNT_BYTES;
      if (audioStart > payloadEnd) {
        throw new Error("CAF data chunk too small for edit count field");
      }
      return cafBin.slice(audioStart, payloadEnd);
    }

    offset = payloadEnd;
  }

  throw new Error("CAF file has no data chunk");
}

/**
 * Build a 44-byte RIFF/WAVE header for 16-bit PCM audio and prepend it to
 * the raw PCM payload. Returns the full WAV file as a binary string.
 */
export function buildWavFromPcm(
  pcm: string,
  sampleRate = 16000,
  numChannels = 1,
  bitsPerSample = 16,
): string {
  const pcmByteLen = pcm.length;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const chunkSize = 36 + pcmByteLen;

  const header = new Uint8Array(44);
  const view = new DataView(header.buffer);
  // RIFF header
  header.set([0x52, 0x49, 0x46, 0x46], 0); // "RIFF"
  view.setUint32(4, chunkSize, true);
  header.set([0x57, 0x41, 0x56, 0x45], 8); // "WAVE"
  // fmt subchunk
  header.set([0x66, 0x6d, 0x74, 0x20], 12); // "fmt "
  view.setUint32(16, 16, true); // subchunk1 size (PCM)
  view.setUint16(20, 1, true); // audio format = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  // data subchunk
  header.set([0x64, 0x61, 0x74, 0x61], 36); // "data"
  view.setUint32(40, pcmByteLen, true);

  let headerBin = "";
  for (let i = 0; i < header.length; i++) {
    headerBin += String.fromCharCode(header[i]!);
  }
  return headerBin + pcm;
}
