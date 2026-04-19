/**
 * VisitSummary — Post-visit review panel.
 *
 * Displays:
 *   1. Summary card: what the doctor said
 *   2. Conflict flag (red banner) with risk score + mechanism
 *   3. PKComparison — side-by-side curve hero
 *   4. Suggested script (wellness-framed)
 *   5. Additional findings
 *   6. Save to health record button
 *   7. Disclaimer footer
 *
 * Cards stagger-in at 120ms intervals.
 * Wellness framing throughout — never "diagnosis", never "reject your doctor".
 */

import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Animated,
  TouchableOpacity,
} from "react-native";
import { GlassCard } from "../ui/GlassCard";
import { PKComparison } from "./PKComparison";
import { Colors, Spacing, Radius, Shadow } from "../../theme";
import type { TranscriptSummary } from "../../lib/scribe/transcriptProcessor";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface VisitSummaryProps {
  summary: TranscriptSummary;
  visitDurationSeconds: number;
  onSave: () => void;
}

// ---------------------------------------------------------------------------
// Animation helper
// ---------------------------------------------------------------------------

function useStaggerIn(delay: number): Animated.Value {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 400,
      delay,
      useNativeDriver: true,
    }).start();
  }, [anim, delay]);
  return anim;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

interface StaggerCardProps {
  delay: number;
  children: React.ReactNode;
  style?: object;
}

function StaggerCard({
  delay,
  children,
  style,
}: StaggerCardProps): React.ReactElement {
  const opacity = useStaggerIn(delay);
  const translateY = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    Animated.timing(translateY, {
      toValue: 0,
      duration: 400,
      delay,
      useNativeDriver: true,
    }).start();
  }, [delay, translateY]);

  return (
    <Animated.View style={[{ opacity, transform: [{ translateY }] }, style]}>
      {children}
    </Animated.View>
  );
}

function SummaryCard({
  summary,
}: {
  summary: TranscriptSummary;
}): React.ReactElement {
  const drug = summary.drugs[0];
  const followUpStr = summary.followUp
    ? ` ${summary.followUp.charAt(0).toUpperCase() + summary.followUp.slice(1)} follow-up.`
    : "";

  return (
    <GlassCard
      glowColor={Colors.accent.cyan}
      animate={false}
      style={styles.card}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.cardIcon}>📋</Text>
        <Text style={styles.cardTitle}>Visit Summary</Text>
        <Text style={styles.cardCaption}>Educational review</Text>
      </View>
      <Text style={styles.summaryText}>{summary.doctorStatement}</Text>
      {drug && (
        <View style={styles.drugPill}>
          <Text style={styles.drugPillText}>
            {drug.name.charAt(0).toUpperCase() + drug.name.slice(1)} {drug.dose}{" "}
            · {drug.frequencyLabel}
          </Text>
        </View>
      )}
      {summary.followUp && (
        <Text style={styles.followUpText}>
          Follow-up in:{" "}
          <Text style={styles.followUpValue}>{summary.followUp}</Text>
        </Text>
      )}
      {summary.conditions.length > 0 && (
        <View style={styles.conditionRow}>
          {summary.conditions.map((c) => (
            <View key={c} style={styles.conditionTag}>
              <Text style={styles.conditionTagText}>{c}</Text>
            </View>
          ))}
        </View>
      )}
    </GlassCard>
  );
}

/** Capitalize first letter of a drug name for display. */
function capName(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function ConflictBanner({
  summary,
}: {
  summary: TranscriptSummary;
}): React.ReactElement | null {
  // Prefer REAL cascade alerts from the PK engine when present — they carry
  // the live-simulated severity, mechanism, and peak timing. Fall back to
  // the static `conflicts` table when the engine produced no alerts (e.g.
  // drugs outside the current rule set like tramadol).
  const liveAlert = summary.cascadeAlerts?.[0];
  if (liveAlert) {
    const riskLabel =
      liveAlert.severity === "MAJOR"
        ? "High-priority interaction"
        : liveAlert.severity === "MODERATE"
          ? "Moderate interaction"
          : "Minor interaction";
    const drugPair =
      liveAlert.drugs.length >= 2
        ? `${capName(liveAlert.drugs[0] ?? "")} + ${capName(liveAlert.drugs[1] ?? "")}`
        : capName(liveAlert.drugs[0] ?? "combination");
    return (
      <View style={styles.conflictBanner}>
        <View style={styles.conflictHeaderRow}>
          <Text style={styles.conflictIcon}>⚠️</Text>
          <Text style={styles.conflictTitle}>Interaction Detected</Text>
          <View style={styles.riskBadge}>
            <Text style={styles.riskBadgeText}>{liveAlert.severity}</Text>
          </View>
        </View>
        <Text style={styles.conflictDrugRow}>
          {drugPair} <Text style={styles.conflictRiskLabel}>— {riskLabel}</Text>
        </Text>
        <Text style={styles.conflictMechanism}>{liveAlert.detail}</Text>
      </View>
    );
  }

  if (summary.conflicts.length === 0) return null;
  const conflict = summary.conflicts[0];

  return (
    <View style={styles.conflictBanner}>
      <View style={styles.conflictHeaderRow}>
        <Text style={styles.conflictIcon}>⚠️</Text>
        <Text style={styles.conflictTitle}>Interaction Detected</Text>
        <View style={styles.riskBadge}>
          <Text style={styles.riskBadgeText}>
            Risk {conflict.riskScore.toFixed(2)}
          </Text>
        </View>
      </View>
      <Text style={styles.conflictDrugRow}>
        {capName(conflict.drug1)}
        {" + "}
        {capName(conflict.drug2)}{" "}
        <Text style={styles.conflictRiskLabel}>— {conflict.riskLabel}</Text>
      </Text>
      <Text style={styles.conflictMechanism}>{conflict.mechanism}</Text>
    </View>
  );
}

function SuggestedScript({
  summary,
}: {
  summary: TranscriptSummary;
}): React.ReactElement | null {
  if (!summary.alternative) return null;
  const alt = summary.alternative;
  const conflictDrug = summary.conflicts[0]?.drug2 ?? "your current medication";

  return (
    <GlassCard
      glowColor={Colors.accent.violet}
      animate={false}
      style={styles.card}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.cardIcon}>💬</Text>
        <Text style={styles.cardTitle}>Consider asking your doctor</Text>
      </View>
      <View style={styles.scriptBox}>
        <Text style={styles.scriptText}>
          {`"I'm on ${conflictDrug}. Could we try ${alt.name} ${alt.dose} instead? `}
          {`It has no serotonergic interaction, so the combination looks safer."`}
        </Text>
      </View>
      <Text style={styles.altRationale}>{alt.rationale}</Text>
    </GlassCard>
  );
}

function AdditionalFindings({
  findings,
}: {
  findings: string[];
}): React.ReactElement | null {
  if (findings.length === 0) return null;

  return (
    <GlassCard
      glowColor={Colors.accent.indigo}
      animate={false}
      style={styles.card}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.cardIcon}>🔬</Text>
        <Text style={styles.cardTitle}>Additional Findings</Text>
      </View>
      {findings.map((finding, idx) => (
        <View key={idx} style={styles.findingRow}>
          <View style={styles.findingDot} />
          <Text style={styles.findingText}>{finding}</Text>
        </View>
      ))}
    </GlassCard>
  );
}

function SaveButton({ onSave }: { onSave: () => void }): React.ReactElement {
  return (
    <TouchableOpacity
      style={styles.saveButton}
      onPress={onSave}
      accessibilityRole="button"
      accessibilityLabel="Save to health record"
    >
      <Text style={styles.saveButtonText}>Save to Health Record</Text>
    </TouchableOpacity>
  );
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

export function VisitSummary({
  summary,
  visitDurationSeconds,
  onSave,
}: VisitSummaryProps): React.ReactElement {
  const minutes = Math.floor(visitDurationSeconds / 60);
  const seconds = visitDurationSeconds % 60;
  const durationStr = `${minutes}:${String(seconds).padStart(2, "0")}`;
  const hasConflict = summary.conflicts.length > 0;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <StaggerCard delay={0}>
        <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>Visit Complete</Text>
          <Text style={styles.headerDuration}>{durationStr}</Text>
        </View>
        <Text style={styles.headerSubtitle}>
          Summary for educational review · Audio processed on-device
        </Text>
      </StaggerCard>

      {/* Summary card */}
      <StaggerCard delay={120}>
        <SummaryCard summary={summary} />
      </StaggerCard>

      {/* Conflict banner */}
      {hasConflict && (
        <StaggerCard delay={240}>
          <ConflictBanner summary={summary} />
        </StaggerCard>
      )}

      {/* PK Comparison — hero visual */}
      {hasConflict && summary.alternative && (
        <StaggerCard delay={360}>
          <GlassCard
            glowColor={Colors.semantic.error}
            animate={false}
            style={styles.card}
          >
            <PKComparison delay={480} />
          </GlassCard>
        </StaggerCard>
      )}

      {/* Suggested script */}
      {summary.alternative && (
        <StaggerCard delay={480}>
          <SuggestedScript summary={summary} />
        </StaggerCard>
      )}

      {/* Additional findings */}
      {summary.additionalFindings.length > 0 && (
        <StaggerCard delay={600}>
          <AdditionalFindings findings={summary.additionalFindings} />
        </StaggerCard>
      )}

      {/* Save button */}
      <StaggerCard delay={720}>
        <SaveButton onSave={onSave} />
      </StaggerCard>

      {/* Footer disclaimer */}
      <StaggerCard delay={840}>
        <Text style={styles.disclaimer}>
          Not medical advice. Always discuss changes with your provider before
          acting. This summary does not capture your doctor's full clinical
          reasoning.
        </Text>
      </StaggerCard>
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: Colors.bg.app,
  },
  scrollContent: {
    padding: Spacing.lg,
    paddingBottom: Spacing.section,
    gap: Spacing.md,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.xxs,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: Colors.text.primary,
  },
  headerDuration: {
    fontSize: 14,
    color: Colors.text.muted,
    fontVariant: ["tabular-nums"],
  },
  headerSubtitle: {
    fontSize: 12,
    color: Colors.text.muted,
    marginBottom: Spacing.sm,
  },
  card: {
    marginVertical: 0,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  cardIcon: {
    fontSize: 16,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: Colors.text.primary,
    flex: 1,
  },
  cardCaption: {
    fontSize: 10,
    color: Colors.text.muted,
    fontStyle: "italic",
  },
  summaryText: {
    fontSize: 15,
    color: Colors.text.secondary,
    lineHeight: 22,
    marginBottom: Spacing.md,
  },
  drugPill: {
    backgroundColor: Colors.accent.cyanFaint,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xxs,
    alignSelf: "flex-start",
    marginBottom: Spacing.sm,
  },
  drugPillText: {
    fontSize: 12,
    fontWeight: "600",
    color: Colors.accent.cyan,
  },
  followUpText: {
    fontSize: 12,
    color: Colors.text.muted,
    marginBottom: Spacing.sm,
  },
  followUpValue: {
    color: Colors.text.secondary,
    fontWeight: "600",
  },
  conditionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.xs,
  },
  conditionTag: {
    backgroundColor: Colors.bg.elevated,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
  },
  conditionTagText: {
    fontSize: 11,
    color: Colors.text.muted,
  },
  conflictBanner: {
    backgroundColor: `${Colors.semantic.error}1A`,
    borderWidth: 1,
    borderColor: `${Colors.semantic.error}55`,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
  },
  conflictHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  conflictIcon: {
    fontSize: 18,
  },
  conflictTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.semantic.error,
    flex: 1,
  },
  riskBadge: {
    backgroundColor: Colors.semantic.error,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
  },
  riskBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: Colors.text.primary,
  },
  conflictDrugRow: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.text.primary,
    marginBottom: Spacing.sm,
  },
  conflictRiskLabel: {
    color: Colors.semantic.error,
    fontWeight: "700",
  },
  conflictMechanism: {
    fontSize: 12,
    color: Colors.text.secondary,
    lineHeight: 18,
  },
  scriptBox: {
    backgroundColor: Colors.accent.violetFaint,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderLeftWidth: 3,
    borderLeftColor: Colors.accent.violet,
  },
  scriptText: {
    fontSize: 14,
    color: Colors.text.secondary,
    lineHeight: 21,
    fontStyle: "italic",
  },
  altRationale: {
    fontSize: 12,
    color: Colors.text.muted,
    lineHeight: 18,
  },
  findingRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  findingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.accent.cyan,
    marginTop: 5,
  },
  findingText: {
    flex: 1,
    fontSize: 13,
    color: Colors.text.secondary,
    lineHeight: 19,
  },
  saveButton: {
    backgroundColor: Colors.accent.cyan,
    borderRadius: Radius.full,
    paddingVertical: Spacing.lg,
    alignItems: "center",
    ...Shadow.glowCyan,
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.bg.base,
  },
  disclaimer: {
    fontSize: 11,
    color: Colors.text.muted,
    textAlign: "center",
    lineHeight: 17,
    fontStyle: "italic",
    paddingHorizontal: Spacing.md,
  },
});
