/**
 * Whisper-based audio transcription via Cactus STT.
 *
 * Wraps CactusSTT.transcribe() and exposes a clean async API that
 * returns both the transcript text and the wall-clock latency.
 */

import { getWhisper } from './models';

export interface TranscribeResult {
  text: string;
  latencyMs: number;
}

/**
 * Transcribes an on-device audio file using Whisper-small.
 *
 * @param audioPath  Absolute path to a .wav / .m4a audio file.
 * @returns          Transcript text and inference latency in milliseconds.
 * @throws           If the model is not initialized or transcription fails.
 */
export async function transcribeAudio(
  audioPath: string
): Promise<TranscribeResult> {
  const whisper = getWhisper();
  const start = Date.now();

  const result = await whisper.transcribe({
    audio: audioPath,
    prompt: '<|startoftranscript|><|en|><|transcribe|><|notimestamps|>',
  });

  const latencyMs = Date.now() - start;

  if (!result.success) {
    throw new Error('Whisper transcription failed');
  }

  return {
    text: result.response.trim(),
    latencyMs,
  };
}
