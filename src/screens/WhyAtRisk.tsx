/**
 * WhyAtRisk — "Why am I at risk?" demo screen.
 *
 * Shows:
 *   1. 10-year cardiovascular risk headline (from RAD / Framingham surrogate).
 *   2. Animated Shapley waterfall: each bar slides in with a 120 ms stagger,
 *      shows feature name, contribution in percentage points, and a 95% CI
 *      error bar rendered via react-native-svg.
 *   3. Intervention panel: 3 toggles (add statin, lose 15 lb, quit smoking).
 *      Flip any toggle → re-runs RAD → waterfall and trajectory redraws.
 *   4. Net-benefit number updates in real time.
 *
 * Falls back to mocked curves when PDTC state is empty (nObservations === 0),
 * so the screen is always demo-able.
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Dimensions,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Circle, G, Line, Rect, Text as SvgText } from "react-native-svg";
import { RiskRing } from "../components/ui/RiskRing";
import { OuraPalette } from "../theme/palette";
import { haptic } from "../components/ui/Haptic";

import { radShapley, radInterventionRank } from "../lib/algorithms";
import { DemoModeBadge } from "../components/ui/DemoModeBadge";
import type { PDTCHookReturn } from "../hooks/usePDTC";
import type {
  RiskFn,
  ShapleyResult,
  InterventionResult,
} from "../lib/algorithms";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const { width: SCREEN_W } = Dimensions.get("window");
const BAR_STAGGER_MS = 120;
const CHART_H = 260;
const CHART_PADDING_LEFT = 120;
const CHART_PADDING_RIGHT = 24;
const CHART_PADDING_V = 24;
const BAR_HEIGHT = 22;
const BAR_GAP = 10;

// Framingham-style linear approximation coefficients.
// Feature vector indices:
//  0: age (years, normalised: val/70)
//  1: total cholesterol (mg/dL, norm: val/200)
//  2: HDL cholesterol (mg/dL, norm: val/50)  — protective, negative coeff
//  3: systolic BP (mmHg, norm: val/120)
//  4: smoker (0/1)
//  5: LDL on statin (0 = no statin present, 1 = on statin)
//  6: BMI (kg/m², norm: val/25)
const FEATURE_NAMES = [
  "Age",
  "Total Cholesterol",
  "HDL (protective)",
  "Systolic BP",
  "Smoking",
  "Statin effect",
  "BMI",
] as const;

const COEFFICIENTS = Float64Array.from([
  0.18, // age
  0.12, // total cholesterol
  -0.1, // HDL — lower HDL raises risk
  0.14, // systolic BP
  0.11, // smoking
  -0.09, // statin (on statin → lower risk)
  0.08, // BMI
]);

const framinghamRisk: RiskFn = (x: Float64Array): number => {
  let s = 0.0;
  for (let i = 0; i < COEFFICIENTS.length; i++) {
    s += COEFFICIENTS[i] * x[i];
  }
  // Logistic squeeze to [0,1].
  return 1.0 / (1.0 + Math.exp(-s));
};

// ---------------------------------------------------------------------------
// Maya's default feature vector (matches DEMO_USER_PROFILE)
// ---------------------------------------------------------------------------

const MAYA_FEATURES = Float64Array.from([
  58 / 70, // age 58
  210 / 200, // total cholesterol 210
  45 / 50, // HDL 45
  138 / 120, // systolic BP 138 (lisinopril partial control)
  0.0, // non-smoker
  1.0, // on statin (atorvastatin)
  28 / 25, // BMI 28
]);

// Reference: age-matched healthy population
const REF_FEATURES = Float64Array.from([
  58 / 70, // same age
  180 / 200, // healthy cholesterol
  55 / 50, // healthy HDL
  120 / 120, // healthy BP
  0.0, // non-smoker
  1.0, // also on statin (isolate other factors)
  22 / 25, // healthy BMI
]);

// ---------------------------------------------------------------------------
// Intervention definitions
// ---------------------------------------------------------------------------

interface Intervention {
  label: string;
  description: string;
  featureIdx: number;
  newValue: number;
}

const INTERVENTIONS: readonly Intervention[] = [
  {
    label: "Add statin",
    description: "Start/optimise statin therapy",
    featureIdx: 5,
    newValue: 1.0,
  },
  {
    label: "Lose 15 lb",
    description: "BMI 28 → ~25",
    featureIdx: 6,
    newValue: 25 / 25,
  },
  {
    label: "Quit smoking",
    description: "Eliminate smoking risk",
    featureIdx: 4,
    newValue: 0.0,
  },
];

// ---------------------------------------------------------------------------
// Colour helpers
// ---------------------------------------------------------------------------

const RISK_RED = "#C25A3E";
const PROTECT_GREEN = "#2F4A3A";
const NEUTRAL_GREY = "#6B7280";
const ACCENT_BLUE = "#B8893C";

function barColor(phi: number): string {
  if (phi > 0.001) return RISK_RED;
  if (phi < -0.001) return PROTECT_GREEN;
  return NEUTRAL_GREY;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

interface WaterfallBarProps {
  featureName: string;
  phi: number; // Shapley value (fraction of risk, not pp)
  ciHw: number; // 95% CI half-width
  maxAbsPhi: number; // for scaling
  index: number;
  chartWidth: number;
}

function WaterfallBar({
  featureName,
  phi,
  ciHw,
  maxAbsPhi,
  index,
  chartWidth,
}: WaterfallBarProps): React.ReactElement {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 300,
      delay: index * BAR_STAGGER_MS,
      useNativeDriver: false,
    }).start();
  }, [phi, index, anim]);

  const usableW = chartWidth - CHART_PADDING_LEFT - CHART_PADDING_RIGHT;
  const scale = maxAbsPhi > 0 ? usableW / 2 / maxAbsPhi : 1;
  const barW = Math.abs(phi) * scale;
  const ciW = ciHw * scale;
  const isPositive = phi >= 0;
  const midX = usableW / 2;

  // Bar starts from midX, extends right (risk) or left (protective).
  const barX = isPositive ? midX : midX - barW;

  const phiPp = (phi * 100).toFixed(1);
  const sign = phi > 0 ? "+" : "";
  const ciPp = (ciHw * 100).toFixed(1);

  return (
    <View style={waterfallStyles.rowContainer}>
      {/* Feature label */}
      <Text style={waterfallStyles.featureLabel} numberOfLines={1}>
        {featureName}
      </Text>

      {/* SVG bar */}
      <Animated.View
        style={[
          waterfallStyles.barWrapper,
          { opacity: anim, width: usableW + CHART_PADDING_RIGHT },
        ]}
      >
        <Svg width={usableW + CHART_PADDING_RIGHT} height={BAR_HEIGHT + 8}>
          {/* Centre line */}
          <Line
            x1={midX}
            y1={4}
            x2={midX}
            y2={BAR_HEIGHT + 4}
            stroke="#E4D8C1"
            strokeWidth={1}
          />
          {/* Main bar */}
          <Rect
            x={barX}
            y={4}
            width={barW}
            height={BAR_HEIGHT}
            fill={barColor(phi)}
            rx={3}
          />
          {/* 95% CI error bar */}
          {ciW > 0 && (
            <G>
              {/* Left cap */}
              <Line
                x1={isPositive ? midX + barW - ciW : midX - barW + ciW}
                y1={4 + BAR_HEIGHT / 4}
                x2={isPositive ? midX + barW - ciW : midX - barW + ciW}
                y2={4 + (3 * BAR_HEIGHT) / 4}
                stroke="rgba(255,255,255,0.6)"
                strokeWidth={1.5}
              />
              {/* Right cap */}
              <Line
                x1={isPositive ? midX + barW + ciW : midX - barW - ciW}
                y1={4 + BAR_HEIGHT / 4}
                x2={isPositive ? midX + barW + ciW : midX - barW - ciW}
                y2={4 + (3 * BAR_HEIGHT) / 4}
                stroke="rgba(255,255,255,0.6)"
                strokeWidth={1.5}
              />
              {/* Whisker */}
              <Line
                x1={isPositive ? midX + barW - ciW : midX - barW - ciW}
                y1={4 + BAR_HEIGHT / 2}
                x2={isPositive ? midX + barW + ciW : midX - barW + ciW}
                y2={4 + BAR_HEIGHT / 2}
                stroke="rgba(255,255,255,0.6)"
                strokeWidth={1.5}
              />
            </G>
          )}
        </Svg>
      </Animated.View>

      {/* Value label */}
      <Text style={[waterfallStyles.valueLabel, { color: barColor(phi) }]}>
        {sign}
        {phiPp} pp
        {ciPp !== "0.0" ? ` ±${ciPp}` : ""}
      </Text>
    </View>
  );
}

const waterfallStyles = StyleSheet.create({
  rowContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: BAR_GAP,
  },
  featureLabel: {
    width: CHART_PADDING_LEFT,
    fontSize: 12,
    color: "#E5E7EB",
    textAlign: "right",
    paddingRight: 8,
  },
  barWrapper: {
    overflow: "visible",
  },
  valueLabel: {
    fontSize: 12,
    fontVariant: ["tabular-nums"],
    marginLeft: 4,
    width: 72,
  },
});

// ---------------------------------------------------------------------------
// Trajectory mini-chart
// ---------------------------------------------------------------------------

interface TrajectoryChartProps {
  baselineRisk: number;
  currentRisk: number;
  projectedRisk: number; // after interventions
  chartWidth: number;
}

function TrajectoryChart({
  baselineRisk,
  currentRisk,
  projectedRisk,
  chartWidth,
}: TrajectoryChartProps): React.ReactElement {
  const h = 80;
  const pad = 16;
  const w = chartWidth - pad * 2;

  // Map risk [0..0.6] → y (top = high risk).
  const maxR = 0.6;
  const ry = (r: number): number =>
    pad + (1 - Math.min(r, maxR) / maxR) * (h - pad * 2);

  const x0 = pad;
  const x1 = pad + w * 0.5;
  const x2 = pad + w;

  const y0 = ry(baselineRisk);
  const y1 = ry(currentRisk);
  const y2 = ry(projectedRisk);

  return (
    <Svg width={chartWidth} height={h}>
      {/* Grid lines */}
      {[0.1, 0.2, 0.3, 0.4, 0.5].map((r) => (
        <Line
          key={r}
          x1={pad}
          y1={ry(r)}
          x2={pad + w}
          y2={ry(r)}
          stroke="#FAF5EA"
          strokeWidth={1}
        />
      ))}
      {/* Baseline trajectory line */}
      <Line
        x1={x0}
        y1={y0}
        x2={x1}
        y2={y1}
        stroke={RISK_RED}
        strokeWidth={2}
        strokeDasharray="0"
      />
      {/* Projection line */}
      <Line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={projectedRisk < currentRisk ? PROTECT_GREEN : RISK_RED}
        strokeWidth={2}
        strokeDasharray="5,3"
      />
      {/* Dots */}
      <Circle cx={x0} cy={y0} r={4} fill={NEUTRAL_GREY} />
      <Circle cx={x1} cy={y1} r={5} fill={RISK_RED} />
      <Circle
        cx={x2}
        cy={y2}
        r={5}
        fill={projectedRisk < currentRisk ? PROTECT_GREEN : RISK_RED}
      />
      {/* Labels */}
      <SvgText x={x0} y={h - 4} fontSize={9} fill="#6B7280" textAnchor="middle">
        Ref
      </SvgText>
      <SvgText x={x1} y={h - 4} fontSize={9} fill="#9CA3AF" textAnchor="middle">
        Now
      </SvgText>
      <SvgText x={x2} y={h - 4} fontSize={9} fill="#9CA3AF" textAnchor="middle">
        +Interventions
      </SvgText>
      {/* Risk values */}
      <SvgText
        x={x0}
        y={y0 - 6}
        fontSize={9}
        fill="#6B7280"
        textAnchor="middle"
      >
        {(baselineRisk * 100).toFixed(0)}%
      </SvgText>
      <SvgText
        x={x1}
        y={y1 - 6}
        fontSize={9}
        fill={RISK_RED}
        textAnchor="middle"
      >
        {(currentRisk * 100).toFixed(0)}%
      </SvgText>
      <SvgText
        x={x2}
        y={y2 - 6}
        fontSize={9}
        fill={projectedRisk < currentRisk ? PROTECT_GREEN : RISK_RED}
        textAnchor="middle"
      >
        {(projectedRisk * 100).toFixed(0)}%
      </SvgText>
    </Svg>
  );
}

// ---------------------------------------------------------------------------
// Main screen
// ---------------------------------------------------------------------------

interface WhyAtRiskProps {
  /** Inject the PDTC hook result from the parent. Pass undefined for mocked demo. */
  pdtcHook?: PDTCHookReturn;
  onBack?: () => void;
}

export function WhyAtRisk({
  pdtcHook,
  onBack,
}: WhyAtRiskProps): React.ReactElement {
  const [interventionActive, setInterventionActive] = useState<
    readonly boolean[]
  >(INTERVENTIONS.map(() => false));

  // Derive feature vector: start from Maya's defaults, blend in any PDTC signal.
  const features = useMemo<Float64Array>(() => {
    const f = new Float64Array(MAYA_FEATURES);
    // If the filter has observations, use calibrated BP and statin effect.
    if (pdtcHook && pdtcHook.pdtcState.isCalibrated) {
      const x = pdtcHook.pdtcState.state.x;
      // x[3] = lisinopril plasma concentration → lowers BP effect.
      // Clamp to plausible normalised range.
      const lisinoprilC = Math.max(0, Math.min(x[3], 10.0));
      f[3] = Math.max(0.8, (138 - lisinoprilC * 5) / 120);
    }
    // Apply active interventions.
    for (let i = 0; i < INTERVENTIONS.length; i++) {
      if (interventionActive[i]) {
        f[INTERVENTIONS[i].featureIdx] = INTERVENTIONS[i].newValue;
      }
    }
    return f;
  }, [pdtcHook, interventionActive]);

  // Run Shapley (memoised — re-runs only when features change).
  const shapleyResult = useMemo<ShapleyResult>(() => {
    return radShapley(framinghamRisk, features, REF_FEATURES, {
      M: 200,
      seed: 0xdeadbeef,
    });
  }, [features]);

  // Intervention ranking (for the net-benefit number).
  const interventionResults = useMemo<InterventionResult[]>(() => {
    const specs = INTERVENTIONS.map((iv) => ({
      target: iv.featureIdx,
      value: iv.newValue,
    }));
    return radInterventionRank(framinghamRisk, features, specs);
  }, [features]);

  // Net benefit of all active interventions combined.
  const netBenefit = useMemo<number>(() => {
    const activeSpecs = INTERVENTIONS.filter(
      (_, i) => interventionActive[i],
    ).map((iv) => ({
      target: iv.featureIdx,
      value: iv.newValue,
    }));
    if (activeSpecs.length === 0) return 0;
    const results = radInterventionRank(framinghamRisk, features, activeSpecs);
    return results.reduce((sum, r) => sum + r.deltaRisk, 0);
  }, [features, interventionActive]);

  // Projected risk after active interventions.
  const projectedRisk = useMemo<number>(() => {
    const projected = new Float64Array(features);
    for (let i = 0; i < INTERVENTIONS.length; i++) {
      if (interventionActive[i]) {
        projected[INTERVENTIONS[i].featureIdx] = INTERVENTIONS[i].newValue;
      }
    }
    return framinghamRisk(projected);
  }, [features, interventionActive]);

  // Sort bars by descending |phi| for waterfall display.
  const sortedBars = useMemo(() => {
    const { phi, ciHalfWidth } = shapleyResult;
    return Array.from({ length: phi.length }, (_, i) => ({
      name: FEATURE_NAMES[i] ?? `Feature ${i}`,
      phi: phi[i],
      ciHw: ciHalfWidth[i] ?? 0,
    })).sort((a, b) => Math.abs(b.phi) - Math.abs(a.phi));
  }, [shapleyResult]);

  const maxAbsPhi = useMemo(
    () => Math.max(...sortedBars.map((b) => Math.abs(b.phi)), 0.001),
    [sortedBars],
  );

  const chartWidth = SCREEN_W - 32; // 16px horizontal padding each side

  const toggleIntervention = useCallback((idx: number) => {
    setInterventionActive((prev) => {
      const next = [...prev];
      next[idx] = !next[idx];
      return next;
    });
  }, []);

  const totalRiskPct = (shapleyResult.totalRisk * 100).toFixed(1);
  const baselineRiskPct = (shapleyResult.baselineRisk * 100).toFixed(1);
  const riskDeltaPct = (
    (shapleyResult.totalRisk - shapleyResult.baselineRisk) *
    100
  ).toFixed(1);
  const isHighRisk = shapleyResult.totalRisk > 0.2;

  return (
    <View style={styles.screenRoot}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          {onBack && (
            <TouchableOpacity
              onPress={onBack}
              style={styles.backBtn}
              accessibilityLabel="Go back"
              accessibilityRole="button"
            >
              <Text style={styles.backBtnText}>{"< Back"}</Text>
            </TouchableOpacity>
          )}
          <Text style={styles.headerEyebrow}>THE RISK TIMELINE</Text>
          <Text style={styles.headerTitle}>Why am I at risk?</Text>
          <Text style={styles.headerSub}>
            A ten-year cardiovascular illustration — for discussion with your
            provider.
          </Text>
        </View>

        {/* Risk headline — Oura-style concentric ring hero */}
        <View style={[styles.riskCard, isHighRisk && styles.riskCardHigh]}>
          <View style={styles.riskRingContainer}>
            <RiskRing
              value={shapleyResult.totalRisk * 100}
              size={220}
              strokeWidth={18}
              gradient={
                isHighRisk
                  ? [OuraPalette.activityPrimary, OuraPalette.activitySecondary]
                  : [
                      OuraPalette.readinessPrimary,
                      OuraPalette.readinessSecondary,
                    ]
              }
              centerValue={`${totalRiskPct}%`}
              centerLabel="10-yr risk"
              subLabel={
                Number(riskDeltaPct) >= 0
                  ? `+${riskDeltaPct} pp above ref`
                  : `${riskDeltaPct} pp below ref`
              }
              gradientId="whyAtRiskRing"
              animationDuration={1400}
            />
          </View>
          {pdtcHook && pdtcHook.pdtcState.isCalibrated && (
            <Text style={styles.calibratedBadge}>
              Personalised · {pdtcHook.pdtcState.nObservations} obs
            </Text>
          )}
          {(!pdtcHook || !pdtcHook.pdtcState.isCalibrated) && (
            <Text style={styles.demoBadge}>
              Demo mode · population defaults
            </Text>
          )}
        </View>

        {/* Trajectory chart */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Risk trajectory</Text>
          <View style={styles.chartContainer}>
            <TrajectoryChart
              baselineRisk={shapleyResult.baselineRisk}
              currentRisk={shapleyResult.totalRisk}
              projectedRisk={projectedRisk}
              chartWidth={chartWidth}
            />
          </View>
        </View>

        {/* Shapley waterfall */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Risk drivers</Text>
          <Text style={styles.sectionSub}>
            Shapley attribution — how each factor shifts your risk vs reference
          </Text>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: RISK_RED }]} />
            <Text style={styles.legendText}>Raises risk</Text>
            <View
              style={[
                styles.legendDot,
                { backgroundColor: PROTECT_GREEN, marginLeft: 12 },
              ]}
            />
            <Text style={styles.legendText}>Lowers risk</Text>
          </View>
          <View style={styles.waterfallContainer}>
            {sortedBars.map((bar, i) => (
              <WaterfallBar
                key={bar.name}
                featureName={bar.name}
                phi={bar.phi}
                ciHw={bar.ciHw}
                maxAbsPhi={maxAbsPhi}
                index={i}
                chartWidth={chartWidth}
              />
            ))}
          </View>
        </View>

        {/* Interventions */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Interventions</Text>
          <Text style={styles.sectionSub}>
            Toggle to see how each change shifts your trajectory
          </Text>
          {INTERVENTIONS.map((iv, i) => {
            const ranked = interventionResults.find(
              (r) => r.featureIdx === iv.featureIdx,
            );
            const delta = ranked ? (ranked.deltaRisk * 100).toFixed(1) : "—";
            return (
              <View key={iv.label} style={styles.interventionRow}>
                <View style={styles.interventionInfo}>
                  <Text style={styles.interventionLabel}>{iv.label}</Text>
                  <Text style={styles.interventionDesc}>{iv.description}</Text>
                  <Text
                    style={[
                      styles.interventionDelta,
                      {
                        color:
                          ranked && ranked.deltaRisk > 0
                            ? PROTECT_GREEN
                            : RISK_RED,
                      },
                    ]}
                  >
                    {ranked
                      ? `${ranked.deltaRisk > 0 ? "-" : "+"}${Math.abs(ranked.deltaRisk * 100).toFixed(1)} pp risk reduction`
                      : "—"}
                  </Text>
                </View>
                <Switch
                  value={interventionActive[i]}
                  onValueChange={() => {
                    haptic("light");
                    toggleIntervention(i);
                  }}
                  trackColor={{ false: "#E4D8C1", true: PROTECT_GREEN }}
                  thumbColor={interventionActive[i] ? "#FFFFFF" : "#9CA3AF"}
                  accessibilityLabel={
                    interventionActive[i]
                      ? `${iv.label} active — tap to deactivate`
                      : `${iv.label} inactive — tap to activate`
                  }
                  accessibilityRole="switch"
                  accessibilityState={{ checked: interventionActive[i] }}
                />
              </View>
            );
          })}

          {/* Net benefit summary */}
          <View style={styles.netBenefitCard}>
            <Text style={styles.netBenefitLabel}>
              Net risk reduction (active)
            </Text>
            <Text
              style={[
                styles.netBenefitValue,
                { color: netBenefit > 0 ? PROTECT_GREEN : NEUTRAL_GREY },
              ]}
            >
              {netBenefit > 0 ? "-" : ""}
              {(Math.abs(netBenefit) * 100).toFixed(1)} pp
            </Text>
          </View>
        </View>

        {/* Footer explanation */}
        <View style={styles.footerSection}>
          <Text style={styles.footerText}>
            Attribution uses interventional Shapley values (do-calculus). Each
            bar is a Monte Carlo estimate with 95% confidence interval. Not a
            substitute for clinical advice.
          </Text>
        </View>
      </ScrollView>

      {/* Demo mode badge — bottom-right, muted */}
      <DemoModeBadge screenId="WhyAtRisk" />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    position: "relative",
    backgroundColor: "#F4EDE0",
  },
  container: {
    flex: 1,
    backgroundColor: "#F4EDE0",
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  header: {
    paddingTop: 16,
    paddingBottom: 12,
  },
  backBtn: {
    marginBottom: 8,
  },
  backBtnText: {
    color: ACCENT_BLUE,
    fontSize: 14,
  },
  headerEyebrow: {
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 1.8,
    color: "#6B5E4F",
    textTransform: "uppercase",
    marginBottom: 4,
  },
  headerTitle: {
    fontFamily: "Hoefler Text",
    fontSize: 26,
    fontWeight: "400",
    color: "#1F1913",
    letterSpacing: -0.2,
  },
  headerSub: {
    fontFamily: "Hoefler Text",
    fontSize: 14,
    fontStyle: "italic",
    color: "#6B5E4F",
    marginTop: 4,
    lineHeight: 20,
  },
  riskCard: {
    backgroundColor: "#F4EDE0",
    borderRadius: 20,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: "center",
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  riskCardHigh: {
    borderColor: "rgba(255,95,0,0.30)",
    shadowColor: RISK_RED,
    shadowOpacity: 0.15,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  riskRingContainer: {
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 8,
  },
  riskValue: {
    fontSize: 52,
    fontWeight: "800",
    color: RISK_RED,
    fontVariant: ["tabular-nums"],
  },
  riskLabel: {
    fontSize: 14,
    color: "#9CA3AF",
    marginTop: 2,
  },
  riskDelta: {
    fontSize: 12,
    color: "#6B7280",
    marginTop: 6,
    textAlign: "center",
  },
  calibratedBadge: {
    marginTop: 8,
    fontSize: 12,
    color: PROTECT_GREEN,
    backgroundColor: "#C5D3C2",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
    overflow: "hidden",
  },
  demoBadge: {
    marginTop: 8,
    fontSize: 12,
    color: "#9CA3AF",
    backgroundColor: "#FAF5EA",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
    overflow: "hidden",
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#F3F4F6",
    marginBottom: 4,
  },
  sectionSub: {
    fontSize: 13,
    color: "#9CA3AF",
    marginBottom: 12,
  },
  chartContainer: {
    backgroundColor: "#FAF5EA",
    borderRadius: 8,
    overflow: "hidden",
    paddingVertical: 4,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 4,
  },
  legendText: {
    fontSize: 11,
    color: "#6B7280",
  },
  waterfallContainer: {
    paddingTop: 4,
  },
  interventionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FAF5EA",
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#E4D8C1",
  },
  interventionInfo: {
    flex: 1,
    marginRight: 12,
  },
  interventionLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#F3F4F6",
  },
  interventionDesc: {
    fontSize: 13,
    color: "#9CA3AF",
    marginTop: 2,
  },
  interventionDelta: {
    fontSize: 13,
    fontWeight: "600",
    marginTop: 4,
  },
  netBenefitCard: {
    backgroundColor: "#F4EDE0",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E4D8C1",
    padding: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  netBenefitLabel: {
    fontSize: 14,
    color: "#D1D5DB",
  },
  netBenefitValue: {
    fontSize: 20,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  footerSection: {
    paddingTop: 8,
    paddingBottom: 16,
  },
  footerText: {
    fontSize: 12,
    color: "#6B7280",
    lineHeight: 18,
    textAlign: "center",
  },
});
