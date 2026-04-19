/**
 * VisitRecorder — 3-state recording UI.
 *
 * State 1: PRE_VISIT  — big "Start Visit" CTA + consent framing
 * State 2: RECORDING  — full-screen pulse + timer + pocket-mode message
 * State 3: PROCESSING — brief spinner while transcript is processed
 *
 * No actual microphone used for v1 (hackathon demo mode).
 * Mock transcript fires after user taps "End Visit".
 *
 * FUTURE HOOK: Replace startMockRecording() with live expo-av AudioRecording
 * + Whisper streaming. The state machine (PRE_VISIT → RECORDING → PROCESSING)
 * stays identical — only the data source changes.
 */

import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  ScrollView,
} from "react-native";
import { Colors, Spacing, Radius, Shadow, Typography } from "../../theme";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type RecordingState = "pre_visit" | "recording" | "processing";

interface VisitRecorderProps {
  state: RecordingState;
  onStartVisit: () => void;
  onEndVisit: () => void;
  /** Elapsed seconds since recording started */
  elapsedSeconds: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Pulse ring animation
// ---------------------------------------------------------------------------

function PulseRing(): React.ReactElement {
  const scale1 = useRef(new Animated.Value(1)).current;
  const opacity1 = useRef(new Animated.Value(0.6)).current;
  const scale2 = useRef(new Animated.Value(1)).current;
  const opacity2 = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const pulse = (
      scaleVal: Animated.Value,
      opacityVal: Animated.Value,
      delay: number,
    ) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.parallel([
            Animated.timing(scaleVal, {
              toValue: 1.7,
              duration: 1400,
              useNativeDriver: true,
            }),
            Animated.timing(opacityVal, {
              toValue: 0,
              duration: 1400,
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(scaleVal, {
              toValue: 1,
              duration: 0,
              useNativeDriver: true,
            }),
            Animated.timing(opacityVal, {
              toValue: delay === 0 ? 0.6 : 0.4,
              duration: 0,
              useNativeDriver: true,
            }),
          ]),
        ]),
      );

    const a1 = pulse(scale1, opacity1, 0);
    const a2 = pulse(scale2, opacity2, 700);
    a1.start();
    a2.start();

    return () => {
      a1.stop();
      a2.stop();
    };
  }, [opacity1, opacity2, scale1, scale2]);

  return (
    <View style={pulseStyles.container}>
      <Animated.View
        style={[
          pulseStyles.ring,
          { transform: [{ scale: scale2 }], opacity: opacity2 },
        ]}
      />
      <Animated.View
        style={[
          pulseStyles.ring,
          { transform: [{ scale: scale1 }], opacity: opacity1 },
        ]}
      />
      <View style={pulseStyles.core}>
        <Text style={pulseStyles.coreIcon}>🎙</Text>
      </View>
    </View>
  );
}

const pulseStyles = StyleSheet.create({
  container: {
    width: 120,
    height: 120,
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    position: "absolute",
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: `${Colors.semantic.error}33`,
    borderWidth: 1.5,
    borderColor: `${Colors.semantic.error}66`,
  },
  core: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.semantic.error,
    alignItems: "center",
    justifyContent: "center",
    ...Shadow.glowMint,
  },
  coreIcon: {
    fontSize: 28,
  },
});

// ---------------------------------------------------------------------------
// Processing spinner
// ---------------------------------------------------------------------------

function ProcessingView(): React.ReactElement {
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 1200,
        useNativeDriver: true,
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [rotation]);

  const spin = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <View style={processingStyles.container}>
      <Animated.View
        style={[processingStyles.spinner, { transform: [{ rotate: spin }] }]}
      />
      <Text style={processingStyles.title}>Composing the summary</Text>
      <Text style={processingStyles.subtitle}>
        Listening back · noting medications · flagging interactions
      </Text>
    </View>
  );
}

const processingStyles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.lg,
    paddingHorizontal: Spacing.xxxl,
  },
  spinner: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: Colors.accent.cyan,
    borderTopColor: "transparent",
  },
  title: {
    fontFamily: "Hoefler Text",
    fontSize: 24,
    fontWeight: "400",
    color: Colors.text.primary,
    textAlign: "center",
    letterSpacing: -0.2,
  },
  subtitle: {
    fontFamily: "Hoefler Text",
    fontSize: 14,
    fontStyle: "italic",
    color: Colors.text.muted,
    textAlign: "center",
    lineHeight: 20,
  },
});

// ---------------------------------------------------------------------------
// Pre-visit consent panel
// ---------------------------------------------------------------------------

function PreVisitView({
  onStart,
}: {
  onStart: () => void;
}): React.ReactElement {
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();
  }, [fadeAnim]);

  return (
    <Animated.View style={[preStyles.container, { opacity: fadeAnim }]}>
      <ScrollView
        contentContainerStyle={preStyles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero */}
        <View style={preStyles.hero}>
          <Text style={preStyles.heroEyebrow}>AT THE CLINIC</Text>
          <Text style={preStyles.heroTitle}>Ready for your appointment?</Text>
          <Text style={preStyles.heroSubtitle}>
            Tap to begin, then pocket your phone. Tavril will listen, then
            compose a summary you can read over with your clinician.
          </Text>
        </View>

        {/* How it works */}
        <View style={preStyles.card}>
          <Text style={preStyles.cardTitle}>How it works</Text>
          {[
            ["🎙", "Listens during your appointment"],
            ["🔒", "Audio processed on-device — never uploaded"],
            ["⚡", "Summarises what was said + flags interactions"],
            ["💊", "Compares to your current medications"],
          ].map(([icon, label]) => (
            <View key={label} style={preStyles.featureRow}>
              <Text style={preStyles.featureIcon}>{icon}</Text>
              <Text style={preStyles.featureLabel}>{label}</Text>
            </View>
          ))}
        </View>

        {/* Consent */}
        <View style={preStyles.consentBox}>
          <Text style={preStyles.consentTitle}>Before you start</Text>
          <Text style={preStyles.consentText}>
            This tool provides an educational summary for your personal review.
            It does not diagnose, prescribe, or replace your doctor's advice. By
            tapping Start Visit you confirm you understand this is for
            informational purposes only.
          </Text>
        </View>

        {/* CTA */}
        <TouchableOpacity
          style={preStyles.startButton}
          onPress={onStart}
          accessibilityRole="button"
          accessibilityLabel="Start Visit — begin listening"
        >
          <Text style={preStyles.startButtonText}>Start Visit</Text>
        </TouchableOpacity>

        <Text style={preStyles.disclaimer}>
          Not medical advice. Always discuss any questions directly with your
          provider.
        </Text>
      </ScrollView>
    </Animated.View>
  );
}

const preStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg.app,
  },
  scrollContent: {
    padding: Spacing.lg,
    paddingBottom: Spacing.section,
    gap: Spacing.lg,
  },
  hero: {
    alignItems: "center",
    paddingVertical: Spacing.xxxl,
    gap: Spacing.sm,
  },
  heroEyebrow: {
    fontFamily: Typography.family.body,
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 1.8,
    color: Colors.text.muted,
    textTransform: "uppercase",
  },
  heroTitle: {
    fontFamily: Typography.family.display,
    fontSize: 28,
    fontWeight: "400",
    color: Colors.text.primary,
    textAlign: "center",
    letterSpacing: -0.3,
  },
  heroSubtitle: {
    fontFamily: Typography.family.display,
    fontSize: 16,
    fontStyle: "italic",
    color: Colors.text.secondary,
    textAlign: "center",
    lineHeight: 22,
    paddingHorizontal: Spacing.md,
  },
  card: {
    backgroundColor: Colors.bg.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.bg.glassBorder,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: Colors.text.secondary,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: Spacing.xs,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
  },
  featureIcon: {
    fontSize: 20,
    width: 28,
    textAlign: "center",
  },
  featureLabel: {
    fontSize: 15,
    color: Colors.text.secondary,
    flex: 1,
  },
  consentBox: {
    backgroundColor: Colors.accent.cyanFaint,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: `${Colors.accent.cyan}33`,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  consentTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: Colors.accent.cyan,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  consentText: {
    fontSize: 13,
    color: Colors.text.secondary,
    lineHeight: 20,
  },
  startButton: {
    backgroundColor: Colors.accent.cyan,
    borderRadius: Radius.full,
    paddingVertical: Spacing.xl,
    alignItems: "center",
    ...Shadow.glowCyan,
  },
  startButtonText: {
    fontSize: 18,
    fontWeight: "800",
    color: Colors.bg.base,
  },
  disclaimer: {
    fontSize: 11,
    color: Colors.text.muted,
    textAlign: "center",
    lineHeight: 17,
    fontStyle: "italic",
  },
});

// ---------------------------------------------------------------------------
// Recording view (during visit — phone in pocket)
// ---------------------------------------------------------------------------

function RecordingView({
  elapsedSeconds,
  onEnd,
}: {
  elapsedSeconds: number;
  onEnd: () => void;
}): React.ReactElement {
  return (
    <View style={recordingStyles.container}>
      <PulseRing />

      <Text style={recordingStyles.listeningLabel}>Listening</Text>
      <Text style={recordingStyles.timer}>
        {formatDuration(elapsedSeconds)}
      </Text>

      <View style={recordingStyles.statusRow}>
        <View style={recordingStyles.batteryIcon}>
          <Text style={recordingStyles.batteryText}>🔋</Text>
        </View>
        <Text style={recordingStyles.statusText}>
          Low-power mode · Audio stays on device
        </Text>
      </View>

      <Text style={recordingStyles.pocketHint}>
        Safe to pocket — tap End Visit when you're done
      </Text>

      <TouchableOpacity
        style={recordingStyles.endButton}
        onPress={onEnd}
        accessibilityRole="button"
        accessibilityLabel="End Visit"
      >
        <Text style={recordingStyles.endButtonText}>End Visit</Text>
      </TouchableOpacity>
    </View>
  );
}

const recordingStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg.base,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.xxl,
    paddingHorizontal: Spacing.xxxl,
  },
  listeningLabel: {
    fontSize: 28,
    fontWeight: "800",
    color: Colors.text.primary,
    letterSpacing: 1,
  },
  timer: {
    fontSize: 48,
    fontWeight: "200",
    color: Colors.text.primary,
    fontVariant: ["tabular-nums"],
    letterSpacing: 2,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  batteryIcon: {
    opacity: 0.7,
  },
  batteryText: {
    fontSize: 16,
  },
  statusText: {
    fontSize: 13,
    color: Colors.text.muted,
  },
  pocketHint: {
    fontSize: 13,
    color: Colors.text.muted,
    textAlign: "center",
    lineHeight: 20,
    fontStyle: "italic",
  },
  endButton: {
    backgroundColor: Colors.semantic.error,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.xxxl,
    paddingVertical: Spacing.lg,
    marginTop: Spacing.md,
    ...Shadow.md,
  },
  endButtonText: {
    fontSize: 17,
    fontWeight: "700",
    color: Colors.text.primary,
  },
});

// ---------------------------------------------------------------------------
// Main export — routes between the 3 states
// ---------------------------------------------------------------------------

export function VisitRecorder({
  state,
  onStartVisit,
  onEndVisit,
  elapsedSeconds,
}: VisitRecorderProps): React.ReactElement {
  if (state === "processing") {
    return <ProcessingView />;
  }

  if (state === "recording") {
    return <RecordingView elapsedSeconds={elapsedSeconds} onEnd={onEndVisit} />;
  }

  return <PreVisitView onStart={onStartVisit} />;
}
