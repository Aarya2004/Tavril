/**
 * ParallelCurves — 4 animated SVG concentration curves with shared time cursor.
 *
 * Animation sequence:
 *   1. Each curve's strokeDashoffset animates from full-length → 0 over 1.4s,
 *      staggered 100ms apart (so curve 4 starts at 300ms).
 *   2. After all curves are drawn, a vertical time cursor sweeps L→R in a
 *      6s yoyo loop using RN Animated (no Reanimated needed — react-native-svg
 *      compatible, works in Jest / Expo Go).
 *   3. Each curve has a live dot that follows the cursor via interpolation.
 *
 * Uses react-native-svg only (already in deps). No Reanimated dependency.
 */

import React, { useEffect, useRef, useCallback } from "react";
import { View, Text, Animated, Easing, StyleSheet } from "react-native";
import Svg, {
  Path,
  Line,
  Circle,
  Defs,
  LinearGradient,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import { Colors, Spacing, Typography, Radius } from "../../theme";
import type { CurveSpec } from "./curveData";

// ---------------------------------------------------------------------------
// Layout constants
// ---------------------------------------------------------------------------

const CHART_W = 320;
const CHART_H = 80;
const PAD_LEFT = 28;
const PAD_RIGHT = 12;
const PAD_TOP = 8;
const PAD_BOTTOM = 20;

const PLOT_W = CHART_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = CHART_H - PAD_TOP - PAD_BOTTOM;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Map a CurveSpec point array to an SVG path string */
function pointsToPath(spec: CurveSpec): string {
  const { points } = spec;
  if (points.length === 0) return "";

  return points
    .map(({ t, y }, i) => {
      const maxT = points[points.length - 1]!.t;
      const x = PAD_LEFT + (t / maxT) * PLOT_W;
      const svgY = PAD_TOP + (1 - y) * PLOT_H;
      return `${i === 0 ? "M" : "L"}${x.toFixed(2)},${svgY.toFixed(2)}`;
    })
    .join(" ");
}

/** Rough path length estimation (sum of chord distances). */
function estimatePathLength(spec: CurveSpec): number {
  const { points } = spec;
  if (points.length < 2) return 1;
  let len = 0;
  const maxT = points[points.length - 1]!.t;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const dx = ((curr.t - prev.t) / maxT) * PLOT_W;
    const dy = (curr.y - prev.y) * PLOT_H;
    len += Math.sqrt(dx * dx + dy * dy);
  }
  return len;
}

/** Get y-value (0..1) at a given normalised x position (0..1) via linear interpolation. */
function getYAtX(spec: CurveSpec, xNorm: number): number {
  const { points } = spec;
  if (points.length === 0) return 0;
  const maxT = points[points.length - 1]!.t;
  const targetT = xNorm * maxT;

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    if (curr.t >= targetT) {
      const frac = (targetT - prev.t) / (curr.t - prev.t);
      return prev.y + frac * (curr.y - prev.y);
    }
  }
  return points[points.length - 1]!.y;
}

// ---------------------------------------------------------------------------
// AnimatedPath — a single SVG path that draws in via strokeDashoffset trick.
// We use an Animated.Value for the dashoffset and pass it to the SVG path.
// react-native-svg supports passing Animated values directly to SVG props.
// ---------------------------------------------------------------------------

interface AnimatedCurveProps {
  spec: CurveSpec;
  index: number;
  animate: boolean;
  cursorXNorm: Animated.Value;
}

function AnimatedCurve({
  spec,
  index,
  animate,
  cursorXNorm,
}: AnimatedCurveProps): React.ReactElement {
  const pathStr = pointsToPath(spec);
  const pathLen = Math.ceil(estimatePathLength(spec));

  // strokeDashoffset: starts at pathLen (invisible), animates to 0 (visible)
  const dashOffset = useRef(new Animated.Value(animate ? pathLen : 0)).current;

  useEffect(() => {
    if (!animate) {
      dashOffset.setValue(0);
      return;
    }
    const staggerDelay = index * 100; // 0, 100, 200, 300ms
    const timer = setTimeout(() => {
      Animated.timing(dashOffset, {
        toValue: 0,
        duration: 1400,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false, // SVG props can't use native driver
      }).start();
    }, staggerDelay);
    return () => clearTimeout(timer);
  }, [animate, index, dashOffset, pathLen]);

  // Live dot: interpolate cursor x → y position on this curve
  const dotCx = cursorXNorm.interpolate({
    inputRange: [0, 1],
    outputRange: [PAD_LEFT, PAD_LEFT + PLOT_W],
  });

  // We compute dot positions at discrete cursor positions via a JS-side listener
  // and store as separate animated values so we can update dot cy accurately.
  const dotCy = useRef(new Animated.Value(PAD_TOP + PLOT_H / 2)).current;

  useEffect(() => {
    const id = cursorXNorm.addListener(({ value }) => {
      const y = getYAtX(spec, value);
      const svgY = PAD_TOP + (1 - y) * PLOT_H;
      dotCy.setValue(svgY);
    });
    return () => cursorXNorm.removeListener(id);
  }, [cursorXNorm, spec, dotCy]);

  const gradId = `grad_${spec.id}`;

  return (
    <>
      <Defs>
        <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={spec.gradientStart} stopOpacity="1" />
          <Stop offset="1" stopColor={spec.gradientEnd} stopOpacity="1" />
        </LinearGradient>
      </Defs>

      {/* Curve stroke — Animated.createAnimatedComponent wraps Path */}
      <AnimatedPath
        d={pathStr}
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={pathLen}
        strokeDashoffset={dashOffset as unknown as number}
      />

      {/* Live dot at cursor intersection */}
      <AnimatedCircle
        cx={dotCx as unknown as number}
        cy={dotCy as unknown as number}
        r={4}
        fill={spec.color}
        stroke={Colors.bg.app}
        strokeWidth={1.5}
      />
    </>
  );
}

// Create animated versions of SVG elements
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// ---------------------------------------------------------------------------
// Single chart card (one curve + labels)
// ---------------------------------------------------------------------------

interface ChartCardProps {
  spec: CurveSpec;
  index: number;
  animate: boolean;
  cursorXNorm: Animated.Value;
  cursorLineX: Animated.AnimatedInterpolation<number>;
}

function ChartCard({
  spec,
  index,
  animate,
  cursorXNorm,
  cursorLineX,
}: ChartCardProps): React.ReactElement {
  // Hour labels: 0h, 3h, 6h, 9h, 12h
  const hourTicks = [0, 3, 6, 9, 12];

  return (
    <View style={styles.card}>
      {/* Card header */}
      <View style={styles.cardHeader}>
        <View style={[styles.colorDot, { backgroundColor: spec.color }]} />
        <Text style={[styles.cardLabel, { color: spec.color }]}>
          {spec.label}
        </Text>
        <Text style={styles.cardContext} numberOfLines={1}>
          {spec.context}
        </Text>
      </View>

      {/* SVG chart */}
      <Svg
        width={CHART_W}
        height={CHART_H}
        style={styles.svg}
        accessibilityLabel={`${spec.label} concentration curve`}
        accessibilityRole="image"
      >
        {/* Grid baseline */}
        <Line
          x1={PAD_LEFT}
          y1={PAD_TOP + PLOT_H}
          x2={PAD_LEFT + PLOT_W}
          y2={PAD_TOP + PLOT_H}
          stroke={Colors.bg.border}
          strokeWidth={1}
        />
        {/* Grid midline */}
        <Line
          x1={PAD_LEFT}
          y1={PAD_TOP + PLOT_H / 2}
          x2={PAD_LEFT + PLOT_W}
          y2={PAD_TOP + PLOT_H / 2}
          stroke={Colors.bg.border}
          strokeWidth={0.5}
          strokeDasharray="4,4"
        />
        {/* Y-axis */}
        <Line
          x1={PAD_LEFT}
          y1={PAD_TOP}
          x2={PAD_LEFT}
          y2={PAD_TOP + PLOT_H}
          stroke={Colors.bg.border}
          strokeWidth={1}
        />

        {/* Hour labels on last chart only */}
        {index === 3 &&
          hourTicks.map((hr) => {
            const x = PAD_LEFT + (hr / 12) * PLOT_W;
            return (
              <SvgText
                key={hr}
                x={x}
                y={CHART_H - 4}
                fill={Colors.text.muted}
                fontSize={9}
                textAnchor="middle"
              >
                {`${hr}h`}
              </SvgText>
            );
          })}

        {/* Peak annotation */}
        <SvgText
          x={PAD_LEFT - 2}
          y={PAD_TOP + 6}
          fill={Colors.text.muted}
          fontSize={8}
          textAnchor="end"
        >
          {"peak"}
        </SvgText>

        {/* Animated curve + dot */}
        <AnimatedCurve
          spec={spec}
          index={index}
          animate={animate}
          cursorXNorm={cursorXNorm}
        />

        {/* Shared time cursor line */}
        <AnimatedLine
          x1={cursorLineX as unknown as number}
          y1={PAD_TOP}
          x2={cursorLineX as unknown as number}
          y2={PAD_TOP + PLOT_H}
          stroke={Colors.text.muted}
          strokeWidth={1}
          strokeDasharray="3,3"
          opacity={0.6}
        />
      </Svg>

      {/* Peak label */}
      <Text style={styles.peakLabel}>{spec.peakLabel}</Text>
    </View>
  );
}

const AnimatedLine = Animated.createAnimatedComponent(Line);

// ---------------------------------------------------------------------------
// ParallelCurves — main export
// ---------------------------------------------------------------------------

interface ParallelCurvesProps {
  curves: CurveSpec[];
  /** Trigger draw animations */
  animate?: boolean;
}

export function ParallelCurves({
  curves,
  animate = false,
}: ParallelCurvesProps): React.ReactElement {
  // Shared cursor x-normalised [0..1] — yoyo loop over 6s
  const cursorXNorm = useRef(new Animated.Value(0)).current;

  // We also derive the pixel-space x for the cursor line
  const cursorLineX = cursorXNorm.interpolate({
    inputRange: [0, 1],
    outputRange: [PAD_LEFT, PAD_LEFT + PLOT_W],
  });

  const startCursorLoop = useCallback(() => {
    // Start after all curves are fully drawn: last stagger (300ms) + draw (1400ms) + 100ms buffer
    const loopDelay = 300 + 1400 + 100;
    const timer = setTimeout(() => {
      Animated.loop(
        Animated.sequence([
          Animated.timing(cursorXNorm, {
            toValue: 1,
            duration: 6000,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: false,
          }),
          Animated.timing(cursorXNorm, {
            toValue: 0,
            duration: 6000,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: false,
          }),
        ]),
      ).start();
    }, loopDelay);
    return () => clearTimeout(timer);
  }, [cursorXNorm]);

  useEffect(() => {
    if (!animate) {
      cursorXNorm.setValue(0);
      return;
    }
    return startCursorLoop();
  }, [animate, cursorXNorm, startCursorLoop]);

  return (
    <View style={styles.container}>
      {curves.map((spec, i) => (
        <ChartCard
          key={spec.id}
          spec={spec}
          index={i}
          animate={animate}
          cursorXNorm={cursorXNorm}
          cursorLineX={cursorLineX}
        />
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    gap: Spacing.sm,
  },
  card: {
    backgroundColor: Colors.bg.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.bg.border,
    paddingHorizontal: Spacing.sm,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
    overflow: "hidden",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    marginBottom: Spacing.xs,
    paddingHorizontal: Spacing.xs,
  },
  colorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  cardLabel: {
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.bold,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
    flexShrink: 0,
  },
  cardContext: {
    fontSize: 10,
    color: Colors.text.muted,
    flex: 1,
  },
  svg: {
    alignSelf: "center",
  },
  peakLabel: {
    fontSize: 10,
    color: Colors.text.secondary,
    textAlign: "right",
    paddingHorizontal: Spacing.xs,
    paddingBottom: Spacing.xs,
    fontWeight: Typography.weight.medium,
  },
});
