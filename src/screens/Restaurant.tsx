/**
 * Restaurant.tsx — Maya's demo moment #1.
 *
 * Flow:
 *   1. Camera preview / demo plate (pasta alfredo + grapefruit + wine)
 *   2. Tap "Capture" → 800ms loading HUD (4 micro-progress pills)
 *   3. 4 concentration curves animate simultaneously (staggered 100ms each, 1.4s)
 *   4. Voice bubble appears + typewriter reply
 *   5. Latency HUD top-right: "Total 842ms"
 *   6. Time cursor sweeps all 4 curves in sync (6s yoyo)
 *
 * Fallback: "Demo mode" toggle shows pre-canned plate — works in simulator + Expo Go.
 */

import React, { useState, useCallback, useRef, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Animated,
  Easing,
  Switch,
  SafeAreaView,
} from "react-native";
import { Colors, Spacing, Radius, Typography, Shadow } from "../theme";
import { DemoModeBadge } from "../components/ui/DemoModeBadge";
import { ParallelCurves } from "../components/restaurant/ParallelCurves";
import {
  IngredientFlags,
  type Ingredient,
} from "../components/restaurant/IngredientFlags";
import { VoiceReply } from "../components/restaurant/VoiceReply";
import {
  RESTAURANT_CURVES,
  MEAL_LABEL,
  VOICE_TEXT,
  LATENCY_MS,
} from "../components/restaurant/curveData";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type DemoPhase = "idle" | "loading" | "curves" | "voice";

// ---------------------------------------------------------------------------
// Demo ingredients
// ---------------------------------------------------------------------------

const DEMO_INGREDIENTS: Ingredient[] = [
  {
    label: "Pasta Alfredo",
    emoji: "🍝",
    variant: "info",
    note: "94g carbs · fat-delayed",
  },
  {
    label: "Grapefruit Juice",
    emoji: "🍊",
    variant: "error",
    note: "CYP3A4 inhibitor · 72h",
  },
  {
    label: "Red Wine",
    emoji: "🍷",
    variant: "warning",
    note: "CYP2E1 competition",
  },
];

// ---------------------------------------------------------------------------
// Loading HUD — 4 micro-progress pills
// ---------------------------------------------------------------------------

const LOADING_STEPS = [
  "Identifying ingredients",
  "Running PK simulation",
  "Computing interactions",
  "Generating advice",
] as const;

interface LoadingHudProps {
  visible: boolean;
}

function LoadingHud({ visible }: LoadingHudProps): React.ReactElement | null {
  const opacity = useRef(new Animated.Value(0)).current;
  const [activeStep, setActiveStep] = useState(0);
  const stepTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!visible) {
      opacity.setValue(0);
      setActiveStep(0);
      if (stepTimer.current) clearInterval(stepTimer.current);
      return;
    }

    Animated.timing(opacity, {
      toValue: 1,
      duration: 120,
      useNativeDriver: true,
    }).start();

    setActiveStep(0);
    // Advance step every ~200ms so all 4 light up within 800ms loading window
    let step = 0;
    stepTimer.current = setInterval(() => {
      step += 1;
      setActiveStep(step);
      if (step >= LOADING_STEPS.length - 1 && stepTimer.current) {
        clearInterval(stepTimer.current);
      }
    }, 180);

    return () => {
      if (stepTimer.current) clearInterval(stepTimer.current);
    };
  }, [visible, opacity]);

  if (!visible) return null;

  return (
    <Animated.View style={[styles.loadingHud, { opacity }]}>
      <Text style={styles.loadingTitle}>
        Simulating 4 physiological systems...
      </Text>
      <View style={styles.loadingPills}>
        {LOADING_STEPS.map((step, i) => (
          <View
            key={step}
            style={[
              styles.loadingPill,
              i <= activeStep && styles.loadingPillActive,
            ]}
          >
            <View
              style={[
                styles.loadingPillDot,
                i <= activeStep && styles.loadingPillDotActive,
              ]}
            />
            <Text
              style={[
                styles.loadingPillText,
                i <= activeStep && styles.loadingPillTextActive,
              ]}
              numberOfLines={1}
            >
              {step}
            </Text>
          </View>
        ))}
      </View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Latency HUD (top-right badge)
// ---------------------------------------------------------------------------

interface LatencyBadgeProps {
  ms: number;
  visible: boolean;
}

function LatencyBadge({
  ms,
  visible,
}: LatencyBadgeProps): React.ReactElement | null {
  const scale = useRef(new Animated.Value(0.7)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      scale.setValue(0.7);
      opacity.setValue(0);
      return;
    }
    Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        damping: 14,
        stiffness: 300,
        mass: 0.7,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start();
  }, [visible, scale, opacity]);

  if (!visible) return null;

  return (
    <Animated.View
      style={[styles.latencyBadge, { transform: [{ scale }], opacity }]}
      accessibilityLabel={`Total latency ${ms} milliseconds`}
    >
      <Text style={styles.latencyMs}>Total {ms}ms</Text>
      <View style={styles.latencyUnderTarget}>
        <Text style={styles.latencyUnderTargetText}>{"< 1s target"}</Text>
      </View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Plate preview card
// ---------------------------------------------------------------------------

interface PlatePreviewProps {
  isDemoMode: boolean;
}

function PlatePreview({ isDemoMode }: PlatePreviewProps): React.ReactElement {
  return (
    <View
      style={styles.platePreview}
      accessibilityLabel={
        isDemoMode
          ? "Demo plate: pasta alfredo with grapefruit juice and red wine"
          : "Camera viewfinder"
      }
      accessibilityRole="image"
    >
      {isDemoMode ? (
        <View style={styles.demoPlatePlaceholder}>
          <Text style={styles.demoPlateEmoji}>🍝🍊🍷</Text>
          <Text style={styles.demoPlateLabel}>{MEAL_LABEL}</Text>
          <View style={styles.demoBadge}>
            <Text style={styles.demoBadgeText}>Demo Plate</Text>
          </View>
        </View>
      ) : (
        <View style={styles.cameraPlaceholder}>
          <Text style={styles.cameraIcon}>📷</Text>
          <Text style={styles.cameraHint}>Camera preview</Text>
          <Text style={styles.cameraHintSub}>
            Enable demo mode for simulator
          </Text>
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Main screen
// ---------------------------------------------------------------------------

export function RestaurantScreen(): React.ReactElement {
  const [phase, setPhase] = useState<DemoPhase>("idle");
  const [isDemoMode, setIsDemoMode] = useState(true);

  // Capture button spring animation
  const captureScale = useRef(new Animated.Value(1)).current;
  const curvesTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const voiceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isRunning = phase === "loading";
  const showCurves = phase === "curves" || phase === "voice";
  const showVoice = phase === "voice";
  const showLatency = phase === "voice";

  // -------------------------------------------------------------------------
  // Capture → load → curves → voice
  // -------------------------------------------------------------------------

  const handleCapture = useCallback(() => {
    if (isRunning) return;

    // Button press spring
    Animated.sequence([
      Animated.spring(captureScale, {
        toValue: 0.93,
        damping: 20,
        stiffness: 400,
        mass: 0.7,
        useNativeDriver: true,
      }),
      Animated.spring(captureScale, {
        toValue: 1,
        damping: 16,
        stiffness: 280,
        mass: 0.9,
        useNativeDriver: true,
      }),
    ]).start();

    setPhase("loading");

    // 800ms loading HUD → reveal curves
    curvesTimerRef.current = setTimeout(() => {
      setPhase("curves");

      // Voice bubble after curves finish animating:
      // last stagger 300ms + draw 1400ms + 200ms buffer = 1900ms
      voiceTimerRef.current = setTimeout(() => {
        setPhase("voice");
      }, 1900);
    }, 800);
  }, [isRunning, captureScale]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (curvesTimerRef.current) clearTimeout(curvesTimerRef.current);
      if (voiceTimerRef.current) clearTimeout(voiceTimerRef.current);
    };
  }, []);

  const handleReset = useCallback(() => {
    setPhase("idle");
  }, []);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Latency HUD — top-right overlay */}
      <View style={styles.latencyOverlay} pointerEvents="none">
        <LatencyBadge ms={LATENCY_MS} visible={showLatency} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerEyebrow}>AT THE TABLE</Text>
          <Text style={styles.headerTitle}>The restaurant scene</Text>
          <Text style={styles.headerSub}>
            A plate, read by the simulator — four curves in under a second.
          </Text>
        </View>

        {/* Demo mode toggle */}
        <View style={styles.demoToggleRow}>
          <Text style={styles.demoToggleLabel}>Demo mode</Text>
          <Switch
            value={isDemoMode}
            onValueChange={(v) => {
              setIsDemoMode(v);
              handleReset();
            }}
            trackColor={{ true: Colors.accent.cyan, false: Colors.bg.border }}
            thumbColor={Colors.text.primary}
            accessibilityLabel={
              isDemoMode ? "Demo mode on" : "Demo mode off — camera required"
            }
            accessibilityRole="switch"
          />
        </View>

        {/* Plate preview */}
        <PlatePreview isDemoMode={isDemoMode} />

        {/* Ingredient flags */}
        {isDemoMode && (
          <IngredientFlags
            ingredients={DEMO_INGREDIENTS}
            animate={showCurves}
          />
        )}

        {/* Loading HUD */}
        <LoadingHud visible={phase === "loading"} />

        {/* 4 Parallel curves */}
        {showCurves && (
          <View style={styles.curvesSection}>
            <Text style={styles.sectionLabel}>Physiological Simulation</Text>
            <ParallelCurves curves={RESTAURANT_CURVES} animate={showCurves} />
          </View>
        )}

        {/* Voice reply bubble */}
        <VoiceReply text={VOICE_TEXT} visible={showVoice} />

        {/* Capture / Reset button */}
        <Animated.View style={{ transform: [{ scale: captureScale }] }}>
          {phase === "idle" || phase === "loading" ? (
            <TouchableOpacity
              style={[
                styles.captureButton,
                isRunning && styles.captureButtonDisabled,
              ]}
              onPress={handleCapture}
              disabled={isRunning}
              activeOpacity={0.85}
              accessibilityLabel={
                isRunning
                  ? "Simulating physiological systems"
                  : isDemoMode
                    ? "Run restaurant demo"
                    : "Capture plate photo"
              }
              accessibilityRole="button"
              accessibilityState={{ disabled: isRunning }}
            >
              <Text style={styles.captureIcon}>{isDemoMode ? "🍽️" : "📷"}</Text>
              <Text style={styles.captureLabel}>
                {isRunning ? "Simulating..." : "Capture"}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.resetButton}
              onPress={handleReset}
              activeOpacity={0.8}
              accessibilityLabel="Reset demo"
              accessibilityRole="button"
            >
              <Text style={styles.resetLabel}>Reset Demo</Text>
            </TouchableOpacity>
          )}
        </Animated.View>

        {/* Wellness disclaimer footer */}
        <View style={styles.disclaimer}>
          <Text style={styles.disclaimerText}>
            Educational simulation. Discuss with your provider.
          </Text>
        </View>
      </ScrollView>

      {/* Demo mode badge — bottom-right, muted */}
      <DemoModeBadge screenId="Restaurant" />
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.bg.app,
  },
  latencyOverlay: {
    position: "absolute",
    top: Spacing.sm,
    right: Spacing.md,
    zIndex: 100,
  },
  latencyBadge: {
    backgroundColor: Colors.bg.elevated,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.semantic.success,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    alignItems: "center",
    ...Shadow.glowMint,
  },
  latencyMs: {
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.bold,
    color: Colors.semantic.success,
    letterSpacing: Typography.tracking.wide,
  },
  latencyUnderTarget: {
    marginTop: 2,
  },
  latencyUnderTargetText: {
    fontSize: 9,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.normal,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: Spacing.lg,
    paddingBottom: Spacing.section,
    gap: Spacing.lg,
  },
  header: {
    alignItems: "center",
    paddingVertical: Spacing.sm,
    gap: 4,
  },
  headerEyebrow: {
    fontFamily: Typography.family.body,
    fontSize: 10,
    fontWeight: Typography.weight.semibold,
    letterSpacing: 1.8,
    color: Colors.text.muted,
    textTransform: "uppercase",
  },
  headerTitle: {
    fontFamily: Typography.family.display,
    fontSize: 28,
    fontWeight: Typography.weight.regular,
    color: Colors.text.primary,
    letterSpacing: -0.3,
  },
  headerSub: {
    fontFamily: Typography.family.display,
    fontSize: 15,
    fontStyle: "italic",
    color: Colors.text.secondary,
    textAlign: "center",
    paddingHorizontal: Spacing.lg,
  },
  demoToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: Colors.bg.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.bg.border,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  demoToggleLabel: {
    fontSize: Typography.size.bodySm,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.secondary,
  },
  platePreview: {
    borderRadius: Radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: Colors.bg.border,
    backgroundColor: Colors.bg.surface,
    height: 180,
  },
  demoPlatePlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
  },
  demoPlateEmoji: {
    fontSize: 48,
    letterSpacing: 8,
  },
  demoPlateLabel: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    textAlign: "center",
    paddingHorizontal: Spacing.lg,
  },
  demoBadge: {
    backgroundColor: Colors.accent.cyanFaint,
    borderRadius: Radius.full,
    paddingVertical: Spacing.xxs,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.accent.cyan,
  },
  demoBadgeText: {
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.semibold,
    color: Colors.accent.cyan,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  cameraPlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
  },
  cameraIcon: {
    fontSize: 36,
  },
  cameraHint: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
  },
  cameraHintSub: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
  },
  loadingHud: {
    backgroundColor: Colors.bg.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.bg.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  loadingTitle: {
    fontSize: Typography.size.bodySm,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.primary,
    textAlign: "center",
  },
  loadingPills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
    justifyContent: "center",
  },
  loadingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    backgroundColor: Colors.bg.elevated,
    borderRadius: Radius.full,
    paddingVertical: Spacing.xxs,
    paddingHorizontal: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.bg.border,
  },
  loadingPillActive: {
    borderColor: Colors.accent.cyan,
    backgroundColor: Colors.accent.cyanFaint,
  },
  loadingPillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.text.muted,
  },
  loadingPillDotActive: {
    backgroundColor: Colors.accent.cyan,
  },
  loadingPillText: {
    fontSize: 10,
    fontWeight: Typography.weight.medium,
    color: Colors.text.muted,
  },
  loadingPillTextActive: {
    color: Colors.accent.cyan,
    fontWeight: Typography.weight.semibold,
  },
  curvesSection: {
    gap: Spacing.sm,
  },
  sectionLabel: {
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.widest,
    textTransform: "uppercase",
  },
  captureButton: {
    backgroundColor: Colors.accent.cyan,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.xl,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.md,
    ...Shadow.glowCyan,
  },
  captureButtonDisabled: {
    backgroundColor: Colors.bg.elevated,
    shadowOpacity: 0,
    elevation: 0,
  },
  captureIcon: {
    fontSize: 22,
  },
  captureLabel: {
    fontSize: Typography.size.bodyLg,
    fontWeight: Typography.weight.bold,
    color: Colors.bg.base,
  },
  resetButton: {
    backgroundColor: Colors.bg.surface,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: Colors.bg.border,
  },
  resetLabel: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.secondary,
  },
  disclaimer: {
    paddingVertical: Spacing.md,
    alignItems: "center",
  },
  disclaimerText: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    textAlign: "center",
    letterSpacing: Typography.tracking.normal,
  },
});
