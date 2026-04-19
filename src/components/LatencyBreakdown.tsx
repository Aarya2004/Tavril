import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  ALL_STAGES,
  HistoryEntry,
  Stage,
  StageTimings,
} from "../lib/telemetry/stageTimings";
import {
  colors,
  motion as motionTokens,
  palette,
  radius,
  space,
  stageColors,
  type,
} from "../theme/tokens";
import { RoutingDecision } from "../types";

interface SegmentMeta {
  stage: Stage;
  label: string;
  shortLabel: string;
  color: string;
  detail: string;
}

const SEGMENTS: SegmentMeta[] = [
  {
    stage: "whisper",
    label: "STT",
    shortLabel: "Whisper",
    color: stageColors.whisper,
    detail: "Whisper on Cactus — on-device speech to text, in ochre.",
  },
  {
    stage: "functionGemma",
    label: "Route",
    shortLabel: "FunctionGemma",
    color: stageColors.functionGemma,
    detail:
      "FunctionGemma — intent routing & tool dispatch, rendered in plum.",
  },
  {
    stage: "gemma4",
    label: "Synth",
    shortLabel: "Gemma 4",
    color: stageColors.gemma4,
    detail:
      "Gemma 4 on Cactus — on-device response synthesis, the hero green.",
  },
  {
    stage: "pkEngine",
    label: "Physics",
    shortLabel: "PK Engine",
    color: stageColors.pkEngine,
    detail:
      "PK Engine — pharmacokinetic physics, ~8 ms, warm terracotta.",
  },
];

export interface LatencyBreakdownProps {
  timings: StageTimings;
  history: HistoryEntry[];
  isProcessing?: boolean;
  /**
   * Most recent routing decision — renders an inline pill on the header
   * indicating whether inference ran on-device (Gemma) or in the cloud
   * (Gemini). Null hides the pill.
   */
  routingDecision?: RoutingDecision | null;
}

// Routing pill — on-device (moss) vs cloud (plum). Dot + short label in the
// header row next to the title. Animates a soft breathe when processing.
const RoutingPill: React.FC<{
  decision: RoutingDecision;
  isProcessing: boolean;
}> = ({ decision, isProcessing }) => {
  const breathe = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isProcessing) {
      breathe.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(breathe, {
          toValue: 0,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breathe, isProcessing]);

  const onDevice = decision.target === "on-device";
  const tint = onDevice ? palette.mossTint : palette.plumTint;
  const edge = onDevice ? colors.accent : colors.accent2;
  const deepInk = onDevice ? colors.accentDeep : colors.accent2Deep;
  const label = onDevice ? "Gemma · on-device" : "Gemini · cloud";

  const dotOpacity = breathe.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 1],
  });
  const dotScale = breathe.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.25],
  });

  return (
    <View
      style={[
        routingPillStyles.pill,
        { backgroundColor: tint, borderColor: edge },
      ]}
      accessibilityLabel={`Inference route: ${label}`}
      accessibilityRole="text"
    >
      <Animated.View
        style={[
          routingPillStyles.dot,
          {
            backgroundColor: edge,
            opacity: dotOpacity,
            transform: [{ scale: dotScale }],
          },
        ]}
      />
      <Text style={[routingPillStyles.label, { color: deepInk }]}>
        {label}
      </Text>
    </View>
  );
};

const routingPillStyles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: "flex-start",
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  label: {
    fontSize: 9.5,
    fontWeight: "600",
    letterSpacing: 0.9,
    textTransform: "uppercase",
  },
});

function formatMs(ms: number): string {
  if (ms === 0) return "—";
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms)}ms`;
}

function totalMs(timings: StageTimings): number {
  return ALL_STAGES.reduce((s, stage) => s + timings[stage], 0);
}

// Parchment-styled segmented bar. Uses Animated width fills with an organic
// ease, color-per-stage, and a hairline track for the empty state.
const SegmentedApothecaryBar: React.FC<{
  timings: StageTimings;
  total: number;
  isProcessing: boolean;
}> = ({ timings, total, isProcessing }) => {
  const fill = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (total === 0) {
      fill.setValue(0);
      return;
    }
    Animated.timing(fill, {
      toValue: 1,
      duration: motionTokens.gentle * 2,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [total, fill]);

  if (total === 0) {
    return (
      <View style={[barStyles.track, barStyles.trackEmpty]}>
        <Text style={barStyles.emptyText}>
          {isProcessing ? "Measuring…" : "Awaiting a query"}
        </Text>
      </View>
    );
  }

  return (
    <View style={barStyles.track}>
      {SEGMENTS.map(({ stage, color }) => {
        const fraction = timings[stage] / total;
        if (fraction < 0.005) return null;
        return (
          <Animated.View
            key={stage}
            style={{
              flex: fraction,
              height: "100%",
              backgroundColor: color,
              opacity: fill,
            }}
          />
        );
      })}
    </View>
  );
};

const barStyles = StyleSheet.create({
  track: {
    flexDirection: "row",
    height: 10,
    borderRadius: radius.sm,
    borderCurve: "continuous",
    overflow: "hidden",
    backgroundColor: palette.vellum,
  },
  trackEmpty: {
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    ...type.label,
    fontSize: 8.5,
    color: colors.textMute,
  },
});

// Miniature history bar — same segmented approach, smaller.
const SparkBar: React.FC<{
  timings: StageTimings;
  maxTotal: number;
}> = ({ timings, maxTotal }) => {
  const total = totalMs(timings);
  if (total === 0 || maxTotal === 0)
    return <View style={sparkStyles.emptySpark} />;
  return (
    <View style={sparkStyles.spark}>
      {SEGMENTS.map(({ stage, color }) => {
        const pct = timings[stage] / maxTotal;
        if (pct < 0.005) return null;
        return (
          <View
            key={stage}
            style={{ flex: pct, height: "100%", backgroundColor: color }}
          />
        );
      })}
    </View>
  );
};

const sparkStyles = StyleSheet.create({
  spark: {
    height: 4,
    flexDirection: "row",
    borderRadius: 2,
    overflow: "hidden",
    backgroundColor: palette.vellum,
  },
  emptySpark: {
    height: 4,
    borderRadius: 2,
    backgroundColor: palette.vellum,
  },
});

export const LatencyBreakdown: React.FC<LatencyBreakdownProps> = ({
  timings,
  history,
  isProcessing = false,
  routingDecision = null,
}) => {
  const [, setContainerWidth] = useState(0);
  const [activeTooltip, setActiveTooltip] = useState<Stage | null>(null);

  const pulse = useRef(new Animated.Value(1)).current;
  const pulseRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    pulseRef.current?.stop();
    if (isProcessing) {
      pulseRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, {
            toValue: 0.35,
            duration: 640,
            useNativeDriver: true,
          }),
          Animated.timing(pulse, {
            toValue: 1,
            duration: 640,
            useNativeDriver: true,
          }),
        ]),
      );
      pulseRef.current.start();
    } else {
      pulse.setValue(1);
    }
    return () => pulseRef.current?.stop();
  }, [isProcessing, pulse]);

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    setContainerWidth(e.nativeEvent.layout.width);
  }, []);

  const handleSegmentPress = useCallback((stage: Stage) => {
    setActiveTooltip((prev) => (prev === stage ? null : stage));
  }, []);

  const total = totalMs(timings);
  const hasData = total > 0;
  const recentHistory = history.slice(0, 3);
  const maxHistTotal = recentHistory.reduce(
    (max, e) => Math.max(max, totalMs(e.timings)),
    1,
  );

  const activeSegment = activeTooltip
    ? SEGMENTS.find((s) => s.stage === activeTooltip)
    : null;

  return (
    <View style={styles.root} onLayout={handleLayout}>
      {/* Masthead */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={styles.eyebrow}>Ledger</Text>
          <Text style={styles.title}>Latency, read aloud</Text>
          {routingDecision ? (
            <RoutingPill
              decision={routingDecision}
              isProcessing={isProcessing}
            />
          ) : null}
        </View>
        {hasData ? (
          <Animated.View
            style={[styles.totalBadge, { opacity: pulse }]}
          >
            <Text style={styles.totalLabel}>TOTAL</Text>
            <Text style={styles.totalValue}>{formatMs(total)}</Text>
          </Animated.View>
        ) : isProcessing ? (
          <Animated.Text style={[styles.processingBadge, { opacity: pulse }]}>
            consulting…
          </Animated.Text>
        ) : null}
      </View>

      <SegmentedApothecaryBar
        timings={timings}
        total={total}
        isProcessing={isProcessing}
      />

      {/* Legend */}
      {hasData ? (
        <View style={styles.legendRow}>
          {SEGMENTS.map(({ stage, color, shortLabel }) => (
            <Pressable
              key={stage}
              style={styles.legendItem}
              onPress={() => handleSegmentPress(stage)}
              accessibilityRole="button"
              accessibilityLabel={`${shortLabel}: ${formatMs(timings[stage])}`}
            >
              <View style={[styles.legendDot, { backgroundColor: color }]} />
              <Text style={styles.legendLabel}>{shortLabel}</Text>
              <Text style={[styles.legendMs, { color }]}>
                {formatMs(timings[stage])}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* Tooltip */}
      {activeSegment ? (
        <View
          style={[styles.tooltip, { borderLeftColor: activeSegment.color }]}
        >
          <Text style={[styles.tooltipTitle, { color: activeSegment.color }]}>
            {activeSegment.shortLabel} · {formatMs(timings[activeSegment.stage])}
          </Text>
          <Text style={styles.tooltipDetail}>{activeSegment.detail}</Text>
        </View>
      ) : null}

      {/* History */}
      {recentHistory.length > 0 ? (
        <View style={styles.historySection}>
          <Text style={styles.historyLabel}>
            Last {recentHistory.length} · read right→left
          </Text>
          <View style={styles.historyBars}>
            {recentHistory.map((entry, i) => (
              <View key={entry.ts} style={styles.historyEntry}>
                <SparkBar timings={entry.timings} maxTotal={maxHistTotal} />
                <Text style={styles.historyEntryMs}>
                  {formatMs(totalMs(entry.timings))}
                </Text>
                {i === 0 ? (
                  <Text style={styles.historyEntryRecent}>latest</Text>
                ) : null}
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    backgroundColor: palette.parchmentSoft,
    borderRadius: radius.md,
    borderCurve: "continuous",
    padding: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
    gap: space.sm,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: space.sm,
  },
  headerLeft: {
    gap: 4,
    flexShrink: 1,
  },
  eyebrow: {
    ...type.label,
    color: colors.textMute,
    fontSize: 9,
  },
  title: {
    ...type.subtitle,
    fontSize: 14,
    color: colors.text,
    fontStyle: "italic",
  },
  totalBadge: {
    alignItems: "flex-end",
  },
  totalLabel: {
    ...type.label,
    fontSize: 8,
    color: colors.textMute,
  },
  totalValue: {
    ...type.numericLarge,
    fontSize: 18,
    color: colors.accent,
  },
  processingBadge: {
    ...type.subtitle,
    fontSize: 12,
    color: colors.textMute,
    fontStyle: "italic",
  },

  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.md,
    paddingTop: space.xs,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  legendDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legendLabel: {
    ...type.caption,
    fontSize: 10.5,
    color: colors.textSoft,
  },
  legendMs: {
    ...type.numeric,
    fontSize: 10.5,
  },

  tooltip: {
    backgroundColor: palette.parchment,
    borderRadius: radius.sm,
    borderCurve: "continuous",
    padding: space.md,
    borderLeftWidth: 2,
    gap: 3,
  },
  tooltipTitle: {
    ...type.label,
    fontSize: 10.5,
  },
  tooltipDetail: {
    ...type.caption,
    fontSize: 11.5,
    color: colors.textSoft,
    fontStyle: "italic",
    lineHeight: 17,
  },

  historySection: {
    gap: 6,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  historyLabel: {
    ...type.label,
    fontSize: 8.5,
    color: colors.textMute,
  },
  historyBars: {
    flexDirection: "row",
    gap: 6,
  },
  historyEntry: {
    flex: 1,
    gap: 3,
  },
  historyEntryMs: {
    ...type.numeric,
    fontSize: 9.5,
    color: colors.textMute,
    textAlign: "center",
  },
  historyEntryRecent: {
    ...type.label,
    fontSize: 7.5,
    color: colors.accent,
    textAlign: "center",
    letterSpacing: 1,
  },
});
