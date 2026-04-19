/**
 * RiskRing — Oura-inspired concentric progress ring.
 *
 * Reference: Oura Ring iOS app — Readiness/Sleep/Activity rings.
 * Hero metric centered, gradient arc fills from 12 o'clock clockwise,
 * smooth count-up animation, haptic pulse on completion.
 *
 * Uses react-native-svg for the arc path (no Skia dependency).
 * Uses React Native Animated for the fill progress (JS-driven, no Reanimated needed).
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View, ViewStyle } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import { haptic } from "./Haptic";
import { easeOutCubic } from "../../theme/motion";
import { Colors, Typography } from "../../theme";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RiskRingProps {
  /** Value 0-100 representing the fill percentage. */
  value: number;
  /** Outer diameter of the ring. Default 240. */
  size?: number;
  /** Width of the ring stroke. Default 16. */
  strokeWidth?: number;
  /** Two-color gradient for the stroke. Default cyan→violet. */
  gradient?: readonly [string, string];
  /** Large label displayed below the center value (e.g. "10-yr risk"). */
  centerLabel: string;
  /** Center value string (e.g. "34%"). Animated count-up handled by parent via value. */
  centerValue: string;
  /** Duration of fill animation in ms. Default 1200. */
  animationDuration?: number;
  /** Optional sub-label below the center label. */
  subLabel?: string;
  /** Container style override. */
  style?: ViewStyle;
  /** Unique id for the SVG gradient (must be unique per ring on screen). */
  gradientId?: string;
  /** Whether to fire haptic on animation complete. Default true. */
  hapticOnComplete?: boolean;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const GRAD_ID_DEFAULT = "riskRingGrad";

// ---------------------------------------------------------------------------
// Arc math helpers
// ---------------------------------------------------------------------------

/**
 * Convert a progress value (0–1) into an SVG arc path.
 * Arc starts at 12 o'clock (-90°) and goes clockwise.
 */
function describeArc(
  cx: number,
  cy: number,
  r: number,
  progress: number,
): string {
  // Clamp progress so we never draw a degenerate full circle (SVG issue at 1.0)
  const p = Math.min(progress, 0.9999);
  const startAngle = -Math.PI / 2; // 12 o'clock
  const endAngle = startAngle + 2 * Math.PI * p;

  const x1 = cx + r * Math.cos(startAngle);
  const y1 = cy + r * Math.sin(startAngle);
  const x2 = cx + r * Math.cos(endAngle);
  const y2 = cy + r * Math.sin(endAngle);

  const largeArcFlag = p > 0.5 ? 1 : 0;

  return `M ${x1} ${y1} A ${r} ${r} 0 ${largeArcFlag} 1 ${x2} ${y2}`;
}

// ---------------------------------------------------------------------------
// Animated arc — uses a JS-driven animation to update the SVG path string
// ---------------------------------------------------------------------------

interface AnimatedArcProps {
  cx: number;
  cy: number;
  r: number;
  progress: Animated.Value;
  stroke: string;
  strokeWidth: number;
  gradientId: string;
}

function AnimatedArc({
  cx,
  cy,
  r,
  progress,
  strokeWidth,
  gradientId,
}: AnimatedArcProps): React.ReactElement {
  const [currentProgress, setCurrentProgress] = useState(0);

  useEffect(() => {
    const listener = progress.addListener(({ value }) => {
      setCurrentProgress(value);
    });
    return () => progress.removeListener(listener);
  }, [progress]);

  const path = describeArc(cx, cy, r, currentProgress);

  // We render a plain Svg Path — but react-native-svg doesn't export Path
  // with animated support natively, so we drive it via JS state.
  const { Path } = require("react-native-svg") as {
    Path: React.ComponentType<{
      d: string;
      stroke: string;
      strokeWidth: number;
      strokeLinecap: "round" | "butt" | "square";
      fill: string;
    }>;
  };

  return (
    <Path
      d={path}
      stroke={`url(#${gradientId})`}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      fill="none"
    />
  );
}

// ---------------------------------------------------------------------------
// RiskRing
// ---------------------------------------------------------------------------

export function RiskRing({
  value,
  size = 240,
  strokeWidth = 16,
  gradient = [Colors.accent.cyan, Colors.accent.violet],
  centerLabel,
  centerValue,
  animationDuration = 1200,
  subLabel,
  style,
  gradientId = GRAD_ID_DEFAULT,
  hapticOnComplete = true,
}: RiskRingProps): React.ReactElement {
  const progress = useRef(new Animated.Value(0)).current;
  const centerOpacity = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.85)).current;

  // easeOutCubic driver: we cannot use withTiming+easing in vanilla Animated,
  // so we drive progress via requestAnimationFrame loop for smooth cubic easing.
  const rafRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const animate = useCallback(() => {
    const target = value / 100;
    const startTime = Date.now();
    const duration = animationDuration;

    const tick = () => {
      const elapsed = Date.now() - startTime;
      const t = Math.min(elapsed / duration, 1);
      const eased = easeOutCubic(t);
      progress.setValue(eased * target);

      if (t < 1) {
        rafRef.current = setTimeout(tick, 16); // ~60fps
      } else {
        progress.setValue(target);
        if (hapticOnComplete) {
          haptic("success");
        }
        // Fade in center value after ring completes
        Animated.spring(centerOpacity, {
          toValue: 1,
          damping: 18,
          stiffness: 200,
          useNativeDriver: true,
        }).start();
      }
    };

    tick();
  }, [value, animationDuration, progress, centerOpacity, hapticOnComplete]);

  useEffect(() => {
    progress.setValue(0);
    centerOpacity.setValue(0);
    scaleAnim.setValue(0.85);

    // Small entrance delay before the ring starts filling
    const delay = setTimeout(() => {
      // Scale in the entire ring
      Animated.spring(scaleAnim, {
        toValue: 1,
        damping: 12,
        stiffness: 160,
        useNativeDriver: true,
      }).start();
      animate();
    }, 200);

    return () => {
      clearTimeout(delay);
      if (rafRef.current) clearTimeout(rafRef.current);
    };
  }, [value, animate, progress, centerOpacity, scaleAnim]);

  const cx = size / 2;
  const cy = size / 2;
  const r = (size - strokeWidth) / 2;

  // Track ring (background circle)
  const trackColor = "rgba(255,255,255,0.06)";

  return (
    <Animated.View
      style={[
        styles.container,
        { width: size, height: size },
        { transform: [{ scale: scaleAnim }] },
        style,
      ]}
      accessibilityRole="image"
      accessibilityLabel={`${centerLabel}: ${centerValue}`}
    >
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={gradient[0]} stopOpacity="1" />
            <Stop offset="100%" stopColor={gradient[1]} stopOpacity="1" />
          </LinearGradient>
        </Defs>

        {/* Track ring */}
        <Circle
          cx={cx}
          cy={cy}
          r={r}
          stroke={trackColor}
          strokeWidth={strokeWidth}
          fill="none"
        />

        {/* Animated fill arc */}
        <AnimatedArc
          cx={cx}
          cy={cy}
          r={r}
          progress={progress}
          stroke={`url(#${gradientId})`}
          strokeWidth={strokeWidth}
          gradientId={gradientId}
        />
      </Svg>

      {/* Center content */}
      <Animated.View style={[styles.centerContent, { opacity: centerOpacity }]}>
        <Text style={styles.centerValue} numberOfLines={1}>
          {centerValue}
        </Text>
        <Text style={styles.centerLabel} numberOfLines={1}>
          {centerLabel}
        </Text>
        {subLabel != null && (
          <Text style={styles.subLabel} numberOfLines={1}>
            {subLabel}
          </Text>
        )}
      </Animated.View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
  centerContent: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  centerValue: {
    fontSize: 42,
    fontWeight: "800",
    color: Colors.text.primary,
    letterSpacing: -1.5,
    fontVariant: ["tabular-nums"],
  },
  centerLabel: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.secondary,
    letterSpacing: 0.5,
    marginTop: 2,
    textAlign: "center",
  },
  subLabel: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    marginTop: 2,
    textAlign: "center",
  },
});
