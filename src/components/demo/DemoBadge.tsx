/**
 * DemoBadge — small corner pill showing the active keynote phase.
 *
 * Unlike {@link DemoModeBadge} (which surfaces the "scripted / hybrid /
 * live" execution mode), this badge tells the audience which phase of the
 * user-journey narrative is currently driving the data.
 *
 * When the phase changes the pill:
 *   1. Pulses once (scale 1.0 → 1.08 → 1.0) to draw the eye.
 *   2. Briefly highlights the accent color for 500ms.
 *   3. Returns to a muted idle state so it never distracts.
 */

import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, View, ViewStyle } from "react-native";
import {
  DEMO_PHASE_LABELS,
  phaseIndex,
  useDemoPhase,
  type DemoPhase,
} from "../../lib/demo/demoPhase";
import { Colors, Radius, Spacing, Typography } from "../../theme";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface DemoBadgeProps {
  /**
   * Force a particular phase label. Useful for onboarding screens that want
   * to show "Day 0" even while the provider's phase is still new-patient.
   */
  phaseOverride?: DemoPhase;
  /** Extra style applied to the outer container. */
  style?: ViewStyle;
  /** Vertical offset from the top. Defaults to 12. */
  topOffset?: number;
  /** Horizontal offset from the right. Defaults to 12. */
  rightOffset?: number;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function DemoBadge({
  phaseOverride,
  style,
  topOffset = 12,
  rightOffset = 12,
}: DemoBadgeProps): React.ReactElement {
  const { phase } = useDemoPhase();
  const displayPhase = phaseOverride ?? phase;
  const idx = phaseIndex(displayPhase);

  const scale = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const lastPhase = useRef<DemoPhase | null>(null);

  useEffect(() => {
    if (lastPhase.current === null) {
      lastPhase.current = displayPhase;
      return;
    }
    if (lastPhase.current === displayPhase) return;
    lastPhase.current = displayPhase;

    Animated.parallel([
      Animated.sequence([
        Animated.spring(scale, {
          toValue: 1.08,
          damping: 10,
          stiffness: 220,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          damping: 14,
          stiffness: 220,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(glow, {
          toValue: 1,
          duration: 160,
          useNativeDriver: true,
        }),
        Animated.delay(340),
        Animated.timing(glow, {
          toValue: 0,
          duration: 400,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [displayPhase, scale, glow]);

  // Tint progresses cyan → violet → success through the journey so the
  // pill's subtle color change signals narrative progress.
  const TINTS: readonly string[] = [
    Colors.text.muted,
    Colors.accent.cyan,
    Colors.accent.cyan,
    Colors.accent.violet,
    Colors.accent.violet,
    Colors.semantic.success,
  ];
  const dotColor = TINTS[idx] ?? Colors.accent.cyan;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityRole="text"
      accessibilityLabel={`Demo phase: ${DEMO_PHASE_LABELS[displayPhase]}`}
      style={[
        styles.container,
        {
          top: topOffset,
          right: rightOffset,
          transform: [{ scale }],
        },
        style,
      ]}
    >
      <Animated.View
        style={[
          styles.glow,
          {
            opacity: glow,
            backgroundColor: dotColor,
          },
        ]}
      />
      <View style={styles.pill}>
        <View style={[styles.dot, { backgroundColor: dotColor }]} />
        <Text style={[styles.label, { color: Colors.text.primary }]}>
          {DEMO_PHASE_LABELS[displayPhase]}
        </Text>
      </View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    zIndex: 60,
  },
  glow: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: Radius.full,
    opacity: 0,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: Radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.bg.glassBorder,
    backgroundColor: "rgba(10,14,39,0.78)",
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    fontFamily: Typography.family.display,
    fontSize: 10,
    fontWeight: Typography.weight.semibold,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
});
