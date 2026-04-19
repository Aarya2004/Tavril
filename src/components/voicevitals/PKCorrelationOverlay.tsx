/**
 * PKCorrelationOverlay.tsx — Voice metric trend vs drug concentration overlay.
 *
 * X-axis: last 7 days (relative timestamps).
 * Y-axis left: selected voice biomarker value (normalized 0–100%).
 * Y-axis right: drug concentration curve [0–1] as a ghost line.
 *
 * Wellness narrative ONLY. Never: "your SSRI is working", "adjust your dose".
 * Always: "discuss this pattern with your prescriber".
 *
 * Pure React Native — no charting library dependency. SVG-based polyline.
 */

import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
} from "react-native";
import Svg, {
  Polyline,
  Line,
  Circle,
  Text as SvgText,
  Rect,
} from "react-native-svg";
import { drugConcentration } from "../../lib/pk/concentration";
import type {
  VoiceBiomarker,
  BiomarkerKey,
} from "../../lib/voiceVitals/biomarkerEstimator";

// ============================================================================
// Types
// ============================================================================

export interface PKDrug {
  name: string;
  halfLifeHours: number;
  tmaxHours: number;
  /** Dose taken at this ISO timestamp — used to compute current PK curve. */
  doseTakenAtIso: string;
  /** Display color for this drug's concentration curve. */
  color: string;
  /**
   * Optional live-calibrated multipliers applied on top of the population
   * halfLife / tmax. Sourced from the PDTC EKF when the personal digital
   * twin is calibrated. `undefined` ≡ population defaults (back-compat).
   */
  liveHalfLifeMultiplier?: number;
  liveTmaxMultiplier?: number;
  /**
   * True when the overlay should render this drug's concentration as
   * "live" rather than population-default. Caller MUST gate this on
   * nObservations > 0 so uncalibrated state never renders as live.
   */
  isLiveCalibrated?: boolean;
}

export interface HistoricalReading {
  /** Unix ms timestamp when this reading was captured. */
  timestampMs: number;
  biomarkers: VoiceBiomarker[];
}

interface PKCorrelationOverlayProps {
  /** Historical voice readings from the last 7 days. */
  historicalReadings: HistoricalReading[];
  /** Active drugs to overlay. */
  drugs: PKDrug[];
  /** Which biomarker to show on the Y axis. */
  selectedBiomarker: BiomarkerKey;
  /** Called when user changes the active biomarker. */
  onSelectBiomarker: (key: BiomarkerKey) => void;
  /** Dismiss the overlay. */
  onClose: () => void;
}

// ============================================================================
// Constants
// ============================================================================

const COLORS = {
  bg: "#F4EDE0",
  card: "#FAF5EA",
  border: "#E4D8C1",
  accent: "#2F4A3A",
  text: "#FFFFFF",
  textMuted: "#9CA3AF",
  textDim: "#6B7280",
  gridLine: "#FAF5EA",
  voiceLine: "#2F4A3A",
  voiceDot: "#34D399",
  accentDim: "#C5D3C2",
};

const DRUG_COLORS = ["#818CF8", "#FB923C", "#F472B6", "#38BDF8", "#A78BFA"];

const BIOMARKER_LABELS: Record<BiomarkerKey, string> = {
  speech_rate: "Speech Rate",
  pitch_variability: "Pitch Variability",
  respiration_rate: "Respiration",
  voice_clarity: "Voice Clarity",
  speech_smoothness: "Smoothness",
};

const CHART_MARGIN = { top: 24, right: 48, bottom: 32, left: 48 };
const CHART_H = 180;

// ============================================================================
// Helpers
// ============================================================================

const { width: SCREEN_W } = Dimensions.get("window");
const CHART_W = Math.min(SCREEN_W - 32, 480);

function lerp(
  v: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number,
): number {
  if (inMax === inMin) return (outMin + outMax) / 2;
  return ((v - inMin) / (inMax - inMin)) * (outMax - outMin) + outMin;
}

/** Map a timestamp to an X pixel. */
function tsToX(ts: number, minTs: number, maxTs: number): number {
  return lerp(
    ts,
    minTs,
    maxTs,
    CHART_MARGIN.left,
    CHART_W - CHART_MARGIN.right,
  );
}

/** Map a normalized [0,1] value to a Y pixel (inverted: 1 → top). */
function valToY(v: number): number {
  return lerp(v, 0, 1, CHART_H - CHART_MARGIN.bottom, CHART_MARGIN.top);
}

/** Format a unix ms timestamp as "Mon DD". */
function fmtDate(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleDateString("en-US", { weekday: "short", day: "numeric" });
}

// ============================================================================
// PK concentration curve over the past 7 days
// ============================================================================

/**
 * Compute the Cmax-normalized drug concentration at each historical reading
 * timestamp, given drug PK params and when the dose was taken.
 *
 * Applies live PDTC multipliers (halfLife, tmax) when supplied on the drug
 * record — population defaults are used when absent. This keeps the overlay
 * honest: when the PDTC filter has observed the patient, the curve reflects
 * their own twin; otherwise it's population-typical.
 */
function pkConcentrationAtTimestamps(
  drug: PKDrug,
  timestamps: number[],
): number[] {
  const doseTakenMs = new Date(drug.doseTakenAtIso).getTime();

  // Defensive: non-finite or non-positive multipliers would produce NaN PK.
  const halfLifeMult =
    drug.liveHalfLifeMultiplier !== undefined &&
    Number.isFinite(drug.liveHalfLifeMultiplier) &&
    drug.liveHalfLifeMultiplier > 0
      ? drug.liveHalfLifeMultiplier
      : 1.0;
  const tmaxMult =
    drug.liveTmaxMultiplier !== undefined &&
    Number.isFinite(drug.liveTmaxMultiplier) &&
    drug.liveTmaxMultiplier > 0
      ? drug.liveTmaxMultiplier
      : 1.0;

  const effectiveHalfLife = drug.halfLifeHours * halfLifeMult;
  const effectiveTmax = drug.tmaxHours * tmaxMult;

  return timestamps.map((ts) => {
    const hoursSinceDose = (ts - doseTakenMs) / 3_600_000;
    if (hoursSinceDose < 0) return 0;
    // drugConcentration(doseMg, halfLife, tmax, hoursSinceDose) → [0,1]
    return drugConcentration(
      1,
      effectiveHalfLife,
      effectiveTmax,
      hoursSinceDose,
    );
  });
}

// ============================================================================
// Chart component
// ============================================================================

interface ChartProps {
  readings: HistoricalReading[];
  drugs: PKDrug[];
  biomarkerKey: BiomarkerKey;
  enabledDrugs: Set<string>;
}

function CorrelationChart({
  readings,
  drugs,
  biomarkerKey,
  enabledDrugs,
}: ChartProps): React.ReactElement {
  if (readings.length < 2) {
    return (
      <View style={styles.chartPlaceholder}>
        <Text style={styles.placeholderText}>
          Record at least 2 sessions to see trends.
        </Text>
      </View>
    );
  }

  const timestamps = readings.map((r) => r.timestampMs);
  const minTs = Math.min(...timestamps);
  const maxTs = Math.max(...timestamps);

  // Voice metric values normalized to [0,1]
  const rawValues = readings.map((r) => {
    const b = r.biomarkers.find((bm) => bm.key === biomarkerKey);
    return b?.value ?? 0;
  });
  const maxVal = Math.max(...rawValues, 1);
  const normalizedVoice = rawValues.map((v) => v / maxVal);

  // Voice polyline points
  const voicePoints = timestamps
    .map((ts, i) => `${tsToX(ts, minTs, maxTs)},${valToY(normalizedVoice[i])}`)
    .join(" ");

  // Drug concentration polylines
  const drugPolylines = drugs
    .filter((d) => enabledDrugs.has(d.name))
    .map((drug, di) => {
      const concentrations = pkConcentrationAtTimestamps(drug, timestamps);
      const pts = timestamps
        .map(
          (ts, i) => `${tsToX(ts, minTs, maxTs)},${valToY(concentrations[i])}`,
        )
        .join(" ");
      return { drug, pts, color: DRUG_COLORS[di % DRUG_COLORS.length] };
    });

  // Grid Y labels (0%, 50%, 100%)
  const gridYValues = [0, 0.5, 1];
  // Grid X labels (first, mid, last timestamp)
  const gridXLabels = [
    { ts: minTs, x: tsToX(minTs, minTs, maxTs) },
    { ts: maxTs, x: tsToX(maxTs, minTs, maxTs) },
  ];

  return (
    <Svg width={CHART_W} height={CHART_H}>
      {/* Grid lines */}
      {gridYValues.map((v) => (
        <Line
          key={v}
          x1={CHART_MARGIN.left}
          y1={valToY(v)}
          x2={CHART_W - CHART_MARGIN.right}
          y2={valToY(v)}
          stroke={COLORS.gridLine}
          strokeWidth={1}
          strokeDasharray="4,4"
        />
      ))}

      {/* Drug concentration ghost lines */}
      {drugPolylines.map(({ drug, pts, color }) => (
        <Polyline
          key={drug.name}
          points={pts}
          fill="none"
          stroke={color}
          strokeWidth={1.5}
          strokeOpacity={0.5}
          strokeDasharray="6,3"
        />
      ))}

      {/* Voice metric line */}
      <Polyline
        points={voicePoints}
        fill="none"
        stroke={COLORS.voiceLine}
        strokeWidth={2.5}
      />

      {/* Voice reading dots */}
      {timestamps.map((ts, i) => (
        <Circle
          key={ts}
          cx={tsToX(ts, minTs, maxTs)}
          cy={valToY(normalizedVoice[i])}
          r={4}
          fill={COLORS.voiceDot}
        />
      ))}

      {/* Y-axis labels */}
      {gridYValues.map((v) => (
        <SvgText
          key={`y-${v}`}
          x={CHART_MARGIN.left - 6}
          y={valToY(v) + 4}
          fontSize={9}
          fill={COLORS.textDim}
          textAnchor="end"
        >
          {Math.round(v * 100)}%
        </SvgText>
      ))}

      {/* X-axis date labels */}
      {gridXLabels.map(({ ts, x }) => (
        <SvgText
          key={`x-${ts}`}
          x={x}
          y={CHART_H - CHART_MARGIN.bottom + 14}
          fontSize={9}
          fill={COLORS.textDim}
          textAnchor="middle"
        >
          {fmtDate(ts)}
        </SvgText>
      ))}

      {/* Axis lines */}
      <Line
        x1={CHART_MARGIN.left}
        y1={CHART_MARGIN.top}
        x2={CHART_MARGIN.left}
        y2={CHART_H - CHART_MARGIN.bottom}
        stroke={COLORS.border}
        strokeWidth={1}
      />
      <Line
        x1={CHART_MARGIN.left}
        y1={CHART_H - CHART_MARGIN.bottom}
        x2={CHART_W - CHART_MARGIN.right}
        y2={CHART_H - CHART_MARGIN.bottom}
        stroke={COLORS.border}
        strokeWidth={1}
      />
    </Svg>
  );
}

// ============================================================================
// Main component
// ============================================================================

export function PKCorrelationOverlay({
  historicalReadings,
  drugs,
  selectedBiomarker,
  onSelectBiomarker,
  onClose,
}: PKCorrelationOverlayProps): React.ReactElement {
  const [enabledDrugs, setEnabledDrugs] = useState<Set<string>>(
    () => new Set(drugs.map((d) => d.name)),
  );

  const toggleDrug = (name: string): void => {
    setEnabledDrugs((prev) => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  // Wellness narrative — generated from correlation observation
  const narrative = useMemo(() => {
    const enabledList = drugs.filter((d) => enabledDrugs.has(d.name));
    if (enabledList.length === 0 || historicalReadings.length < 2) {
      return "Record more sessions and enable drug overlays to see co-trends.";
    }
    const drugNames = enabledList.map((d) => d.name).join(" and ");
    const bioLabel = BIOMARKER_LABELS[selectedBiomarker].toLowerCase();
    return (
      `Your ${bioLabel} pattern is shown alongside your ${drugNames} concentration curve. ` +
      `If you notice co-trends, that may be a useful observation to share with your prescriber. ` +
      `Educational only — not evidence of drug effect or clinical significance.`
    );
  }, [drugs, enabledDrugs, historicalReadings.length, selectedBiomarker]);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>PK Correlation</Text>
        <TouchableOpacity
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close PK correlation overlay"
        >
          <Text style={styles.closeButton}>Done</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Biomarker selector */}
        <Text style={styles.sectionLabel}>Voice metric</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.biomarkerRow}
        >
          {(Object.keys(BIOMARKER_LABELS) as BiomarkerKey[]).map((key) => (
            <TouchableOpacity
              key={key}
              style={[
                styles.biomarkerChip,
                selectedBiomarker === key && styles.biomarkerChipActive,
              ]}
              onPress={() => onSelectBiomarker(key)}
              accessibilityRole="button"
              accessibilityLabel={`Show ${BIOMARKER_LABELS[key]}`}
              accessibilityState={{ selected: selectedBiomarker === key }}
            >
              <Text
                style={[
                  styles.biomarkerChipText,
                  selectedBiomarker === key && styles.biomarkerChipTextActive,
                ]}
              >
                {BIOMARKER_LABELS[key]}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Chart */}
        <View style={styles.chartContainer}>
          <CorrelationChart
            readings={historicalReadings}
            drugs={drugs}
            biomarkerKey={selectedBiomarker}
            enabledDrugs={enabledDrugs}
          />
        </View>

        {/* Legend */}
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View
              style={[styles.legendLine, { backgroundColor: COLORS.voiceLine }]}
            />
            <Text style={styles.legendText}>
              {BIOMARKER_LABELS[selectedBiomarker]}
            </Text>
          </View>
          {drugs.map((drug, i) => (
            <TouchableOpacity
              key={drug.name}
              style={styles.legendItem}
              onPress={() => toggleDrug(drug.name)}
              accessibilityRole="checkbox"
              accessibilityLabel={`Toggle ${drug.name} overlay`}
              accessibilityState={{ checked: enabledDrugs.has(drug.name) }}
            >
              <View
                style={[
                  styles.legendLine,
                  styles.legendDashed,
                  {
                    backgroundColor: DRUG_COLORS[i % DRUG_COLORS.length],
                    opacity: enabledDrugs.has(drug.name) ? 1 : 0.3,
                  },
                ]}
              />
              <Text
                style={[
                  styles.legendText,
                  !enabledDrugs.has(drug.name) && styles.legendTextDisabled,
                ]}
              >
                {drug.name} conc.{drug.isLiveCalibrated ? " (live)" : ""}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Wellness narrative */}
        <View style={styles.narrativeCard}>
          <Text style={styles.narrativeIcon}>💬</Text>
          <Text style={styles.narrativeText}>{narrative}</Text>
        </View>

        {/* Mandatory disclaimer */}
        <View style={styles.disclaimer}>
          <Text style={styles.disclaimerText}>
            Co-trends between voice patterns and drug concentrations are
            observational only. Tavril does not interpret causation, efficacy,
            or clinical outcomes. Never adjust your medication based on these
            patterns without consulting your prescriber.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

// ============================================================================
// Styles
// ============================================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: COLORS.text,
  },
  closeButton: {
    fontSize: 15,
    color: COLORS.accent,
    fontWeight: "600",
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  biomarkerRow: {
    marginBottom: 16,
  },
  biomarkerChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 8,
    backgroundColor: COLORS.card,
  },
  biomarkerChipActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentDim,
  },
  biomarkerChipText: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  biomarkerChipTextActive: {
    color: COLORS.accent,
    fontWeight: "600",
  },
  chartContainer: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 8,
    alignItems: "center",
    marginBottom: 12,
  },
  chartPlaceholder: {
    height: CHART_H,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  placeholderText: {
    fontSize: 13,
    color: COLORS.textDim,
    textAlign: "center",
  },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 16,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legendLine: {
    width: 20,
    height: 2,
    borderRadius: 1,
  },
  legendDashed: {
    // Dashed effect via opacity toggle handled on the View
  },
  legendText: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  legendTextDisabled: {
    opacity: 0.4,
  },
  narrativeCard: {
    flexDirection: "row",
    backgroundColor: COLORS.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 10,
    marginBottom: 12,
  },
  narrativeIcon: {
    fontSize: 16,
  },
  narrativeText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 19,
  },
  disclaimer: {
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  disclaimerText: {
    fontSize: 11,
    color: COLORS.textDim,
    textAlign: "center",
    lineHeight: 16,
  },
  accentDim: {
    backgroundColor: "#C5D3C2",
  },
});
