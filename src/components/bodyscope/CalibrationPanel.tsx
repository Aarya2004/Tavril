/**
 * CalibrationPanel — per-parameter shrinkage diagnostics.
 *
 * Displays 4 small Oura-style rings, one per PDTC calibration parameter.
 * Ring fill = shrinkage % (how well the parameter is identified from data).
 *
 *   Green  (≥70%): well-identified — posterior has converged
 *   Amber  (40–69%): needs more data — still wide uncertainty
 *   Red    (<40%): poorly identified — prior dominates
 *
 * Rings fill with a spring-bounce animation on mount (Oura-style count-up).
 * Tap on any ring opens an inline detail card with drug name, data point
 * progress, and a plain-language explanation.
 *
 * Self-correction diary tab shows the model's posterior update log.
 *
 * Wellness framing: "Estimated parameter identification. More data improves
 * simulation accuracy."
 *
 * No Reanimated — pure RN Animated + RAF loop (matches RiskRing pattern).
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
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from "react-native-svg";
import { Colors, Radius, Spacing, Typography } from "../../theme";
import { easeOutCubic } from "../../theme/motion";
import { CalibrationParameter, SelfCorrectionEntry } from "./mockData";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CalibrationPanelProps {
  params: CalibrationParameter[];
  selfCorrectionLog: SelfCorrectionEntry[];
  style?: ViewStyle;
}

type PanelTab = "calibration" | "diary";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const RING_SIZE = 72;
const RING_STROKE = 8;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CX = RING_SIZE / 2;
const RING_CY = RING_SIZE / 2;
const FILL_DURATION = 900; // ms

const STATUS_COLORS: Record<
  CalibrationParameter["status"],
  readonly [string, string]
> = {
  good: ["#8FAE8D", "#2F4A3A"],
  caution: ["#C25A3E", "#B8893C"],
  poor: ["#C25A3E", "#6B4464"],
};

const STATUS_LABELS: Record<CalibrationParameter["status"], string> = {
  good: "Well identified",
  caution: "Needs data",
  poor: "Poorly identified",
};

// ---------------------------------------------------------------------------
// Arc math (matches RiskRing pattern)
// ---------------------------------------------------------------------------

function describeArc(progress: number): string {
  const p = Math.min(progress, 0.9999);
  const startAngle = -Math.PI / 2;
  const endAngle = startAngle + 2 * Math.PI * p;
  const x1 = RING_CX + RING_RADIUS * Math.cos(startAngle);
  const y1 = RING_CY + RING_RADIUS * Math.sin(startAngle);
  const x2 = RING_CX + RING_RADIUS * Math.cos(endAngle);
  const y2 = RING_CY + RING_RADIUS * Math.sin(endAngle);
  const largeArc = p > 0.5 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${RING_RADIUS} ${RING_RADIUS} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

// ---------------------------------------------------------------------------
// AnimatedRingArc — RAF-driven arc fill (same pattern as RiskRing)
// ---------------------------------------------------------------------------

interface AnimatedRingArcProps {
  targetProgress: number; // 0–1
  gradientId: string;
  animationDelay: number;
}

function AnimatedRingArc({
  targetProgress,
  gradientId,
  animationDelay,
}: AnimatedRingArcProps): React.ReactElement {
  const [arcPath, setArcPath] = useState(describeArc(0));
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
    setArcPath(describeArc(0));
    const delay = setTimeout(() => {
      const startTime = Date.now();
      const tick = () => {
        if (!mountedRef.current) return;
        const elapsed = Date.now() - startTime;
        const t = Math.min(elapsed / FILL_DURATION, 1);
        const eased = easeOutCubic(t);
        setArcPath(describeArc(eased * targetProgress));
        if (t < 1) {
          rafRef.current = setTimeout(tick, 16);
        }
      };
      tick();
    }, animationDelay);

    return () => {
      clearTimeout(delay);
      if (rafRef.current !== null) clearTimeout(rafRef.current);
    };
  }, [targetProgress, animationDelay]);

  return (
    <Path
      d={arcPath}
      stroke={`url(#${gradientId})`}
      strokeWidth={RING_STROKE}
      strokeLinecap="round"
      fill="none"
    />
  );
}

// ---------------------------------------------------------------------------
// CalibrationRing — single parameter ring + label
// ---------------------------------------------------------------------------

interface CalibrationRingProps {
  param: CalibrationParameter;
  index: number;
  isSelected: boolean;
  onPress: () => void;
}

function CalibrationRing({
  param,
  index,
  isSelected,
  onPress,
}: CalibrationRingProps): React.ReactElement {
  const scaleAnim = useRef(new Animated.Value(0.85)).current;
  const gradientId = `calGrad-${param.name.replace(/\s/g, "-")}-${index}`;
  const gradient = STATUS_COLORS[param.status];

  useEffect(() => {
    const delay = setTimeout(
      () => {
        Animated.spring(scaleAnim, {
          toValue: 1,
          damping: 12,
          stiffness: 160,
          useNativeDriver: true,
        }).start();
      },
      index * 100 + 200,
    );
    return () => clearTimeout(delay);
  }, [scaleAnim, index]);

  const targetProgress = param.shrinkage / 100;

  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${param.name}: ${param.shrinkage}% identified. ${STATUS_LABELS[param.status]}`}
      activeOpacity={0.8}
    >
      <Animated.View
        style={[
          styles.ringContainer,
          isSelected && styles.ringContainerSelected,
          { transform: [{ scale: scaleAnim }] },
        ]}
      >
        <Svg width={RING_SIZE} height={RING_SIZE}>
          <Defs>
            <LinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor={gradient[0]} stopOpacity="1" />
              <Stop offset="100%" stopColor={gradient[1]} stopOpacity="1" />
            </LinearGradient>
          </Defs>

          {/* Track ring */}
          <Circle
            cx={RING_CX}
            cy={RING_CY}
            r={RING_RADIUS}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth={RING_STROKE}
            fill="none"
          />

          {/* Animated fill arc */}
          <AnimatedRingArc
            targetProgress={targetProgress}
            gradientId={gradientId}
            animationDelay={index * 100 + 300}
          />
        </Svg>

        {/* Center value */}
        <View style={styles.ringCenter}>
          <Text style={[styles.ringValue, { color: gradient[0] }]}>
            {param.shrinkage}%
          </Text>
        </View>

        {/* Param name below ring */}
        <Text style={styles.ringParamName} numberOfLines={1}>
          {param.name}
        </Text>
        <Text style={styles.ringDrugName} numberOfLines={1}>
          {param.drug}
        </Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

// ---------------------------------------------------------------------------
// Detail card (shown below rings when one is selected)
// ---------------------------------------------------------------------------

interface DetailCardProps {
  param: CalibrationParameter;
}

function DetailCard({ param }: DetailCardProps): React.ReactElement {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(8)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        damping: 18,
        stiffness: 260,
        useNativeDriver: true,
      }),
    ]).start();
  }, [param.name, fadeAnim, translateY]);

  const gradient = STATUS_COLORS[param.status];
  const statusLabel = STATUS_LABELS[param.status];
  const weeksNeeded = Math.max(
    0,
    Math.ceil((param.dataPointsNeeded - param.dataPointsHave) * 3.5),
  );

  const explanation =
    param.status === "good"
      ? `${param.name} is well-characterized from ${param.dataPointsHave} data cycles. Predictions for ${param.drug} are reliable.`
      : param.status === "caution"
        ? `${param.name} has ${param.dataPointsHave} of ${param.dataPointsNeeded} data points. ~${weeksNeeded} more weeks of data will sharpen this parameter.`
        : `${param.name} is not yet identified — the simulation uses population-average priors for ${param.drug}. Individual predictions may vary significantly.`;

  return (
    <Animated.View
      style={[
        styles.detailCard,
        {
          borderColor: `${gradient[0]}44`,
          opacity: fadeAnim,
          transform: [{ translateY }],
        },
      ]}
    >
      <View style={styles.detailHeader}>
        <View style={[styles.statusDot, { backgroundColor: gradient[0] }]} />
        <Text style={[styles.detailStatus, { color: gradient[0] }]}>
          {statusLabel}
        </Text>
        <Text style={styles.detailShrinkage}>
          {param.shrinkage}% identified
        </Text>
      </View>

      {/* Data point progress bar */}
      <View style={styles.progressRow}>
        <Text style={styles.progressLabel}>
          Data cycles: {param.dataPointsHave} / {param.dataPointsNeeded}
        </Text>
        <View style={styles.progressBar}>
          {Array.from({ length: param.dataPointsNeeded }).map((_, i) => (
            <View
              key={i}
              style={[
                styles.progressSegment,
                {
                  backgroundColor:
                    i < param.dataPointsHave
                      ? gradient[0]
                      : "rgba(255,255,255,0.1)",
                },
              ]}
            />
          ))}
        </View>
      </View>

      <Text style={styles.detailExplanation}>{explanation}</Text>

      <Text style={styles.wellnessNote}>
        Estimated parameter identification. Discuss simulation accuracy with
        your provider.
      </Text>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Self-correction diary entry
// ---------------------------------------------------------------------------

interface DiaryEntryProps {
  entry: SelfCorrectionEntry;
  index: number;
}

function DiaryEntry({ entry, index }: DiaryEntryProps): React.ReactElement {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const translateX = useRef(new Animated.Value(-12)).current;

  useEffect(() => {
    const delay = setTimeout(() => {
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.spring(translateX, {
          toValue: 0,
          damping: 18,
          stiffness: 260,
          useNativeDriver: true,
        }),
      ]).start();
    }, index * 80);
    return () => clearTimeout(delay);
  }, [fadeAnim, translateX, index]);

  // Format timestamp
  const date = new Date(entry.timestamp);
  const timeLabel = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  const dateLabel = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

  return (
    <Animated.View
      style={[
        styles.diaryEntry,
        { opacity: fadeAnim, transform: [{ translateX }] },
      ]}
    >
      <View style={styles.diaryTimeCol}>
        <Text style={styles.diaryTime}>{timeLabel}</Text>
        <Text style={styles.diaryDate}>{dateLabel}</Text>
      </View>
      <View style={styles.diaryContent}>
        <View style={styles.diaryDrugRow}>
          <Text style={styles.diaryDrug}>{entry.drugName}</Text>
          <View style={styles.diaryMetrics}>
            <View style={styles.diaryMetricBadge}>
              <Text style={styles.diaryMetricLabel}>Error</Text>
              <Text
                style={[
                  styles.diaryMetricValue,
                  { color: Colors.semantic.warning },
                ]}
              >
                {entry.errorPercent}%
              </Text>
            </View>
            <View style={styles.diaryMetricBadge}>
              <Text style={styles.diaryMetricLabel}>Update</Text>
              <Text
                style={[
                  styles.diaryMetricValue,
                  { color: Colors.semantic.success },
                ]}
              >
                -{entry.posteriorUpdatePercent}%
              </Text>
            </View>
          </View>
        </View>
        <Text style={styles.diaryReason}>{entry.reason}</Text>
      </View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// CalibrationPanel
// ---------------------------------------------------------------------------

export function CalibrationPanel({
  params,
  selfCorrectionLog,
  style,
}: CalibrationPanelProps): React.ReactElement {
  const [activeTab, setActiveTab] = useState<PanelTab>("calibration");
  const [selectedParam, setSelectedParam] =
    useState<CalibrationParameter | null>(null);

  const handleRingPress = useCallback((param: CalibrationParameter) => {
    setSelectedParam((prev) => (prev?.name === param.name ? null : param));
  }, []);

  const tabIndicatorLeft = useRef(new Animated.Value(0)).current;

  const handleTabChange = useCallback(
    (tab: PanelTab) => {
      setActiveTab(tab);
      Animated.spring(tabIndicatorLeft, {
        toValue: tab === "calibration" ? 0 : 1,
        damping: 22,
        stiffness: 260,
        useNativeDriver: false,
      }).start();
    },
    [tabIndicatorLeft],
  );

  return (
    <View style={[styles.container, style]}>
      {/* Panel header */}
      <View style={styles.panelHeader}>
        <Text style={styles.panelTitle}>Calibration</Text>
        <Text style={styles.panelSubtitle}>
          How well the model knows Maya&apos;s physiology
        </Text>
      </View>

      {/* Tab bar */}
      <View style={styles.tabBar}>
        {(["calibration", "diary"] as PanelTab[]).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tab, activeTab === tab && styles.tabActive]}
            onPress={() => handleTabChange(tab)}
            accessibilityRole="tab"
            accessibilityLabel={
              tab === "calibration"
                ? "Parameter calibration"
                : "Self-correction diary"
            }
            accessibilityState={{ selected: activeTab === tab }}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === tab && styles.tabTextActive,
              ]}
            >
              {tab === "calibration" ? "Parameters" : "Self-Correction"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {activeTab === "calibration" && (
        <View>
          {/* Rings row */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.ringsRow}
          >
            {params.map((param, idx) => (
              <CalibrationRing
                key={param.name}
                param={param}
                index={idx}
                isSelected={selectedParam?.name === param.name}
                onPress={() => handleRingPress(param)}
              />
            ))}
          </ScrollView>

          {/* Detail card */}
          {selectedParam !== null && <DetailCard param={selectedParam} />}

          {/* Summary note */}
          {selectedParam === null && (
            <Text style={styles.tapHint}>
              Tap a ring to see calibration details
            </Text>
          )}
        </View>
      )}

      {activeTab === "diary" && (
        <ScrollView
          style={styles.diaryScroll}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.diaryHeading}>
            Model self-corrections — posterior updates from observed data
          </Text>
          {selfCorrectionLog.map((entry, idx) => (
            <DiaryEntry key={entry.id} entry={entry} index={idx} />
          ))}
          <Text style={styles.wellnessNote}>
            Estimated corrections illustrate how the simulation learns. Not a
            clinical diagnosis.
          </Text>
        </ScrollView>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.bg.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.bg.border,
  },
  panelHeader: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xs,
  },
  panelTitle: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.primary,
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  panelSubtitle: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    marginTop: 2,
  },
  tabBar: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: Colors.bg.border,
    marginHorizontal: Spacing.lg,
  },
  tab: {
    flex: 1,
    paddingVertical: Spacing.sm,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabActive: {
    borderBottomColor: Colors.accent.cyan,
  },
  tabText: {
    fontSize: Typography.size.caption,
    color: Colors.text.muted,
    fontWeight: Typography.weight.medium,
  },
  tabTextActive: {
    color: Colors.accent.cyan,
    fontWeight: Typography.weight.semibold,
  },
  ringsRow: {
    flexDirection: "row",
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.lg,
  },
  ringContainer: {
    alignItems: "center",
    padding: Spacing.xs,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: "transparent",
  },
  ringContainerSelected: {
    borderColor: Colors.accent.cyanFaint,
    backgroundColor: Colors.bg.elevated,
  },
  ringCenter: {
    position: "absolute",
    top: 0,
    left: 0,
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  ringValue: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.bold,
    fontVariant: ["tabular-nums"],
  },
  ringParamName: {
    fontSize: 9,
    color: Colors.text.secondary,
    marginTop: 4,
    textAlign: "center",
    maxWidth: RING_SIZE + 8,
  },
  ringDrugName: {
    fontSize: 8,
    color: Colors.text.muted,
    marginTop: 1,
    textAlign: "center",
    maxWidth: RING_SIZE + 8,
  },
  detailCard: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
    padding: Spacing.md,
    backgroundColor: Colors.bg.elevated,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.bg.border,
  },
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  detailStatus: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    flex: 1,
  },
  detailShrinkage: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
  },
  progressRow: {
    marginBottom: Spacing.sm,
  },
  progressLabel: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    marginBottom: Spacing.xs,
  },
  progressBar: {
    flexDirection: "row",
    gap: 4,
  },
  progressSegment: {
    flex: 1,
    height: 6,
    borderRadius: 3,
  },
  detailExplanation: {
    fontSize: Typography.size.micro,
    color: Colors.text.secondary,
    lineHeight: 16,
    marginBottom: Spacing.xs,
  },
  tapHint: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    textAlign: "center",
    paddingVertical: Spacing.sm,
    fontStyle: "italic",
  },
  wellnessNote: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    fontStyle: "italic",
    textAlign: "center",
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  diaryScroll: {
    maxHeight: 240,
  },
  diaryHeading: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
    fontStyle: "italic",
  },
  diaryEntry: {
    flexDirection: "row",
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.bg.border,
    gap: Spacing.md,
  },
  diaryTimeCol: {
    width: 52,
    alignItems: "flex-end",
  },
  diaryTime: {
    fontSize: Typography.size.micro,
    color: Colors.text.secondary,
    fontVariant: ["tabular-nums"],
  },
  diaryDate: {
    fontSize: 9,
    color: Colors.text.muted,
    marginTop: 1,
  },
  diaryContent: {
    flex: 1,
  },
  diaryDrugRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 3,
  },
  diaryDrug: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.primary,
  },
  diaryMetrics: {
    flexDirection: "row",
    gap: Spacing.xs,
  },
  diaryMetricBadge: {
    flexDirection: "row",
    gap: 2,
    alignItems: "baseline",
  },
  diaryMetricLabel: {
    fontSize: 8,
    color: Colors.text.muted,
  },
  diaryMetricValue: {
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.semibold,
    fontVariant: ["tabular-nums"],
  },
  diaryReason: {
    fontSize: Typography.size.micro,
    color: Colors.text.secondary,
    lineHeight: 15,
  },
});
