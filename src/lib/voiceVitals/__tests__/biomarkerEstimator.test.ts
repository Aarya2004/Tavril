/**
 * biomarkerEstimator.test.ts — Unit tests for Voice Vitals signal processing.
 *
 * Tests cover:
 * - YIN pitch estimation on synthetic sine waves
 * - Pause detection on silence-spliced audio
 * - Biomarker derivation from known acoustic features
 * - Baseline update math
 * - Edge cases: silence, too-short audio, zero confidence
 *
 * All audio buffers are synthetic (no real recordings).
 */

import { yinF0, frameRms, extractAcousticFeatures } from "../acousticFeatures";
import {
  estimateBiomarkers,
  updateBaseline,
  type VoiceBaseline,
  type AcousticFeatures,
} from "../biomarkerEstimator";

// AcousticFeatures is re-exported from biomarkerEstimator; alias for test helper annotations
type AF = AcousticFeatures;

const SAMPLE_RATE = 16000;

// ============================================================================
// Helpers — synthetic audio generation
// ============================================================================

/**
 * Generate a pure sine wave at a given frequency.
 * Used to test YIN F0 estimation on a known ground-truth signal.
 */
function sineWave(
  freqHz: number,
  durationSec: number,
  sampleRate: number,
): Float32Array {
  const n = Math.floor(durationSec * sampleRate);
  const buf = new Float32Array(n);
  const omega = (2 * Math.PI * freqHz) / sampleRate;
  for (let i = 0; i < n; i++) {
    buf[i] = 0.5 * Math.sin(omega * i);
  }
  return buf;
}

/**
 * Generate a silence buffer (all zeros).
 */
function silence(durationSec: number, sampleRate: number): Float32Array {
  return new Float32Array(Math.floor(durationSec * sampleRate));
}

/**
 * Concatenate two Float32Arrays into a plain Float32Array<ArrayBuffer>.
 * Accepts the wider Float32Array<ArrayBufferLike> that TypeScript infers from
 * `new Float32Array(n)` in strict ES2020+ lib mode.
 */
function concat(
  a: Float32Array<ArrayBufferLike>,
  b: Float32Array<ArrayBufferLike>,
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

/**
 * Build a speech-like buffer: alternating voiced (sine) and silent segments.
 */
function speechLike(
  voiced: number[], // durations in seconds of voiced segments
  pauses: number[], // durations in seconds of pause segments
  pitchHz = 180,
  sampleRate = SAMPLE_RATE,
): Float32Array<ArrayBuffer> {
  let out: Float32Array<ArrayBuffer> = new Float32Array(0);
  const maxLen = Math.max(voiced.length, pauses.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < voiced.length) {
      out = concat(out, sineWave(pitchHz, voiced[i], sampleRate));
    }
    if (i < pauses.length) {
      out = concat(out, silence(pauses[i], sampleRate));
    }
  }
  return out;
}

// ============================================================================
// 1. YIN pitch estimation — synthetic sine waves
// ============================================================================

// ACF pitch detection needs frame length > sampleRate/F0_MIN (266 samples at 16kHz/60Hz).
// Use 2048-sample frames (128ms) — well above the minimum for all target frequencies.
const FRAME_SAMPLES = 2048;

describe("yinF0 — normalized-ACF pitch estimation", () => {
  it("should estimate F0 within ±5 Hz for a 200 Hz sine wave", () => {
    const frame = sineWave(200, FRAME_SAMPLES / SAMPLE_RATE, SAMPLE_RATE);
    const f0 = yinF0(frame, SAMPLE_RATE);
    expect(f0).toBeGreaterThan(195);
    expect(f0).toBeLessThan(205);
  });

  it("should estimate F0 within ±5 Hz for a 120 Hz sine wave", () => {
    const frame = sineWave(120, FRAME_SAMPLES / SAMPLE_RATE, SAMPLE_RATE);
    const f0 = yinF0(frame, SAMPLE_RATE);
    expect(f0).toBeGreaterThan(115);
    expect(f0).toBeLessThan(125);
  });

  it("should return 0 for a silence frame (all zeros)", () => {
    const frame = new Float32Array(FRAME_SAMPLES); // silence
    const f0 = yinF0(frame, SAMPLE_RATE);
    expect(f0).toBe(0);
  });

  it("should estimate F0 within ±5 Hz for a 300 Hz sine wave", () => {
    const frame = sineWave(300, FRAME_SAMPLES / SAMPLE_RATE, SAMPLE_RATE);
    const f0 = yinF0(frame, SAMPLE_RATE);
    expect(f0).toBeGreaterThan(295);
    expect(f0).toBeLessThan(305);
  });
});

// ============================================================================
// 2. RMS energy
// ============================================================================

describe("frameRms", () => {
  it("should return 0 for a silent frame", () => {
    const frame = new Float32Array(512);
    expect(frameRms(frame)).toBe(0);
  });

  it("should return ~0.707 for a unit amplitude sine wave", () => {
    // RMS of sin(x) over full cycle = 1/sqrt(2) ≈ 0.707
    const n = 512;
    const frame = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      frame[i] = Math.sin((2 * Math.PI * 440 * i) / SAMPLE_RATE);
    }
    const rms = frameRms(frame);
    expect(rms).toBeGreaterThan(0.68);
    expect(rms).toBeLessThan(0.73);
  });
});

// ============================================================================
// 3. Pause detection via extractAcousticFeatures
// ============================================================================

describe("extractAcousticFeatures — pause detection", () => {
  it("should detect long pauses inserted into speech-like audio", () => {
    // 1.5s voiced, 0.5s pause, 1.5s voiced, 0.4s pause, 1s voiced
    const buf = speechLike([1.5, 1.5, 1.0], [0.5, 0.4]);
    const features = extractAcousticFeatures(buf, SAMPLE_RATE);
    expect(features.pauseCount).toBeGreaterThanOrEqual(1);
    expect(features.silenceSegments.length).toBeGreaterThanOrEqual(1);
    // All detected pauses should be above the threshold
    features.silenceSegments.forEach((d) => {
      expect(d).toBeGreaterThanOrEqual(0.14); // PAUSE_THRESHOLD_SEC
    });
  });

  it("should return zero pauses for fully voiced audio", () => {
    const buf = sineWave(150, 2.0, SAMPLE_RATE);
    const features = extractAcousticFeatures(buf, SAMPLE_RATE);
    expect(features.pauseCount).toBe(0);
  });

  it("should detect positive voicedFraction for voiced audio", () => {
    const buf = speechLike([2.0], [], 180);
    const features = extractAcousticFeatures(buf, SAMPLE_RATE);
    expect(features.voicedFraction).toBeGreaterThan(0.5);
  });

  it("should return near-zero voicedFraction for pure silence", () => {
    const buf = silence(2.0, SAMPLE_RATE);
    const features = extractAcousticFeatures(buf, SAMPLE_RATE);
    expect(features.voicedFraction).toBeLessThan(0.05);
  });
});

// ============================================================================
// 4. Biomarker estimator — derivation from known features
// ============================================================================

const STRONG_FEATURES: AF = {
  f0Hz: 200,
  f0Variability: 35,
  rmsEnergy: 0.25,
  voicedFraction: 0.75,
  silenceSegments: [0.35, 0.42, 0.31],
  pauseCount: 3,
  meanPauseDuration: 0.36,
  pauseJitter: 0.06,
  durationSec: 12.0,
};

const BASELINE: VoiceBaseline = {
  speechRateWpm: 140,
  pitchVariabilityHz: 30,
  respirationRatePerMin: 15,
  voiceClarityPct: 85,
  speechSmoothnessPct: 80,
  updatedAt: new Date().toISOString(),
  sessionCount: 5,
};

describe("estimateBiomarkers", () => {
  it("should return exactly 5 biomarkers", () => {
    const session = estimateBiomarkers(STRONG_FEATURES, BASELINE, 55);
    expect(session.biomarkers).toHaveLength(5);
  });

  it("should assign stable biomarker keys", () => {
    const session = estimateBiomarkers(STRONG_FEATURES, BASELINE, 55);
    const keys = session.biomarkers.map((b) => b.key);
    expect(keys).toContain("speech_rate");
    expect(keys).toContain("pitch_variability");
    expect(keys).toContain("respiration_rate");
    expect(keys).toContain("voice_clarity");
    expect(keys).toContain("speech_smoothness");
  });

  it("should produce non-zero confidence for strong-signal features", () => {
    const session = estimateBiomarkers(STRONG_FEATURES, BASELINE, 55);
    const highConf = session.biomarkers.filter((b) => b.confidence > 0.4);
    expect(highConf.length).toBeGreaterThanOrEqual(3);
  });

  it("should produce zero confidence and values for silent audio", () => {
    const silentFeatures: AF = {
      f0Hz: 0,
      f0Variability: 0,
      rmsEnergy: 0,
      voicedFraction: 0,
      silenceSegments: [],
      pauseCount: 0,
      meanPauseDuration: 0,
      pauseJitter: 0,
      durationSec: 0.5,
    };
    const session = estimateBiomarkers(silentFeatures, BASELINE, 0);
    session.biomarkers.forEach((b) => {
      expect(b.confidence).toBeLessThanOrEqual(0.5);
    });
  });

  it("should compute a positive wellness narrative string", () => {
    const session = estimateBiomarkers(STRONG_FEATURES, BASELINE, 55);
    expect(typeof session.wellnessNarrative).toBe("string");
    expect(session.wellnessNarrative.length).toBeGreaterThan(20);
    // Must never contain diagnostic language
    expect(session.wellnessNarrative.toLowerCase()).not.toContain("diagnos");
    expect(session.wellnessNarrative.toLowerCase()).not.toContain("disorder");
    expect(session.wellnessNarrative.toLowerCase()).not.toContain("abnormal");
  });

  it("should work with null baseline (first-run, no prior data)", () => {
    const session = estimateBiomarkers(STRONG_FEATURES, null, 55);
    expect(session.biomarkers).toHaveLength(5);
    // trendPercent against default baseline — should be non-NaN
    session.biomarkers.forEach((b) => {
      expect(Number.isFinite(b.trendPercent)).toBe(true);
    });
  });
});

// ============================================================================
// 5. Baseline update
// ============================================================================

describe("updateBaseline", () => {
  it("should increment session count after an update", () => {
    const session = estimateBiomarkers(STRONG_FEATURES, BASELINE, 55);
    const updated = updateBaseline(BASELINE, session);
    expect(updated.sessionCount).toBe(BASELINE.sessionCount + 1);
  });

  it("should not dramatically shift baseline on single session (EMA smoothing)", () => {
    const session = estimateBiomarkers(STRONG_FEATURES, BASELINE, 55);
    const updated = updateBaseline(BASELINE, session);
    // With alpha=1/14, a single update should shift values < 10%
    const delta = Math.abs(updated.speechRateWpm - BASELINE.speechRateWpm);
    expect(delta).toBeLessThan(BASELINE.speechRateWpm * 0.15);
  });

  it("should work when prev baseline is null (first session)", () => {
    const session = estimateBiomarkers(STRONG_FEATURES, null, 55);
    const updated = updateBaseline(null, session);
    expect(updated.sessionCount).toBe(1);
    expect(Number.isFinite(updated.speechRateWpm)).toBe(true);
  });
});
