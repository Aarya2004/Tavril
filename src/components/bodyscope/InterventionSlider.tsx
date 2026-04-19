/**
 * InterventionSlider — draggable dose-time overlay for drug interventions.
 *
 * Renders a horizontal row of drug handles (pill icons + time label).
 * Each handle is draggable left/right over the 24h timeline.
 * On release, fires onInterventionChange with the new dose hour.
 *
 * Spring feedback on press (Things 3 spec, 0.97 scale).
 * All tracks recompute in the parent via recomputeWithAtorvastatinAt().
 *
 * Uses React Native PanResponder (no Reanimated dependency needed).
 */

import React, { useCallback, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import { Colors, Radius, Shadow, Spacing, Typography } from "../../theme";
import { PRESS_SCALE_THINGS3 } from "../../theme/motion";
import { DrugConcentration } from "./mockData";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface InterventionSliderProps {
  /** Drug curves — one handle per drug */
  drugCurves: DrugConcentration[];
  /** Timeline pixel width (matches chart width) */
  timelineWidth: number;
  /** Left padding offset that matches CHART_PADDING_LEFT in MultiTrackChart */
  paddingLeft?: number;
  /** Right padding offset that matches CHART_PADDING_RIGHT in MultiTrackChart */
  paddingRight?: number;
  /** Called when user drops a drug handle at a new hour */
  onInterventionChange?: (drugName: string, newDoseHour: number) => void;
  /** Container style override */
  style?: ViewStyle;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const HANDLE_SIZE = 36;
const TRACK_HEIGHT = 56;
const PILL_ICONS: Record<string, string> = {
  Lisinopril: "💊",
  Metformin: "🔵",
  Atorvastatin: "🟣",
  Sertraline: "🟠",
};

// ---------------------------------------------------------------------------
// Single draggable drug handle
// ---------------------------------------------------------------------------

interface DrugHandleProps {
  drug: DrugConcentration;
  timelineWidth: number;
  paddingLeft: number;
  paddingRight: number;
  onDoseHourChange: (drugName: string, newHour: number) => void;
}

function DrugHandle({
  drug,
  timelineWidth,
  paddingLeft,
  paddingRight,
  onDoseHourChange,
}: DrugHandleProps): React.ReactElement {
  const drawWidth = timelineWidth - paddingLeft - paddingRight;

  /** Convert hour (0–24) to pixel x within the draw area, relative to container left */
  const hourToX = useCallback(
    (h: number) => paddingLeft + (h / 24) * drawWidth - HANDLE_SIZE / 2,
    [paddingLeft, drawWidth],
  );

  /** Convert pixel x (relative to container left) to clamped hour */
  const xToHour = useCallback(
    (x: number) => {
      const raw = ((x + HANDLE_SIZE / 2 - paddingLeft) / drawWidth) * 24;
      return Math.round(Math.max(0, Math.min(24, raw) * 2) / 2); // snap to 30-min slots
    },
    [paddingLeft, drawWidth],
  );

  const [currentHour, setCurrentHour] = useState(drug.doseHour);
  const translateX = useRef(new Animated.Value(hourToX(drug.doseHour))).current;
  const scale = useRef(new Animated.Value(1)).current;
  const dragStartX = useRef(0);
  const dragStartHour = useRef(drug.doseHour);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,

      onPanResponderGrant: () => {
        // Spring press-down (Things 3 spec)
        Animated.spring(scale, {
          toValue: PRESS_SCALE_THINGS3,
          damping: 20,
          stiffness: 300,
          mass: 0.8,
          useNativeDriver: true,
        }).start();

        // Capture drag start position without depending on Animated internals.
        translateX.stopAnimation((value) => {
          dragStartX.current = value;
        });
        dragStartHour.current = currentHour;
      },

      onPanResponderMove: (_, gestureState) => {
        const newX = dragStartX.current + gestureState.dx;
        const clampedX = Math.max(hourToX(0), Math.min(hourToX(24), newX));
        translateX.setValue(clampedX);

        const newHour = xToHour(newX);
        setCurrentHour(newHour);
      },

      onPanResponderRelease: (_, gestureState) => {
        // Spring release
        Animated.spring(scale, {
          toValue: 1,
          damping: 20,
          stiffness: 300,
          mass: 0.8,
          useNativeDriver: true,
        }).start();

        const finalX = dragStartX.current + gestureState.dx;
        const finalHour = xToHour(finalX);

        // Snap translateX to the exact final hour pixel position
        Animated.spring(translateX, {
          toValue: hourToX(finalHour),
          damping: 22,
          stiffness: 260,
          mass: 0.9,
          useNativeDriver: true,
        }).start();

        setCurrentHour(finalHour);
        onDoseHourChange(drug.name, finalHour);
      },

      onPanResponderTerminate: () => {
        Animated.spring(scale, {
          toValue: 1,
          damping: 20,
          stiffness: 300,
          mass: 0.8,
          useNativeDriver: true,
        }).start();
      },
    }),
  ).current;

  const icon = PILL_ICONS[drug.name] ?? "💊";
  const hourLabel = formatHour(currentHour);

  return (
    <Animated.View
      {...panResponder.panHandlers}
      style={[
        styles.handle,
        {
          backgroundColor: `${drug.color}22`,
          borderColor: drug.color,
          transform: [{ translateX }, { scale }],
        },
      ]}
      accessibilityRole="adjustable"
      accessibilityLabel={`${drug.name} dose at ${hourLabel}. Drag to shift timing.`}
      accessibilityHint="Drag left or right to shift the dose time"
    >
      <Text style={styles.handleIcon}>{icon}</Text>
      <Text style={[styles.handleLabel, { color: drug.color }]}>
        {hourLabel}
      </Text>
      <Text style={styles.handleDrug} numberOfLines={1}>
        {drug.name.substring(0, 4)}
      </Text>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Hour formatter
// ---------------------------------------------------------------------------

function formatHour(h: number): string {
  const totalMinutes = Math.round(h * 60);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  const period = hours < 12 ? "am" : "pm";
  const displayHour = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
  return minutes === 0
    ? `${displayHour}${period}`
    : `${displayHour}:${String(minutes).padStart(2, "0")}${period}`;
}

// ---------------------------------------------------------------------------
// InterventionSlider
// ---------------------------------------------------------------------------

export function InterventionSlider({
  drugCurves,
  timelineWidth,
  paddingLeft = 48,
  paddingRight = 12,
  onInterventionChange,
  style,
}: InterventionSliderProps): React.ReactElement {
  const handleChange = useCallback(
    (drugName: string, newHour: number) => {
      onInterventionChange?.(drugName, newHour);
    },
    [onInterventionChange],
  );

  return (
    <View style={[styles.container, style]}>
      {/* Section header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Interventions</Text>
        <Text style={styles.headerSub}>
          Drag to shift dose timing — simulation updates
        </Text>
      </View>

      {/* Timeline ruler */}
      <View style={[styles.ruler, { width: timelineWidth }]}>
        {/* Hour markers */}
        {[0, 6, 12, 18, 24].map((h) => {
          const x =
            paddingLeft +
            (h / 24) * (timelineWidth - paddingLeft - paddingRight);
          return (
            <View key={h} style={[styles.rulerTick, { left: x }]}>
              <View style={styles.rulerTickLine} />
            </View>
          );
        })}
        {/* Track line */}
        <View
          style={[
            styles.rulerLine,
            {
              left: paddingLeft,
              width: timelineWidth - paddingLeft - paddingRight,
            },
          ]}
        />
      </View>

      {/* Draggable handles — all positioned on same row, absolute within width */}
      <View
        style={[
          styles.handleTrack,
          { width: timelineWidth, height: TRACK_HEIGHT },
        ]}
      >
        {drugCurves.map((drug) => (
          <DrugHandle
            key={drug.name}
            drug={drug}
            timelineWidth={timelineWidth}
            paddingLeft={paddingLeft}
            paddingRight={paddingRight}
            onDoseHourChange={handleChange}
          />
        ))}
      </View>

      {/* Wellness framing */}
      <Text style={styles.wellnessNote}>
        Estimated consequence of timing shift. Discuss with your provider before
        changing any dose.
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.bg.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.bg.border,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  header: {
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  headerTitle: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.primary,
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  headerSub: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    marginTop: 2,
  },
  ruler: {
    height: 12,
    position: "relative",
  },
  rulerLine: {
    position: "absolute",
    top: 6,
    height: 1,
    backgroundColor: Colors.bg.border,
  },
  rulerTick: {
    position: "absolute",
    top: 0,
    alignItems: "center",
  },
  rulerTickLine: {
    width: 1,
    height: 6,
    backgroundColor: Colors.text.muted,
    marginTop: 3,
  },
  handleTrack: {
    position: "relative",
    overflow: "visible",
  },
  handle: {
    position: "absolute",
    top: (TRACK_HEIGHT - HANDLE_SIZE) / 2,
    width: HANDLE_SIZE,
    height: HANDLE_SIZE,
    borderRadius: Radius.sm,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    ...Shadow.glowCyan,
  },
  handleIcon: {
    fontSize: 14,
    lineHeight: 16,
  },
  handleLabel: {
    fontSize: 8,
    fontWeight: Typography.weight.bold,
    fontVariant: ["tabular-nums"],
    letterSpacing: -0.3,
  },
  handleDrug: {
    fontSize: 7,
    color: Colors.text.muted,
  },
  wellnessNote: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    textAlign: "center",
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xs,
    fontStyle: "italic",
  },
});
