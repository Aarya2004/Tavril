/**
 * acousticFeatures.ts — On-device acoustic signal processing.
 *
 * Computes raw acoustic features from a Float32Array PCM audio buffer
 * (mono, 16 kHz typical). No ML model. No network calls. Pure signal math.
 *
 * ALL computation is local. No audio leaves the device.
 * Feature vectors only — no raw audio is stored or transmitted.
 *
 * Wellness context only. These metrics are INFORMATIONAL, not diagnostic.
 */

export interface AcousticFeatures {
  /** Estimated fundamental frequency in Hz via YIN autocorrelation. 0 if unvoiced. */
  f0Hz: number;
  /** Inter-frame F0 variability (std dev of F0 sequence), Hz. */
  f0Variability: number;
  /** RMS energy of the signal — proxy for voice clarity / SNR. [0, 1] */
  rmsEnergy: number;
  /** Fraction of frames classified as voiced (non-silent). [0, 1] */
  voicedFraction: number;
  /** Array of silence segment durations in seconds. */
  silenceSegments: number[];
  /** Total number of pause events (silence > pauseThresholdSec). */
  pauseCount: number;
  /** Mean pause duration in seconds. */
  meanPauseDuration: number;
  /** Standard deviation of pause durations — hesitation jitter indicator. */
  pauseJitter: number;
  /** Duration of analyzed audio in seconds. */
  durationSec: number;
}

/** Frame size for analysis (power of two for efficiency). */
const FRAME_SIZE = 1024;
/** Hop between frames. */
const HOP_SIZE = 512;
/** Silence energy threshold (RMS). Below = unvoiced. */
const SILENCE_THRESHOLD = 0.01;
/** Minimum gap duration (seconds) counted as a "pause". */
const PAUSE_THRESHOLD_SEC = 0.15;
/** YIN threshold — lower = more selective voiced detection. */
const YIN_THRESHOLD = 0.12;
/** Minimum F0 search (Hz). Below typical human voice range. */
const F0_MIN_HZ = 60;
/** Maximum F0 search (Hz). Above typical human voice range. */
const F0_MAX_HZ = 400;

/**
 * F0 estimation via normalized autocorrelation (pitch-period detection).
 *
 * Finds the lag tau in [minLag, maxLag] that maximises the normalized
 * autocorrelation r(tau)/r(0). For a periodic signal this peak sits exactly
 * at the fundamental period, giving sub-2% error on clean sinusoids.
 * Parabolic interpolation refines to sub-sample precision.
 *
 * Named `yinF0` for API stability (callers and tests use this name).
 * The algorithm is normalized-ACF rather than the full YIN difference
 * function; for wellness-grade single-frame estimation the ACF approach is
 * more numerically stable and easier to reason about without FFT.
 *
 * Returns estimated F0 in Hz, or 0 if the frame is unvoiced/too short.
 */
export function yinF0(frame: Float32Array, sampleRate: number): number {
  const n = frame.length;
  const maxLag = Math.floor(sampleRate / F0_MIN_HZ);
  const minLag = Math.floor(sampleRate / F0_MAX_HZ);

  if (n <= maxLag) return 0.0; // frame too short to resolve lowest F0

  // r(0) = energy
  let r0 = 0.0;
  for (let i = 0; i < n; i++) r0 += frame[i] * frame[i];
  if (r0 < 1e-10) return 0.0; // silence

  // Find lag with highest normalized autocorrelation
  let bestLag = -1;
  let bestAcf = YIN_THRESHOLD; // minimum required correlation to call "voiced"

  for (let tau = minLag; tau <= maxLag; tau++) {
    let rTau = 0.0;
    const len = n - tau;
    for (let i = 0; i < len; i++) rTau += frame[i] * frame[i + tau];
    const acf = rTau / r0; // normalized by r(0) — true [-1,1] range for stationary signals
    if (acf > bestAcf) {
      bestAcf = acf;
      bestLag = tau;
    }
  }

  if (bestLag < 0) return 0.0; // unvoiced

  // Parabolic interpolation around the peak for sub-sample precision
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    let rPrev = 0.0;
    let rNext = 0.0;
    const lenPrev = n - (bestLag - 1);
    const lenNext = n - (bestLag + 1);
    for (let i = 0; i < lenPrev; i++)
      rPrev += frame[i] * frame[i + bestLag - 1];
    for (let i = 0; i < lenNext; i++)
      rNext += frame[i] * frame[i + bestLag + 1];
    rPrev /= r0;
    rNext /= r0;
    const denom = 2 * (2 * bestAcf - rPrev - rNext);
    if (Math.abs(denom) > 1e-9) {
      refinedLag = bestLag + (rPrev - rNext) / denom;
    }
  }

  return sampleRate / refinedLag;
}

/**
 * Compute RMS energy of a frame. Returns value in [0, 1] (unclamped above 1).
 */
export function frameRms(frame: Float32Array): number {
  let sumSq = 0.0;
  for (let i = 0; i < frame.length; i++) {
    sumSq += frame[i] * frame[i];
  }
  return Math.sqrt(sumSq / frame.length);
}

/**
 * Main feature extraction pipeline.
 *
 * @param buffer  Mono PCM Float32Array. Samples in [-1, 1].
 * @param sampleRate  Sample rate in Hz (e.g. 16000, 44100).
 * @returns AcousticFeatures — fully local, no I/O.
 */
export function extractAcousticFeatures(
  buffer: Float32Array,
  sampleRate: number,
): AcousticFeatures {
  const durationSec = buffer.length / sampleRate;
  const totalFrames = Math.floor((buffer.length - FRAME_SIZE) / HOP_SIZE) + 1;

  if (totalFrames <= 0 || buffer.length < FRAME_SIZE) {
    return emptyFeatures(durationSec);
  }

  const f0Sequence: number[] = [];
  const rmsSequence: number[] = [];
  const isVoiced: boolean[] = [];

  for (let fi = 0; fi < totalFrames; fi++) {
    const start = fi * HOP_SIZE;
    const frame = buffer.slice(start, start + FRAME_SIZE);
    const rms = frameRms(frame);
    rmsSequence.push(rms);

    const voiced = rms > SILENCE_THRESHOLD;
    isVoiced.push(voiced);

    if (voiced) {
      const f0 = yinF0(frame, sampleRate);
      if (f0 > 0) {
        f0Sequence.push(f0);
      }
    }
  }

  // Global RMS
  const globalRms =
    rmsSequence.length > 0
      ? rmsSequence.reduce((a, b) => a + b, 0) / rmsSequence.length
      : 0;

  // F0 statistics
  const f0Mean =
    f0Sequence.length > 0
      ? f0Sequence.reduce((a, b) => a + b, 0) / f0Sequence.length
      : 0;
  const f0Variance =
    f0Sequence.length > 1
      ? f0Sequence.reduce((acc, v) => acc + (v - f0Mean) ** 2, 0) /
        (f0Sequence.length - 1)
      : 0;
  const f0Variability = Math.sqrt(f0Variance);

  // Voiced fraction
  const voicedCount = isVoiced.filter(Boolean).length;
  const voicedFraction = totalFrames > 0 ? voicedCount / totalFrames : 0;

  // Silence segment detection (runs of unvoiced frames)
  const hopSec = HOP_SIZE / sampleRate;
  const silenceSegments: number[] = [];
  let silenceRunFrames = 0;

  for (let fi = 0; fi <= totalFrames; fi++) {
    const silent = fi === totalFrames || !isVoiced[fi];
    if (silent) {
      silenceRunFrames++;
    } else {
      if (silenceRunFrames > 0) {
        const durSec = silenceRunFrames * hopSec;
        if (durSec >= PAUSE_THRESHOLD_SEC) {
          silenceSegments.push(durSec);
        }
        silenceRunFrames = 0;
      }
    }
  }

  const pauseCount = silenceSegments.length;
  const meanPauseDuration =
    pauseCount > 0
      ? silenceSegments.reduce((a, b) => a + b, 0) / pauseCount
      : 0;

  const pauseMean = meanPauseDuration;
  const pauseVariance =
    pauseCount > 1
      ? silenceSegments.reduce((acc, v) => acc + (v - pauseMean) ** 2, 0) /
        (pauseCount - 1)
      : 0;
  const pauseJitter = Math.sqrt(pauseVariance);

  return {
    f0Hz: f0Mean,
    f0Variability,
    rmsEnergy: Math.min(globalRms, 1.0),
    voicedFraction,
    silenceSegments,
    pauseCount,
    meanPauseDuration,
    pauseJitter,
    durationSec,
  };
}

function emptyFeatures(durationSec: number): AcousticFeatures {
  return {
    f0Hz: 0,
    f0Variability: 0,
    rmsEnergy: 0,
    voicedFraction: 0,
    silenceSegments: [],
    pauseCount: 0,
    meanPauseDuration: 0,
    pauseJitter: 0,
    durationSec,
  };
}
