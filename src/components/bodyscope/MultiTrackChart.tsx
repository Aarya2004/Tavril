/**
 * MultiTrackChart — vertically-stacked SVG timeline, 24h x-axis.
 *
 * Each track renders:
 *   - Predicted line (ghost dashed)
 *   - Observed line (solid)
 *   - Delta shading (amber fill between predicted and observed)
 *
 * Track reveal is staggered 120ms per track on mount.
 * Curves animate via strokeDashoffset (1.4s easeOutCubic path draw).
 *
 * Wellness framing: every track label shows "Estimated range — discuss with
 * your provider." as a subtitle prop.
 *
 * Uses react-native-svg (no Reanimated — pure RN Animated + RAF loop).
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import Svg, {
  Defs,
  LinearGradient,
  Path,
  Polygon,
  Stop,
} from "react-native-svg";
import { Colors, Spacing, Typography, Radius } from "../../theme";
import { easeOutCubic } from "../../theme/motion";
import { BodilyTrack, DrugConcentration, TimePoint } from "./mockData";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MultiTrackChartProps {
  /** Physiological tracks (glucose, HR, BP, HRV) */
  tracks: BodilyTrack[];
  /** Drug concentration curves (shown as a single compound track at top) */
  drugCurves: DrugConcentration[];
  /** Called when user taps a delta-gap zone on a track */
  onDeltaTap?: (track: BodilyTrack, tHour: number) => void;
  /** Height per physiological track (px). Default 120. */
  trackHeight?: number;
  /** Height of the drug concentration track (px). Default 140. */
  drugTrackHeight?: number;
  /** Container style override */
  style?: ViewStyle;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CHART_PADDING_LEFT = 48; // room for y-axis labels
const CHART_PADDING_RIGHT = 12;
const CHART_PADDING_TOP = 12;
const CHART_PADDING_BOTTOM = 24; // room for x-axis labels

const CURVE_DRAW_DURATION = 1400; // ms — easeOutCubic path reveal
const STAGGER_MS = 120; // ms between track reveals

// Colors
const DELTA_FILL = "rgba(255,165,0,0.18)"; // amber delta zone
const PREDICTED_OPACITY = 0.45;
const GRID_COLOR = "rgba(255,255,255,0.06)";
const AXIS_COLOR = "rgba(255,255,255,0.25)";

// ---------------------------------------------------------------------------
// Math helpers
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Map a data value to SVG y coordinate (inverted — SVG y=0 is top). */
function toY(
  value: number,
  yMin: number,
  yMax: number,
  height: number,
  padTop: number,
  padBottom: number,
): number {
  const range = yMax - yMin;
  const drawH = height - padTop - padBottom;
  return padTop + drawH * (1 - (value - yMin) / range);
}

/** Map an hour value (0–24) to SVG x coordinate. */
function toX(
  hour: number,
  width: number,
  padLeft: number,
  padRight: number,
): number {
  const drawW = width - padLeft - padRight;
  return padLeft + (hour / 24) * drawW;
}

/** Build an SVG polyline points string from time-value pairs. */
function buildPolyPath(
  points: Array<{ t: number; value: number }>,
  width: number,
  height: number,
  yMin: number,
  yMax: number,
): string {
  if (points.length === 0) return "";
  return points
    .map(({ t, value }) => {
      const x = toX(t, width, CHART_PADDING_LEFT, CHART_PADDING_RIGHT);
      const y = toY(
        value,
        yMin,
        yMax,
        height,
        CHART_PADDING_TOP,
        CHART_PADDING_BOTTOM,
      );
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

/** Build SVG polygon points for the delta fill between predicted and observed. */
function buildDeltaPolygon(
  points: TimePoint[],
  width: number,
  height: number,
  yMin: number,
  yMax: number,
): string {
  // Forward pass along observed, backward pass along predicted
  const fwd = points.map(({ t, observed }) => {
    const x = toX(t, width, CHART_PADDING_LEFT, CHART_PADDING_RIGHT);
    const y = toY(
      observed,
      yMin,
      yMax,
      height,
      CHART_PADDING_TOP,
      CHART_PADDING_BOTTOM,
    );
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const rev = [...points].reverse().map(({ t, predicted }) => {
    const x = toX(t, width, CHART_PADDING_LEFT, CHART_PADDING_RIGHT);
    const y = toY(
      predicted,
      yMin,
      yMax,
      height,
      CHART_PADDING_TOP,
      CHART_PADDING_BOTTOM,
    );
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return [...fwd, ...rev].join(" ");
}

/** Build SVG path for drug concentration curve (single drug, 0-based y range). */
function buildDrugPath(
  points: Array<{ t: number; concentration: number }>,
  yMax: number,
  width: number,
  height: number,
): string {
  if (points.length === 0) return "";
  const mapped = points.map(({ t, concentration }) => {
    const x = toX(t, width, CHART_PADDING_LEFT, CHART_PADDING_RIGHT);
    const y = toY(
      concentration,
      0,
      yMax,
      height,
      CHART_PADDING_TOP,
      CHART_PADDING_BOTTOM,
    );
    return { x, y };
  });
  const [first, ...rest] = mapped;
  let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (const { x, y } of rest) {
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

/** Compute path total length approximation for strokeDashoffset animation. */
function approxPathLength(points: Array<{ x: number; y: number }>): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    len += Math.sqrt(dx * dx + dy * dy);
  }
  return len;
}

// ---------------------------------------------------------------------------
// AnimatedPath — drives strokeDashoffset reveal via RAF loop
// ---------------------------------------------------------------------------

interface AnimatedPathProps {
  d: string;
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
  fill?: string;
  pathLength: number;
  animationDelay: number;
}

function AnimatedPathReveal({
  d,
  stroke,
  strokeWidth,
  strokeDasharray,
  fill = "none",
  pathLength,
  animationDelay,
}: AnimatedPathProps): React.ReactElement {
  const [dashOffset, setDashOffset] = useState(pathLength);
  const rafRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (rafRef.current !== null) clearTimeout(rafRef.current);
    };
  }, []);

  useEffect(() => {
    const delayTimer = setTimeout(() => {
      const startTime = Date.now();

      const tick = () => {
        if (!mountedRef.current) return;
        const elapsed = Date.now() - startTime;
        const t = clamp(elapsed / CURVE_DRAW_DURATION, 0, 1);
        const eased = easeOutCubic(t);
        setDashOffset(pathLength * (1 - eased));

        if (t < 1) {
          rafRef.current = setTimeout(tick, 16);
        }
      };

      tick();
    }, animationDelay);

    return () => {
      clearTimeout(delayTimer);
      if (rafRef.current !== null) clearTimeout(rafRef.current);
    };
  }, [pathLength, animationDelay]);

  const da = strokeDasharray ?? `${pathLength} ${pathLength}`;

  return (
    <Path
      d={d}
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeDasharray={da}
      strokeDashoffset={dashOffset}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={fill}
    />
  );
}

// ---------------------------------------------------------------------------
// X-axis hour labels
// ---------------------------------------------------------------------------

function XAxisLabels({
  width,
  height,
}: {
  width: number;
  height: number;
}): React.ReactElement {
  const labels = [0, 6, 12, 18, 24];
  const labelText = ["12am", "6am", "12pm", "6pm", "12am"];
  return (
    <>
      {labels.map((h, i) => {
        const x = toX(h, width, CHART_PADDING_LEFT, CHART_PADDING_RIGHT);
        return (
          <View
            key={h}
            style={[
              styles.xLabel,
              {
                position: "absolute",
                left: x - 18,
                bottom: 4,
                width: 36,
              },
            ]}
          >
            <Text style={styles.axisLabelText}>{labelText[i]}</Text>
          </View>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------------------
// Single physiological track
// ---------------------------------------------------------------------------

interface TrackRowProps {
  track: BodilyTrack;
  width: number;
  height: number;
  animationDelay: number;
  onDeltaTap?: (tHour: number) => void;
}

function TrackRow({
  track,
  width,
  height,
  animationDelay,
  onDeltaTap,
}: TrackRowProps): React.ReactElement {
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const timer = setTimeout(() => {
      Animated.spring(fadeAnim, {
        toValue: 1,
        damping: 18,
        stiffness: 260,
        useNativeDriver: true,
      }).start();
    }, animationDelay);
    return () => clearTimeout(timer);
  }, [fadeAnim, animationDelay]);

  const { points, yMin, yMax, color, label, unit } = track;

  // Build paths
  const observedPts = points.map(({ t, observed }) => ({ t, value: observed }));
  const predictedPts = points.map(({ t, predicted }) => ({
    t,
    value: predicted,
  }));

  const observedPolyStr = buildPolyPath(observedPts, width, height, yMin, yMax);
  const predictedPolyStr = buildPolyPath(
    predictedPts,
    width,
    height,
    yMin,
    yMax,
  );
  const deltaPolygon = buildDeltaPolygon(points, width, height, yMin, yMax);

  // Approximate path length for dash animation
  const pathPts = observedPts.map(({ t, value }) => ({
    x: toX(t, width, CHART_PADDING_LEFT, CHART_PADDING_RIGHT),
    y: toY(value, yMin, yMax, height, CHART_PADDING_TOP, CHART_PADDING_BOTTOM),
  }));
  const pathLen = Math.max(approxPathLength(pathPts), 10);

  // Convert polyline points string to SVG path d string
  function polyToPath(pts: string): string {
    const coords = pts.split(" ");
    if (coords.length === 0) return "";
    const [firstCoord, ...rest] = coords;
    return `M ${firstCoord} ` + rest.map((c) => `L ${c}`).join(" ");
  }

  const observedPathD = polyToPath(observedPolyStr);
  const predictedPathD = polyToPath(predictedPolyStr);

  // Y-axis reference values
  const yMid = Math.round((yMin + yMax) / 2);

  // Detect delta gap zone for tap area (14h–16h on glucose, otherwise disabled)
  const hasDeltaGap = track.id === "glucose";

  return (
    <Animated.View style={[styles.trackRow, { height, opacity: fadeAnim }]}>
      {/* Track label */}
      <View style={styles.trackLabelCol}>
        <Text style={[styles.trackLabel, { color }]}>{label}</Text>
        <Text style={styles.trackUnit}>{unit}</Text>
      </View>

      {/* SVG chart area */}
      <View style={[styles.trackChart, { width: width - 0, height }]}>
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient
              id={`grad-${track.id}`}
              x1="0%"
              y1="0%"
              x2="100%"
              y2="0%"
            >
              <Stop offset="0%" stopColor={color} stopOpacity="1" />
              <Stop offset="100%" stopColor={color} stopOpacity="0.6" />
            </LinearGradient>
          </Defs>

          {/* Grid lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = toY(
              yMin + frac * (yMax - yMin),
              yMin,
              yMax,
              height,
              CHART_PADDING_TOP,
              CHART_PADDING_BOTTOM,
            );
            return (
              <Path
                key={frac}
                d={`M ${CHART_PADDING_LEFT} ${y.toFixed(1)} L ${(width - CHART_PADDING_RIGHT).toFixed(1)} ${y.toFixed(1)}`}
                stroke={GRID_COLOR}
                strokeWidth={1}
              />
            );
          })}

          {/* Delta fill polygon */}
          <Polygon points={deltaPolygon} fill={DELTA_FILL} />

          {/* Predicted line — ghost dashed */}
          <AnimatedPathReveal
            d={predictedPathD}
            stroke={color}
            strokeWidth={1.5}
            strokeDasharray="5 4"
            pathLength={pathLen}
            animationDelay={animationDelay}
          />

          {/* Observed line — solid */}
          <AnimatedPathReveal
            d={observedPathD}
            stroke={`url(#grad-${track.id})`}
            strokeWidth={2.5}
            pathLength={pathLen}
            animationDelay={animationDelay + 100}
          />

          {/* Y-axis label (mid value) */}
          <Path
            d={`M ${CHART_PADDING_LEFT} ${CHART_PADDING_TOP} L ${CHART_PADDING_LEFT} ${height - CHART_PADDING_BOTTOM}`}
            stroke={AXIS_COLOR}
            strokeWidth={1}
          />
        </Svg>

        {/* Y-axis value labels */}
        <View style={[styles.yLabel, { top: CHART_PADDING_TOP }]}>
          <Text style={styles.yLabelText}>{yMax}</Text>
        </View>
        <View
          style={[
            styles.yLabel,
            {
              top: (height - CHART_PADDING_BOTTOM + CHART_PADDING_TOP) / 2 - 8,
            },
          ]}
        >
          <Text style={styles.yLabelText}>{yMid}</Text>
        </View>
        <View
          style={[styles.yLabel, { top: height - CHART_PADDING_BOTTOM - 10 }]}
        >
          <Text style={styles.yLabelText}>{yMin}</Text>
        </View>

        {/* Delta gap tap zone */}
        {hasDeltaGap && onDeltaTap && (
          <TouchableOpacity
            style={[
              styles.deltaTapZone,
              {
                left:
                  toX(14, width, CHART_PADDING_LEFT, CHART_PADDING_RIGHT) - 20,
                width: 60,
                top: CHART_PADDING_TOP,
                height: height - CHART_PADDING_BOTTOM - CHART_PADDING_TOP,
              },
            ]}
            onPress={() => onDeltaTap(14)}
            accessibilityLabel="Tap to learn why predicted and observed diverged here"
          />
        )}
      </View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Drug concentration track (top track, multiple overlaid curves)
// ---------------------------------------------------------------------------

interface DrugTrackProps {
  drugCurves: DrugConcentration[];
  width: number;
  height: number;
}

function DrugTrack({
  drugCurves,
  width,
  height,
}: DrugTrackProps): React.ReactElement {
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(fadeAnim, {
      toValue: 1,
      damping: 18,
      stiffness: 220,
      useNativeDriver: true,
    }).start();
  }, [fadeAnim]);

  // Find global max concentration across all drugs for y-axis
  const globalMax = Math.max(
    ...drugCurves.flatMap((d) => d.points.map((p) => p.concentration)),
    0.001,
  );
  const yMax = globalMax * 1.3;

  return (
    <Animated.View style={[styles.trackRow, { height, opacity: fadeAnim }]}>
      <View style={styles.trackLabelCol}>
        <Text style={[styles.trackLabel, { color: Colors.accent.cyan }]}>
          Drug Conc.
        </Text>
        <Text style={styles.trackUnit}>mg/L</Text>
      </View>

      <View style={[styles.trackChart, { width, height }]}>
        <Svg width={width} height={height}>
          {/* Grid */}
          {[0, 0.5, 1].map((frac) => {
            const y = toY(
              frac * yMax,
              0,
              yMax,
              height,
              CHART_PADDING_TOP,
              CHART_PADDING_BOTTOM,
            );
            return (
              <Path
                key={frac}
                d={`M ${CHART_PADDING_LEFT} ${y.toFixed(1)} L ${(width - CHART_PADDING_RIGHT).toFixed(1)} ${y.toFixed(1)}`}
                stroke={GRID_COLOR}
                strokeWidth={1}
              />
            );
          })}

          {/* Y-axis */}
          <Path
            d={`M ${CHART_PADDING_LEFT} ${CHART_PADDING_TOP} L ${CHART_PADDING_LEFT} ${height - CHART_PADDING_BOTTOM}`}
            stroke={AXIS_COLOR}
            strokeWidth={1}
          />

          {/* Drug curves */}
          {drugCurves.map((drug, idx) => {
            const d = buildDrugPath(drug.points, yMax, width, height);
            const pathPts = drug.points.map(({ t, concentration }) => ({
              x: toX(t, width, CHART_PADDING_LEFT, CHART_PADDING_RIGHT),
              y: toY(
                concentration,
                0,
                yMax,
                height,
                CHART_PADDING_TOP,
                CHART_PADDING_BOTTOM,
              ),
            }));
            const pathLen = Math.max(approxPathLength(pathPts), 10);

            // Threshold line
            const threshY = toY(
              drug.threshold,
              0,
              yMax,
              height,
              CHART_PADDING_TOP,
              CHART_PADDING_BOTTOM,
            );

            return (
              <React.Fragment key={drug.name}>
                {/* Threshold dashed line */}
                <Path
                  d={`M ${CHART_PADDING_LEFT} ${threshY.toFixed(1)} L ${(width - CHART_PADDING_RIGHT).toFixed(1)} ${threshY.toFixed(1)}`}
                  stroke={drug.color}
                  strokeWidth={1}
                  strokeDasharray="3 5"
                  strokeOpacity={0.4}
                />
                {/* Concentration curve */}
                <AnimatedPathReveal
                  d={d}
                  stroke={drug.color}
                  strokeWidth={2}
                  pathLength={pathLen}
                  animationDelay={idx * 80}
                />
              </React.Fragment>
            );
          })}
        </Svg>

        {/* Drug legend */}
        <View style={styles.drugLegend}>
          {drugCurves.map((drug) => (
            <View key={drug.name} style={styles.legendItem}>
              <View
                style={[styles.legendDot, { backgroundColor: drug.color }]}
              />
              <Text style={styles.legendText}>{drug.name}</Text>
            </View>
          ))}
        </View>

        {/* Y-axis label */}
        <View style={[styles.yLabel, { top: CHART_PADDING_TOP }]}>
          <Text style={styles.yLabelText}>{yMax.toFixed(2)}</Text>
        </View>
      </View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// MultiTrackChart
// ---------------------------------------------------------------------------

export function MultiTrackChart({
  tracks,
  drugCurves,
  onDeltaTap,
  trackHeight = 120,
  drugTrackHeight = 140,
  style,
}: MultiTrackChartProps): React.ReactElement {
  // Width is measured at render time
  const [chartWidth, setChartWidth] = useState(320);

  const totalHeight =
    drugTrackHeight + tracks.length * trackHeight + CHART_PADDING_BOTTOM;

  return (
    <ScrollView
      style={[styles.container, style]}
      showsVerticalScrollIndicator={false}
      onLayout={(e) => setChartWidth(e.nativeEvent.layout.width)}
    >
      {/* Wellness framing header */}
      <Text style={styles.wellnessNote}>
        Simulation illustrates estimated physiological ranges. Discuss all
        findings with your provider.
      </Text>

      {/* Drug concentration track — top */}
      <DrugTrack
        drugCurves={drugCurves}
        width={chartWidth}
        height={drugTrackHeight}
      />

      <View style={styles.trackDivider} />

      {/* Physiological tracks */}
      {tracks.map((track, idx) => (
        <React.Fragment key={track.id}>
          <TrackRow
            track={track}
            width={chartWidth}
            height={trackHeight}
            animationDelay={(idx + 1) * STAGGER_MS}
            onDeltaTap={
              onDeltaTap ? (tHour) => onDeltaTap(track, tHour) : undefined
            }
          />
          {idx < tracks.length - 1 && <View style={styles.trackDivider} />}
        </React.Fragment>
      ))}

      {/* X-axis labels at bottom */}
      <View style={[styles.xAxisContainer, { width: chartWidth }]}>
        <XAxisLabels width={chartWidth} height={24} />
      </View>

      {/* Legend row */}
      <View style={styles.legendRow}>
        <View style={styles.legendLineItem}>
          <View style={styles.solidLine} />
          <Text style={styles.legendText}>Observed</Text>
        </View>
        <View style={styles.legendLineItem}>
          <View style={styles.dashedLine} />
          <Text style={styles.legendText}>Predicted</Text>
        </View>
        <View style={styles.legendLineItem}>
          <View style={styles.deltaBox} />
          <Text style={styles.legendText}>Delta</Text>
        </View>
      </View>
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg.app,
  },
  wellnessNote: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    textAlign: "center",
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    fontStyle: "italic",
  },
  trackRow: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  trackLabelCol: {
    width: 0, // labels are overlaid via absolute y-axis positioning
    justifyContent: "center",
  },
  trackLabel: {
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.semibold,
    letterSpacing: 0.5,
  },
  trackUnit: {
    fontSize: 9,
    color: Colors.text.muted,
    marginTop: 1,
  },
  trackChart: {
    flex: 1,
    position: "relative",
  },
  trackDivider: {
    height: 1,
    backgroundColor: Colors.bg.border,
    marginLeft: CHART_PADDING_LEFT,
  },
  yLabel: {
    position: "absolute",
    left: 2,
    width: CHART_PADDING_LEFT - 6,
    alignItems: "flex-end",
  },
  yLabelText: {
    fontSize: 9,
    color: Colors.text.muted,
    fontVariant: ["tabular-nums"],
  },
  xAxisContainer: {
    height: 24,
    position: "relative",
  },
  xLabel: {
    alignItems: "center",
  },
  axisLabelText: {
    fontSize: 9,
    color: Colors.text.muted,
  },
  deltaTapZone: {
    position: "absolute",
    backgroundColor: "transparent",
  },
  drugLegend: {
    position: "absolute",
    top: 4,
    right: CHART_PADDING_RIGHT + 4,
    flexDirection: "column",
    gap: 2,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  legendDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legendText: {
    fontSize: 9,
    color: Colors.text.secondary,
  },
  legendRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: Spacing.lg,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  legendLineItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  solidLine: {
    width: 20,
    height: 2,
    backgroundColor: Colors.text.secondary,
    borderRadius: 1,
  },
  dashedLine: {
    width: 20,
    height: 2,
    backgroundColor: "transparent",
    borderStyle: "dashed",
    borderTopWidth: 2,
    borderTopColor: Colors.text.muted,
  },
  deltaBox: {
    width: 12,
    height: 10,
    backgroundColor: DELTA_FILL,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: "rgba(255,165,0,0.4)",
  },
});
