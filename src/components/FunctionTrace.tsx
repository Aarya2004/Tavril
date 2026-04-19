import React, { useEffect, useRef } from "react";
import {
  Animated,
  Easing,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  colors,
  motion as motionTokens,
  palette,
  radius,
  space,
  toolColors,
  type,
} from "../theme/tokens";
import { FunctionCall, RoutingDecision } from "../types";

interface FunctionTraceProps {
  functionCalls: FunctionCall[];
  routingDecision: RoutingDecision | null;
  isProcessing: boolean;
}

const TOOL_LABEL: Record<string, string> = {
  extract_health_entities: "Extracting entities",
  update_health_profile: "Updating profile",
  check_interactions: "Checking interactions",
  calibrate_severity: "Calibrating severity",
  generate_response: "Composing reply",
};

const TOOL_GLYPH: Record<string, string> = {
  extract_health_entities: "⟡",
  update_health_profile: "✎",
  check_interactions: "⚑",
  calibrate_severity: "⟟",
  generate_response: "§",
};

function FunctionCallItem({
  call,
  index,
}: {
  call: FunctionCall;
  index: number;
}) {
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(10)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: motionTokens.gentle,
        delay: index * 70,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(slide, {
        toValue: 0,
        damping: 18,
        stiffness: 260,
        delay: index * 70,
        useNativeDriver: true,
      }),
    ]).start();
  }, [fade, slide, index]);

  const color =
    (toolColors as Record<string, string>)[call.name] ?? colors.textMute;
  const glyph = TOOL_GLYPH[call.name] ?? "·";
  const prettyLabel = TOOL_LABEL[call.name] ?? call.name.replace(/_/g, " ");
  const timestamp = new Date(call.timestamp).toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const renderResult = () => {
    if (!call.result) return null;
    const result = call.result as Record<string, unknown>;

    if (call.name === "check_interactions" && result.found) {
      const interactions = result.interactions as Array<{
        severity: string;
        drug1: string;
        drug2: string;
        citation?: string;
        mechanism?: string;
      }>;
      const criticals = interactions.filter((i) => i.severity === "critical");
      const warnings = interactions.filter((i) => i.severity === "warning");
      if (criticals.length > 0) {
        return (
          <View style={{ gap: 6 }}>
            {criticals.slice(0, 2).map((ix, idx) => (
              <View key={idx} style={styles.alertBlock}>
                <Text style={styles.alertEyebrow}>A flag to discuss</Text>
                <Text style={styles.alertText}>
                  {ix.drug1} + {ix.drug2}
                  {ix.citation ? `  ·  ${ix.citation}` : ""} — worth raising
                  with your prescriber.
                </Text>
              </View>
            ))}
            {warnings.length > 0 ? (
              <Text style={styles.warningText}>
                + {warnings.length} additional flag
                {warnings.length > 1 ? "s" : ""} to review
              </Text>
            ) : null}
          </View>
        );
      }
      if (warnings.length > 0) {
        return (
          <Text style={styles.warningText}>
            Simulator flags: {warnings[0].drug1} + {warnings[0].drug2}
            {warnings.length > 1 ? ` + ${warnings.length - 1} more` : ""} —
            discuss with your provider.
          </Text>
        );
      }
      return (
        <Text style={styles.resultText}>
          No interactions flagged by the simulator.
        </Text>
      );
    }

    if (call.name === "extract_health_entities") {
      const meds = (result.medications as Array<{ name: string }>) || [];
      const supps = (result.supplements as Array<{ name: string }>) || [];
      if (meds.length || supps.length) {
        return (
          <Text style={styles.resultText}>
            Noted — {[...meds, ...supps].map((i) => i.name).join(", ")}
          </Text>
        );
      }
    }

    return null;
  };

  return (
    <Animated.View
      style={[
        styles.entry,
        {
          opacity: fade,
          transform: [{ translateY: slide }],
          borderLeftColor: color,
        },
      ]}
    >
      <View style={styles.entryHead}>
        <Text style={[styles.glyph, { color }]}>{glyph}</Text>
        <Text style={styles.entryTitle}>{prettyLabel}</Text>
        {call.duration != null ? (
          <Text style={[styles.entryDuration, { color }]}>
            {call.duration}ms
          </Text>
        ) : null}
      </View>
      <Text style={styles.entryMeta}>
        [{timestamp}] · {call.name}()
      </Text>
      {Object.keys(call.args).length > 0 ? (
        <View style={styles.argsBox}>
          <Text style={styles.argsText}>
            {JSON.stringify(call.args, null, 2).slice(0, 200)}
            {JSON.stringify(call.args).length > 200 ? "…" : ""}
          </Text>
        </View>
      ) : null}
      {renderResult()}
    </Animated.View>
  );
}

export function FunctionTrace({
  functionCalls,
  routingDecision,
  isProcessing,
}: FunctionTraceProps) {
  const scrollRef = useRef<ScrollView>(null);
  const processingAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isProcessing) {
      processingAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(processingAnim, {
          toValue: 1,
          duration: 520,
          useNativeDriver: true,
        }),
        Animated.timing(processingAnim, {
          toValue: 0,
          duration: 520,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [isProcessing, processingAnim]);

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [functionCalls]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerEyebrow}>Observations</Text>
          <Text style={styles.headerTitle}>The function trace</Text>
        </View>
        {isProcessing ? (
          <Animated.View
            style={[styles.processingDot, { opacity: processingAnim }]}
          />
        ) : null}
      </View>

      {routingDecision ? (
        <View
          style={[
            styles.routing,
            routingDecision.target === "on-device"
              ? styles.routingOnDevice
              : styles.routingCloud,
          ]}
        >
          <Text style={styles.routingEyebrow}>
            {routingDecision.target === "on-device" ? "ON · DEVICE" : "CLOUD"}
          </Text>
          <Text style={styles.routingReason}>{routingDecision.reason}</Text>
          {routingDecision.latencyMs != null ? (
            <Text style={styles.routingLatency}>
              {routingDecision.latencyMs}ms
            </Text>
          ) : null}
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
      >
        {functionCalls.length === 0 ? (
          <Text style={styles.empty}>
            Begin a consultation — each tool the simulator calls will be
            inscribed here in order.
          </Text>
        ) : (
          functionCalls.map((call, index) => (
            <FunctionCallItem key={call.id} call={call} index={index} />
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: palette.parchment,
    borderRadius: radius.md,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: palette.parchmentSoft,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  headerEyebrow: {
    ...type.label,
    color: colors.textMute,
    fontSize: 9,
  },
  headerTitle: {
    ...type.subtitle,
    color: colors.text,
    fontSize: 16,
    fontStyle: "italic",
  },
  processingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  routing: {
    margin: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderCurve: "continuous",
    borderLeftWidth: 2,
  },
  routingOnDevice: {
    backgroundColor: palette.mossTint,
    borderLeftColor: colors.accent,
  },
  routingCloud: {
    backgroundColor: palette.plumTint,
    borderLeftColor: colors.accent2,
  },
  routingEyebrow: {
    ...type.label,
    color: colors.accentDeep,
    fontSize: 9.5,
  },
  routingReason: {
    ...type.body,
    fontSize: 13.5,
    color: colors.text,
    marginTop: 3,
    fontStyle: "italic",
    fontFamily: type.title.fontFamily,
  },
  routingLatency: {
    ...type.numeric,
    fontSize: 11,
    color: colors.accentDeep,
    marginTop: 4,
  },
  scroll: { flex: 1 },
  scrollContent: {
    padding: space.md,
    gap: space.sm,
  },
  empty: {
    ...type.subtitle,
    fontSize: 14,
    color: colors.textMute,
    fontStyle: "italic",
    textAlign: "center",
    paddingHorizontal: space.lg,
    marginTop: space.xl,
    lineHeight: 22,
  },
  entry: {
    backgroundColor: palette.parchmentSoft,
    borderRadius: radius.sm,
    borderCurve: "continuous",
    padding: space.md,
    borderLeftWidth: 2,
    gap: 4,
  },
  entryHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
  },
  glyph: {
    ...type.title,
    fontSize: 16,
  },
  entryTitle: {
    ...type.subtitle,
    flex: 1,
    fontSize: 14,
    color: colors.text,
    fontStyle: "italic",
  },
  entryDuration: {
    ...type.numeric,
    fontSize: 11,
  },
  entryMeta: {
    ...type.label,
    fontSize: 8.5,
    color: colors.textMute,
    letterSpacing: 1.1,
  },
  argsBox: {
    marginTop: 4,
    backgroundColor: palette.parchment,
    borderRadius: radius.sm,
    borderCurve: "continuous",
    padding: space.sm,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.divider,
  },
  argsText: {
    fontFamily: type.numeric.fontFamily,
    fontSize: 10,
    color: colors.textSoft,
    lineHeight: 15,
  },
  resultText: {
    ...type.body,
    fontSize: 13,
    color: colors.textSoft,
    marginTop: 4,
    fontStyle: "italic",
  },
  alertBlock: {
    marginTop: 6,
    backgroundColor: palette.terracottaTint,
    borderRadius: radius.sm,
    borderCurve: "continuous",
    padding: space.sm,
    borderLeftWidth: 2,
    borderLeftColor: colors.alert,
  },
  alertEyebrow: {
    ...type.label,
    color: colors.alertDeep,
    fontSize: 8.5,
  },
  alertText: {
    ...type.body,
    color: colors.alertDeep,
    fontSize: 13,
    marginTop: 2,
    fontStyle: "italic",
    fontFamily: type.title.fontFamily,
    lineHeight: 20,
  },
  warningText: {
    ...type.body,
    color: colors.infoDeep,
    fontSize: 12.5,
    fontStyle: "italic",
    marginTop: 2,
  },
});
