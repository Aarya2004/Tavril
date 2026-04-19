/**
 * StrainGradientBar — Whoop-inspired horizontal strain/severity bar.
 *
 * Reference: Whoop iOS app — Strain bar uses a red→orange→green gradient
 * fill with a glowing dot marker at the current value. Athletic, live-data feel.
 *
 * Features:
 *   - Full-width gradient track (configurable gradient stops)
 *   - Animated glowing dot marker that slides to current value
 *   - Gradient fill clips to current value from left
 *   - Optional label row beneath with zone names
 *   - Haptic on initial reveal
 *
 * Used for: Latency HUD severity, risk levels, adherence scores, divergence %.
 */

import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, View, ViewStyle } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { haptic } from "./Haptic";
import { easeOutCubic } from "../../theme/motion";
import { Colors, Typography } from "../../theme";
import { WhoopPalette } from "../../theme/palette";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface StrainZone {
  label: string;
  /** Fraction 0–1 at which this zone ends. Must be ascending. */
  end: number;
}

export interface StrainGradientBarProps {
  /** Current value 0–100. */
  value: number;
  /** Bar height in px. Default 12. */
  barHeight?: number;
  /** Gradient color stops (left to right). Default Whoop strain palette. */
  gradientColors?: readonly string[];
  /** Zone labels shown below the bar. Optional. */
  zones?: readonly StrainZone[];
  /** Label shown above the bar on the left. */
  label?: string;
  /** Whether to fire haptic on mount. Default true. */
  hapticOnReveal?: boolean;
  /** Animation duration in ms. Default 800. */
  animationDuration?: number;
  /** Glow dot color. Defaults to white. */
  dotColor?: string;
  /** Container style. */
  style?: ViewStyle;
  /** Unique SVG gradient id. */
  gradientId?: string;
  /** Show current value as text at the dot. Default true. */
  showValueLabel?: boolean;
}

// ---------------------------------------------------------------------------
// Default zones (Whoop-style: Low / Moderate / High / Peak)
// ---------------------------------------------------------------------------

const DEFAULT_ZONES: StrainZone[] = [
  { label: "Low", end: 0.25 },
  { label: "Moderate", end: 0.5 },
  { label: "High", end: 0.75 },
  { label: "Peak", end: 1.0 },
];

const DEFAULT_GRADIENT = WhoopPalette.strain;
const GRAD_ID = "strainGrad";

// ---------------------------------------------------------------------------
// Helper: map a value fraction to the gradient color at that position
// ---------------------------------------------------------------------------

function interpolateGradientColor(
  colors: readonly string[],
  fraction: number,
): string {
  if (colors.length === 0) return "#FFFFFF";
  if (colors.length === 1) return colors[0];

  const scaled = fraction * (colors.length - 1);
  const lo = Math.floor(scaled);
  const hi = Math.min(lo + 1, colors.length - 1);
  const t = scaled - lo;

  const c1 = colors[lo] ?? colors[0];
  const c2 = colors[hi] ?? colors[colors.length - 1];

  // Simple hex interpolation (6-digit #RRGGBB only)
  const parse = (hex: string): [number, number, number] => {
    const h = hex.replace("#", "");
    if (h.length < 6) return [255, 255, 255]; // malformed — fallback white
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);
    // Guard against NaN from malformed hex
    return [
      Number.isFinite(r) ? r : 255,
      Number.isFinite(g) ? g : 255,
      Number.isFinite(b) ? b : 255,
    ];
  };

  const [r1, g1, b1] = parse(c1);
  const [r2, g2, b2] = parse(c2);

  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);

  return `rgb(${r},${g},${b})`;
}

// ---------------------------------------------------------------------------
// StrainGradientBar
// ---------------------------------------------------------------------------

export function StrainGradientBar({
  value,
  barHeight = 12,
  gradientColors = DEFAULT_GRADIENT,
  zones = DEFAULT_ZONES,
  label,
  hapticOnReveal = true,
  animationDuration = 800,
  dotColor = "#FFFFFF",
  style,
  gradientId = GRAD_ID,
  showValueLabel = true,
}: StrainGradientBarProps): React.ReactElement {
  const fillAnim = useRef(new Animated.Value(0)).current;
  const dotOpacity = useRef(new Animated.Value(0)).current;
  const rafRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    fillAnim.setValue(0);
    dotOpacity.setValue(0);

    const target = Math.max(0, Math.min(value / 100, 1));
    const startTime = Date.now();

    const tick = () => {
      const elapsed = Date.now() - startTime;
      const t = Math.min(elapsed / animationDuration, 1);
      const eased = easeOutCubic(t);
      fillAnim.setValue(eased * target);

      if (t < 1) {
        rafRef.current = setTimeout(tick, 16);
      } else {
        fillAnim.setValue(target);
        if (hapticOnReveal) {
          haptic("light");
        }
        Animated.timing(dotOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }).start();
      }
    };

    const delay = setTimeout(tick, 100);
    return () => {
      clearTimeout(delay);
      if (rafRef.current) clearTimeout(rafRef.current);
    };
  }, [value, animationDuration, fillAnim, dotOpacity, hapticOnReveal]);

  const fraction = Math.max(0, Math.min(value / 100, 1));
  const dotColorAtValue = interpolateGradientColor(
    gradientColors as readonly string[],
    fraction,
  );

  return (
    <View style={[styles.container, style]}>
      {/* Label row */}
      {(label != null || showValueLabel) && (
        <View style={styles.labelRow}>
          {label != null && <Text style={styles.label}>{label}</Text>}
          {showValueLabel && (
            <Text
              style={[styles.valueText, { color: dotColorAtValue }]}
              accessibilityLabel={`${label ?? "value"}: ${value}`}
            >
              {value.toFixed(0)}
            </Text>
          )}
        </View>
      )}

      {/* Bar track */}
      <View
        style={[
          styles.track,
          { height: barHeight, borderRadius: barHeight / 2 },
        ]}
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: value }}
      >
        {/* Full gradient background (always visible, faintly) */}
        <View
          style={[StyleSheet.absoluteFill, { borderRadius: barHeight / 2 }]}
        >
          <Svg
            width="100%"
            height={barHeight}
            style={{ borderRadius: barHeight / 2 }}
          >
            <Defs>
              <LinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
                {(gradientColors as readonly string[]).map((color, i) => (
                  <Stop
                    key={i}
                    offset={`${(i / (gradientColors.length - 1)) * 100}%`}
                    stopColor={color}
                    stopOpacity="0.18"
                  />
                ))}
              </LinearGradient>
            </Defs>
            <Rect
              x="0"
              y="0"
              width="100%"
              height={barHeight}
              fill={`url(#${gradientId})`}
              rx={barHeight / 2}
            />
          </Svg>
        </View>

        {/* Animated fill clip — opaque gradient to current value */}
        <Animated.View
          style={[
            styles.fill,
            {
              borderRadius: barHeight / 2,
              width: fillAnim.interpolate({
                inputRange: [0, 1],
                outputRange: ["0%", "100%"],
              }),
            },
          ]}
        >
          <Svg width="100%" height={barHeight}>
            <Defs>
              <LinearGradient
                id={`${gradientId}_fill`}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="0%"
              >
                {(gradientColors as readonly string[]).map((color, i) => (
                  <Stop
                    key={i}
                    offset={`${(i / (gradientColors.length - 1)) * 100}%`}
                    stopColor={color}
                    stopOpacity="1"
                  />
                ))}
              </LinearGradient>
            </Defs>
            <Rect
              x="0"
              y="0"
              width="100%"
              height={barHeight}
              fill={`url(#${gradientId}_fill)`}
            />
          </Svg>
        </Animated.View>

        {/* Glowing dot marker */}
        <Animated.View
          style={[
            styles.dotWrapper,
            {
              opacity: dotOpacity,
              // Position the dot at the current fill fraction
              left: fillAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [
                  -(barHeight * 0.9),
                  // will be computed dynamically via onLayout in real impl;
                  // we approximate by using percentage via transform
                  0,
                ],
                extrapolate: "clamp",
              }),
            },
          ]}
        >
          <Animated.View
            style={[
              styles.dot,
              {
                width: barHeight + 6,
                height: barHeight + 6,
                borderRadius: (barHeight + 6) / 2,
                backgroundColor: dotColor,
                shadowColor: dotColorAtValue,
                shadowOpacity: 0.8,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 0 },
                elevation: 6,
                // translateX positions dot so right edge aligns with fill
                transform: [{ translateX: -(barHeight + 6) }],
              },
            ]}
          />
        </Animated.View>
      </View>

      {/* Zone labels */}
      {zones.length > 0 && (
        <View style={styles.zonesRow}>
          {zones.map((zone) => (
            <Text key={zone.label} style={styles.zoneLabel}>
              {zone.label}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Latency-specific variant — 4 stage segmented bar (Whoop strain aesthetic)
// ---------------------------------------------------------------------------

export interface LatencySegment {
  label: string;
  shortLabel: string;
  ms: number;
  color: string;
}

export interface SegmentedStrainBarProps {
  segments: LatencySegment[];
  totalMs: number;
  isProcessing?: boolean;
  style?: ViewStyle;
}

/**
 * SegmentedStrainBar — 4-stage version for the Latency HUD.
 * Each stage gets a distinct solid color segment with a gradient glow between.
 * More Whoop "strain breakdown" than a single fill bar.
 */
export function SegmentedStrainBar({
  segments,
  totalMs,
  isProcessing = false,
  style,
}: SegmentedStrainBarProps): React.ReactElement {
  const fillAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pulseAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (totalMs > 0) {
      fillAnim.setValue(0);
      Animated.spring(fillAnim, {
        toValue: 1,
        damping: 16,
        stiffness: 180,
        useNativeDriver: false,
      }).start(() => haptic("light"));
    }
  }, [totalMs, fillAnim]);

  useEffect(() => {
    if (isProcessing) {
      pulseAnimRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 0.4,
            duration: 700,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 700,
            useNativeDriver: true,
          }),
        ]),
      );
      pulseAnimRef.current.start();
    } else {
      if (pulseAnimRef.current) {
        pulseAnimRef.current.stop();
        pulseAnimRef.current = null;
      }
      pulseAnim.setValue(1);
    }
    return () => {
      if (pulseAnimRef.current) {
        pulseAnimRef.current.stop();
        pulseAnimRef.current = null;
      }
    };
  }, [isProcessing, pulseAnim]);

  if (totalMs === 0) {
    return (
      <View
        style={[styles.segmentedEmpty, style]}
        accessibilityLabel="No latency data yet"
      >
        <Text style={styles.segmentedEmptyText}>
          Run a query to see latency
        </Text>
      </View>
    );
  }

  return (
    <Animated.View
      style={[styles.segmentedTrack, { opacity: pulseAnim }, style]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Total latency: ${totalMs}ms`}
    >
      {segments.map((seg) => {
        const fraction = totalMs > 0 ? seg.ms / totalMs : 0;
        if (fraction < 0.005) return null;

        return (
          <Animated.View
            key={seg.label}
            style={[
              styles.segmentFill,
              {
                flex: fraction,
                backgroundColor: seg.color,
                // Glow on the dominant segment
                shadowColor: seg.color,
                shadowOpacity: fraction > 0.4 ? 0.6 : 0.25,
                shadowRadius: fraction > 0.4 ? 8 : 3,
                shadowOffset: { width: 0, height: 0 },
                // Clip reveal via scaleX
                transform: [
                  {
                    scaleX: fillAnim,
                  },
                ],
              },
            ]}
          />
        );
      })}
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  label: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.muted,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  valueText: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.bold,
    fontVariant: ["tabular-nums"],
  },
  track: {
    width: "100%",
    backgroundColor: "rgba(255,255,255,0.04)",
    overflow: "visible",
    position: "relative",
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    overflow: "hidden",
  },
  dotWrapper: {
    position: "absolute",
    right: 0,
    top: "50%",
    justifyContent: "center",
    alignItems: "center",
  },
  dot: {
    marginTop: -((12 + 6) / 2), // center vertically
  },
  zonesRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  zoneLabel: {
    fontSize: 11,
    color: Colors.text.muted,
    textAlign: "center",
    flex: 1,
  },
  segmentedTrack: {
    flexDirection: "row",
    height: 20,
    borderRadius: 6,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.04)",
    gap: 1,
  },
  segmentFill: {
    height: "100%",
  },
  segmentedEmpty: {
    height: 20,
    borderRadius: 6,
    backgroundColor: "rgba(255,255,255,0.04)",
    alignItems: "center",
    justifyContent: "center",
  },
  segmentedEmptyText: {
    fontSize: 12,
    color: Colors.text.muted,
  },
});
