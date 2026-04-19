/**
 * DemoModeBadge — bottom-right overlay pill indicating demo execution mode.
 *
 * Rendered on every demo screen so judges and YC partners can see at a glance
 * what is running live vs. what is pre-scripted for demo reliability.
 *
 * Modes:
 *   "Live engine"  green dot  — all output from on-device PK/ML engine
 *   "Hybrid"       cyan dot   — physics live, voice response scripted
 *   "Scripted"     amber dot  — scenario output pre-authored
 *
 * Usage:
 *   import { DemoModeBadge } from '../components/ui/DemoModeBadge';
 *
 *   // Inside your screen's SafeAreaView, as the last child (renders over content):
 *   <DemoModeBadge screenId="Restaurant" />
 *
 * The badge is intentionally muted (10% opacity background, small type) so it
 * never competes with the demo content. It sits 12px from the bottom-right
 * safe-area edge.
 */

import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import {
  getScenario,
  getBadgeMeta,
  type ScenarioMode,
} from "../../lib/mock/scenarioModes";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface DemoModeBadgeProps {
  /**
   * Screen ID matching a ScenarioDescriptor.id in scenarioModes.ts.
   * If no matching descriptor is found, the badge renders nothing.
   */
  screenId: string;
  /**
   * Override mode directly — useful for screens that determine their mode
   * at runtime (e.g., BodyScope switching between demo and calibrated).
   */
  modeOverride?: ScenarioMode;
  /**
   * Horizontal offset from the right edge. Defaults to 12.
   */
  rightOffset?: number;
  /**
   * Vertical offset from the bottom edge. Defaults to 12.
   */
  bottomOffset?: number;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function DemoModeBadge({
  screenId,
  modeOverride,
  rightOffset = 12,
  bottomOffset = 12,
}: DemoModeBadgeProps): React.ReactElement | null {
  const scenario = getScenario(screenId);
  const mode = modeOverride ?? scenario?.mode;

  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (mode == null) return;
    // Fade in after 600ms so it doesn't distract during the initial demo beat.
    const timer = setTimeout(() => {
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }).start();
    }, 600);
    return () => clearTimeout(timer);
  }, [mode, fadeAnim]);

  if (mode == null) return null;

  const meta = getBadgeMeta(mode);

  return (
    <Animated.View
      style={[
        styles.container,
        {
          right: rightOffset,
          bottom: bottomOffset,
          opacity: fadeAnim,
        },
      ]}
      accessibilityLabel={meta.accessibilityHint}
      accessibilityRole="text"
      pointerEvents="none"
    >
      <View style={[styles.pill, { backgroundColor: meta.bgColor }]}>
        <View style={[styles.dot, { backgroundColor: meta.dotColor }]} />
        <Text style={[styles.label, { color: meta.dotColor }]}>
          {meta.label}
        </Text>
      </View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Styles — intentionally compact and muted
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    zIndex: 50,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 100,
    paddingVertical: 4,
    paddingHorizontal: 8,
    gap: 5,
    // Subtle border so it reads on both light and dark backgrounds.
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  label: {
    fontSize: 9,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
});
