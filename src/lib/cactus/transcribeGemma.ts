/**
 * Gemma 4 audio-in transcription — bypasses Whisper entirely.
 *
 * Uses the `audio?: number[]` parameter added in cactus-react-native 1.13.1:
 * raw PCM bytes are passed alongside messages, and Gemma 4's audio encoder
 * feeds them straight into the transformer. No ASR stage.
 *
 * Why: whisper-small-int8 on this device hallucinates silence-attractor
 * tokens ("---", "anana") even on clean, normalized input. Gemma 4 is the
 * backup path — if it produces a clean transcript on the same audio, we
 * drop Whisper for the demo.
 *
 * Input: a file URI or raw path to a 16 kHz mono PCM16 WAV.
 * Output: transcript text + latency.
 */

import {
  readAsStringAsync,
  getInfoAsync,
} from 'expo-file-system/legacy';
import { getGemma4 } from './models';
import { emit } from '../diag/diag';

export interface TranscribeGemmaResult {
  text: string;
  latencyMs: number;
  success: boolean;
  confidence?: number;
}

function readUint16LE(bin: string, offset: number): number {
  return bin.charCodeAt(offset) | (bin.charCodeAt(offset + 1) << 8);
}

function readUint32LE(bin: string, offset: number): number {
  return (
    bin.charCodeAt(offset) |
    (bin.charCodeAt(offset + 1) << 8) |
    (bin.charCodeAt(offset + 2) << 16) |
    (bin.charCodeAt(offset + 3) << 24)
  ) >>> 0;
}

/**
 * Parse a 16 kHz mono PCM16 WAV file and return the raw data-chunk bytes as
 * a JS number array. Matches the format Gemma 4's audio encoder expects.
 */
async function readWavPcmBytes(wavPathOrUri: string): Promise<number[]> {
  const wavUri = wavPathOrUri.startsWith('file://')
    ? wavPathOrUri
    : `file://${wavPathOrUri}`;

  const info = await getInfoAsync(wavUri);
  if (!info.exists) {
    throw new Error(`WAV file does not exist: ${wavUri}`);
  }

  const b64 = await readAsStringAsync(wavUri, { encoding: 'base64' });
  const wavBin = globalThis.atob
    ? globalThis.atob(b64)
    : Buffer.from(b64, 'base64').toString('binary');

  if (
    wavBin.length < 12 ||
    wavBin.slice(0, 4) !== 'RIFF' ||
    wavBin.slice(8, 12) !== 'WAVE'
  ) {
    throw new Error('Not a RIFF/WAVE file');
  }

  let offset = 12;
  while (offset + 8 <= wavBin.length) {
    const chunkId = wavBin.slice(offset, offset + 4);
    const chunkSize = readUint32LE(wavBin, offset + 4);
    const payloadStart = offset + 8;
    const payloadEnd = payloadStart + chunkSize;
    if (payloadEnd > wavBin.length) {
      throw new Error(`WAV chunk ${chunkId} exceeds file bounds`);
    }

    if (chunkId === 'fmt ' && chunkSize >= 16) {
      // Diagnostic only — if the fmt chunk disagrees with 16 kHz mono PCM16
      // we still pass the bytes through, Gemma 4 may handle resample itself.
      const audioFormat = readUint16LE(wavBin, payloadStart);
      const channels = readUint16LE(wavBin, payloadStart + 2);
      const sampleRate = readUint32LE(wavBin, payloadStart + 4);
      const bitsPerSample = readUint16LE(wavBin, payloadStart + 14);
      emit('gemma_audio:fmt', 'info', {
        audioFormat,
        channels,
        sampleRate,
        bitsPerSample,
      });
    } else if (chunkId === 'data') {
      // Gemma 4's audio encoder expects int16 samples (signed, -32768..32767),
      // not raw bytes. Combine byte pairs as little-endian int16. A 5.3s clip
      // at 16 kHz mono should yield ~84,800 samples (not ~170,000 bytes).
      const byteLen = payloadEnd - payloadStart;
      const sampleCount = byteLen >> 1;
      const samples = new Array<number>(sampleCount);
      for (let s = 0; s < sampleCount; s++) {
        const i = payloadStart + (s << 1);
        const lo = wavBin.charCodeAt(i) & 0xff;
        const hi = wavBin.charCodeAt(i + 1) & 0xff;
        let v = lo | (hi << 8);
        if (v & 0x8000) v -= 0x10000;
        samples[s] = v;
      }
      return samples;
    }

    offset = payloadEnd + (chunkSize % 2);
  }

  throw new Error('WAV had no data chunk');
}

/**
 * Transcribe an on-device WAV file directly with Gemma 4's audio encoder.
 * No Whisper, no function-gemma — just Gemma 4 E2B with audio-in.
 *
 * @param wavPathOrUri  Absolute path or file:// URI to a 16 kHz mono PCM16 WAV.
 */
export async function transcribeWithGemma4(
  wavPathOrUri: string,
): Promise<TranscribeGemmaResult> {
  const gemma = getGemma4();
  const start = Date.now();

  let pcmBytes: number[];
  try {
    pcmBytes = await readWavPcmBytes(wavPathOrUri);
  } catch (readErr) {
    emit('gemma_audio:read_fail', 'error', {
      message: readErr instanceof Error ? readErr.message : String(readErr),
    });
    throw readErr;
  }

  emit('gemma_audio:invoke', 'info', {
    samples: pcmBytes.length,
    seconds: Math.round((pcmBytes.length / 16000) * 100) / 100,
  });

  // Gemma 4 E2B int4 is instruction-tuned, not transcription-tuned — the
  // "Transcribe the audio" prompt gets interpreted as an ASR task the model
  // silently declines, returning an empty response with success: true.
  // Instead, frame the audio as speech to LISTEN to and REPEAT. The model
  // then outputs what it heard because repetition IS the task, not
  // transcription-as-a-role.
  const result = await gemma.complete({
    messages: [
      {
        role: 'system',
        content:
          'You are a listener. The user will speak a short utterance as audio. Write exactly what they said in plain English, nothing else. No quotes, no commentary, no "the user said" — just the words.',
      },
      {
        role: 'user',
        content: 'What did I just say?',
      },
    ],
    audio: pcmBytes,
    options: {
      maxTokens: 256,
      temperature: 0,
    },
  });

  const latencyMs = Date.now() - start;

  if (!result.success) {
    emit('gemma_audio:fail', 'error', {
      latencyMs,
      response: result.response,
    });
    return {
      text: '',
      latencyMs,
      success: false,
      confidence: result.confidence,
    };
  }

  const text = (result.response ?? '').trim();
  emit('gemma_audio:ok', 'ok', {
    latencyMs,
    responseLen: text.length,
    confidence: result.confidence,
    preview: text.slice(0, 80),
  });

  return {
    text,
    latencyMs,
    success: true,
    confidence: result.confidence,
  };
}
