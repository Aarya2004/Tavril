/**
 * Year 10 — Lifespan Buyback
 * THE moment. "You bought yourself 8.3 years."
 * Hero count-up. Dual trajectory chart. 47 decisions summary.
 * This is the check-writing moment for VCs.
 */

import React, { useEffect, useRef, useState } from "react";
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
import { GradientButton } from "../../components/ui/GradientButton";
import { HeroNumber } from "../../components/ui/HeroNumber";
import { StatusPill } from "../../components/ui/StatusPill";
import { PulseDot } from "../../components/ui/PulseDot";
import { RiskRing } from "../../components/ui/RiskRing";
import { Colors, Typography, Spacing, Radius } from "../../theme";
import { OuraPalette } from "../../theme/palette";

const { width: SW } = Dimensions.get("window");

// ─── Mock data — deterministic ────────────────────────────────────────────────

const MOCK = {
  yearsBought: 8.3,
  cardiacRiskBefore: 34,
  cardiacRiskAfter: 11,
  adverseEventsPrevented: 3,
  totalDecisions: 47,
  interventionHighlights: [
    { year: 1, event: "B12 neuropathy caught early", impact: "+0.4 yrs" },
    { year: 2, event: "A1c drift reversed", impact: "+1.1 yrs" },
    {
      year: 3,
      event: "Subclinical hypothyroidism treated",
      impact: "+0.9 yrs",
    },
    { year: 4, event: "Statin timing optimised (CYP3A4)", impact: "+0.6 yrs" },
    { year: 6, event: "Metformin dose personalised to PK", impact: "+1.4 yrs" },
    {
      year: 8,
      event: "Early hypertension signal — treated",
      impact: "+2.2 yrs",
    },
    { year: 10, event: "Polypharmacy interaction avoided", impact: "+1.7 yrs" },
  ],
};

// ─── Trajectory Chart ─────────────────────────────────────────────────────────

function TrajectoryChart(): React.ReactElement {
  const personalProgress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(personalProgress, {
      toValue: 1,
      duration: 1400,
      delay: 800,
      useNativeDriver: false,
    }).start();
  }, [personalProgress]);

  // Simplified 10-point trajectory — baseline vs with-Tavril
  // Values represent "quality-adjusted life years remaining" index (0–100)
  const BASELINE = [100, 96, 91, 85, 78, 70, 61, 52, 43, 35];
  const WITH_TAVRIL = [100, 97, 94, 91, 87, 83, 78, 73, 68, 64];
  const CHART_H = 120;
  const YEAR_LABELS = [
    "Y0",
    "Y1",
    "Y2",
    "Y3",
    "Y4",
    "Y5",
    "Y6",
    "Y7",
    "Y8",
    "Y9",
  ];

  return (
    <View style={chartStyles.container}>
      <Text style={chartStyles.title}>10-Year Health Trajectory</Text>
      <View style={chartStyles.legend}>
        <View style={chartStyles.legendItem}>
          <View
            style={[
              chartStyles.legendLine,
              { backgroundColor: `${Colors.text.muted}66` },
            ]}
          />
          <Text style={chartStyles.legendLabel}>Baseline trajectory</Text>
        </View>
        <View style={chartStyles.legendItem}>
          <View
            style={[
              chartStyles.legendLine,
              { backgroundColor: Colors.semantic.success },
            ]}
          />
          <Text style={chartStyles.legendLabel}>With Tavril</Text>
        </View>
      </View>

      <View style={[chartStyles.chart, { height: CHART_H }]}>
        {BASELINE.map((b, i) => {
          const mb = WITH_TAVRIL[i] ?? 0;
          const baselineH = (b / 100) * CHART_H;
          const mbH = (mb / 100) * CHART_H;
          const isLast = i === BASELINE.length - 1;

          return (
            <View key={i} style={chartStyles.barCol}>
              {/* Gap between the two — "years bought" */}
              <View style={chartStyles.barStack}>
                {/* Tavril bar */}
                <Animated.View
                  style={[
                    chartStyles.mbBar,
                    {
                      height: personalProgress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [baselineH, mbH],
                      }),
                    },
                    isLast && chartStyles.mbBarLast,
                  ]}
                />
                {/* Baseline bar */}
                <View
                  style={[chartStyles.baselineBar, { height: baselineH }]}
                />
              </View>
              <Text style={chartStyles.yearLabel}>{YEAR_LABELS[i]}</Text>
            </View>
          );
        })}
      </View>

      <Text style={chartStyles.note}>
        Delta at Year 10: +{(WITH_TAVRIL[9] ?? 0) - (BASELINE[9] ?? 0)}{" "}
        quality-adjusted life index points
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
  },
  legend: { flexDirection: "row", gap: Spacing.xl },
  legendItem: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
  legendLine: { width: 20, height: 3, borderRadius: 2 },
  legendLabel: {
    fontSize: Typography.size.micro,
    color: Colors.text.secondary,
  },
  chart: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 6,
  },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 4 },
  barStack: {
    width: "100%",
    alignItems: "center",
    justifyContent: "flex-end",
    position: "relative",
    height: 120,
  },
  mbBar: {
    position: "absolute",
    bottom: 0,
    width: "100%",
    backgroundColor: Colors.semantic.success,
    borderRadius: 2,
    opacity: 0.9,
  },
  mbBarLast: {
    shadowColor: Colors.semantic.success,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 8,
    elevation: 8,
  },
  baselineBar: {
    position: "absolute",
    bottom: 0,
    width: "100%",
    backgroundColor: `${Colors.text.muted}33`,
    borderRadius: 2,
  },
  yearLabel: { fontSize: 8, color: Colors.text.muted },
  note: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    fontStyle: "italic",
  },
});

// ─── Decision Timeline ─────────────────────────────────────────────────────────

function DecisionTimeline(): React.ReactElement {
  return (
    <View style={decisionStyles.container}>
      {MOCK.interventionHighlights.map((item, i) => (
        <View key={item.year} style={decisionStyles.row}>
          <Text style={decisionStyles.yearBadge}>Y{item.year}</Text>
          <View style={decisionStyles.connector}>
            <View style={decisionStyles.connectorDot} />
            {i < MOCK.interventionHighlights.length - 1 && (
              <View style={decisionStyles.connectorLine} />
            )}
          </View>
          <View style={decisionStyles.textCol}>
            <Text style={decisionStyles.eventText}>{item.event}</Text>
          </View>
          <Text style={decisionStyles.impact}>{item.impact}</Text>
        </View>
      ))}
    </View>
  );
}

const decisionStyles = StyleSheet.create({
  container: { gap: 0 },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.sm,
    minHeight: 44,
  },
  yearBadge: {
    width: 28,
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.bold,
    color: Colors.text.muted,
    paddingTop: 4,
    textAlign: "center",
  },
  connector: { width: 16, alignItems: "center" },
  connectorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.semantic.success,
    marginTop: 4,
  },
  connectorLine: {
    flex: 1,
    width: 1,
    backgroundColor: `${Colors.semantic.success}44`,
    minHeight: 36,
  },
  textCol: { flex: 1, paddingTop: 2 },
  eventText: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    lineHeight: 20,
  },
  impact: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.bold,
    color: Colors.semantic.success,
    paddingTop: 4,
    minWidth: 52,
    textAlign: "right",
  },
});

// ─── Cardiac Risk Comparison ──────────────────────────────────────────────────

function CardiacRiskComparison(): React.ReactElement {
  const afterWidth = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(afterWidth, {
      toValue: 1,
      damping: 18,
      stiffness: 160,
      delay: 600,
      useNativeDriver: false,
    }).start();
  }, [afterWidth]);

  const barMax = SW - Spacing.xxl * 2 - Spacing.xl * 2 - 80;

  return (
    <View style={riskStyles.container}>
      <Text style={riskStyles.title}>10-Year Cardiac Risk</Text>

      <View style={riskStyles.row}>
        <Text style={riskStyles.label}>Starting</Text>
        <View style={riskStyles.barBg}>
          <View
            style={[
              riskStyles.bar,
              {
                width: (MOCK.cardiacRiskBefore / 100) * barMax,
                backgroundColor: Colors.semantic.error,
              },
            ]}
          />
        </View>
        <Text style={[riskStyles.value, { color: Colors.semantic.error }]}>
          {MOCK.cardiacRiskBefore}%
        </Text>
      </View>

      <View style={riskStyles.row}>
        <Text style={riskStyles.label}>Today</Text>
        <View style={riskStyles.barBg}>
          <Animated.View
            style={[
              riskStyles.bar,
              {
                width: afterWidth.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, (MOCK.cardiacRiskAfter / 100) * barMax],
                }),
                backgroundColor: Colors.semantic.success,
              },
            ]}
          />
        </View>
        <Text style={[riskStyles.value, { color: Colors.semantic.success }]}>
          {MOCK.cardiacRiskAfter}%
        </Text>
      </View>

      <StatusPill
        label={`${MOCK.cardiacRiskBefore - MOCK.cardiacRiskAfter}% absolute risk reduction`}
        variant="success"
      />
    </View>
  );
}

const riskStyles = StyleSheet.create({
  container: { gap: Spacing.md },
  title: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  row: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
  label: {
    width: 52,
    fontSize: Typography.size.caption,
    color: Colors.text.secondary,
  },
  barBg: {
    flex: 1,
    height: 10,
    backgroundColor: Colors.bg.border,
    borderRadius: Radius.full,
    overflow: "hidden",
  },
  bar: { height: "100%", borderRadius: Radius.full },
  value: {
    width: 36,
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.bold,
    textAlign: "right",
  },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────

export function Year10_LifespanBuyback(): React.ReactElement {
  const [heroVisible, setHeroVisible] = useState(false);
  const heroOpacity = useRef(new Animated.Value(0)).current;
  const heroScale = useRef(new Animated.Value(0.7)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const contentOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Dramatic staged reveal sequence
    Animated.sequence([
      Animated.delay(300),
      // Hero burst in
      Animated.parallel([
        Animated.spring(heroScale, {
          toValue: 1,
          damping: 8,
          stiffness: 140,
          useNativeDriver: true,
        }),
        Animated.timing(heroOpacity, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ]),
      Animated.delay(200),
      // Tagline fades in
      Animated.timing(taglineOpacity, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.delay(400),
      // Rest of content
      Animated.timing(contentOpacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
    ]).start(() => setHeroVisible(true));
  }, [heroOpacity, heroScale, taglineOpacity, contentOpacity]);

  return (
    <Gradient colors={Colors.gradient.bgDeep} style={styles.fill}>
      {/* Dramatic gold glow orb */}
      <View style={styles.goldOrb} />
      <View style={styles.cyanOrb} />

      <SafeAreaView style={styles.fill}>
        <ScrollView
          style={styles.fill}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Status pill */}
          <StatusPill label="Year 10 — Lifespan Buyback" variant="success" />

          {/* THE hero moment — Oura-style giant ring for years bought */}
          <Animated.View
            style={[
              styles.heroBlock,
              { opacity: heroOpacity, transform: [{ scale: heroScale }] },
            ]}
          >
            {/* Giant Oura ring: years bought expressed as % of a decade (8.3/10) */}
            <View style={styles.heroRingWrapper}>
              <RiskRing
                value={(MOCK.yearsBought / 10) * 100}
                size={260}
                strokeWidth={20}
                gradient={OuraPalette.sleep}
                centerValue={`${MOCK.yearsBought}`}
                centerLabel="years bought"
                subLabel="quality-adjusted"
                gradientId="year10HeroRing"
                animationDuration={2000}
                hapticOnComplete
              />
              <View style={styles.heroRingPulse}>
                <PulseDot color={Colors.semantic.success} size={10} active />
              </View>
            </View>
            <Animated.Text
              style={[styles.heroCaption, { opacity: taglineOpacity }]}
            >
              You bought yourself{" "}
              <Text style={styles.heroCaptionBold}>
                {MOCK.yearsBought} additional quality-adjusted years
              </Text>{" "}
              of life.
            </Animated.Text>
          </Animated.View>

          <Animated.View
            style={[styles.contentBlock, { opacity: contentOpacity }]}
          >
            {/* Trajectory chart */}
            <GlassCard
              style={styles.card}
              animate
              delay={200}
              glowColor={Colors.semantic.success}
            >
              <TrajectoryChart />
            </GlassCard>

            {/* Stats row */}
            <View style={styles.statsRow}>
              <GlassCard style={styles.statCard} animate delay={300}>
                <HeroNumber
                  value={MOCK.cardiacRiskBefore}
                  suffix="%"
                  fontSize={36}
                  color={Colors.semantic.error}
                  duration={800}
                  delay={400}
                />
                <Text style={styles.statLabel}>Cardiac risk{"\n"}at start</Text>
              </GlassCard>
              <View style={styles.statArrow}>
                <Text style={styles.statArrowText}>→</Text>
              </View>
              <GlassCard style={styles.statCard} animate delay={400}>
                <HeroNumber
                  value={MOCK.cardiacRiskAfter}
                  suffix="%"
                  fontSize={36}
                  color={Colors.semantic.success}
                  duration={800}
                  delay={500}
                />
                <Text style={styles.statLabel}>Cardiac risk{"\n"}today</Text>
              </GlassCard>
            </View>

            {/* Cardiac risk bar comparison */}
            <GlassCard style={styles.card} animate delay={400}>
              <CardiacRiskComparison />
            </GlassCard>

            {/* Key decisions */}
            <GlassCard
              style={styles.card}
              animate
              delay={500}
              glowColor={Colors.accent.cyan}
            >
              <View style={styles.decisionsHeader}>
                <Text style={styles.sectionTitle}>
                  The {MOCK.totalDecisions} Decisions
                </Text>
                <StatusPill
                  label={`${MOCK.adverseEventsPrevented} adverse events prevented`}
                  variant="success"
                  dot
                />
              </View>
              <Text style={styles.decisionsBody}>
                Tavril surfaced {MOCK.totalDecisions} clinical signals over 10
                years. Each one was a fork in the road. Together, they added up
                to this.
              </Text>
              <DecisionTimeline />
            </GlassCard>

            {/* Pass it on CTA */}
            <GlassCard
              style={styles.passItOnCard}
              animate
              delay={700}
              glowColor={Colors.accent.violet}
            >
              <Text style={styles.passItOnTitle}>Pass this on.</Text>
              <Text style={styles.passItOnBody}>
                Family members can start their own journey. Every year earlier
                Tavril starts, the more it can do. Give someone you love a
                decade head start.
              </Text>
              <GradientButton
                label="Invite a Family Member"
                onPress={() => null}
                colors={Colors.gradient.hero}
                hapticStyle="success"
                glowColor={Colors.accent.violet}
              />
            </GlassCard>
          </Animated.View>
        </ScrollView>
      </SafeAreaView>
    </Gradient>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  goldOrb: {
    position: "absolute",
    top: -40,
    left: SW * 0.5 - 160,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: Colors.semantic.success,
    opacity: 0.07,
  },
  cyanOrb: {
    position: "absolute",
    bottom: -80,
    right: -80,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: Colors.accent.cyan,
    opacity: 0.05,
  },
  scrollContent: {
    paddingHorizontal: Spacing.xxl,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.section,
    gap: Spacing.lg,
  },
  heroBlock: {
    gap: Spacing.md,
    paddingVertical: Spacing.lg,
    alignItems: "center",
  },
  heroRingWrapper: {
    alignItems: "center",
    justifyContent: "center",
  },
  heroRingPulse: {
    position: "absolute",
    bottom: 24,
    right: 24,
  },
  heroNumberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
  },
  heroCaption: {
    fontSize: Typography.size.bodyLg,
    color: Colors.text.secondary,
    lineHeight: 28,
  },
  heroCaptionBold: {
    color: Colors.text.primary,
    fontWeight: Typography.weight.semibold,
  },
  contentBlock: { gap: Spacing.lg },
  card: { padding: Spacing.xl, gap: Spacing.lg },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  statCard: {
    flex: 1,
    padding: Spacing.lg,
    gap: Spacing.xs,
    alignItems: "center",
  },
  statLabel: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    textAlign: "center",
    lineHeight: 14,
  },
  statArrow: {
    width: 32,
    alignItems: "center",
  },
  statArrowText: {
    fontSize: 20,
    color: Colors.text.muted,
  },
  decisionsHeader: {
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontSize: Typography.size.subheading,
    fontWeight: Typography.weight.bold,
    color: Colors.text.primary,
    letterSpacing: -0.5,
  },
  decisionsBody: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    lineHeight: 20,
  },
  passItOnCard: { padding: Spacing.xl, gap: Spacing.lg },
  passItOnTitle: {
    fontSize: Typography.size.heading,
    fontWeight: Typography.weight.bold,
    color: Colors.text.primary,
    letterSpacing: -1,
  },
  passItOnBody: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    lineHeight: 22,
  },
});
