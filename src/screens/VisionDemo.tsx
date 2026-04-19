/**
 * VisionDemo.tsx
 * --------------
 * Camera → Gemma 4 vision → drug/dose extraction → PK simulation screen.
 *
 * Flow:
 *  1. Tap "Capture" → launch camera (expo-image-picker) or pick demo bottle
 *  2. Photo captured → base64 → Gemma 4 via Cactus vision
 *  3. Parse extraction result → look up drug in local PK database
 *  4. Simulate 24h PK curve → render sparkline
 *  5. Every step shows a labelled progress pill
 *
 * Fallback demo path:
 *  Toggle "Use demo bottle" in dev-mode banner to skip Gemma 4 entirely
 *  and use pre-canned extractions for guaranteed demo success.
 */

import React, { useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Platform,
  Switch,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import Svg, { Polyline, Line, Text as SvgText } from "react-native-svg";

import {
  extractPillInfo,
  simulatePKCurve,
  type ExtractionResult,
  type PKCurve,
  type CactusCompleteFunc,
} from "../lib/vision/pillExtractor";
import { lookupDrug } from "../lib/pk/drug_data";
import { ExtractionToPKBridge } from "../components/vision/ExtractionToPKBridge";
import { SARAH_PROFILE } from "../lib/database/sarah_profile";
import { allModelsDownloaded } from "../lib/modelDownload/modelPaths";
import { getGemma4, isModelsReady } from "../lib/cactus/models";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CHART_WIDTH = 320;
const CHART_HEIGHT = 120;
const CHART_PAD_LEFT = 36;
const CHART_PAD_BOTTOM = 24;

// ---------------------------------------------------------------------------
// Demo bottles — pre-canned extractions for reliable demo fallback
// ---------------------------------------------------------------------------

type DemoBottleKey =
  | "atorvastatin-40mg"
  | "metformin-500mg"
  | "sertraline-50mg"
  | "lisinopril-10mg";

const DEMO_BOTTLES: Record<
  DemoBottleKey,
  { drug: string; dose_mg: number; frequency: string }
> = {
  "atorvastatin-40mg": {
    drug: "atorvastatin",
    dose_mg: 40,
    frequency: "once daily at bedtime",
  },
  "metformin-500mg": {
    drug: "metformin",
    dose_mg: 500,
    frequency: "twice daily with meals",
  },
  "sertraline-50mg": {
    drug: "sertraline",
    dose_mg: 50,
    frequency: "once daily in the morning",
  },
  "lisinopril-10mg": {
    drug: "lisinopril",
    dose_mg: 10,
    frequency: "once daily",
  },
};

const DEMO_BOTTLE_KEYS = Object.keys(DEMO_BOTTLES) as DemoBottleKey[];

// ---------------------------------------------------------------------------
// Progress step labels
// ---------------------------------------------------------------------------

type StepKey =
  | "idle"
  | "capturing"
  | "reading"
  | "matched"
  | "simulating"
  | "cascading"
  | "done"
  | "error";

interface Step {
  key: StepKey;
  label: string;
}

const STEPS: Step[] = [
  { key: "capturing", label: "Capturing" },
  { key: "reading", label: "Reading label (Gemma 4)" },
  { key: "matched", label: "Matched" },
  { key: "simulating", label: "Simulating (PK engine)" },
  { key: "cascading", label: "Checking interactions" },
  { key: "done", label: "Done" },
];

// ---------------------------------------------------------------------------
// Sparkline chart (react-native-svg)
// ---------------------------------------------------------------------------

interface SparklineProps {
  curve: PKCurve;
}

function PKSparkline({ curve }: SparklineProps) {
  const { points } = curve;
  const w = CHART_WIDTH - CHART_PAD_LEFT;
  const h = CHART_HEIGHT - CHART_PAD_BOTTOM;

  const pts = points
    .map((p, i) => {
      const x = CHART_PAD_LEFT + (i / (points.length - 1)) * w;
      const y = CHART_PAD_BOTTOM / 2 + (1 - p.concentration) * h;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  // X-axis hour labels: 0h, 6h, 12h, 18h, 24h
  const hourLabels = [0, 6, 12, 18, 24];

  return (
    <Svg width={CHART_WIDTH} height={CHART_HEIGHT}>
      {/* Baseline */}
      <Line
        x1={CHART_PAD_LEFT}
        y1={CHART_PAD_BOTTOM / 2 + h}
        x2={CHART_WIDTH}
        y2={CHART_PAD_BOTTOM / 2 + h}
        stroke="#E4D8C1"
        strokeWidth={1}
      />
      {/* Y-axis */}
      <Line
        x1={CHART_PAD_LEFT}
        y1={CHART_PAD_BOTTOM / 2}
        x2={CHART_PAD_LEFT}
        y2={CHART_PAD_BOTTOM / 2 + h}
        stroke="#E4D8C1"
        strokeWidth={1}
      />
      {/* Curve */}
      <Polyline
        points={pts}
        fill="none"
        stroke="#2F4A3A"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* X-axis labels */}
      {hourLabels.map((hr) => {
        const x = CHART_PAD_LEFT + (hr / 24) * w;
        const y = CHART_PAD_BOTTOM / 2 + h + 14;
        return (
          <SvgText
            key={hr}
            x={x}
            y={y}
            fill="#6B7280"
            fontSize={10}
            textAnchor="middle"
          >
            {`${hr}h`}
          </SvgText>
        );
      })}
      {/* Y-axis label: Cmax */}
      <SvgText
        x={CHART_PAD_LEFT - 4}
        y={CHART_PAD_BOTTOM / 2 + 4}
        fill="#6B7280"
        fontSize={9}
        textAnchor="end"
      >
        Cmax
      </SvgText>
    </Svg>
  );
}

// ---------------------------------------------------------------------------
// Progress pill component
// ---------------------------------------------------------------------------

interface ProgressPillProps {
  currentStep: StepKey;
  matchedLabel?: string;
  elapsedMs?: number;
}

function ProgressPill({
  currentStep,
  matchedLabel,
  elapsedMs,
}: ProgressPillProps) {
  if (currentStep === "idle") return null;
  if (currentStep === "error") {
    return (
      <View style={[styles.pill, styles.pillError]}>
        <Text style={styles.pillText}>Error — see details below</Text>
      </View>
    );
  }

  const activeStep = STEPS.find((s) => s.key === currentStep);
  const isSpinning =
    currentStep === "capturing" ||
    currentStep === "reading" ||
    currentStep === "simulating" ||
    currentStep === "cascading";

  const label =
    currentStep === "matched" && matchedLabel
      ? `Matched: ${matchedLabel}`
      : currentStep === "done" && elapsedMs !== undefined
        ? `Done (${elapsedMs}ms)`
        : (activeStep?.label ?? currentStep);

  return (
    <View style={[styles.pill, currentStep === "done" && styles.pillDone]}>
      {isSpinning && (
        <ActivityIndicator
          size="small"
          color="#2F4A3A"
          style={styles.pillSpinner}
        />
      )}
      <Text style={styles.pillText}>{label}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Main screen
// ---------------------------------------------------------------------------

export function VisionDemo() {
  const [step, setStep] = useState<StepKey>("idle");
  const [extraction, setExtraction] = useState<ExtractionResult | null>(null);
  const [pkCurve, setPkCurve] = useState<PKCurve | null>(null);
  const [matchedLabel, setMatchedLabel] = useState<string>("");
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [useDemoBottle, setUseDemoBottle] = useState(false);
  const [selectedDemo, setSelectedDemo] =
    useState<DemoBottleKey>("atorvastatin-40mg");
  // True once the PK curve step completes — mounts ExtractionToPKBridge.
  const [pkSimReady, setPkSimReady] = useState(false);

  const startTimeRef = useRef<number>(0);

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  const resetState = useCallback(() => {
    setExtraction(null);
    setPkCurve(null);
    setMatchedLabel("");
    setElapsedMs(0);
    setErrorMessage("");
    setPkSimReady(false);
    setStep("idle");
  }, []);

  const handleDrugFound = useCallback(
    (
      drug: string,
      dose_mg: number,
      frequency: string,
      result: ExtractionResult,
    ) => {
      const label = `${drug.charAt(0).toUpperCase() + drug.slice(1)} ${dose_mg}mg`;
      setMatchedLabel(label);
      setStep("matched");
      setExtraction(result);

      const entry = lookupDrug(drug);

      // Always advance to "simulating" then "cascading" → "done",
      // even when the drug is unknown (bridge handles the fallback UI).
      setStep("simulating");
      // Yield to let the "simulating" pill render before CPU work.
      setTimeout(() => {
        if (entry) {
          const curve = simulatePKCurve(
            entry.name,
            dose_mg,
            entry.halfLifeHours,
            entry.tmaxHours,
          );
          setPkCurve(curve);
        }
        // Transition to cascading — ExtractionToPKBridge mounts and runs dispatchTool.
        setStep("cascading");
        setPkSimReady(true);
        setElapsedMs(Date.now() - startTimeRef.current);
        // Bridge computes synchronously; step to done on next tick.
        setTimeout(() => setStep("done"), 80);
      }, 50);
    },
    [],
  );

  // -------------------------------------------------------------------------
  // Demo bottle path
  // -------------------------------------------------------------------------

  const runDemoBottle = useCallback(() => {
    resetState();
    startTimeRef.current = Date.now();
    setStep("capturing");

    setTimeout(() => {
      setStep("reading");
      // Skip Gemma 4 — use canned data
      setTimeout(() => {
        const demo = DEMO_BOTTLES[selectedDemo];
        const fakeResult: ExtractionResult = {
          ok: true,
          label: demo,
          rawResponse: `[demo] ${JSON.stringify(demo)}`,
          parseMethod: "json",
        };
        handleDrugFound(demo.drug, demo.dose_mg, demo.frequency, fakeResult);
      }, 600);
    }, 400);
  }, [selectedDemo, handleDrugFound, resetState]);

  // -------------------------------------------------------------------------
  // Live camera path
  // -------------------------------------------------------------------------

  const runLiveCapture = useCallback(async () => {
    resetState();
    startTimeRef.current = Date.now();

    // Request permissions
    if (Platform.OS !== "web") {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Camera permission required",
          "Please allow camera access in Settings to scan pill bottles.",
        );
        return;
      }
    }

    setStep("capturing");

    const pickerResult = await ImagePicker.launchCameraAsync({
      mediaTypes: "images",
      quality: 0.7,
      allowsEditing: false,
    });

    if (pickerResult.canceled || !pickerResult.assets?.[0]) {
      setStep("idle");
      return;
    }

    const asset = pickerResult.assets[0];
    const imagePath = asset.uri;

    if (!imagePath) {
      setStep("error");
      setErrorMessage("Could not read image. Please try again.");
      return;
    }

    setStep("reading");

    // Use the shared Gemma 4 singleton from models.ts — Cactus only permits
    // one LM instance per process, so VisionDemo must reuse the same handle
    // that useTavril uses, not spin up a second useCactusLM.
    const alreadyOnDisk = await allModelsDownloaded();
    if (!alreadyOnDisk || !isModelsReady()) {
      setStep("error");
      setErrorMessage(
        "Models not ready yet. Finish first-time setup, then try again.",
      );
      return;
    }

    const model = getGemma4();
    const completeFn: CactusCompleteFunc = (params) => model.complete(params);

    const result = await extractPillInfo(imagePath, completeFn);

    if (!result.ok) {
      setStep("error");
      const reasons: Record<string, string> = {
        model_error: "Gemma 4 could not process the image.",
        parse_failed:
          "Could not read a medication label from this photo. Try holding the bottle steadier or use a demo bottle.",
        no_label_detected: "No medication label detected in this photo.",
      };
      setErrorMessage(reasons[result.reason] ?? "Unknown error.");
      return;
    }

    handleDrugFound(
      result.label.drug,
      result.label.dose_mg,
      result.label.frequency,
      result,
    );
  }, [handleDrugFound, resetState]);

  // -------------------------------------------------------------------------
  // Cycle through demo bottles
  // -------------------------------------------------------------------------

  const cycleDemoBottle = useCallback(() => {
    const idx = DEMO_BOTTLE_KEYS.indexOf(selectedDemo);
    const next = DEMO_BOTTLE_KEYS[(idx + 1) % DEMO_BOTTLE_KEYS.length];
    if (next) setSelectedDemo(next);
  }, [selectedDemo]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  const isRunning =
    step === "capturing" ||
    step === "reading" ||
    step === "simulating" ||
    step === "cascading";
  const extractedDrug = extraction?.ok ? extraction.label : null;
  const entry = extractedDrug ? lookupDrug(extractedDrug.drug) : null;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerEyebrow}>THE SCAN</Text>
        <Text style={styles.headerTitle}>A label, read aloud</Text>
        <Text style={styles.headerSub}>
          Point the camera at a bottle — the simulator will illustrate a
          twenty-four hour concentration curve.
        </Text>
      </View>

      {/* Dev toggle — demo bottle mode */}
      <View style={styles.devBanner}>
        <View style={styles.devRow}>
          <Text style={styles.devLabel}>Use demo bottle</Text>
          <Switch
            value={useDemoBottle}
            onValueChange={setUseDemoBottle}
            trackColor={{ true: "#2F4A3A", false: "#E4D8C1" }}
            thumbColor="#FFFFFF"
            accessibilityLabel={
              useDemoBottle
                ? "Demo bottle mode on, tap to disable"
                : "Demo bottle mode off, tap to enable"
            }
            accessibilityRole="switch"
          />
        </View>
        {useDemoBottle && (
          <TouchableOpacity
            onPress={cycleDemoBottle}
            style={styles.cycleButton}
            accessibilityLabel={`Selected demo bottle: ${selectedDemo}. Tap to change.`}
            accessibilityRole="button"
          >
            <Text style={styles.cycleButtonText}>
              {selectedDemo} (tap to change)
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Capture button */}
      <TouchableOpacity
        style={[
          styles.captureButton,
          isRunning && styles.captureButtonDisabled,
        ]}
        onPress={useDemoBottle ? runDemoBottle : runLiveCapture}
        disabled={isRunning}
        activeOpacity={0.8}
        accessibilityLabel={
          isRunning
            ? "Scanning in progress"
            : useDemoBottle
              ? `Run demo with ${selectedDemo}`
              : "Capture pill bottle with camera"
        }
        accessibilityRole="button"
        accessibilityState={{ disabled: isRunning }}
      >
        <Text style={styles.captureIcon}>{useDemoBottle ? "🍶" : "📷"}</Text>
        <Text style={styles.captureLabel}>
          {useDemoBottle ? "Run Demo" : "Capture"}
        </Text>
      </TouchableOpacity>

      {/* Progress pill */}
      <ProgressPill
        currentStep={step}
        matchedLabel={matchedLabel}
        elapsedMs={elapsedMs}
      />

      {/* Error detail */}
      {step === "error" && errorMessage.length > 0 && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMessage}</Text>
          <TouchableOpacity
            onPress={resetState}
            style={styles.retryButton}
            accessibilityLabel="Try again"
            accessibilityRole="button"
          >
            <Text style={styles.retryText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Extraction result card */}
      {extractedDrug &&
        (step === "matched" || step === "simulating" || step === "done") && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Extracted from label</Text>
            <View style={styles.cardRow}>
              <Text style={styles.cardKey}>Drug</Text>
              <Text style={styles.cardValue}>
                {extractedDrug.drug.charAt(0).toUpperCase() +
                  extractedDrug.drug.slice(1)}
              </Text>
            </View>
            <View style={styles.cardRow}>
              <Text style={styles.cardKey}>Dose</Text>
              <Text style={styles.cardValue}>{extractedDrug.dose_mg} mg</Text>
            </View>
            <View style={styles.cardRow}>
              <Text style={styles.cardKey}>Frequency</Text>
              <Text style={styles.cardValue}>{extractedDrug.frequency}</Text>
            </View>
            {extraction?.ok && (
              <Text style={styles.cardMeta}>
                Parsed via {extraction.parseMethod.toUpperCase()}
              </Text>
            )}
          </View>
        )}

      {/* PK curve card — 24h single-drug sparkline */}
      {pkCurve && (step === "cascading" || step === "done") && entry && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>24h plasma concentration</Text>
          <Text style={styles.cardSub}>
            {entry.mechanism} · t½ {pkCurve.halfLifeHours}h · Tmax{" "}
            {pkCurve.tmaxHours}h
          </Text>

          <View style={styles.chartContainer}>
            <PKSparkline curve={pkCurve} />
          </View>

          {/* Stats row */}
          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{pkCurve.tmaxHours}h</Text>
              <Text style={styles.statKey}>Peak (Tmax)</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{pkCurve.halfLifeHours}h</Text>
              <Text style={styles.statKey}>Half-life</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{pkCurve.doseMg}mg</Text>
              <Text style={styles.statKey}>Dose</Text>
            </View>
          </View>
        </View>
      )}

      {/* ExtractionToPKBridge — cascade alerts + multi-drug concentration overlay */}
      {pkSimReady && extractedDrug && (
        <ExtractionToPKBridge
          extractedLabel={extractedDrug}
          profile={SARAH_PROFILE}
        />
      )}

      {/* Wellness disclaimer */}
      <View style={styles.disclaimer}>
        <Text style={styles.disclaimerText}>
          This simulation illustrates pharmacokinetic principles for educational
          purposes only. It does not account for individual variation, renal or
          hepatic function, or drug interactions. Always confirm medication
          timing, dosing, and safety with your provider or pharmacist.
        </Text>
      </View>
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F4EDE0",
  },
  content: {
    padding: 16,
    paddingBottom: 48,
    gap: 16,
  },
  header: {
    alignItems: "center",
    paddingVertical: 8,
    gap: 4,
  },
  headerEyebrow: {
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 1.8,
    color: "#6B5E4F",
    textTransform: "uppercase",
  },
  headerTitle: {
    fontFamily: "Hoefler Text",
    fontSize: 26,
    fontWeight: "400",
    color: "#1F1913",
    letterSpacing: -0.2,
  },
  headerSub: {
    fontFamily: "Hoefler Text",
    fontSize: 14,
    fontStyle: "italic",
    color: "#6B5E4F",
    textAlign: "center",
    lineHeight: 20,
    paddingHorizontal: 16,
  },
  devBanner: {
    backgroundColor: "#FAF5EA",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E4D8C1",
  },
  devRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  devLabel: {
    color: "#9CA3AF",
    fontSize: 13,
    fontWeight: "600",
  },
  cycleButton: {
    marginTop: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: "#E4D8C1",
    borderRadius: 6,
    alignSelf: "flex-start",
  },
  cycleButtonText: {
    color: "#2F4A3A",
    fontSize: 12,
    fontWeight: "600",
  },
  captureButton: {
    backgroundColor: "#2F4A3A",
    borderRadius: 14,
    paddingVertical: 18,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
  },
  captureButtonDisabled: {
    backgroundColor: "#C5D3C2",
    opacity: 0.7,
  },
  captureIcon: {
    fontSize: 22,
  },
  captureLabel: {
    fontSize: 18,
    fontWeight: "700",
    color: "#1F1913",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FAF5EA",
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: "#E4D8C1",
    alignSelf: "center",
    gap: 8,
  },
  pillDone: {
    borderColor: "#2F4A3A",
    backgroundColor: "#C5D3C2",
  },
  pillError: {
    borderColor: "#C25A3E",
    backgroundColor: "#7F1D1D",
  },
  pillSpinner: {
    marginRight: 0,
  },
  pillText: {
    color: "#E5E7EB",
    fontSize: 13,
    fontWeight: "600",
  },
  errorBox: {
    backgroundColor: "#7F1D1D",
    borderRadius: 10,
    padding: 16,
    gap: 12,
  },
  errorText: {
    color: "#FCA5A5",
    fontSize: 14,
    lineHeight: 20,
  },
  retryButton: {
    backgroundColor: "#C25A3E",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignSelf: "flex-start",
  },
  retryText: {
    color: "#1F1913",
    fontWeight: "600",
    fontSize: 13,
  },
  card: {
    backgroundColor: "#FAF5EA",
    borderRadius: 12,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: "#E4D8C1",
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#E5E7EB",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  cardSub: {
    fontSize: 13,
    color: "#9CA3AF",
    marginBottom: 4,
  },
  cardRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  cardKey: {
    fontSize: 13,
    color: "#9CA3AF",
  },
  cardValue: {
    fontSize: 13,
    color: "#E5E7EB",
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "right",
    maxWidth: "65%",
  },
  cardMeta: {
    fontSize: 12,
    color: "#6B7280",
    marginTop: 4,
  },
  chartContainer: {
    alignItems: "center",
    marginVertical: 8,
  },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginTop: 4,
  },
  stat: {
    alignItems: "center",
    gap: 2,
  },
  statValue: {
    fontSize: 16,
    fontWeight: "700",
    color: "#2F4A3A",
  },
  statKey: {
    fontSize: 12,
    color: "#9CA3AF",
  },
  disclaimer: {
    padding: 12,
    backgroundColor: "#FAF5EA",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E4D8C1",
    marginTop: 8,
  },
  disclaimerText: {
    fontSize: 13,
    color: "#9CA3AF",
    lineHeight: 19,
    textAlign: "center",
  },
});
