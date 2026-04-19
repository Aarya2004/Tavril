/**
 * Day 30 — Twin Diverges
 * Personal PK now diverges from population mean by 18%.
 * Side-by-side concentration curves. CYP profile unlocked.
 * Historical calibration graph showing shrinkage convergence.
 */

import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Animated,
} from "react-native";
import { Gradient } from "../../components/ui/Gradient";
import { GlassCard } from "../../components/ui/GlassCard";
import { HeroNumber } from "../../components/ui/HeroNumber";
import { StatusPill } from "../../components/ui/StatusPill";
import { StrainGradientBar } from "../../components/ui/StrainGradientBar";
import { Colors, Typography, Spacing, Radius } from "../../theme";
import { WhoopPalette } from "../../theme/palette";

// ─── Mock data ────────────────────────────────────────────────────────────────

const MOCK = {
  divergencePercent: 18,
  cypProfile: "Intermediate",
  tramadolM1Reduction: 30,
  insights: [
    {
      title: "CYP2D6 Profile — Intermediate",
      body: "Tramadol M1 (active metabolite) formation reduced by 30%. Pain efficacy may be lower than average — discuss with prescriber.",
      pill: { label: "CYP2D6", variant: "violet" as const },
    },
    {
      title: "Sertraline Clearance — Characterised",
      body: "Full PK profile now established. t½ = 31.2h vs population 26h. Steady-state reached at day 7 vs population day 5-6.",
      pill: { label: "CYP2C19", variant: "cyan" as const },
    },
  ],
  calibrationHistory: [
    { day: 1, shrinkage: 0.91 },
    { day: 7, shrinkage: 0.74 },
    { day: 14, shrinkage: 0.52 },
    { day: 21, shrinkage: 0.31 },
    { day: 28, shrinkage: 0.14 },
    { day: 30, shrinkage: 0.09 },
  ],
};

// ─── Concentration Curve Comparison ──────────────────────────────────────────

function CurvesChart(): React.ReactElement {
  const personalProgress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(personalProgress, {
      toValue: 1,
      duration: 1000,
      delay: 500,
      useNativeDriver: false,
    }).start();
  }, [personalProgress]);

  // Approximate concentration curve as 8 time-point bars
  const POP_HEIGHTS = [10, 42, 78, 95, 88, 72, 55, 38];
  // Personal — slower clearance = higher AUC, flatter peak
  const PERSONAL_HEIGHTS = [10, 38, 72, 92, 90, 82, 70, 58];

  return (
    <View style={curveStyles.container}>
      <Text style={curveStyles.title}>Plasma Concentration vs Time</Text>
      <View style={curveStyles.legend}>
        <View style={curveStyles.legendItem}>
          <View
            style={[
              curveStyles.legendDot,
              { backgroundColor: Colors.bg.elevated },
            ]}
          />
          <Text style={curveStyles.legendLabel}>Population Maya</Text>
        </View>
        <View style={curveStyles.legendItem}>
          <View
            style={[
              curveStyles.legendDot,
              { backgroundColor: Colors.accent.cyan },
            ]}
          />
          <Text style={curveStyles.legendLabel}>Your Maya</Text>
        </View>
      </View>

      <View style={curveStyles.chart}>
        {POP_HEIGHTS.map((h, i) => (
          <View key={i} style={curveStyles.barGroup}>
            {/* Population bar */}
            <View style={curveStyles.barWrapper}>
              <View
                style={[
                  curveStyles.bar,
                  {
                    height: h * 0.9,
                    backgroundColor: `${Colors.text.muted}44`,
                  },
                ]}
              />
            </View>
            {/* Personal bar */}
            <Animated.View style={curveStyles.barWrapper}>
              <Animated.View
                style={[
                  curveStyles.bar,
                  {
                    height: personalProgress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, PERSONAL_HEIGHTS[i] ?? 0],
                    }),
                    backgroundColor: Colors.accent.cyan,
                    opacity: 0.85,
                  },
                ]}
              />
            </Animated.View>
          </View>
        ))}
      </View>

      <View style={curveStyles.xAxis}>
        {["0h", "2h", "4h", "8h", "12h", "24h", "48h", "72h"].map((t) => (
          <Text key={t} style={curveStyles.xLabel}>
            {t}
          </Text>
        ))}
      </View>
    </View>
  );
}

const curveStyles = StyleSheet.create({
  container: { gap: Spacing.md },
  title: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  legend: { flexDirection: "row", gap: Spacing.xl },
  legendItem: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendLabel: {
    fontSize: Typography.size.micro,
    color: Colors.text.secondary,
  },
  chart: {
    flexDirection: "row",
    alignItems: "flex-end",
    height: 100,
    gap: 4,
  },
  barGroup: { flex: 1, flexDirection: "row", alignItems: "flex-end", gap: 1 },
  barWrapper: { flex: 1, alignItems: "center", justifyContent: "flex-end" },
  bar: { width: "100%", borderRadius: 2 },
  xAxis: { flexDirection: "row", justifyContent: "space-between" },
  xLabel: { fontSize: 8, color: Colors.text.muted },
});

// ─── Shrinkage History Sparkline ──────────────────────────────────────────────

function ShrinkageHistory(): React.ReactElement {
  const MAX_SHRINKAGE = 1.0;
  const HEIGHT = 60;

  return (
    <View style={shrinkStyles.container}>
      <Text style={shrinkStyles.title}>Parameter Uncertainty (Shrinkage)</Text>
      <View style={shrinkStyles.chart}>
        {MOCK.calibrationHistory.map((pt, i) => {
          const barH = pt.shrinkage * HEIGHT;
          const isLast = i === MOCK.calibrationHistory.length - 1;
          return (
            <View key={pt.day} style={[shrinkStyles.bar, { height: barH }]}>
              <View
                style={[
                  shrinkStyles.barFill,
                  {
                    backgroundColor: isLast
                      ? Colors.semantic.success
                      : Colors.accent.violet,
                  },
                ]}
              />
              <Text style={shrinkStyles.dayLabel}>D{pt.day}</Text>
            </View>
          );
        })}
      </View>
      <Text style={shrinkStyles.note}>
        Shrinkage converged to 9% — personal parameters fully characterised
      </Text>
    </View>
  );
}

const shrinkStyles = StyleSheet.create({
  container: { gap: Spacing.md },
  title: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  chart: {
    flexDirection: "row",
    alignItems: "flex-end",
    height: 70,
    gap: Spacing.sm,
  },
  bar: { flex: 1, justifyContent: "flex-end", alignItems: "center", gap: 4 },
  barFill: { width: "100%", flex: 1, borderRadius: Radius.xs },
  dayLabel: { fontSize: 8, color: Colors.text.muted },
  note: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    fontStyle: "italic",
  },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────

export function Day30_TwinDiverges(): React.ReactElement {
  const headerOpacity = useRef(new Animated.Value(0)).current;
  const heroScale = useRef(new Animated.Value(0.85)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(headerOpacity, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.spring(heroScale, {
        toValue: 1,
        damping: 14,
        stiffness: 180,
        useNativeDriver: true,
      }),
    ]).start();
  }, [headerOpacity, heroScale]);

  return (
    <Gradient colors={Colors.gradient.bgDeep} style={styles.fill}>
      <View style={styles.orbCyan} />
      <View style={styles.orbViolet} />

      <SafeAreaView style={styles.fill}>
        <ScrollView
          style={styles.fill}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <Animated.View style={[styles.header, { opacity: headerOpacity }]}>
            <StatusPill label="Day 30 — Twin Diverges" variant="violet" />
            <Text style={styles.screenTitle}>Maya is{"\n"}uniquely you.</Text>
          </Animated.View>

          {/* Hero divergence metric — Whoop strain aesthetic */}
          <GlassCard
            style={styles.heroCard}
            animate
            delay={150}
            glowColor={Colors.accent.violet}
          >
            <Text style={styles.heroLabel}>
              PK Divergence from Population Mean
            </Text>
            <Animated.View style={{ transform: [{ scale: heroScale }] }}>
              <HeroNumber
                value={MOCK.divergencePercent}
                suffix="%"
                fontSize={72}
                color={Colors.accent.cyan}
                duration={1200}
                delay={300}
              />
            </Animated.View>

            {/* Whoop-style strain gradient bar showing divergence severity */}
            <StrainGradientBar
              value={MOCK.divergencePercent}
              barHeight={14}
              gradientColors={WhoopPalette.strain}
              label="Divergence"
              zones={[
                { label: "Minimal", end: 0.25 },
                { label: "Moderate", end: 0.5 },
                { label: "Significant", end: 0.75 },
                { label: "Unique", end: 1.0 },
              ]}
              gradientId="day30DivergenceBar"
              animationDuration={1000}
              hapticOnReveal
            />

            <Text style={styles.heroSubtext}>
              Your pharmacokinetics no longer match the population model. Maya
              is now yours.
            </Text>
            <View style={styles.heroFooter}>
              <StatusPill label="Personalisation complete" variant="success" />
            </View>
          </GlassCard>

          {/* Side-by-side curves */}
          <GlassCard style={styles.card} animate delay={250}>
            <CurvesChart />
          </GlassCard>

          {/* Unlocked insights */}
          <Text style={styles.sectionHeader}>Newly Unlocked Insights</Text>
          {MOCK.insights.map((insight, i) => (
            <GlassCard
              key={insight.title}
              style={styles.insightCard}
              animate
              delay={350 + i * 100}
              glowColor={i === 0 ? Colors.accent.violet : Colors.accent.cyan}
            >
              <View style={styles.insightTop}>
                <Text style={styles.insightTitle}>{insight.title}</Text>
                <StatusPill
                  label={insight.pill.label}
                  variant={insight.pill.variant}
                  dot={false}
                />
              </View>
              <Text style={styles.insightBody}>{insight.body}</Text>
            </GlassCard>
          ))}

          {/* Shrinkage history */}
          <GlassCard style={styles.card} animate delay={550}>
            <ShrinkageHistory />
          </GlassCard>
        </ScrollView>
      </SafeAreaView>
    </Gradient>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  orbCyan: {
    position: "absolute",
    top: -80,
    right: -60,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: Colors.accent.cyan,
    opacity: 0.05,
  },
  orbViolet: {
    position: "absolute",
    bottom: -60,
    left: -40,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: Colors.accent.violet,
    opacity: 0.08,
  },
  scrollContent: {
    paddingHorizontal: Spacing.xxl,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.section,
    gap: Spacing.lg,
  },
  header: { gap: Spacing.md, marginBottom: Spacing.sm },
  screenTitle: {
    fontFamily: "System",
    fontSize: 38,
    fontWeight: "800",
    color: Colors.text.primary,
    letterSpacing: -1.5,
    lineHeight: 44,
  },
  heroCard: { padding: Spacing.xl, gap: Spacing.md },
  heroLabel: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  heroSubtext: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    lineHeight: 20,
  },
  heroFooter: { flexDirection: "row" },
  card: { padding: Spacing.xl, gap: Spacing.lg },
  sectionHeader: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.widest,
    textTransform: "uppercase",
    marginTop: Spacing.sm,
  },
  insightCard: { padding: Spacing.xl, gap: Spacing.md },
  insightTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: Spacing.md,
  },
  insightTitle: {
    flex: 1,
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.primary,
    letterSpacing: -0.3,
  },
  insightBody: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    lineHeight: 20,
  },
});
