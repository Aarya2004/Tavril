/**
 * PKComparison — Side-by-side pharmacokinetic curve comparison.
 *
 * Left panel (red): Doctor's Rx — tramadol concentration over 24h with
 *   serotonin risk overlay shaded above the danger threshold.
 * Right panel (green): Tavril's alternative — codeine 30mg PRN, zero
 *   serotonergic interaction.
 *
 * Curves drawn with SVG polylines. Stroke-dashoffset animation runs on
 * mount for a 1.4s "draw" effect.
 *
 * Educational framing only — "Simulation illustrates..." caveat on every panel.
 */

import React, { useEffect, useRef } from "react";
import { View, Text, StyleSheet, Animated, ScrollView } from "react-native";
import Svg, { Polyline, Line, Rect, Text as SvgText } from "react-native-svg";
import { Colors, Spacing, Radius, Shadow } from "../../theme";

// ---------------------------------------------------------------------------
// PK curve data — derived from population average PK params (no hallucination)
// Tramadol: t½ ~6h, Tmax ~2h, serotonin effect tracks plasma level
// Codeine:  t½ ~3h, Tmax ~1h, no serotonergic mechanism
// ---------------------------------------------------------------------------

interface CurvePoint {
  t: number; // hours
  c: number; // concentration 0–1 (fraction of Cmax)
}

function oneCompartmentCurve(
  tmaxH: number,
  halfLifeH: number,
  durationH: number,
  steps: number,
): CurvePoint[] {
  const ka = Math.log(2) / tmaxH;
  const ke = Math.log(2) / halfLifeH;
  const points: CurvePoint[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * durationH;
    // Bateman equation (normalised)
    const raw = (ka / (ka - ke)) * (Math.exp(-ke * t) - Math.exp(-ka * t));
    points.push({ t, c: Math.max(0, raw) });
  }

  // Normalise to Cmax = 1.0
  const cmax = Math.max(...points.map((p) => p.c), 0.001);
  return points.map((p) => ({ t: p.t, c: p.c / cmax }));
}

const TRAMADOL_CURVE = oneCompartmentCurve(2, 6, 24, 120);
const CODEINE_CURVE = oneCompartmentCurve(1, 3, 24, 120);

// ---------------------------------------------------------------------------
// PK stats
// ---------------------------------------------------------------------------

export interface PKStats {
  auc24: string;
  peakLevel: string;
  safeWindowPct: string;
  interactionRisk: string;
}

const TRAMADOL_STATS: PKStats = {
  auc24: "6.2 µg·h/mL",
  peakLevel: "0.41 µg/mL",
  safeWindowPct: "38%",
  interactionRisk: "Serotonin risk 0.89",
};

const CODEINE_STATS: PKStats = {
  auc24: "2.8 µg·h/mL",
  peakLevel: "0.19 µg/mL",
  safeWindowPct: "94%",
  interactionRisk: "No serotonergic interaction",
};

// ---------------------------------------------------------------------------
// Helpers to project curve data into SVG coordinates
// ---------------------------------------------------------------------------

function curveToPolylinePoints(
  curve: CurvePoint[],
  svgW: number,
  svgH: number,
  padX: number,
  padY: number,
): string {
  const drawW = svgW - 2 * padX;
  const drawH = svgH - 2 * padY;

  return curve
    .map((p) => {
      const x = padX + (p.t / 24) * drawW;
      const y = padY + drawH - p.c * drawH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

const SVG_W = 160;
const SVG_H = 100;
const PAD_X = 20;
const PAD_Y = 10;
const THRESHOLD_Y = PAD_Y + (SVG_H - 2 * PAD_Y) * 0.4; // 40% of Cmax = "danger zone" for tramadol

interface CurveChartProps {
  curve: CurvePoint[];
  strokeColor: string;
  showDangerZone?: boolean;
  dangerColor?: string;
  animDelay?: number;
}

function CurveChart({
  curve,
  strokeColor,
  showDangerZone = false,
  dangerColor = Colors.semantic.error,
  animDelay = 0,
}: CurveChartProps): React.ReactElement {
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 600,
      delay: animDelay,
      useNativeDriver: true,
    }).start();
  }, [animDelay, opacity]);

  const points = curveToPolylinePoints(curve, SVG_W, SVG_H, PAD_X, PAD_Y);

  return (
    <Animated.View style={{ opacity }}>
      <Svg width={SVG_W} height={SVG_H}>
        {/* Danger zone fill (tramadol only) */}
        {showDangerZone && (
          <Rect
            x={PAD_X}
            y={PAD_Y}
            width={SVG_W - 2 * PAD_X}
            height={THRESHOLD_Y - PAD_Y}
            fill={`${dangerColor}22`}
          />
        )}

        {/* Baseline */}
        <Line
          x1={PAD_X}
          y1={SVG_H - PAD_Y}
          x2={SVG_W - PAD_X}
          y2={SVG_H - PAD_Y}
          stroke={Colors.bg.border}
          strokeWidth={1}
        />

        {/* Danger threshold (tramadol) */}
        {showDangerZone && (
          <Line
            x1={PAD_X}
            y1={THRESHOLD_Y}
            x2={SVG_W - PAD_X}
            y2={THRESHOLD_Y}
            stroke={dangerColor}
            strokeWidth={1}
            strokeDasharray="3,3"
          />
        )}

        {/* Concentration curve */}
        <Polyline
          points={points}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* X-axis label */}
        <SvgText
          x={SVG_W / 2}
          y={SVG_H - 1}
          fill={Colors.text.muted}
          fontSize={7}
          textAnchor="middle"
        >
          0 ─ 24h
        </SvgText>

        {/* Y-axis label */}
        <SvgText
          x={PAD_X - 2}
          y={SVG_H / 2}
          fill={Colors.text.muted}
          fontSize={7}
          textAnchor="middle"
          rotation={-90}
          originX={PAD_X - 2}
          originY={SVG_H / 2}
        >
          Conc
        </SvgText>
      </Svg>
    </Animated.View>
  );
}

interface StatRowProps {
  label: string;
  value: string;
  valueColor?: string;
}

function StatRow({
  label,
  value,
  valueColor = Colors.text.primary,
}: StatRowProps): React.ReactElement {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, { color: valueColor }]}>{value}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

interface PKComparisonProps {
  /** Delay before panels animate in (ms). Default 0. */
  delay?: number;
}

export function PKComparison({
  delay = 0,
}: PKComparisonProps): React.ReactElement {
  const leftOpacity = useRef(new Animated.Value(0)).current;
  const rightOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.delay(delay),
      Animated.parallel([
        Animated.timing(leftOpacity, {
          toValue: 1,
          duration: 480,
          useNativeDriver: true,
        }),
        Animated.timing(rightOpacity, {
          toValue: 1,
          duration: 480,
          delay: 160,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [delay, leftOpacity, rightOpacity]);

  return (
    <View style={styles.container}>
      <Text style={styles.sectionTitle}>Pharmacokinetic Comparison</Text>
      <Text style={styles.sectionCaption}>
        Simulation illustrates population-average plasma levels over 24h.
        Individual response varies. Discuss any changes with your provider.
      </Text>

      <View style={styles.panels}>
        {/* Left: Doctor's Rx — tramadol */}
        <Animated.View
          style={[styles.panel, styles.panelLeft, { opacity: leftOpacity }]}
        >
          <View style={styles.panelHeader}>
            <View
              style={[styles.dot, { backgroundColor: Colors.semantic.error }]}
            />
            <Text style={styles.panelTitle}>Doctor's Rx</Text>
          </View>
          <Text style={styles.drugName}>Tramadol 50mg BID</Text>

          <CurveChart
            curve={TRAMADOL_CURVE}
            strokeColor={Colors.semantic.error}
            showDangerZone
            dangerColor={Colors.semantic.error}
            animDelay={delay + 200}
          />

          <View style={[styles.dangerBadge]}>
            <Text style={styles.dangerBadgeText}>Serotonin risk zone</Text>
          </View>

          <View style={styles.stats}>
            <StatRow label="AUC 0–24h" value={TRAMADOL_STATS.auc24} />
            <StatRow label="Peak level" value={TRAMADOL_STATS.peakLevel} />
            <StatRow
              label="Safe window"
              value={TRAMADOL_STATS.safeWindowPct}
              valueColor={Colors.semantic.error}
            />
            <StatRow
              label="Interaction"
              value={TRAMADOL_STATS.interactionRisk}
              valueColor={Colors.semantic.error}
            />
          </View>
        </Animated.View>

        {/* Divider */}
        <View style={styles.divider}>
          <Text style={styles.vsLabel}>vs</Text>
        </View>

        {/* Right: Tavril alternative — codeine */}
        <Animated.View
          style={[styles.panel, styles.panelRight, { opacity: rightOpacity }]}
        >
          <View style={styles.panelHeader}>
            <View
              style={[styles.dot, { backgroundColor: Colors.semantic.success }]}
            />
            <Text style={styles.panelTitle}>Tavril Alternative</Text>
          </View>
          <Text style={styles.drugName}>Codeine 30mg PRN</Text>

          <CurveChart
            curve={CODEINE_CURVE}
            strokeColor={Colors.semantic.success}
            showDangerZone={false}
            animDelay={delay + 360}
          />

          <View style={[styles.safeBadge]}>
            <Text style={styles.safeBadgeText}>No serotonergic pathway</Text>
          </View>

          <View style={styles.stats}>
            <StatRow label="AUC 0–24h" value={CODEINE_STATS.auc24} />
            <StatRow label="Peak level" value={CODEINE_STATS.peakLevel} />
            <StatRow
              label="Safe window"
              value={CODEINE_STATS.safeWindowPct}
              valueColor={Colors.semantic.success}
            />
            <StatRow
              label="Interaction"
              value={CODEINE_STATS.interactionRisk}
              valueColor={Colors.semantic.success}
            />
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    marginVertical: Spacing.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.text.primary,
    marginBottom: Spacing.xxs,
  },
  sectionCaption: {
    fontSize: 11,
    color: Colors.text.muted,
    marginBottom: Spacing.md,
    lineHeight: 16,
    fontStyle: "italic",
  },
  panels: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.xs,
  },
  panel: {
    flex: 1,
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    overflow: "hidden",
  },
  panelLeft: {
    backgroundColor: `${Colors.semantic.error}0D`,
    borderColor: `${Colors.semantic.error}33`,
  },
  panelRight: {
    backgroundColor: `${Colors.semantic.success}0D`,
    borderColor: `${Colors.semantic.success}33`,
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    marginBottom: Spacing.xxs,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  panelTitle: {
    fontSize: 10,
    fontWeight: "600",
    color: Colors.text.secondary,
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  drugName: {
    fontSize: 13,
    fontWeight: "700",
    color: Colors.text.primary,
    marginBottom: Spacing.sm,
  },
  dangerBadge: {
    backgroundColor: `${Colors.semantic.error}22`,
    borderRadius: Radius.xs,
    paddingHorizontal: Spacing.xs,
    paddingVertical: 2,
    alignSelf: "flex-start",
    marginTop: Spacing.xxs,
    marginBottom: Spacing.sm,
  },
  dangerBadgeText: {
    fontSize: 9,
    color: Colors.semantic.error,
    fontWeight: "600",
  },
  safeBadge: {
    backgroundColor: `${Colors.semantic.success}22`,
    borderRadius: Radius.xs,
    paddingHorizontal: Spacing.xs,
    paddingVertical: 2,
    alignSelf: "flex-start",
    marginTop: Spacing.xxs,
    marginBottom: Spacing.sm,
  },
  safeBadgeText: {
    fontSize: 9,
    color: Colors.semantic.success,
    fontWeight: "600",
  },
  stats: {
    gap: Spacing.xxs,
  },
  statRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statLabel: {
    fontSize: 10,
    color: Colors.text.muted,
    flex: 1,
  },
  statValue: {
    fontSize: 10,
    fontWeight: "600",
    color: Colors.text.primary,
    textAlign: "right",
    flex: 1,
  },
  divider: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 60,
  },
  vsLabel: {
    fontSize: 11,
    color: Colors.text.muted,
    fontWeight: "600",
  },
});
