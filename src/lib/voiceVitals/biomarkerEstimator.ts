/**
 * biomarkerEstimator.ts — Derive 5 wellness-safe voice biomarkers
 * from raw acoustic features + optional Whisper transcript timing.
 *
 * COMPLIANCE:
 * - No diagnostic thresholds. No population norms comparison.
 * - All metrics: YOUR personal baseline vs YOUR current reading.
 * - Wellness framing only. "Discuss with your provider."
 * - No ML model. Deterministic math only.
 * - All processing on-device. No data transmitted.
 */

import type { AcousticFeatures } from "./acousticFeatures";

// Re-export so consumers only need one import path
export type { AcousticFeatures } from "./acousticFeatures";

// ============================================================================
// Types
// ============================================================================

/** A single voice biomarker reading. Wellness-framed, never diagnostic. */
export interface VoiceBiomarker {
  /** Unique stable key for this biomarker. */
  key: BiomarkerKey;
  /** Display label shown to user. */
  label: string;
  /** Wellness-safe description with no diagnostic language. */
  description: string;
  /** Current reading value. */
  value: number;
  /** Unit string for display. */
  unit: string;
  /** Trend vs baseline: positive = up, negative = down, 0 = no baseline. */
  trendPercent: number;
  /** Clamped confidence [0, 1] — shown as signal quality to user. */
  confidence: number;
  /** Timestamp (ms since epoch) when this reading was captured. */
  timestampMs: number;
}

export type BiomarkerKey =
  | "speech_rate"
  | "pitch_variability"
  | "respiration_rate"
  | "voice_clarity"
  | "speech_smoothness";

/** Per-biomarker baseline (your personal 14-day rolling average). */
export interface VoiceBaseline {
  speechRateWpm: number;
  pitchVariabilityHz: number;
  respirationRatePerMin: number;
  voiceClarityPct: number;
  speechSmoothnessPct: number;
  /** ISO timestamp of last baseline update. */
  updatedAt: string;
  /** Number of sessions this baseline was computed from. */
  sessionCount: number;
}

/** Full biomarker session result. */
export interface BiomarkerSession {
  sessionId: string;
  timestampMs: number;
  durationSec: number;
  biomarkers: VoiceBiomarker[];
  /** Wellness narrative for the session — always educational, never diagnostic. */
  wellnessNarrative: string;
  /** Data quality signal [0, 1]. */
  overallConfidence: number;
}

// ============================================================================
// Constants — wellness-safe, not diagnostic thresholds
// ============================================================================

/**
 * Default baseline: used ONLY when user has no prior readings.
 * These are wide typical ranges — not population norms, not targets.
 * User's own baseline replaces these after the first session.
 */
const DEFAULT_BASELINE: VoiceBaseline = {
  speechRateWpm: 140,
  pitchVariabilityHz: 30,
  respirationRatePerMin: 15,
  voiceClarityPct: 85,
  speechSmoothnessPct: 80,
  updatedAt: new Date().toISOString(),
  sessionCount: 0,
};

// ============================================================================
// Biomarker derivation
// ============================================================================

/**
 * Estimate speech rate in words per minute.
 *
 * Strategy (in priority order):
 * 1. If Whisper word timestamps are available → count words / voiced duration.
 * 2. Fallback: estimate word count from voiced duration using typical syllable
 *    cadence (4.5 syllables/sec at 1.5 syllables/word → ~3 words/sec).
 *
 * @param features    Acoustic features from the audio buffer.
 * @param wordCount   Optional word count from Whisper transcript.
 */
function estimateSpeechRate(
  features: AcousticFeatures,
  wordCount?: number,
): { wpm: number; confidence: number } {
  const voicedSec = features.durationSec * features.voicedFraction;
  if (voicedSec < 1.0) {
    return { wpm: 0, confidence: 0 };
  }

  if (wordCount !== undefined && wordCount > 0) {
    const wpm = (wordCount / voicedSec) * 60;
    // Confidence scales with word count (more words = better estimate)
    const confidence = Math.min(wordCount / 20, 1.0);
    return { wpm: Math.round(wpm), confidence };
  }

  // Acoustic fallback: ~3 words/sec heuristic from syllable rate
  const wpm = 3.0 * 60; // constant fallback — low confidence
  return { wpm, confidence: 0.35 };
}

/**
 * Estimate pitch variability (Hz std dev of F0).
 * Higher variability = more prosodic expression.
 * Educational observation only.
 */
function estimatePitchVariability(features: AcousticFeatures): {
  hz: number;
  confidence: number;
} {
  if (features.f0Hz === 0 || features.voicedFraction < 0.3) {
    return { hz: 0, confidence: 0 };
  }
  const confidence = Math.min(features.voicedFraction * 1.5, 1.0);
  return { hz: Math.round(features.f0Variability * 10) / 10, confidence };
}

/**
 * Estimate respiration rate from pause pattern.
 *
 * Speakers inhale during pauses. Long pauses (>0.3s) often correspond to
 * breath-taking events. Counting inter-phrase pauses gives a rough
 * respiration estimate. This is a proxy signal, not a direct measurement.
 *
 * Wellness-safe: "Your breathing pattern" — not "respiratory rate".
 */
function estimateRespirationRate(features: AcousticFeatures): {
  perMin: number;
  confidence: number;
} {
  if (features.durationSec < 5.0) {
    return { perMin: 0, confidence: 0 };
  }

  // Long pauses (>0.3s) are likely breath events
  const breathPauses = features.silenceSegments.filter((d) => d >= 0.3);
  if (breathPauses.length === 0) {
    return { perMin: 0, confidence: 0 };
  }

  const perMin = (breathPauses.length / features.durationSec) * 60;
  // Clamp to physiological plausibility window (4–30 bpm for wellness display)
  const clamped = Math.max(4, Math.min(30, Math.round(perMin)));
  // Confidence: needs at least 20 seconds and 3 breath events for reliability
  const confidence =
    Math.min(features.durationSec / 30, 1.0) *
    Math.min(breathPauses.length / 3, 1.0);
  return { perMin: clamped, confidence };
}

/**
 * Voice clarity — proxy for signal-to-noise via RMS energy.
 * Strong, consistent vocal energy = clearer voice signal.
 * Displayed as percentage: 100% = full, clean signal.
 * Not a diagnostic of vocal pathology.
 */
function estimateVoiceClarity(features: AcousticFeatures): {
  pct: number;
  confidence: number;
} {
  if (features.rmsEnergy === 0) {
    return { pct: 0, confidence: 0 };
  }
  // RMS in [0, 1] → map to [0, 100%]
  // Scale so typical speech (rms ~0.15–0.3) maps to 80–95%
  const scaled = Math.min(features.rmsEnergy / 0.3, 1.0);
  const pct = Math.round(scaled * 100);
  const confidence = features.voicedFraction;
  return { pct, confidence };
}

/**
 * Speech smoothness — inverse of hesitation/jitter.
 * High pause jitter = more variable pause lengths = more disfluent delivery.
 * Displayed as percentage: 100% = very smooth.
 * Wellness framing: "How consistently paced your speech sounds."
 */
function estimateSpeechSmoothness(features: AcousticFeatures): {
  pct: number;
  confidence: number;
} {
  if (features.pauseCount === 0) {
    // No pauses detected — either very short audio or fully voiced
    const pct = features.voicedFraction > 0.8 ? 95 : 0;
    return { pct, confidence: features.voicedFraction > 0.8 ? 0.5 : 0 };
  }

  // Normalize jitter: typical range 0–0.5s → 0 jitter = 100% smooth
  const normalizedJitter = Math.min(features.pauseJitter / 0.5, 1.0);
  const pct = Math.round((1 - normalizedJitter) * 100);
  const confidence =
    Math.min(features.pauseCount / 3, 1.0) *
    Math.min(features.durationSec / 15, 1.0);
  return { pct, confidence };
}

/**
 * Compute percent trend vs baseline.
 * Returns 0 if baseline is zero (no prior data).
 */
function trendVsBaseline(current: number, baseline: number): number {
  if (baseline === 0) return 0;
  return Math.round(((current - baseline) / baseline) * 100);
}

/**
 * Generate a session-level wellness narrative.
 * NEVER diagnostic. ALWAYS educational. ALWAYS suggests "discuss with provider."
 */
function buildWellnessNarrative(
  biomarkers: VoiceBiomarker[],
  baseline: VoiceBaseline,
): string {
  const speechRate = biomarkers.find((b) => b.key === "speech_rate");
  const pitchVar = biomarkers.find((b) => b.key === "pitch_variability");

  const observations: string[] = [];

  if (
    speechRate &&
    Math.abs(speechRate.trendPercent) >= 10 &&
    speechRate.confidence > 0.5
  ) {
    const dir = speechRate.trendPercent < 0 ? "slower" : "faster";
    observations.push(
      `Your speech cadence reads ${Math.abs(speechRate.trendPercent)}% ${dir} than your recent baseline.`,
    );
  }

  if (
    pitchVar &&
    Math.abs(pitchVar.trendPercent) >= 10 &&
    pitchVar.confidence > 0.4
  ) {
    const dir = pitchVar.trendPercent < 0 ? "lower" : "higher";
    observations.push(
      `Pitch variability is ${Math.abs(pitchVar.trendPercent)}% ${dir} than your recent pattern.`,
    );
  }

  if (observations.length === 0) {
    return (
      "Your voice acoustic patterns look consistent with your recent baseline. " +
      "Educational only — discuss any patterns you notice with your clinician."
    );
  }

  return (
    observations.join(" ") +
    " These are acoustic observations for your awareness — educational only. " +
    "Discuss any meaningful patterns with your prescriber or clinician."
  );
}

// ============================================================================
// Public API
// ============================================================================

/**
 * Derive all 5 wellness-safe voice biomarkers from acoustic features.
 *
 * @param features       Output of extractAcousticFeatures().
 * @param baseline       User's personal rolling baseline (or null for first run).
 * @param wordCount      Optional word count from Whisper transcript.
 * @param sessionId      Caller-provided unique session ID.
 */
export function estimateBiomarkers(
  features: AcousticFeatures,
  baseline: VoiceBaseline | null,
  wordCount?: number,
  sessionId?: string,
): BiomarkerSession {
  const bl = baseline ?? DEFAULT_BASELINE;
  const now = Date.now();
  const sid = sessionId ?? `vv_${now}`;

  const { wpm, confidence: wpmConf } = estimateSpeechRate(features, wordCount);
  const { hz: pitchHz, confidence: pitchConf } =
    estimatePitchVariability(features);
  const { perMin: respRate, confidence: respConf } =
    estimateRespirationRate(features);
  const { pct: claritPct, confidence: clarConf } =
    estimateVoiceClarity(features);
  const { pct: smoothPct, confidence: smoothConf } =
    estimateSpeechSmoothness(features);

  const biomarkers: VoiceBiomarker[] = [
    {
      key: "speech_rate",
      label: "Speech Rate",
      description:
        "How many words per minute you speak. Your personal trend — not compared to any population.",
      value: wpm,
      unit: "wpm",
      trendPercent: trendVsBaseline(wpm, bl.speechRateWpm),
      confidence: wpmConf,
      timestampMs: now,
    },
    {
      key: "pitch_variability",
      label: "Pitch Variability",
      description:
        "Variation in your voice pitch (F0 std dev). Tracks YOUR pattern over time. Educational only.",
      value: pitchHz,
      unit: "Hz",
      trendPercent: trendVsBaseline(pitchHz, bl.pitchVariabilityHz),
      confidence: pitchConf,
      timestampMs: now,
    },
    {
      key: "respiration_rate",
      label: "Respiration Pattern",
      description:
        "Estimated breathing rate from pause patterns in your speech. Informational, not medical.",
      value: respRate,
      unit: "/min",
      trendPercent: trendVsBaseline(respRate, bl.respirationRatePerMin),
      confidence: respConf,
      timestampMs: now,
    },
    {
      key: "voice_clarity",
      label: "Voice Clarity",
      description:
        "Signal strength of your vocal recording — how clear and consistent your voice sounds.",
      value: claritPct,
      unit: "%",
      trendPercent: trendVsBaseline(claritPct, bl.voiceClarityPct),
      confidence: clarConf,
      timestampMs: now,
    },
    {
      key: "speech_smoothness",
      label: "Speech Smoothness",
      description:
        "How consistently paced your speech is — tracks hesitation patterns over time. Educational.",
      value: smoothPct,
      unit: "%",
      trendPercent: trendVsBaseline(smoothPct, bl.speechSmoothnessPct),
      confidence: smoothConf,
      timestampMs: now,
    },
  ];

  const wellnessNarrative = buildWellnessNarrative(biomarkers, bl);
  const overallConfidence =
    biomarkers.reduce((sum, b) => sum + b.confidence, 0) / biomarkers.length;

  return {
    sessionId: sid,
    timestampMs: now,
    durationSec: features.durationSec,
    biomarkers,
    wellnessNarrative,
    overallConfidence,
  };
}

/**
 * Update a rolling baseline given a completed session.
 * 14-session exponential moving average (alpha = 1/14).
 */
export function updateBaseline(
  prev: VoiceBaseline | null,
  session: BiomarkerSession,
): VoiceBaseline {
  const alpha = 1 / 14;
  const prevOrDefault = prev ?? DEFAULT_BASELINE;

  const get = (key: BiomarkerKey): number =>
    session.biomarkers.find((b) => b.key === key)?.value ?? 0;

  const blend = (prevVal: number, newVal: number, conf: number): number => {
    if (newVal === 0 || conf < 0.3) return prevVal; // insufficient data
    return prevVal * (1 - alpha * conf) + newVal * alpha * conf;
  };

  const speechRateConf =
    session.biomarkers.find((b) => b.key === "speech_rate")?.confidence ?? 0;
  const pitchConf =
    session.biomarkers.find((b) => b.key === "pitch_variability")?.confidence ??
    0;
  const respConf =
    session.biomarkers.find((b) => b.key === "respiration_rate")?.confidence ??
    0;
  const clarConf =
    session.biomarkers.find((b) => b.key === "voice_clarity")?.confidence ?? 0;
  const smoothConf =
    session.biomarkers.find((b) => b.key === "speech_smoothness")?.confidence ??
    0;

  return {
    speechRateWpm: blend(
      prevOrDefault.speechRateWpm,
      get("speech_rate"),
      speechRateConf,
    ),
    pitchVariabilityHz: blend(
      prevOrDefault.pitchVariabilityHz,
      get("pitch_variability"),
      pitchConf,
    ),
    respirationRatePerMin: blend(
      prevOrDefault.respirationRatePerMin,
      get("respiration_rate"),
      respConf,
    ),
    voiceClarityPct: blend(
      prevOrDefault.voiceClarityPct,
      get("voice_clarity"),
      clarConf,
    ),
    speechSmoothnessPct: blend(
      prevOrDefault.speechSmoothnessPct,
      get("speech_smoothness"),
      smoothConf,
    ),
    updatedAt: new Date().toISOString(),
    sessionCount: prevOrDefault.sessionCount + 1,
  };
}
