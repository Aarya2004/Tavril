/**
 * Day 14 — Early Calibration State
 * PDTC 2-week shrinkage. Personal PK emerging.
 * First personalised insight appears. Twin visual morphing.
 */

import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Animated,
  Dimensions,
} from "react-native";
import { Gradient } from "../../components/ui/Gradient";
import { GlassCard } from "../../components/ui/GlassCard";
import { HeroNumber } from "../../components/ui/HeroNumber";
import { StatusPill } from "../../components/ui/StatusPill";
import { PulseDot } from "../../components/ui/PulseDot";
import { RiskRing } from "../../components/ui/RiskRing";
import { Colors, Typography, Spacing, Radius } from "../../theme";
import { OuraPalette } from "../../theme/palette";

const { width: SW } = Dimensions.get("window");

// ─── Mock data — deterministic for reproducible demo ─────────────────────────

const MOCK = {
  pdtcObservations: 14,
  parametersIdentified: 3,
  totalParameters: 4,
  clearanceSlowerThan: 12,
  shrinkageItems: [
    { param: "Volume of distribution (Vd)", identified: true, value: "68.4 L" },
    { param: "Absorption rate (Ka)", identified: true, value: "0.82 h⁻¹" },
    { param: "Elimination half-life (t½)", identified: true, value: "31.2 h" },
    {
      param: "Inter-compartment clearance (Q)",
      identified: false,
      value: "Pending",
    },
  ],
};

// ─── Twin Divergence Mini-Chart ───────────────────────────────────────────────

function TwinChart(): React.ReactElement {
  // Simple visual bars representing population vs personal PK overlap
  const personalBarW = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(personalBarW, {
      toValue: 1,
      damping: 20,
      stiffness: 160,
      delay: 400,
      useNativeDriver: false,
    }).start();
  }, [personalBarW]);

  return (
    <View style={chartStyles.container}>
      <Text style={chartStyles.title}>Concentration Curve Comparison</Text>

      {/* Population PK */}
      <View style={chartStyles.row}>
        <Text style={chartStyles.label}>Population</Text>
        <View style={chartStyles.barBg}>
          <View style={[chartStyles.bar, chartStyles.barPop]} />
        </View>
        <Text style={chartStyles.value}>100%</Text>
      </View>

      {/* Personal PK — emerging */}
      <View style={chartStyles.row}>
        <Text style={chartStyles.label}>Your Maya</Text>
        <View style={chartStyles.barBg}>
          <Animated.View
            style={[
              chartStyles.bar,
              chartStyles.barPersonal,
              {
                width: personalBarW.interpolate({
                  inputRange: [0, 1],
                  outputRange: ["0%", "88%"],
                }),
              },
            ]}
          />
        </View>
        <Text style={[chartStyles.value, { color: Colors.accent.cyan }]}>
          88%
        </Text>
      </View>

      <Text style={chartStyles.note}>
        Twin diverging — 12% slower clearance than population mean
      </Text>
    </View>
  );
}

const chartStyles = StyleSheet.create({
  container: { gap: Spacing.md },
  title: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
    marginBottom: Spacing.xs,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
  },
  label: {
    width: 72,
    fontSize: Typography.size.caption,
    color: Colors.text.secondary,
  },
  barBg: {
    flex: 1,
    height: 8,
    backgroundColor: Colors.bg.border,
    borderRadius: Radius.full,
    overflow: "hidden",
  },
  bar: {
    height: "100%",
    borderRadius: Radius.full,
  },
  barPop: {
    width: "100%",
    backgroundColor: Colors.bg.elevated,
  },
  barPersonal: {
    backgroundColor: Colors.accent.cyan,
  },
  value: {
    width: 36,
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.secondary,
    textAlign: "right",
  },
  note: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    fontStyle: "italic",
  },
});

// ─── Shrinkage Diagnostic — 4 Oura-style mini rings ──────────────────────────
// Reference: Oura Ring app — multiple small metric rings in a 2×2 grid.
// Each ring shows shrinkage progress (identified → 100%, pending → 0%).

// Per-parameter gradient pairs (Oura readiness, sleep, activity, custom)
const PARAM_GRADIENTS: [string, string][] = [
  [OuraPalette.readinessPrimary, OuraPalette.readinessSecondary],
  [OuraPalette.sleepPrimary, OuraPalette.sleepSecondary],
  [OuraPalette.activityPrimary, OuraPalette.activitySecondary],
  [Colors.accent.violet, "#C084FC"],
];

function ShrinkageDiagnostic(): React.ReactElement {
  return (
    <View style={shrinkStyles.container}>
      {/* 2×2 grid of mini rings */}
      <View style={shrinkStyles.ringGrid}>
        {MOCK.shrinkageItems.map((item, i) => {
          const fillValue = item.identified ? 100 : 0;
          const gradient = PARAM_GRADIENTS[i] ?? PARAM_GRADIENTS[0];
          const shortName =
            item.param.split("(")[1]?.replace(")", "") ??
            item.param.split(" ")[0];

          return (
            <View key={item.param} style={shrinkStyles.ringCell}>
              <RiskRing
                value={fillValue}
                size={100}
                strokeWidth={10}
                gradient={gradient as [string, string]}
                centerValue={item.identified ? "✓" : "…"}
                centerLabel={shortName ?? ""}
                gradientId={`shrinkRing${i}`}
                animationDuration={800 + i * 150}
                hapticOnComplete={false}
              />
              <Text style={shrinkStyles.paramValue}>{item.value}</Text>
              <StatusPill
                label={item.identified ? "Identified" : "Pending"}
                variant={item.identified ? "success" : "muted"}
                dot={false}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}

const shrinkStyles = StyleSheet.create({
  container: { gap: Spacing.md },
  ringGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.md,
    justifyContent: "space-around",
  },
  ringCell: {
    alignItems: "center",
    gap: Spacing.xs,
    width: 100,
  },
  paramValue: {
    fontSize: Typography.size.micro,
    color: Colors.accent.cyan,
    fontWeight: Typography.weight.semibold,
    textAlign: "center",
  },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────

export function Day14_EarlyCalibration(): React.ReactElement {
  const headerOpacity = useRef(new Animated.Value(0)).current;
  const headerY = useRef(new Animated.Value(-20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(headerOpacity, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.spring(headerY, {
        toValue: 0,
        damping: 20,
        stiffness: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [headerOpacity, headerY]);

  return (
    <Gradient colors={Colors.gradient.bgDeep} style={styles.fill}>
      {/* Ambient orbs */}
      <View style={styles.orbTopRight} />
      <View style={styles.orbBottomLeft} />

      <SafeAreaView style={styles.fill}>
        <ScrollView
          style={styles.fill}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <Animated.View
            style={[
              styles.header,
              { opacity: headerOpacity, transform: [{ translateY: headerY }] },
            ]}
          >
            <StatusPill label="Day 14 — Early Calibration" variant="cyan" />
            <Text style={styles.screenTitle}>Maya is{"\n"}taking shape.</Text>
          </Animated.View>

          {/* Hero metrics row */}
          <View style={styles.heroRow}>
            <GlassCard style={styles.heroCard} animate delay={100}>
              <Text style={styles.heroLabel}>PDTC Observations</Text>
              <HeroNumber
                value={MOCK.pdtcObservations}
                fontSize={52}
                color={Colors.accent.cyan}
                duration={800}
                delay={300}
              />
              <Text style={styles.heroSublabel}>data points collected</Text>
            </GlassCard>

            <GlassCard style={styles.heroCard} animate delay={200}>
              <Text style={styles.heroLabel}>Parameters</Text>
              <View style={styles.paramFraction}>
                <HeroNumber
                  value={MOCK.parametersIdentified}
                  fontSize={52}
                  color={Colors.semantic.success}
                  duration={800}
                  delay={350}
                />
                <Text style={styles.paramDivider}>/{MOCK.totalParameters}</Text>
              </View>
              <Text style={styles.heroSublabel}>identified</Text>
            </GlassCard>
          </View>

          {/* First personalised insight */}
          <GlassCard
            style={styles.insightCard}
            animate
            delay={300}
            glowColor={Colors.accent.cyan}
          >
            <View style={styles.insightHeader}>
              <PulseDot color={Colors.accent.cyan} size={8} active />
              <Text style={styles.insightBadge}>
                First Personalised Insight
              </Text>
            </View>
            <Text style={styles.insightText}>
              You metabolise{" "}
              <Text style={styles.insightHighlight}>
                sertraline {MOCK.clearanceSlowerThan}% slower
              </Text>{" "}
              than the average adult.
            </Text>
            <Text style={styles.insightCaveat}>
              Pending 30-day confirmation (Day 30 unlocks full characterisation)
            </Text>
            <View style={styles.insightFooter}>
              <StatusPill label="Emerging signal" variant="warning" />
              <StatusPill label="CYP2C19 related" variant="violet" />
            </View>
          </GlassCard>

          {/* Twin chart */}
          <GlassCard style={styles.card} animate delay={400}>
            <TwinChart />
          </GlassCard>

          {/* Shrinkage diagnostic */}
          <GlassCard style={styles.card} animate delay={500}>
            <Text style={styles.sectionTitle}>
              Bayesian Shrinkage Diagnostic
            </Text>
            <Text style={styles.sectionSub}>
              {MOCK.parametersIdentified} of {MOCK.totalParameters} personal
              parameters identified
            </Text>
            <ShrinkageDiagnostic />
          </GlassCard>

          {/* Next milestone */}
          <GlassCard
            style={styles.milestoneCard}
            animate
            delay={600}
            glowColor={Colors.accent.violet}
          >
            <Text style={styles.milestoneLabel}>Next milestone</Text>
            <Text style={styles.milestoneTitle}>Day 30 — Twin Diverges</Text>
            <Text style={styles.milestoneBody}>
              At 30 days, your personal PK will be fully characterised and Maya
              diverges from the population model permanently.
            </Text>
            <View style={styles.milestoneProgress}>
              <View style={styles.milestoneProgressBg}>
                <View
                  style={[styles.milestoneProgressFill, { width: "47%" }]}
                />
              </View>
              <Text style={styles.milestoneProgressLabel}>Day 14 / 30</Text>
            </View>
          </GlassCard>
        </ScrollView>
      </SafeAreaView>
    </Gradient>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  orbTopRight: {
    position: "absolute",
    top: -60,
    right: -80,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: Colors.accent.cyan,
    opacity: 0.05,
  },
  orbBottomLeft: {
    position: "absolute",
    bottom: -60,
    left: -80,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: Colors.accent.violet,
    opacity: 0.07,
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
  heroRow: {
    flexDirection: "row",
    gap: Spacing.md,
  },
  heroCard: {
    flex: 1,
    padding: Spacing.lg,
    gap: Spacing.xs,
  },
  heroLabel: {
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  heroSublabel: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
  },
  paramFraction: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: Spacing.xs,
  },
  paramDivider: {
    fontSize: 28,
    fontWeight: "700",
    color: Colors.text.muted,
    marginBottom: 6,
  },
  insightCard: {
    padding: Spacing.xl,
    gap: Spacing.md,
    borderColor: `${Colors.accent.cyan}33`,
  },
  insightHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  insightBadge: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.accent.cyan,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  insightText: {
    fontSize: Typography.size.bodyLg,
    color: Colors.text.primary,
    lineHeight: 28,
    fontWeight: Typography.weight.medium,
  },
  insightHighlight: {
    color: Colors.accent.cyan,
    fontWeight: Typography.weight.bold,
  },
  insightCaveat: {
    fontSize: Typography.size.caption,
    color: Colors.text.muted,
    fontStyle: "italic",
  },
  insightFooter: {
    flexDirection: "row",
    gap: Spacing.sm,
    flexWrap: "wrap",
  },
  card: { padding: Spacing.xl, gap: Spacing.lg },
  sectionTitle: {
    fontSize: Typography.size.bodySm,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.primary,
  },
  sectionSub: {
    fontSize: Typography.size.caption,
    color: Colors.text.muted,
    marginTop: -Spacing.xs,
    marginBottom: Spacing.xs,
  },
  milestoneCard: {
    padding: Spacing.xl,
    gap: Spacing.md,
    borderColor: `${Colors.accent.violet}33`,
  },
  milestoneLabel: {
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.semibold,
    color: Colors.accent.violet,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  milestoneTitle: {
    fontSize: Typography.size.subheading,
    fontWeight: Typography.weight.bold,
    color: Colors.text.primary,
    letterSpacing: -0.5,
  },
  milestoneBody: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    lineHeight: 20,
  },
  milestoneProgress: { gap: Spacing.xs },
  milestoneProgressBg: {
    height: 4,
    backgroundColor: Colors.bg.border,
    borderRadius: Radius.full,
    overflow: "hidden",
  },
  milestoneProgressFill: {
    height: "100%",
    backgroundColor: Colors.accent.violet,
    borderRadius: Radius.full,
  },
  milestoneProgressLabel: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    textAlign: "right",
  },
});
