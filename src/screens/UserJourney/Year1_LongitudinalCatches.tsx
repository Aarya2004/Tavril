/**
 * Year 1 — Longitudinal Catches
 * Timeline of flagged clinical patterns: B12, A1c, TSH.
 * Annual summary: 3 clinical catches, est. 2 ER visits avoided.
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
import { Colors, Typography, Spacing, Radius } from "../../theme";

// ─── Mock data ────────────────────────────────────────────────────────────────

const MOCK_CATCHES = [
  {
    day: 47,
    severity: "warning" as const,
    title: "Peripheral Neuropathy Signal",
    summary:
      "Tingling feet logged → B12 deficiency hypothesis (metformin-induced). Requested MMA test.",
    resolution: "Confirmed Day 52. B12 supplementation initiated.",
    resolutionDay: 52,
    tags: ["Metformin", "B12", "MMA"],
    outcome: "Avoided progressive neuropathy",
  },
  {
    day: 130,
    severity: "warning" as const,
    title: "A1c Drift Detected",
    summary:
      "A1c upward trend flagged. Metformin adherence score 62% — linked to sub-therapeutic levels.",
    resolution:
      "Adherence intervention → score rose to 91%. A1c stabilised by Day 165.",
    resolutionDay: 165,
    tags: ["Metformin", "A1c", "Adherence"],
    outcome: "Prevented A1c escalation to 8.0+",
  },
  {
    day: 280,
    severity: "error" as const,
    title: "TSH Drift — Subclinical Hypothyroidism",
    summary:
      "TSH 4.8 mIU/L → 6.2 mIU/L over 90 days. Pattern inconsistent with medication interference.",
    resolution: "Flagged for PCP. Levothyroxine initiated Day 295.",
    resolutionDay: 295,
    tags: ["TSH", "Thyroid", "PCP referral"],
    outcome: "Early intervention before symptomatic stage",
  },
];

const MOCK_SUMMARY = {
  catches: 3,
  erVisitsAvoided: 2,
  adherenceImprovement: 29,
  pdtcObservations: 365,
};

// ─── Timeline Event Card ──────────────────────────────────────────────────────

interface CatchCardProps {
  catch_: (typeof MOCK_CATCHES)[0];
  index: number;
}

function CatchCard({ catch_: c, index }: CatchCardProps): React.ReactElement {
  const slideAnim = useRef(new Animated.Value(40)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 400,
        delay: 200 + index * 150,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        damping: 18,
        stiffness: 200,
        delay: 200 + index * 150,
        useNativeDriver: true,
      }),
    ]).start();
  }, [index, opacityAnim, slideAnim]);

  const accentColor =
    c.severity === "error" ? Colors.semantic.error : Colors.semantic.warning;

  return (
    <Animated.View
      style={{ opacity: opacityAnim, transform: [{ translateX: slideAnim }] }}
    >
      <View style={timelineStyles.row}>
        {/* Timeline spine */}
        <View style={timelineStyles.spine}>
          <View
            style={[timelineStyles.dot, { backgroundColor: accentColor }]}
          />
          {index < MOCK_CATCHES.length - 1 && (
            <View style={timelineStyles.line} />
          )}
        </View>

        {/* Card content */}
        <GlassCard
          style={timelineStyles.card}
          animate={false}
          glowColor={accentColor}
        >
          <View style={timelineStyles.cardHeader}>
            <Text style={[timelineStyles.dayLabel, { color: accentColor }]}>
              Day {c.day}
            </Text>
            <StatusPill
              label={c.severity === "error" ? "Critical catch" : "Flagged"}
              variant={c.severity === "error" ? "error" : "warning"}
              dot={false}
            />
          </View>

          <Text style={timelineStyles.catchTitle}>{c.title}</Text>
          <Text style={timelineStyles.catchSummary}>{c.summary}</Text>

          <View style={timelineStyles.resolution}>
            <View
              style={[
                timelineStyles.resolutionDot,
                { backgroundColor: Colors.semantic.success },
              ]}
            />
            <Text style={timelineStyles.resolutionText}>{c.resolution}</Text>
          </View>

          <View style={timelineStyles.tagRow}>
            {c.tags.map((tag) => (
              <StatusPill key={tag} label={tag} variant="muted" dot={false} />
            ))}
          </View>

          <View style={timelineStyles.outcomeRow}>
            <Text style={timelineStyles.outcomeIcon}>✓</Text>
            <Text style={timelineStyles.outcomeText}>{c.outcome}</Text>
          </View>
        </GlassCard>
      </View>
    </Animated.View>
  );
}

const timelineStyles = StyleSheet.create({
  row: { flexDirection: "row", gap: Spacing.md },
  spine: { width: 24, alignItems: "center", paddingTop: Spacing.xl },
  dot: { width: 12, height: 12, borderRadius: 6, zIndex: 1 },
  line: {
    flex: 1,
    width: 2,
    backgroundColor: Colors.bg.border,
    marginTop: Spacing.xs,
  },
  card: {
    flex: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  dayLabel: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.bold,
    letterSpacing: Typography.tracking.wide,
  },
  catchTitle: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.primary,
    letterSpacing: -0.3,
  },
  catchSummary: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    lineHeight: 20,
  },
  resolution: {
    flexDirection: "row",
    gap: Spacing.sm,
    alignItems: "flex-start",
    backgroundColor: Colors.semantic.successFaint,
    borderRadius: Radius.sm,
    padding: Spacing.md,
  },
  resolutionDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 5,
    flexShrink: 0,
  },
  resolutionText: {
    flex: 1,
    fontSize: Typography.size.caption,
    color: Colors.semantic.success,
    lineHeight: 18,
  },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
  outcomeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  outcomeIcon: {
    fontSize: Typography.size.caption,
    color: Colors.semantic.success,
    fontWeight: Typography.weight.bold,
  },
  outcomeText: {
    fontSize: Typography.size.caption,
    color: Colors.text.muted,
    fontStyle: "italic",
  },
});

// ─── Annual Summary ───────────────────────────────────────────────────────────

function AnnualSummary(): React.ReactElement {
  return (
    <GlassCard
      style={summaryStyles.card}
      animate
      delay={100}
      glowColor={Colors.semantic.success}
    >
      <Text style={summaryStyles.title}>Year 1 Summary</Text>
      <View style={summaryStyles.metricsRow}>
        <View style={summaryStyles.metric}>
          <HeroNumber
            value={MOCK_SUMMARY.catches}
            fontSize={48}
            color={Colors.semantic.success}
            duration={800}
            delay={400}
          />
          <Text style={summaryStyles.metricLabel}>Clinical{"\n"}Catches</Text>
        </View>
        <View style={summaryStyles.divider} />
        <View style={summaryStyles.metric}>
          <HeroNumber
            value={MOCK_SUMMARY.erVisitsAvoided}
            fontSize={48}
            color={Colors.accent.cyan}
            duration={800}
            delay={500}
          />
          <Text style={summaryStyles.metricLabel}>
            Est. ER Visits{"\n"}Avoided
          </Text>
        </View>
        <View style={summaryStyles.divider} />
        <View style={summaryStyles.metric}>
          <HeroNumber
            value={MOCK_SUMMARY.adherenceImprovement}
            suffix="%"
            fontSize={48}
            color={Colors.semantic.warning}
            duration={800}
            delay={600}
          />
          <Text style={summaryStyles.metricLabel}>
            Adherence{"\n"}Improvement
          </Text>
        </View>
      </View>
      <View style={summaryStyles.footer}>
        <StatusPill
          label="365 PDTC observations collected"
          variant="muted"
          dot
        />
      </View>
    </GlassCard>
  );
}

const summaryStyles = StyleSheet.create({
  card: { padding: Spacing.xl, gap: Spacing.xl },
  title: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.widest,
    textTransform: "uppercase",
  },
  metricsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  metric: { flex: 1, alignItems: "center", gap: Spacing.xs },
  metricLabel: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    textAlign: "center",
    lineHeight: 14,
  },
  divider: {
    width: 1,
    height: 60,
    backgroundColor: Colors.bg.border,
  },
  footer: { alignItems: "center" },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────

export function Year1_LongitudinalCatches(): React.ReactElement {
  const headerOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(headerOpacity, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();
  }, [headerOpacity]);

  return (
    <Gradient colors={Colors.gradient.bgDeep} style={styles.fill}>
      <View style={styles.orbTop} />
      <View style={styles.orbBottom} />

      <SafeAreaView style={styles.fill}>
        <ScrollView
          style={styles.fill}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <Animated.View style={[styles.header, { opacity: headerOpacity }]}>
            <StatusPill
              label="Year 1 — Longitudinal Catches"
              variant="success"
            />
            <Text style={styles.screenTitle}>
              Maya caught things{"\n"}you never would have.
            </Text>
          </Animated.View>

          {/* Annual summary hero */}
          <AnnualSummary />

          {/* Timeline */}
          <Text style={styles.sectionHeader}>Clinical Event Timeline</Text>
          {MOCK_CATCHES.map((c, i) => (
            <CatchCard key={c.day} catch_={c} index={i} />
          ))}

          {/* Forward tease */}
          <GlassCard
            style={styles.teaseCard}
            animate
            delay={800}
            glowColor={Colors.accent.violet}
          >
            <Text style={styles.teaseLabel}>Coming up — Year 10</Text>
            <Text style={styles.teaseTitle}>
              What does a decade of Maya look like?
            </Text>
            <Text style={styles.teaseBody}>
              By Year 10, the picture becomes extraordinary. Lifespan
              trajectory, cardiac risk reversal, and 47 individual decisions
              that compounded into something remarkable.
            </Text>
            <StatusPill label="Tap Year 10 to see" variant="violet" />
          </GlassCard>
        </ScrollView>
      </SafeAreaView>
    </Gradient>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  orbTop: {
    position: "absolute",
    top: -60,
    left: -60,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: Colors.semantic.success,
    opacity: 0.05,
  },
  orbBottom: {
    position: "absolute",
    bottom: -80,
    right: -80,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: Colors.accent.violet,
    opacity: 0.06,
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
    fontSize: 34,
    fontWeight: "800",
    color: Colors.text.primary,
    letterSpacing: -1.5,
    lineHeight: 42,
  },
  sectionHeader: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.widest,
    textTransform: "uppercase",
    marginTop: Spacing.sm,
  },
  teaseCard: { padding: Spacing.xl, gap: Spacing.md },
  teaseLabel: {
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.semibold,
    color: Colors.accent.violet,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  teaseTitle: {
    fontSize: Typography.size.subheading,
    fontWeight: Typography.weight.bold,
    color: Colors.text.primary,
    letterSpacing: -0.5,
  },
  teaseBody: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    lineHeight: 20,
  },
});
