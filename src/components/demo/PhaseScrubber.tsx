/**
 * PhaseScrubber — presenter control surface for the six keynote demo phases.
 *
 * A floating six-segment timeline docked near the top of the screen.
 * Tapping any segment fires {@link useDemoPhase}().setPhase, which swaps the
 * app state over to that phase's pre-built bundle (see phaseProfiles.ts).
 *
 * Design:
 * - Muted by default — the active segment glows cyan and pulses softly.
 * - Long-press reset moves back to `new-patient` without hunting for the
 *   first segment with a fat thumb.
 * - Keyboard arrows (dev only) let Arav rehearse on a laptop simulator.
 * - Haptic feedback on every change. Audible "tick" via speak() is handled
 *   by the host screen so the scrubber stays silent on its own.
 *
 * Visibility policy:
 *   By default the scrubber renders only when `__DEV__` is true or when
 *   `presenterMode` is explicitly enabled. In production builds ship-gated
 *   behind a feature flag so demo audiences never see it by accident.
 */

import React, { useCallback, useEffect, useRef } from "react";
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import {
  DEMO_PHASES,
  DEMO_PHASE_LABELS,
  useDemoPhase,
  type DemoPhase,
} from "../../lib/demo/demoPhase";
import { getScenarioForPhase } from "../../lib/demo/phaseScenarios";
import { haptic } from "../ui/Haptic";
import { Colors, Radius, Spacing, Typography } from "../../theme";

// ---------------------------------------------------------------------------
// Global key handler — dev-only so it never ships to the App Store.
// ---------------------------------------------------------------------------

declare const __DEV__: boolean;

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface PhaseScrubberProps {
  /** Force-render even in production. Useful for internal demo builds. */
  presenterMode?: boolean;
  /** Extra style applied to the outer container. */
  style?: ViewStyle;
  /**
   * Show a subtitle line beneath the pills. Defaults to true on tablets,
   * callers can suppress for compact layouts.
   */
  showSubtitle?: boolean;
  /**
   * Invoked after the phase has advanced. The scrubber only calls setPhase
   * internally — the host should use this hook to trigger any side-effects
   * (e.g. speak the scenario voice line, flash the badge).
   */
  onPhaseChange?: (phase: DemoPhase) => void;
}

// ---------------------------------------------------------------------------
// Segment — a single pill
// ---------------------------------------------------------------------------

function Segment({
  phase,
  active,
  onPress,
}: {
  phase: DemoPhase;
  active: boolean;
  onPress: () => void;
}): React.ReactElement {
  const pulse = useRef(new Animated.Value(active ? 1 : 0)).current;

  useEffect(() => {
    if (!active) {
      pulse.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.5,
          duration: 1400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  const bg = active ? Colors.accent.cyanFaint : "transparent";
  const border = active ? Colors.accent.cyan : Colors.bg.glassBorder;
  const textColor = active ? Colors.accent.cyan : Colors.text.muted;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Jump to ${DEMO_PHASE_LABELS[phase]}`}
      accessibilityState={{ selected: active }}
      hitSlop={8}
      style={({ pressed }) => [
        styles.segment,
        {
          backgroundColor: bg,
          borderColor: border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.segmentGlow,
          { opacity: active ? pulse : 0, backgroundColor: Colors.accent.cyan },
        ]}
      />
      <Text style={[styles.segmentLabel, { color: textColor }]}>
        {DEMO_PHASE_LABELS[phase]}
      </Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Main scrubber
// ---------------------------------------------------------------------------

export function PhaseScrubber({
  presenterMode = false,
  style,
  showSubtitle = true,
  onPhaseChange,
}: PhaseScrubberProps): React.ReactElement | null {
  const { phase, setPhase, advance, regress, reset, isFirst, isLast } =
    useDemoPhase();

  const handlePick = useCallback(
    (p: DemoPhase) => {
      if (p === phase) return;
      void haptic("light");
      setPhase(p);
      onPhaseChange?.(p);
    },
    [phase, setPhase, onPhaseChange],
  );

  const handleReset = useCallback(() => {
    if (phase === "new-patient") return;
    void haptic("medium");
    reset();
    onPhaseChange?.("new-patient");
  }, [phase, reset, onPhaseChange]);

  // Dev keyboard shortcuts — arrow keys advance/regress when running on web
  // or in a simulator with a connected keyboard.
  useEffect(() => {
    if (!__DEV__) return undefined;
    const target = (globalThis as { document?: Document }).document;
    if (!target || typeof target.addEventListener !== "function") {
      return undefined;
    }
    const handler = (ev: KeyboardEvent): void => {
      if (ev.key === "ArrowRight" && !isLast) {
        void haptic("light");
        advance();
        // We cannot know the next phase without recomputing — the provider
        // snapshots after the state update, so grab from the tuple.
        const idx = DEMO_PHASES.indexOf(phase);
        const next = DEMO_PHASES[idx + 1];
        if (next) onPhaseChange?.(next);
      } else if (ev.key === "ArrowLeft" && !isFirst) {
        void haptic("light");
        regress();
        const idx = DEMO_PHASES.indexOf(phase);
        const prev = DEMO_PHASES[idx - 1];
        if (prev) onPhaseChange?.(prev);
      } else if (ev.key === "0") {
        handleReset();
      }
    };
    target.addEventListener("keydown", handler as EventListener);
    return () =>
      target.removeEventListener("keydown", handler as EventListener);
  }, [isFirst, isLast, advance, regress, phase, onPhaseChange, handleReset]);

  const visible = presenterMode || __DEV__;
  if (!visible) return null;

  const scenario = getScenarioForPhase(phase);

  return (
    <View style={[styles.container, style]} pointerEvents="box-none">
      <View style={styles.track}>
        {DEMO_PHASES.map((p) => (
          <Segment
            key={p}
            phase={p}
            active={p === phase}
            onPress={() => handlePick(p)}
          />
        ))}
      </View>

      {showSubtitle ? (
        <View style={styles.subtitleRow}>
          <Pressable
            onLongPress={handleReset}
            accessibilityRole="button"
            accessibilityHint="Long-press to reset the demo to Day 0"
          >
            <Text style={styles.subtitle} numberOfLines={1}>
              {scenario.subtitle}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    alignSelf: "stretch",
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    gap: Spacing.xs,
  },
  track: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.xs,
  },
  segment: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: Radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  segmentGlow: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0,
  },
  segmentLabel: {
    fontFamily: Typography.family.display,
    fontSize: 10,
    fontWeight: Typography.weight.semibold,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  subtitleRow: {
    alignItems: "center",
    justifyContent: "center",
  },
  subtitle: {
    fontFamily: Typography.family.body,
    fontSize: Typography.size.caption,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.wide,
    textAlign: "center",
  },
});
