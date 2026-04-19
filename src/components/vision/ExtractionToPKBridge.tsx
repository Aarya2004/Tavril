/**
 * ExtractionToPKBridge.tsx
 * ------------------------
 * Accepts an ExtractedLabel (from Gemma 4 vision) and a HealthProfile, runs
 * dispatchTool('model_interaction') synchronously on-device, then renders:
 *
 *   1. A loading state while the PK engine is computing.
 *   2. Cascade alert cards (wellness-framed, severity-coloured).
 *   3. A 24h concentration curve for the queried drug vs. existing profile drugs.
 *   4. A "safe window" banner when MAJOR interactions have a finite safe-after time.
 *   5. An "unknown substance" fallback card when the drug is not in DRUG_PK_DATA.
 *
 * Constraints:
 *   - No network calls, no cloud. All computation via dispatchTool → simulate().
 *   - TypeScript strict mode throughout.
 *   - Wellness copy — never "stop", never "toxicity", always "flags a potential".
 */

import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import Svg, { Polyline, Line, Text as SvgText, Circle } from "react-native-svg";

import type { ExtractedLabel } from "../../lib/vision/pillExtractor";
import type {
  HealthProfile,
  PKSimulationResult,
  CascadeAlert,
  DrugCurve,
  InteractionSeverity,
} from "../../types/pk";
import { dispatchTool } from "../../lib/tools/dispatcher";
import { DRUG_PK_DATA } from "../../lib/pk/drug_data";

// ============================================================================
// CONSTANTS
// ============================================================================

const CHART_WIDTH = 320;
const CHART_HEIGHT = 110;
const CHART_PAD_LEFT = 32;
const CHART_PAD_BOTTOM = 20;
const CHART_INNER_W = CHART_WIDTH - CHART_PAD_LEFT;
const CHART_INNER_H = CHART_HEIGHT - CHART_PAD_BOTTOM;

// Colour palette — severity-aware, wellness-appropriate
const SEVERITY_COLORS: Record<
  InteractionSeverity,
  { bg: string; border: string; badge: string; text: string }
> = {
  MAJOR: {
    bg: "#450a0a",
    border: "#dc2626",
    badge: "#ef4444",
    text: "#fca5a5",
  },
  MODERATE: {
    bg: "#431407",
    border: "#d97706",
    badge: "#f59e0b",
    text: "#fde68a",
  },
  MINOR: {
    bg: "#1e3a5f",
    border: "#3b82f6",
    badge: "#60a5fa",
    text: "#bfdbfe",
  },
};

const DRUG_CURVE_COLORS = [
  "#2F4A3A",
  "#60A5FA",
  "#F472B6",
  "#FBBF24",
  "#A78BFA",
  "#34D399",
];

// Wellness-framed severity labels — never clinical alarm copy
const SEVERITY_LABEL: Record<InteractionSeverity, string> = {
  MAJOR: "Worth reviewing with your pharmacist",
  MODERATE: "Consider timing carefully",
  MINOR: "Low concern — good to be aware",
};

// ============================================================================
// PUBLIC PROPS
// ============================================================================

export interface ExtractionToPKBridgeProps {
  /** The structured label extracted by Gemma 4. */
  extractedLabel: ExtractedLabel;
  /** The patient's current health profile (meds, supplements, foods). */
  profile: HealthProfile;
}

// ============================================================================
// INTERNAL STATE
// ============================================================================

type BridgeState =
  | { status: "loading" }
  | { status: "unknown_substance" }
  | { status: "done"; result: PKSimulationResult }
  | { status: "error"; message: string };

// ============================================================================
// SUB-COMPONENTS
// ============================================================================

// ---------------------------------------------------------------------------
// CascadeAlertCard
// ---------------------------------------------------------------------------

interface CascadeAlertCardProps {
  alert: CascadeAlert;
  index: number;
}

function CascadeAlertCard({ alert, index }: CascadeAlertCardProps) {
  const colors = SEVERITY_COLORS[alert.severity];
  const drugList = alert.drugs.map((d) => d.replace(/_/g, " ")).join(" + ");
  const peakHours = (alert.peakRiskTimeMinutes / 60).toFixed(1);
  const safeLabel =
    alert.safeAfterMinutes !== null
      ? `Flags ease after ~${Math.round(alert.safeAfterMinutes / 60)}h`
      : "Worth discussing before combining";

  return (
    <View
      style={[
        styles.alertCard,
        { backgroundColor: colors.bg, borderColor: colors.border },
      ]}
      accessibilityRole="alert"
      accessibilityLabel={`${alert.severity} interaction: ${alert.headline}`}
    >
      {/* Header row */}
      <View style={styles.alertHeader}>
        <View style={[styles.severityBadge, { backgroundColor: colors.badge }]}>
          <Text style={styles.severityBadgeText}>{alert.severity}</Text>
        </View>
        <Text
          style={[styles.alertSeverityLabel, { color: colors.text }]}
          numberOfLines={1}
        >
          {SEVERITY_LABEL[alert.severity]}
        </Text>
      </View>

      {/* Headline */}
      <Text style={[styles.alertHeadline, { color: colors.text }]}>
        {alert.headline}
      </Text>

      {/* Involved substances */}
      <Text style={styles.alertDrugs}>{drugList}</Text>

      {/* Human explanation — wellness framed */}
      <Text style={styles.alertDetail}>{alert.detail}</Text>

      {/* Timing row */}
      <View style={styles.alertFooter}>
        <Text style={styles.alertTiming}>
          Peak interaction window: ~{peakHours}h from now
        </Text>
        <Text style={[styles.alertSafe, { color: colors.text }]}>
          {safeLabel}
        </Text>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// ConcentrationCurveChart
// ---------------------------------------------------------------------------

interface ConcentrationCurveChartProps {
  curves: DrugCurve[];
  queriedSubstance: string;
}

function ConcentrationCurveChart({
  curves,
  queriedSubstance,
}: ConcentrationCurveChartProps) {
  // Only render curves that have data points
  const validCurves = curves.filter((c) => c.curve.length >= 2);
  if (validCurves.length === 0) return null;

  // Total time range from the longest curve (in minutes)
  const maxTMin = Math.max(
    ...validCurves.flatMap((c) => c.curve.map((p) => p.tMinutes)),
  );
  if (maxTMin <= 0) return null;

  const hourLabels = [0, 3, 6, 9, 12];

  function buildPolylinePoints(curve: DrugCurve): string {
    return curve.curve
      .map((p) => {
        const x = CHART_PAD_LEFT + (p.tMinutes / maxTMin) * CHART_INNER_W;
        const y =
          CHART_PAD_BOTTOM / 2 +
          (1 - Math.min(p.concentration, 1)) * CHART_INNER_H;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }

  return (
    <View style={styles.chartSection}>
      <Text style={styles.chartTitle}>12h plasma concentration overlay</Text>
      <Text style={styles.chartSub}>
        Shaded curves show your current medications alongside the scanned drug.
      </Text>

      <View style={styles.chartWrap}>
        <Svg width={CHART_WIDTH} height={CHART_HEIGHT}>
          {/* Y-axis */}
          <Line
            x1={CHART_PAD_LEFT}
            y1={CHART_PAD_BOTTOM / 2}
            x2={CHART_PAD_LEFT}
            y2={CHART_PAD_BOTTOM / 2 + CHART_INNER_H}
            stroke="#E4D8C1"
            strokeWidth={1}
          />
          {/* X-axis baseline */}
          <Line
            x1={CHART_PAD_LEFT}
            y1={CHART_PAD_BOTTOM / 2 + CHART_INNER_H}
            x2={CHART_WIDTH}
            y2={CHART_PAD_BOTTOM / 2 + CHART_INNER_H}
            stroke="#E4D8C1"
            strokeWidth={1}
          />

          {/* Drug curves */}
          {validCurves.map((c, idx) => {
            const color =
              DRUG_CURVE_COLORS[idx % DRUG_CURVE_COLORS.length] ?? "#2F4A3A";
            const isQueried =
              c.name.toLowerCase() === queriedSubstance.toLowerCase();
            return (
              <Polyline
                key={c.name}
                points={buildPolylinePoints(c)}
                fill="none"
                stroke={color}
                strokeWidth={isQueried ? 2.5 : 1.5}
                strokeDasharray={isQueried ? undefined : "4,3"}
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity={isQueried ? 1.0 : 0.65}
              />
            );
          })}

          {/* X-axis hour labels */}
          {hourLabels.map((hr) => {
            const x = CHART_PAD_LEFT + ((hr * 60) / maxTMin) * CHART_INNER_W;
            const y = CHART_PAD_BOTTOM / 2 + CHART_INNER_H + 14;
            return (
              <SvgText
                key={hr}
                x={x}
                y={y}
                fill="#6B7280"
                fontSize={9}
                textAnchor="middle"
              >
                {`${hr}h`}
              </SvgText>
            );
          })}

          {/* Cmax label */}
          <SvgText
            x={CHART_PAD_LEFT - 4}
            y={CHART_PAD_BOTTOM / 2 + 4}
            fill="#6B7280"
            fontSize={8}
            textAnchor="end"
          >
            Cmax
          </SvgText>
        </Svg>
      </View>

      {/* Legend */}
      <View style={styles.legend}>
        {validCurves.map((c, idx) => {
          const color =
            DRUG_CURVE_COLORS[idx % DRUG_CURVE_COLORS.length] ?? "#2F4A3A";
          const isQueried =
            c.name.toLowerCase() === queriedSubstance.toLowerCase();
          const label = c.name.replace(/_/g, " ");
          return (
            <View key={c.name} style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: color, opacity: isQueried ? 1.0 : 0.65 },
                ]}
              />
              <Text
                style={[
                  styles.legendLabel,
                  isQueried && styles.legendLabelQueried,
                ]}
              >
                {label}
                {isQueried ? " (scanned)" : ""}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// SafeWindowBanner
// ---------------------------------------------------------------------------

interface SafeWindowBannerProps {
  safeWindow: PKSimulationResult["safeWindow"];
}

function SafeWindowBanner({ safeWindow }: SafeWindowBannerProps) {
  if (!safeWindow) return null;

  const isSafeNow = safeWindow.startMinutesFromNow === 0;

  return (
    <View
      style={[
        styles.safeWindowBanner,
        isSafeNow ? styles.safeWindowGreen : styles.safeWindowAmber,
      ]}
    >
      <Text style={styles.safeWindowTitle}>
        {isSafeNow ? "No timing concerns flagged" : "Consider timing"}
      </Text>
      <Text style={styles.safeWindowLabel}>{safeWindow.label}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// UnknownSubstanceCard
// ---------------------------------------------------------------------------

interface UnknownSubstanceCardProps {
  drugName: string;
}

function UnknownSubstanceCard({ drugName }: UnknownSubstanceCardProps) {
  const displayName = drugName.charAt(0).toUpperCase() + drugName.slice(1);
  return (
    <View style={styles.unknownCard}>
      <Text style={styles.unknownTitle}>Substance not in local library</Text>
      <Text style={styles.unknownBody}>
        <Text style={styles.unknownDrugName}>{displayName}</Text>
        {" was identified on the label, but it is not in Tavril\u2019s on-device pharmacokinetic library. " +
          "No interaction simulation can be run without local PK parameters. " +
          "\n\nTap \u201CExplore alternatives\u201D with your pharmacist to check for possible interactions " +
          "with your current medications."}
      </Text>
    </View>
  );
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export function ExtractionToPKBridge({
  extractedLabel,
  profile,
}: ExtractionToPKBridgeProps) {
  const [bridgeState, setBridgeState] = useState<BridgeState>({
    status: "loading",
  });

  // Request-id ref: each useEffect invocation increments this counter and
  // captures its own id. When the awaited dispatchTool resolves we check
  // that our id is still the latest — otherwise the label or profile has
  // changed underneath us (or the component has unmounted) and the result
  // is stale. Prevents setState-on-unmounted warnings and the classic race
  // where a slow first dispatch overwrites a fast second one.
  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  const runSimulation = useCallback(
    async (requestId: number) => {
      if (isMountedRef.current && requestId === requestIdRef.current) {
        setBridgeState({ status: "loading" });
      }

      const { drug, dose_mg } = extractedLabel;
      const normalizedDrug = drug.toLowerCase().trim();

      // Check: is this drug in DRUG_PK_DATA? If not, show graceful fallback.
      if (!DRUG_PK_DATA[normalizedDrug]) {
        if (isMountedRef.current && requestId === requestIdRef.current) {
          setBridgeState({ status: "unknown_substance" });
        }
        return;
      }

      try {
        const { result } = await dispatchTool(
          "model_interaction",
          {
            substance: normalizedDrug,
            dose: `${dose_mg}mg`,
          },
          profile,
        );

        // Stale check: newer label/profile fired while we awaited.
        if (!isMountedRef.current || requestId !== requestIdRef.current) {
          return;
        }
        setBridgeState({ status: "done", result: result as PKSimulationResult });
      } catch (err: unknown) {
        if (!isMountedRef.current || requestId !== requestIdRef.current) {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Simulation encountered an unexpected issue.";
        setBridgeState({ status: "error", message });
      }
    },
    [extractedLabel, profile],
  );

  // Track mount state in its own effect so runSimulation can read it.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    // Bump the request id every time the label or profile changes so any
    // in-flight dispatch knows it is stale. setTimeout(0) lets the parent
    // render its "simulating" pill before CPU work starts.
    const myRequestId = ++requestIdRef.current;
    const timer = setTimeout(() => {
      void runSimulation(myRequestId);
    }, 0);
    return () => clearTimeout(timer);
  }, [runSimulation]);

  // -------------------------------------------------------------------------
  // Loading
  // -------------------------------------------------------------------------

  if (bridgeState.status === "loading") {
    return (
      <View
        style={styles.loadingContainer}
        accessibilityLabel="Running interaction check"
      >
        <ActivityIndicator size="small" color="#2F4A3A" />
        <Text style={styles.loadingText}>Checking interactions on-device…</Text>
      </View>
    );
  }

  // -------------------------------------------------------------------------
  // Unknown substance
  // -------------------------------------------------------------------------

  if (bridgeState.status === "unknown_substance") {
    return <UnknownSubstanceCard drugName={extractedLabel.drug} />;
  }

  // -------------------------------------------------------------------------
  // Error
  // -------------------------------------------------------------------------

  if (bridgeState.status === "error") {
    return (
      <View style={styles.errorCard}>
        <Text style={styles.errorTitle}>Interaction check unavailable</Text>
        <Text style={styles.errorBody}>
          The on-device simulation encountered an issue. Please try scanning
          again or check with your pharmacist directly.
        </Text>
      </View>
    );
  }

  // -------------------------------------------------------------------------
  // Done — render alerts + curves
  // -------------------------------------------------------------------------

  const { result } = bridgeState;
  const { cascadeAlerts, drugs, safeWindow } = result;
  const hasAlerts = cascadeAlerts.length > 0;

  return (
    <View style={styles.container}>
      {/* Section header */}
      <Text style={styles.sectionHeader}>
        Interaction check against current profile
      </Text>
      <Text style={styles.sectionSub}>
        Checked against {profile.patient.name}\u2019s{" "}
        {profile.medications.length} medication
        {profile.medications.length !== 1 ? "s" : ""} and{" "}
        {profile.supplements.length} supplement
        {profile.supplements.length !== 1 ? "s" : ""}, on-device in{" "}
        {result.computeTimeMs}ms.
      </Text>

      {/* Safe window banner */}
      <SafeWindowBanner safeWindow={safeWindow} />

      {/* Cascade alerts */}
      {hasAlerts ? (
        <>
          <Text style={styles.alertsHeader}>
            {cascadeAlerts.length} potential interaction
            {cascadeAlerts.length !== 1 ? "s" : ""} flagged
          </Text>
          {cascadeAlerts.map((alert, idx) => (
            <CascadeAlertCard key={alert.id} alert={alert} index={idx} />
          ))}
        </>
      ) : (
        <View style={styles.noAlertsCard}>
          <Text style={styles.noAlertsText}>
            No interactions flagged with current medications and supplements.
          </Text>
        </View>
      )}

      {/* 12h concentration overlay chart */}
      <ConcentrationCurveChart
        curves={drugs}
        queriedSubstance={result.queriedSubstance}
      />

      {/* Wellness disclaimer at bottom of bridge section */}
      <Text style={styles.disclaimer}>
        This check runs entirely on-device using population pharmacokinetic
        models. It does not account for individual variation, renal or hepatic
        function, or your complete medication history. Always confirm with your
        pharmacist or prescriber before combining medications.
      </Text>
    </View>
  );
}

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  loadingContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FAF5EA",
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E4D8C1",
  },
  loadingText: {
    color: "#9CA3AF",
    fontSize: 13,
    fontWeight: "500",
  },
  sectionHeader: {
    fontSize: 14,
    fontWeight: "700",
    color: "#E5E7EB",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  sectionSub: {
    fontSize: 12,
    color: "#6B7280",
    lineHeight: 18,
    marginTop: -4,
  },
  alertsHeader: {
    fontSize: 13,
    fontWeight: "600",
    color: "#D1D5DB",
  },
  alertCard: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  alertHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  severityBadge: {
    borderRadius: 4,
    paddingVertical: 2,
    paddingHorizontal: 7,
  },
  severityBadgeText: {
    color: "#1F1913",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  alertSeverityLabel: {
    fontSize: 12,
    fontWeight: "500",
    flexShrink: 1,
  },
  alertHeadline: {
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18,
  },
  alertDrugs: {
    fontSize: 12,
    color: "#9CA3AF",
    fontStyle: "italic",
  },
  alertDetail: {
    fontSize: 13,
    color: "#D1D5DB",
    lineHeight: 19,
  },
  alertFooter: {
    gap: 2,
    marginTop: 2,
  },
  alertTiming: {
    fontSize: 12,
    color: "#6B7280",
  },
  alertSafe: {
    fontSize: 12,
    fontWeight: "600",
  },
  noAlertsCard: {
    backgroundColor: "#C5D3C2",
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: "#2F4A3A",
  },
  noAlertsText: {
    color: "#6EE7B7",
    fontSize: 13,
    fontWeight: "500",
  },
  // Chart
  chartSection: {
    backgroundColor: "#FAF5EA",
    borderRadius: 10,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: "#E4D8C1",
  },
  chartTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#E5E7EB",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  chartSub: {
    fontSize: 11,
    color: "#6B7280",
    lineHeight: 16,
  },
  chartWrap: {
    alignItems: "center",
  },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 2,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendLabel: {
    fontSize: 11,
    color: "#9CA3AF",
  },
  legendLabelQueried: {
    color: "#E5E7EB",
    fontWeight: "600",
  },
  // Safe window
  safeWindowBanner: {
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    gap: 2,
  },
  safeWindowGreen: {
    backgroundColor: "#C5D3C2",
    borderColor: "#2F4A3A",
  },
  safeWindowAmber: {
    backgroundColor: "#431407",
    borderColor: "#d97706",
  },
  safeWindowTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#E5E7EB",
  },
  safeWindowLabel: {
    fontSize: 12,
    color: "#9CA3AF",
  },
  // Unknown substance
  unknownCard: {
    backgroundColor: "#1C1917",
    borderRadius: 10,
    padding: 16,
    borderWidth: 1,
    borderColor: "#78350F",
    gap: 10,
  },
  unknownTitle: {
    color: "#FCD34D",
    fontWeight: "700",
    fontSize: 14,
  },
  unknownDrugName: {
    fontWeight: "700",
    color: "#FDE68A",
  },
  unknownBody: {
    color: "#D1D5DB",
    fontSize: 13,
    lineHeight: 20,
  },
  // Error
  errorCard: {
    backgroundColor: "#7F1D1D",
    borderRadius: 10,
    padding: 16,
    borderWidth: 1,
    borderColor: "#dc2626",
    gap: 8,
  },
  errorTitle: {
    color: "#FCA5A5",
    fontWeight: "700",
    fontSize: 14,
  },
  errorBody: {
    color: "#FCA5A5",
    fontSize: 13,
    lineHeight: 20,
  },
  // Disclaimer
  disclaimer: {
    fontSize: 11,
    color: "#4B5563",
    lineHeight: 17,
    textAlign: "center",
  },
});
