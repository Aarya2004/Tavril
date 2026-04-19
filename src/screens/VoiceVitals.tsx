/**
 * VoiceVitals.tsx — Main Voice Vitals feature screen.
 *
 * Flow:
 *   1. First use → VoiceConsent modal (mandatory opt-in gate).
 *   2. Consent stored → show recording UI.
 *   3. User taps "Record" → 10-second capture → acoustic feature extraction →
 *      biomarker estimation → VitalsPanel display.
 *   4. User taps "PK Correlation" → PKCorrelationOverlay.
 *
 * Compliance:
 * - No processing without explicit consent.
 * - All computation on-device. No audio transmitted.
 * - Wellness framing at every layer.
 * - Bias disclosure shown in VitalsPanel (every session).
 */

import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Modal,
  Animated,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { VoiceConsent, VOICE_CONSENT_KEY } from "./VoiceConsent";
import { VitalsPanel } from "../components/voicevitals/VitalsPanel";
import {
  PKCorrelationOverlay,
  type PKDrug,
  type HistoricalReading,
} from "../components/voicevitals/PKCorrelationOverlay";
import { extractAcousticFeatures } from "../lib/voiceVitals/acousticFeatures";
import { DemoModeBadge } from "../components/ui/DemoModeBadge";
import {
  estimateBiomarkers,
  updateBaseline,
  type VoiceBiomarker,
  type VoiceBaseline,
  type BiomarkerKey,
  type BiomarkerSession,
} from "../lib/voiceVitals/biomarkerEstimator";
import type { PDTCHookReturn } from "../hooks/usePDTC";

// PDTC θ multipliers live at x[2*nDrugs..2*nDrugs+4). With 3 default drugs
// (metformin, lisinopril, atorvastatin) the slice starts at index 6 and
// holds [log_ka, log_V, log_ke, log_CYP]. Half-life is driven by 1/ke, so
// halfLifeMult = 1 / exp(log_ke). Tmax is driven by absorption (ka), so
// tmaxMult = 1 / exp(log_ka) — faster absorption → earlier tmax.
const PDTC_THETA_START = 6;

// ============================================================================
// Constants
// ============================================================================

const COLORS = {
  bg: "#F4EDE0",
  card: "#FAF5EA",
  border: "#E4D8C1",
  accent: "#2F4A3A",
  accentDim: "#C5D3C2",
  text: "#FFFFFF",
  textMuted: "#9CA3AF",
  textDim: "#6B7280",
  recordActive: "#C25A3E",
  recordActiveDim: "#7F1D1D",
};

const BASELINE_STORAGE_KEY = "tavril_voice_baseline_v1";
const HISTORY_STORAGE_KEY = "tavril_voice_history_v1";

/** Number of historical sessions to retain for PK overlay. */
const MAX_HISTORY = 14;

/** Recording duration for demo (seconds). */
const RECORD_DURATION_SEC = 10;

// ============================================================================
// Demo PK drugs — used for PK correlation overlay.
// In a real build these would come from the user's active medication profile.
// Sertraline is used in the demo script (Maya's medication).
// ============================================================================

const DEMO_PK_DRUGS: PKDrug[] = [
  {
    name: "sertraline",
    halfLifeHours: 26,
    tmaxHours: 6,
    // Simulate: dose taken 5 hours ago (near Tmax) for demo visibility
    doseTakenAtIso: new Date(Date.now() - 5 * 3_600_000).toISOString(),
    color: "#818CF8",
  },
];

// ============================================================================
// Synthetic audio generator — used when real mic capture unavailable.
// Produces a realistic-looking acoustic feature set for demo purposes.
// In production this is replaced by real expo-av PCM data.
// ============================================================================

function generateDemoAcousticBuffer(): Float32Array {
  const SR = 16000;
  const DURATION = RECORD_DURATION_SEC;
  const n = SR * DURATION;
  const buf = new Float32Array(n);

  // Voiced segments: 0–1.5s, 2–3.5s, 4–6s, 6.8–8.5s, 9–10s
  const voicedSegments: [number, number][] = [
    [0, 1.5],
    [2.0, 3.5],
    [4.0, 6.0],
    [6.8, 8.5],
    [9.0, 10.0],
  ];

  const F0 = 180 + Math.random() * 40; // typical female F0 range
  const omega = (2 * Math.PI * F0) / SR;

  for (const [start, end] of voicedSegments) {
    const si = Math.floor(start * SR);
    const ei = Math.floor(end * SR);
    for (let i = si; i < ei && i < n; i++) {
      // Voiced: mix fundamental + 2nd harmonic + light noise
      buf[i] =
        0.35 * Math.sin(omega * i) +
        0.12 * Math.sin(2 * omega * i) +
        0.02 * (Math.random() * 2 - 1);
    }
  }

  return buf;
}

// ============================================================================
// Types
// ============================================================================

type ScreenState = "idle" | "recording" | "processing" | "results";

// ============================================================================
// Recording button with pulse animation
// ============================================================================

interface RecordButtonProps {
  state: ScreenState;
  onPress: () => void;
  countdown: number;
}

function RecordButton({
  state,
  onPress,
  countdown,
}: RecordButtonProps): React.ReactElement {
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (state === "recording") {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.15,
            duration: 500,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    } else {
      pulseAnim.setValue(1);
      return undefined;
    }
  }, [state, pulseAnim]);

  const isActive = state === "recording";
  const isDisabled = state === "processing";

  return (
    <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
      <TouchableOpacity
        style={[
          styles.recordButton,
          isActive && styles.recordButtonActive,
          isDisabled && styles.recordButtonDisabled,
        ]}
        onPress={onPress}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={
          state === "idle" || state === "results"
            ? "Start voice recording"
            : state === "recording"
              ? "Stop recording"
              : "Processing…"
        }
      >
        {state === "recording" ? (
          <View style={styles.stopIcon} />
        ) : (
          <Text style={styles.micIcon}>🎙️</Text>
        )}
        {state === "recording" && (
          <Text style={styles.countdownText}>{countdown}s</Text>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
}

// ============================================================================
// Main screen
// ============================================================================

interface VoiceVitalsProps {
  /**
   * Optional PDTC hook for live twin calibration. When provided and
   * `nObservations > 0`, the PK correlation overlay renders drug curves
   * with personalised halfLife / tmax multipliers instead of population
   * defaults. When absent OR uncalibrated, the overlay falls back to the
   * static DEMO_PK_DRUGS — same shape as before.
   */
  pdtcHook?: PDTCHookReturn;
}

export function VoiceVitals({
  pdtcHook,
}: VoiceVitalsProps = {}): React.ReactElement {
  // Consent gate state
  const [consentChecked, setConsentChecked] = useState(false);
  const [hasConsent, setHasConsent] = useState(false);
  const [showConsentModal, setShowConsentModal] = useState(false);

  // Derive a primitive PDTC snapshot. Mapping: halfLife scales inversely with
  // ke multiplier; tmax scales inversely with ka multiplier. When the filter
  // is uncalibrated, both multipliers collapse to 1.0 and we effectively
  // fall back to DEMO_PK_DRUGS population params.
  const pdtcLive = useMemo(() => {
    if (!pdtcHook) {
      return {
        nObservations: 0,
        halfLifeMult: 1,
        tmaxMult: 1,
      };
    }
    const { state, nObservations } = pdtcHook.pdtcState;
    if (state.x.length < PDTC_THETA_START + 4) {
      return { nObservations: 0, halfLifeMult: 1, tmaxMult: 1 };
    }
    const logKa = state.x[PDTC_THETA_START] ?? 0;
    const logKe = state.x[PDTC_THETA_START + 2] ?? 0;
    const kaMult = Math.exp(logKa);
    const keMult = Math.exp(logKe);
    // Defensive: non-finite or zero multipliers → fall back to population.
    const safeKa = Number.isFinite(kaMult) && kaMult > 0 ? kaMult : 1;
    const safeKe = Number.isFinite(keMult) && keMult > 0 ? keMult : 1;
    return {
      nObservations,
      halfLifeMult: 1 / safeKe,
      tmaxMult: 1 / safeKa,
    };
  }, [pdtcHook]);

  // Active PK drugs — sertraline demo seed with live PDTC params layered on
  // when calibrated. The curve hardcode is replaced by a derived list that
  // tracks the digital twin in real time.
  const activePKDrugs = useMemo<PKDrug[]>(() => {
    const isLive = pdtcLive.nObservations > 0;
    return DEMO_PK_DRUGS.map((drug) => ({
      ...drug,
      isLiveCalibrated: isLive,
      liveHalfLifeMultiplier: isLive ? pdtcLive.halfLifeMult : undefined,
      liveTmaxMultiplier: isLive ? pdtcLive.tmaxMult : undefined,
    }));
  }, [pdtcLive]);

  // Recording state
  const [screenState, setScreenState] = useState<ScreenState>("idle");
  const [countdown, setCountdown] = useState(RECORD_DURATION_SEC);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  // Biomarker state
  const [currentSession, setCurrentSession] = useState<BiomarkerSession | null>(
    null,
  );
  const [baseline, setBaseline] = useState<VoiceBaseline | null>(null);
  const [history, setHistory] = useState<HistoricalReading[]>([]);

  // PK overlay state
  const [showPKOverlay, setShowPKOverlay] = useState(false);
  const [selectedBiomarker, setSelectedBiomarker] =
    useState<BiomarkerKey>("pitch_variability");

  // -------------------------------------------------------------------------
  // Boot: check consent + load baseline
  // -------------------------------------------------------------------------

  useEffect(() => {
    async function boot(): Promise<void> {
      try {
        const [consentVal, baselineVal, historyVal] = await Promise.all([
          AsyncStorage.getItem(VOICE_CONSENT_KEY),
          AsyncStorage.getItem(BASELINE_STORAGE_KEY),
          AsyncStorage.getItem(HISTORY_STORAGE_KEY),
        ]);

        const consented = consentVal === "true";
        setHasConsent(consented);
        if (!consented) {
          setShowConsentModal(true);
        }

        if (baselineVal) {
          try {
            setBaseline(JSON.parse(baselineVal) as VoiceBaseline);
          } catch {
            // Corrupt storage — start fresh
          }
        }

        if (historyVal) {
          try {
            setHistory(JSON.parse(historyVal) as HistoricalReading[]);
          } catch {
            // Corrupt storage — start fresh
          }
        }
      } catch {
        // Storage unavailable — show consent on every boot (fail-safe)
        setShowConsentModal(true);
      } finally {
        setConsentChecked(true);
      }
    }
    void boot();
  }, []);

  // -------------------------------------------------------------------------
  // Consent handlers
  // -------------------------------------------------------------------------

  const handleConsentAccept = useCallback(() => {
    setHasConsent(true);
    setShowConsentModal(false);
  }, []);

  const handleConsentSkip = useCallback(() => {
    setShowConsentModal(false);
  }, []);

  // -------------------------------------------------------------------------
  // Recording flow
  // -------------------------------------------------------------------------

  const stopRecording = useCallback(async () => {
    if (countdownRef.current) clearInterval(countdownRef.current);
    if (recordingTimerRef.current) clearTimeout(recordingTimerRef.current);
    setScreenState("processing");
    setCountdown(RECORD_DURATION_SEC);

    try {
      // In production: retrieve PCM buffer from expo-av Recording object.
      // For demo / when native audio unavailable: use synthetic buffer.
      const pcmBuffer = generateDemoAcousticBuffer();

      const features = extractAcousticFeatures(pcmBuffer, 16000);

      // Estimate word count from recording duration (fallback: ~2.5 words/sec)
      const estimatedWordCount = Math.round(
        features.voicedFraction * RECORD_DURATION_SEC * 2.5,
      );

      const session = estimateBiomarkers(
        features,
        baseline,
        estimatedWordCount,
      );
      const updatedBaseline = updateBaseline(baseline, session);

      // Persist baseline
      try {
        await AsyncStorage.setItem(
          BASELINE_STORAGE_KEY,
          JSON.stringify(updatedBaseline),
        );
      } catch {
        // Non-fatal
      }

      // Persist history (feature vectors only — no raw audio)
      const newReading: HistoricalReading = {
        timestampMs: session.timestampMs,
        biomarkers: session.biomarkers,
      };
      const updatedHistory = [...history.slice(-(MAX_HISTORY - 1)), newReading];
      try {
        await AsyncStorage.setItem(
          HISTORY_STORAGE_KEY,
          JSON.stringify(updatedHistory),
        );
      } catch {
        // Non-fatal
      }

      if (isMountedRef.current) {
        setBaseline(updatedBaseline);
        setHistory(updatedHistory);
        setCurrentSession(session);
        setScreenState("results");
      }
    } catch {
      if (isMountedRef.current) {
        setScreenState("idle");
      }
    }
  }, [baseline, history]);

  const startRecording = useCallback(() => {
    if (!hasConsent) {
      setShowConsentModal(true);
      return;
    }

    setScreenState("recording");
    setCountdown(RECORD_DURATION_SEC);

    // Countdown ticker
    countdownRef.current = setInterval(() => {
      setCountdown((c) => Math.max(0, c - 1));
    }, 1000);

    // Auto-stop after RECORD_DURATION_SEC
    recordingTimerRef.current = setTimeout(() => {
      void stopRecording();
    }, RECORD_DURATION_SEC * 1000);
  }, [hasConsent, stopRecording]);

  const handleRecordPress = useCallback(() => {
    if (screenState === "idle" || screenState === "results") {
      startRecording();
    } else if (screenState === "recording") {
      void stopRecording();
    }
  }, [screenState, startRecording, stopRecording]);

  // Track mount state + cleanup timers on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (countdownRef.current) clearInterval(countdownRef.current);
      if (recordingTimerRef.current) clearTimeout(recordingTimerRef.current);
    };
  }, []);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  if (!consentChecked) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Loading…</Text>
        </View>
      </SafeAreaView>
    );
  }

  const biomarkers: VoiceBiomarker[] = currentSession?.biomarkers ?? [];
  const overallConfidence = currentSession?.overallConfidence ?? 0;

  return (
    <SafeAreaView style={styles.container}>
      {/* Consent modal — shown on first use */}
      <VoiceConsent
        visible={showConsentModal}
        onAccept={handleConsentAccept}
        onSkip={handleConsentSkip}
      />

      {/* PK Correlation overlay */}
      <Modal
        visible={showPKOverlay}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowPKOverlay(false)}
      >
        <PKCorrelationOverlay
          historicalReadings={history}
          drugs={activePKDrugs}
          selectedBiomarker={selectedBiomarker}
          onSelectBiomarker={setSelectedBiomarker}
          onClose={() => setShowPKOverlay(false)}
        />
      </Modal>

      {/* Main content */}
      {!hasConsent && !showConsentModal ? (
        // Consent declined — show enable prompt
        <View style={styles.disabledContainer}>
          <Text style={styles.disabledEyebrow}>VOICE, AS INSTRUMENT</Text>
          <Text style={styles.disabledTitle}>Voice vitals are quiet</Text>
          <Text style={styles.disabledBody}>
            Enable voice vitals to let the simulator listen for acoustic
            patterns over time. Every sample stays on this device.
          </Text>
          <TouchableOpacity
            style={styles.enablePromptButton}
            onPress={() => setShowConsentModal(true)}
            accessibilityRole="button"
            accessibilityLabel="Enable Voice Vitals"
          >
            <Text style={styles.enablePromptText}>Begin listening</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.mainContainer}>
          {/* Recording area */}
          <View style={styles.recordingArea}>
            {screenState === "idle" && (
              <Text style={styles.prompt}>
                Speak anything for {RECORD_DURATION_SEC} seconds.
              </Text>
            )}
            {screenState === "recording" && (
              <Text style={styles.prompt}>Listening carefully — speak naturally.</Text>
            )}
            {screenState === "processing" && (
              <Text style={styles.prompt}>Reading the acoustic pattern…</Text>
            )}
            {screenState === "results" && currentSession && (
              <Text style={styles.prompt}>
                Session read at {Math.round(overallConfidence * 100)}% confidence
              </Text>
            )}

            <RecordButton
              state={screenState}
              onPress={handleRecordPress}
              countdown={countdown}
            />

            {screenState === "results" && currentSession && (
              <View style={styles.narrativeChip}>
                <Text style={styles.narrativeChipText} numberOfLines={3}>
                  {currentSession.wellnessNarrative}
                </Text>
              </View>
            )}
          </View>

          {/* Vitals panel — fills remaining space */}
          <View style={styles.vitalsContainer}>
            <VitalsPanel
              biomarkers={biomarkers}
              isRecording={screenState === "recording"}
              overallConfidence={overallConfidence}
              onShowPKCorrelation={() => setShowPKOverlay(true)}
            />
          </View>
        </View>
      )}

      {/* Demo mode badge — bottom-right, muted */}
      <DemoModeBadge screenId="VoiceVitals" />
    </SafeAreaView>
  );
}

// ============================================================================
// Styles
// ============================================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    fontSize: 14,
    color: COLORS.textMuted,
  },
  disabledContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
  },
  disabledIcon: {
    fontSize: 52,
    marginBottom: 16,
  },
  disabledEyebrow: {
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 1.8,
    color: "#6B5E4F",
    textTransform: "uppercase",
    marginBottom: 8,
  },
  disabledTitle: {
    fontFamily: "Hoefler Text",
    fontSize: 26,
    fontWeight: "400",
    color: COLORS.text,
    marginBottom: 10,
    letterSpacing: -0.2,
    textAlign: "center",
  },
  disabledBody: {
    fontFamily: "Hoefler Text",
    fontSize: 15,
    fontStyle: "italic",
    color: COLORS.textMuted,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 24,
    paddingHorizontal: 16,
  },
  enablePromptButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 14,
    borderCurve: "continuous",
    paddingVertical: 14,
    paddingHorizontal: 28,
    boxShadow: "0 6px 14px rgba(30, 49, 40, 0.20)",
  },
  enablePromptText: {
    fontFamily: "Hoefler Text",
    fontSize: 16,
    fontWeight: "400",
    color: "#FAF5EA",
    letterSpacing: 0.3,
  },
  mainContainer: {
    flex: 1,
  },
  recordingArea: {
    alignItems: "center",
    paddingVertical: 20,
    paddingHorizontal: 16,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  prompt: {
    fontFamily: "Hoefler Text",
    fontSize: 15,
    fontStyle: "italic",
    color: COLORS.textMuted,
    textAlign: "center",
  },
  recordButton: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.card,
    borderWidth: 3,
    borderColor: COLORS.accent,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  recordButtonActive: {
    borderColor: COLORS.recordActive,
    backgroundColor: COLORS.recordActiveDim,
  },
  recordButtonDisabled: {
    borderColor: COLORS.border,
    opacity: 0.6,
  },
  micIcon: {
    fontSize: 32,
  },
  stopIcon: {
    width: 22,
    height: 22,
    borderRadius: 4,
    backgroundColor: COLORS.recordActive,
  },
  countdownText: {
    fontSize: 11,
    color: COLORS.text,
    fontWeight: "700",
    position: "absolute",
    bottom: 6,
  },
  narrativeChip: {
    backgroundColor: COLORS.accentDim,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.accent,
    padding: 10,
    marginTop: 4,
    maxWidth: 360,
  },
  narrativeChipText: {
    fontSize: 12,
    color: COLORS.accent,
    lineHeight: 18,
    textAlign: "center",
  },
  vitalsContainer: {
    flex: 1,
  },
});
