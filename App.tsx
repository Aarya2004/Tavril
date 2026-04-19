import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  StyleSheet,
  View,
  Text,
  SafeAreaView,
  Dimensions,
  Animated,
  Easing,
  Pressable,
  ScrollView,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { speak, stopSpeaking } from "./src/lib/voice/speak";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ModelDownload } from "./src/screens/ModelDownload";
import { modelManager } from "./src/lib/modelDownload/modelManager";

import {
  PhoneCallUI,
  FunctionTrace,
  HealthProfile,
  VoiceMetrics,
  WellnessDisclaimer,
  LatencyBreakdown,
} from "./src/components";
import { BreathingOrb } from "./src/components/ui/BreathingOrb";
import { PaperBackdrop, Hairline } from "./src/components/ui/PaperBackdrop";
import {
  colors,
  motion as motionTokens,
  palette,
  radius,
  space,
  type,
} from "./src/theme/tokens";
import { WellnessIntro } from "./src/screens/WellnessIntro";
import { VisionDemo } from "./src/screens/VisionDemo";
import { Settings } from "./src/screens/Settings";
import { JourneyScreen } from "./src/screens/UserJourney";
import { RestaurantScreen } from "./src/screens/Restaurant";
import { VisitScribe } from "./src/screens/VisitScribe";
import { BodyScope } from "./src/screens/BodyScope";
import { VoiceVitals } from "./src/screens/VoiceVitals";
import { WhyAtRisk } from "./src/screens/WhyAtRisk";
import { NewPatientOnboarding } from "./src/screens/NewPatientOnboarding";
import { Advocate } from "./src/screens/Advocate";
import { useTavril } from "./src/hooks/useTavril";
import { usePDTC } from "./src/hooks/usePDTC";
import { useAudioCapture, prewarmSTT } from "./src/hooks/useAudioCapture";
import { VoiceMetrics as VoiceMetricsType } from "./src/types";
import { DEMO_USER_PROFILE } from "./src/lib/database/data";
import { resolveBestVoiceId } from "./src/lib/voice/selectVoice";
import { DemoPhaseProvider, useDemoPhase } from "./src/lib/demo/demoPhase";
import { PhaseScrubber, DemoBadge } from "./src/components/demo";
import { DiagOverlay } from "./src/components/DiagOverlay";
import { emit } from "./src/lib/diag/diag";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const IS_TABLET = SCREEN_WIDTH >= 768;
const WELLNESS_ACCEPTED_KEY = "tavril_wellness_accepted_v1";

type ViewMode =
  | "call"
  | "trace"
  | "profile"
  | "metrics"
  | "scan"
  | "journey"
  | "restaurant"
  | "scribe"
  | "bodyscope"
  | "vitals"
  | "risk"
  | "advocate";

export default function App(): React.ReactElement {
  // Launch into "week-1" so the tab bar and Advocate screen are immediately
  // reachable. The "new-patient" onboarding is still in the app and can be
  // scrubbed back to via PhaseScrubber for the Day-0 beat if the demo needs
  // it, but starting there forced presenters through a fumble-prone
  // onboarding flow before they could reach any other surface.
  return (
    <DemoPhaseProvider initialPhase="week-1">
      <AppShell />
    </DemoPhaseProvider>
  );
}

function AppShell(): React.ReactElement {
  const { phase } = useDemoPhase();

  const [isCallActive, setIsCallActive] = useState(false);
  // Default tab is Advocate — the demo landing surface. All other tabs are
  // reachable via the tab bar but Advocate is what the presenter opens into.
  const [viewMode, setViewMode] = useState<ViewMode>("advocate");
  const [currentVoiceMetrics, setCurrentVoiceMetrics] =
    useState<VoiceMetricsType | null>(null);
  const [historicalVoiceMetrics, setHistoricalVoiceMetrics] = useState<
    VoiceMetricsType[]
  >([]);
  const [showWellnessIntro, setShowWellnessIntro] = useState(false);
  const [wellnessCheckDone, setWellnessCheckDone] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [modelsReady, setModelsReady] = useState<boolean | null>(null);

  const {
    isReady,
    isDownloading,
    downloadProgress,
    isProcessing,
    transcript,
    response,
    functionCalls,
    healthProfile,
    routingDecision,
    error,
    stageTimings,
    stageHistory,
    initializeModel,
    processTranscript,
  } = useTavril();

  const {
    isRecording,
    audioLevel,
    startRecording,
    stopRecording,
    error: audioError,
  } = useAudioCapture();

  const pdtcHook = usePDTC();

  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    emit("app:mount", "info");
    emit("models:check", "info");
    modelManager
      .areAllReady()
      .then((ready) => {
        emit(ready ? "models:ready" : "models:missing", ready ? "ok" : "warn");
        setModelsReady(ready);
      })
      .catch((err) => {
        emit("models:check_error", "error", {
          message: err instanceof Error ? err.message : String(err),
        });
        setModelsReady(false);
      });
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(WELLNESS_ACCEPTED_KEY)
      .then((value: string | null) => {
        if (value !== "true") {
          setShowWellnessIntro(true);
        }
        setWellnessCheckDone(true);
      })
      .catch(() => {
        setShowWellnessIntro(true);
        setWellnessCheckDone(true);
      });
  }, []);

  const handleWellnessAccept = useCallback(() => {
    AsyncStorage.setItem(WELLNESS_ACCEPTED_KEY, "true").catch(() => {});
    setShowWellnessIntro(false);
  }, []);

  useEffect(() => {
    if (modelsReady !== true) return;
    initializeModel();
    resolveBestVoiceId();
    // Pre-warm Cactus whisper so the first mic press doesn't race a cold
    // 10-second model load. Fire-and-forget — init failures auto-retry on
    // the first real transcribe call.
    prewarmSTT();
  }, [modelsReady, initializeModel]);

  useEffect(() => {
    if (response && isCallActive) {
      setIsSpeaking(true);
      void speak(response, {
        onDone: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false),
      });
    }
  }, [response, isCallActive]);

  const handleStartCall = useCallback(async () => {
    setIsCallActive(true);

    const greeting =
      "Hey, good morning! I'm Tavril, your medication interaction simulator. What medications are you currently taking? I'll help you explore any potential interactions — and flag anything worth discussing with your provider.";
    setIsSpeaking(true);
    await speak(greeting, {
      onDone: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    });
  }, []);

  const handleEndCall = useCallback(() => {
    setIsCallActive(false);
    void stopSpeaking();
    setIsSpeaking(false);
  }, []);

  const handleStartListening = useCallback(async () => {
    await stopSpeaking();
    // Let AVSpeechSynthesizer fully release its audio route before the mic
    // engages — without this, iOS carries voice-processing state from TTS
    // into the recording input unit and gates the user's voice.
    await new Promise((r) => setTimeout(r, 120));
    await startRecording();
  }, [startRecording]);

  const handleStopListening = useCallback(async () => {
    const text = await stopRecording();
    if (text) {
      const newMetrics = {
        timestamp: Date.now(),
        speakingRate: 140 + Math.random() * 30,
        pitchMean: 150 + Math.random() * 40,
        pitchVariability: 10 + Math.random() * 8,
        energy: 0.3 + Math.random() * 0.3,
        pauseDuration: 0.2 + Math.random() * 0.3,
      };
      setCurrentVoiceMetrics(newMetrics);
      setHistoricalVoiceMetrics((prev) => [...prev.slice(-19), newMetrics]);

      await processTranscript(text);
    }
  }, [stopRecording, processTranscript]);

  if (!wellnessCheckDone) {
    return (
      <View style={styles.loadingContainer}>
        <PaperBackdrop />
        <StatusBar style="dark" />
      </View>
    );
  }

  if (modelsReady === null) {
    return (
      <View style={styles.loadingContainer}>
        <PaperBackdrop />
        <StatusBar style="dark" />
        <WellnessIntro
          visible={showWellnessIntro}
          onAccept={handleWellnessAccept}
        />
      </View>
    );
  }

  if (!modelsReady) {
    return (
      <>
        <WellnessIntro
          visible={showWellnessIntro}
          onAccept={handleWellnessAccept}
        />
        <ModelDownload onComplete={() => setModelsReady(true)} />
      </>
    );
  }

  if (!isReady) {
    return (
      <View style={styles.loadingContainer}>
        <PaperBackdrop accented />
        <StatusBar style="dark" />
        <WellnessIntro
          visible={showWellnessIntro}
          onAccept={handleWellnessAccept}
        />
        <SafeAreaView style={styles.loadingSafe}>
          <View style={styles.loadingContent}>
            <Text style={styles.loadingIssue}>No. I · MMXXVI</Text>
            <Text style={styles.loadingWordmark}>TAVRIL</Text>
            <Text style={styles.loadingTagline}>
              An educational simulator of medication interactions
            </Text>
            <View style={styles.loadingOrb}>
              <BreathingOrb
                mode={isDownloading ? "processing" : "rest"}
                size={120}
              />
            </View>
            {isDownloading ? (
              <>
                <Text style={styles.loadingText}>
                  Retrieving the compendium —{" "}
                  {Math.round(downloadProgress * 100)}%
                </Text>
                <View style={styles.progressBar}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${downloadProgress * 100}%` },
                    ]}
                  />
                </View>
              </>
            ) : (
              <Text style={styles.loadingText}>Setting the lamps alight…</Text>
            )}
            {error != null && error.length > 0 && (
              <Text style={styles.errorText}>{error}</Text>
            )}
          </View>
        </SafeAreaView>
      </View>
    );
  }

  // Day 0 takeover — the keynote's first beat. All prerequisites (wellness
  // accepted, models downloaded, useTavril ready) are satisfied above, so
  // we can safely render the new-patient flow full-screen.
  if (phase === "new-patient") {
    // Tap-to-start → 5-second auto-stop recording → returns transcribed text.
    // Single-call contract matches NewPatientOnboarding's onCaptureMedication
    // prop. Throws a descriptive Error so the screen can show WHY capture
    // failed — generic null would hide permission / audio-session issues
    // and users would blame the model.
    const onCaptureMedication = async (): Promise<string | null> => {
      await startRecording();
      // Give the audio session ~200ms to actually engage after
      // setAudioModeAsync flips to recording. Without this the first
      // fraction of speech is lost to the mode-swap transition.
      await new Promise((resolve) => setTimeout(resolve, 200));
      if (audioError && audioError.length > 0) {
        // startRecording set the error synchronously (permission denied,
        // mic in use, etc.). Surface it rather than silently timing out.
        throw new Error(audioError);
      }
      await new Promise((resolve) => setTimeout(resolve, 5000));
      const text = await stopRecording();
      return text && text.trim().length > 0 ? text : null;
    };
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <NewPatientOnboarding onCaptureMedication={onCaptureMedication} />
        <DiagOverlay />
      </SafeAreaView>
    );
  }

  if (IS_TABLET) {
    return (
      <View style={styles.container}>
        <PaperBackdrop />
        <StatusBar style="dark" />
        <WellnessIntro
          visible={showWellnessIntro}
          onAccept={handleWellnessAccept}
        />
        <SafeAreaView style={{ flex: 1 }}>
          <PhaseScrubber />
          <View style={styles.tabletLayout}>
            <View style={styles.tabletMain}>
              <PhoneCallUI
                isActive={isCallActive}
                isListening={isRecording}
                isProcessing={isProcessing}
                isSpeaking={isSpeaking}
                audioLevel={audioLevel}
                transcript={transcript}
                response={response}
                onStartCall={handleStartCall}
                onEndCall={handleEndCall}
                onStartListening={handleStartListening}
                onStopListening={handleStopListening}
              />
              <WellnessDisclaimer />
            </View>
            <View style={styles.tabletSidebar}>
              <View style={styles.sidebarPanel}>
                <LatencyBreakdown
                  timings={stageTimings}
                  history={stageHistory}
                  isProcessing={isProcessing}
                  routingDecision={routingDecision}
                />
              </View>
              <View style={styles.sidebarPanel}>
                <FunctionTrace
                  functionCalls={functionCalls}
                  routingDecision={routingDecision}
                  isProcessing={isProcessing}
                />
              </View>
              <View style={styles.sidebarPanel}>
                <HealthProfile profile={healthProfile} />
              </View>
              <View style={styles.sidebarPanel}>
                <VoiceMetrics
                  currentMetrics={currentVoiceMetrics}
                  historicalMetrics={historicalVoiceMetrics}
                  baseline={DEMO_USER_PROFILE.voiceBaseline}
                />
              </View>
            </View>
          </View>
          <DemoBadge />
          <DiagOverlay />
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <PaperBackdrop />
      <StatusBar style="dark" />
      <WellnessIntro
        visible={showWellnessIntro}
        onAccept={handleWellnessAccept}
      />
      <SafeAreaView style={{ flex: 1 }}>
        <PhaseScrubber />
        <ApothecaryTabBar
          viewMode={viewMode}
          setViewMode={setViewMode}
          traceCount={functionCalls.length}
        />

        {/* Content */}
        <View style={styles.content}>
          {viewMode === "call" && (
            <View style={styles.callView}>
              <View style={styles.latencyHudBar}>
                <LatencyBreakdown
                  timings={stageTimings}
                  history={stageHistory}
                  isProcessing={isProcessing}
                  routingDecision={routingDecision}
                />
              </View>
              <PhoneCallUI
                isActive={isCallActive}
                isListening={isRecording}
                isProcessing={isProcessing}
                isSpeaking={isSpeaking}
                audioLevel={audioLevel}
                transcript={transcript}
                response={response}
                onStartCall={handleStartCall}
                onEndCall={handleEndCall}
                onStartListening={handleStartListening}
                onStopListening={handleStopListening}
              />
              <WellnessDisclaimer compact />
            </View>
          )}
          {viewMode === "trace" && (
            <FunctionTrace
              functionCalls={functionCalls}
              routingDecision={routingDecision}
              isProcessing={isProcessing}
            />
          )}
          {viewMode === "profile" && <HealthProfile profile={healthProfile} />}
          {viewMode === "metrics" && (
            <VoiceMetrics
              currentMetrics={currentVoiceMetrics}
              historicalMetrics={historicalVoiceMetrics}
              baseline={DEMO_USER_PROFILE.voiceBaseline}
            />
          )}
          {viewMode === "scan" && <VisionDemo />}
          {viewMode === "journey" && <JourneyScreen />}
          {viewMode === "restaurant" && <RestaurantScreen />}
          {viewMode === "scribe" && <VisitScribe />}
          {viewMode === "bodyscope" && <BodyScope pdtcHook={pdtcHook} />}
          {viewMode === "vitals" && <VoiceVitals pdtcHook={pdtcHook} />}
          {viewMode === "risk" && <WhyAtRisk pdtcHook={pdtcHook} />}
          {viewMode === "advocate" && <Advocate />}
        </View>

        <DemoBadge />
        <DiagOverlay />

        {/* Floating error — shows actual message for debugging */}
        {((error != null && error.length > 0) ||
          (audioError != null && audioError.length > 0)) && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>
              {audioError && audioError.length > 0
                ? `AUDIO: ${audioError}`
                : error && error.length > 0
                  ? `TAVRIL: ${error}`
                  : "Something went wrong — tap to retry"}
            </Text>
          </View>
        )}
      </SafeAreaView>
    </View>
  );
}

// Apothecary tab bar — serif italic labels, organic underline, quiet dividers.
const TAB_ORDER: { mode: ViewMode; label: string }[] = [
  { mode: "advocate", label: "Advocate" },
  { mode: "call", label: "Consult" },
  { mode: "trace", label: "Trace" },
  { mode: "profile", label: "Profile" },
  { mode: "metrics", label: "Voice" },
  { mode: "scan", label: "Scan" },
  { mode: "journey", label: "Journey" },
  { mode: "restaurant", label: "Table" },
  { mode: "scribe", label: "Scribe" },
  { mode: "bodyscope", label: "Body" },
  { mode: "vitals", label: "Vitals" },
  { mode: "risk", label: "Risk" },
];

const ApothecaryTabBar: React.FC<{
  viewMode: ViewMode;
  setViewMode: (v: ViewMode) => void;
  traceCount: number;
}> = ({ viewMode, setViewMode, traceCount }) => {
  return (
    <View style={tabStyles.root}>
      <Hairline />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={tabStyles.content}
      >
        {TAB_ORDER.map(({ mode, label }) => {
          const active = viewMode === mode;
          return (
            <TabPill
              key={mode}
              label={label}
              active={active}
              badge={
                mode === "trace" && traceCount > 0 ? traceCount : undefined
              }
              onPress={() => setViewMode(mode)}
            />
          );
        })}
      </ScrollView>
      <Hairline />
    </View>
  );
};

const TabPill: React.FC<{
  label: string;
  active: boolean;
  badge?: number;
  onPress: () => void;
}> = ({ label, active, badge, onPress }) => {
  const underlineAnim = useRef(new Animated.Value(active ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(underlineAnim, {
      toValue: active ? 1 : 0,
      duration: motionTokens.quick,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [active, underlineAnim]);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      style={tabStyles.pill}
    >
      <Text style={[tabStyles.label, active && tabStyles.labelActive]}>
        {label}
      </Text>
      {badge != null ? (
        <View style={tabStyles.badge}>
          <Text style={tabStyles.badgeText}>{badge}</Text>
        </View>
      ) : null}
      <Animated.View
        style={[
          tabStyles.underline,
          {
            transform: [{ scaleX: underlineAnim }],
            opacity: underlineAnim,
          },
        ]}
      />
    </Pressable>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  loadingSafe: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingContent: {
    alignItems: "center",
    paddingHorizontal: space.xxl,
    gap: space.sm,
  },
  loadingIssue: {
    ...type.label,
    color: colors.textMute,
    fontSize: 10,
    marginBottom: space.xs,
  },
  loadingWordmark: {
    ...type.hero,
    color: colors.text,
    fontSize: 42,
    letterSpacing: 8,
  },
  loadingTagline: {
    ...type.subtitle,
    color: colors.textSoft,
    fontSize: 14,
    textAlign: "center",
    marginBottom: space.lg,
  },
  loadingOrb: {
    marginVertical: space.md,
  },
  loadingText: {
    ...type.body,
    fontStyle: "italic",
    color: colors.textSoft,
    fontSize: 14,
    marginBottom: space.md,
    textAlign: "center",
  },
  progressBar: {
    width: 220,
    height: 2,
    backgroundColor: colors.divider,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: colors.accent,
  },
  errorText: {
    ...type.caption,
    color: colors.alertDeep,
    marginTop: space.md,
    textAlign: "center",
    fontStyle: "italic",
  },

  tabletLayout: {
    flex: 1,
    flexDirection: "row",
  },
  tabletMain: { flex: 1 },
  tabletSidebar: {
    width: 360,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.divider,
    padding: space.sm,
    gap: space.sm,
  },
  sidebarPanel: { flex: 1 },

  content: { flex: 1 },
  callView: { flex: 1 },
  latencyHudBar: {
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    paddingBottom: space.xs,
  },
  errorBanner: {
    position: "absolute",
    bottom: space.lg,
    left: space.lg,
    right: space.lg,
    backgroundColor: palette.terracottaTint,
    borderLeftWidth: 3,
    borderLeftColor: colors.alert,
    padding: space.md,
    borderRadius: radius.md,
    borderCurve: "continuous",
  },
  errorBannerText: {
    ...type.body,
    color: colors.alertDeep,
    textAlign: "center",
    fontSize: 14,
    fontStyle: "italic",
  },
});

const tabStyles = StyleSheet.create({
  root: {
    backgroundColor: palette.parchmentSoft,
  },
  content: {
    flexDirection: "row",
    paddingHorizontal: space.lg,
  },
  pill: {
    paddingVertical: space.md,
    paddingHorizontal: space.md,
    alignItems: "center",
    gap: 4,
    position: "relative",
  },
  label: {
    ...type.subtitle,
    fontSize: 14,
    color: colors.textMute,
    fontStyle: "italic",
  },
  labelActive: {
    color: colors.accent,
  },
  underline: {
    position: "absolute",
    bottom: 4,
    left: "15%",
    width: "70%",
    height: 1.5,
    backgroundColor: colors.accent,
    borderRadius: 1,
    borderCurve: "continuous",
    transformOrigin: "left",
  },
  badge: {
    position: "absolute",
    top: 4,
    right: 2,
    backgroundColor: colors.alert,
    borderRadius: 8,
    borderCurve: "continuous",
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    ...type.label,
    color: palette.parchmentSoft,
    fontSize: 9,
    letterSpacing: 0,
  },
});
