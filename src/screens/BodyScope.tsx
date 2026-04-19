/**
 * BodyScope — the prediction model in the patient's hands.
 *
 * "This is Maya's body, 24 hours, right now."
 *
 * Layout (top to bottom):
 *   1. Header + patient context strip
 *   2. MultiTrackChart — stacked 24h SVG timeline (drug conc + 4 physio tracks)
 *   3. InterventionSlider — draggable dose-time handles
 *   4. CalibrationPanel — shrinkage rings + self-correction diary
 *
 * Delta gap at 14:00h on glucose track: tap opens the "Why?" drawer explaining
 * the unlogged meal that pushed observed glucose 30 mg/dL above predicted.
 *
 * Dragging atorvastatin handle from 10pm → 8pm triggers recomputeWithAtorvastatinAt()
 * and all tracks re-render with new predictions.
 *
 * Wellness framing throughout: every predictive statement is softened.
 */

import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Colors, Radius, Shadow, Spacing, Typography } from "../theme";
import { DemoModeBadge } from "../components/ui/DemoModeBadge";
import {
  BODILY_TRACKS,
  BodilyTrack,
  CALIBRATION_PARAMS,
  DRUG_CURVES,
  DrugConcentration,
  SELF_CORRECTION_LOG,
  blendMockWithPDTC,
  recomputeWithAtorvastatinAt,
} from "../components/bodyscope/mockData";
import { MultiTrackChart } from "../components/bodyscope/MultiTrackChart";
import { InterventionSlider } from "../components/bodyscope/InterventionSlider";
import { CalibrationPanel } from "../components/bodyscope/CalibrationPanel";
import type { PDTCHookReturn } from "../hooks/usePDTC";

// ---------------------------------------------------------------------------
// PDTC state vector layout (see src/lib/algorithms/pdtc.ts).
//   x = [g1, c1, g2, c2, g3, c3, θ0, θ1, θ2, θ3]
// With n_drugs = 3 (metformin, lisinopril, atorvastatin), θ starts at index 6
// and is a 4-vector of log-space multipliers [log_ka, log_V, log_ke, log_CYP].
// ---------------------------------------------------------------------------
const THETA_START_INDEX = 6;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const { width: SCREEN_WIDTH } = Dimensions.get("window");

// ---------------------------------------------------------------------------
// "Why?" drawer — explains the glucose delta gap at 2pm
// ---------------------------------------------------------------------------

interface WhyDrawerProps {
  visible: boolean;
  track: BodilyTrack | null;
  tHour: number;
  onClose: () => void;
}

function WhyDrawer({
  visible,
  track,
  tHour,
  onClose,
}: WhyDrawerProps): React.ReactElement {
  const slideAnim = useRef(new Animated.Value(300)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 0,
          damping: 20,
          stiffness: 220,
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 300,
          damping: 20,
          stiffness: 220,
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, slideAnim, backdropOpacity]);

  const hourLabel = tHour === 14 ? "2:00 pm" : `${tHour}:00`;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.drawerOverlay}>
        <Animated.View
          style={[styles.drawerBackdrop, { opacity: backdropOpacity }]}
        >
          <TouchableOpacity
            style={{ flex: 1 }}
            onPress={onClose}
            activeOpacity={1}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.drawerSheet,
            { transform: [{ translateY: slideAnim }] },
          ]}
        >
          {/* Drag handle */}
          <View style={styles.drawerHandle} />

          <Text style={styles.drawerTitle}>Why did this diverge?</Text>
          <Text style={styles.drawerTimestamp}>
            {track?.label ?? "Track"} — {hourLabel}
          </Text>

          <View style={styles.drawerDivider} />

          <View style={styles.drawerSection}>
            <View style={styles.drawerBullet}>
              <View
                style={[
                  styles.drawerDot,
                  { backgroundColor: Colors.semantic.warning },
                ]}
              />
              <Text style={styles.drawerBulletText}>
                Observed glucose was ~30 mg/dL above the simulation&apos;s
                estimated range at 2:00 pm.
              </Text>
            </View>
            <View style={styles.drawerBullet}>
              <View
                style={[
                  styles.drawerDot,
                  { backgroundColor: Colors.accent.cyan },
                ]}
              />
              <Text style={styles.drawerBulletText}>
                Most likely cause: an unlogged meal or snack raised blood sugar
                faster than Metformin&apos;s estimated suppression could
                counteract.
              </Text>
            </View>
            <View style={styles.drawerBullet}>
              <View
                style={[
                  styles.drawerDot,
                  { backgroundColor: Colors.semantic.success },
                ]}
              />
              <Text style={styles.drawerBulletText}>
                Tavril just updated its posterior — tomorrow&apos;s simulation
                will account for this meal pattern. Prediction accuracy improves
                with each cycle.
              </Text>
            </View>
          </View>

          <View style={styles.drawerInsightBox}>
            <Text style={styles.drawerInsightLabel}>
              Model correction applied
            </Text>
            <Text style={styles.drawerInsightValue}>
              −11% posterior uncertainty
            </Text>
            <Text style={styles.drawerInsightSub}>
              Metformin EC50 parameter updated from observed glucose response
            </Text>
          </View>

          <Text style={styles.drawerWellness}>
            This simulation is educational. It does not constitute medical
            advice. Discuss glucose patterns with your provider.
          </Text>

          <TouchableOpacity style={styles.drawerCloseBtn} onPress={onClose}>
            <Text style={styles.drawerCloseBtnText}>Got it</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Intervention change toast
// ---------------------------------------------------------------------------

interface InterventionToastProps {
  message: string;
  visible: boolean;
}

function InterventionToast({
  message,
  visible,
}: InterventionToastProps): React.ReactElement {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(12)).current;

  React.useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(opacity, {
          toValue: 1,
          damping: 18,
          stiffness: 260,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          damping: 18,
          stiffness: 260,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 12,
          damping: 18,
          stiffness: 260,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, opacity, translateY]);

  return (
    <Animated.View
      style={[styles.toast, { opacity, transform: [{ translateY }] }]}
      pointerEvents="none"
    >
      <Text style={styles.toastText}>{message}</Text>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// BodyScope
// ---------------------------------------------------------------------------

interface BodyScopeProps {
  /**
   * Optional PDTC hook for live twin calibration. When provided and
   * `nObservations > 0`, drug curves are blended with personalised θ
   * multipliers instead of population defaults. When absent OR uncalibrated,
   * the screen falls back to the deterministic mock — same shape as before,
   * keeping the DemoModeBadge honest.
   */
  pdtcHook?: PDTCHookReturn;
}

export function BodyScope({
  pdtcHook,
}: BodyScopeProps = {}): React.ReactElement {
  // Derive a primitive PDTC snapshot so memos below only recompute when the
  // relevant numbers actually change — not on every unrelated hook re-render.
  const pdtcSnapshot = useMemo(() => {
    if (!pdtcHook) {
      return { nObservations: 0, thetaMultipliers: [1, 1, 1, 1] as const };
    }
    const { state, nObservations } = pdtcHook.pdtcState;
    // x is a Float64Array — guard against shorter-than-expected layouts.
    if (state.x.length < THETA_START_INDEX + 4) {
      return { nObservations: 0, thetaMultipliers: [1, 1, 1, 1] as const };
    }
    return {
      nObservations,
      thetaMultipliers: [
        Math.exp(state.x[THETA_START_INDEX] ?? 0),
        Math.exp(state.x[THETA_START_INDEX + 1] ?? 0),
        Math.exp(state.x[THETA_START_INDEX + 2] ?? 0),
        Math.exp(state.x[THETA_START_INDEX + 3] ?? 0),
      ] as const,
    };
  }, [pdtcHook]);

  // Blended drug curves — combines DRUG_CURVES with live PDTC θ multipliers
  // when calibrated, or passes through mock when uncalibrated.
  const blendedInitial = useMemo(
    () => blendMockWithPDTC(DRUG_CURVES, pdtcSnapshot),
    [pdtcSnapshot],
  );

  // Chart data — can be swapped out on intervention drag
  const [drugCurves, setDrugCurves] =
    useState<DrugConcentration[]>(blendedInitial);
  const [tracks, setTracks] = useState(BODILY_TRACKS);

  // While the slider has overridden curves with a local recompute, we suspend
  // the PDTC blend so the user's intervention stays visible.
  const sliderOverrideRef = useRef(false);

  React.useEffect(() => {
    if (sliderOverrideRef.current) return;
    setDrugCurves(blendedInitial);
  }, [blendedInitial]);

  // Delta tap drawer
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [drawerTrack, setDrawerTrack] = useState<BodilyTrack | null>(null);
  const [drawerHour, setDrawerHour] = useState(14);

  // Intervention toast
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Chart width (passed down to InterventionSlider for handle alignment)
  const [chartWidth, setChartWidth] = useState(SCREEN_WIDTH);

  // Header entrance animation
  const headerOpacity = useRef(new Animated.Value(0)).current;
  const headerTranslateY = useRef(new Animated.Value(-12)).current;

  React.useEffect(() => {
    Animated.parallel([
      Animated.timing(headerOpacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
      Animated.spring(headerTranslateY, {
        toValue: 0,
        damping: 20,
        stiffness: 220,
        useNativeDriver: true,
      }),
    ]).start();
  }, [headerOpacity, headerTranslateY]);

  const handleDeltaTap = useCallback((track: BodilyTrack, tHour: number) => {
    setDrawerTrack(track);
    setDrawerHour(tHour);
    setDrawerVisible(true);
  }, []);

  const handleDrawerClose = useCallback(() => {
    setDrawerVisible(false);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setToastVisible(true);
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastVisible(false), 2800);
  }, []);

  // Cleanup toast timer on unmount to prevent setState after unmount.
  React.useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  const handleInterventionChange = useCallback(
    (drugName: string, newDoseHour: number) => {
      if (drugName === "Atorvastatin") {
        const { drugs, tracks: newTracks } =
          recomputeWithAtorvastatinAt(newDoseHour);
        // Freeze the PDTC blend while the user is inspecting an override —
        // the next live update would otherwise overwrite their intervention.
        sliderOverrideRef.current = true;
        setDrugCurves(drugs);
        setTracks(newTracks);

        const hourLabel =
          newDoseHour === 22
            ? "10pm (default)"
            : newDoseHour < 12
              ? `${newDoseHour}am`
              : newDoseHour === 12
                ? "12pm"
                : `${newDoseHour - 12}pm`;

        showToast(`Atorvastatin shifted to ${hourLabel} — simulation updated`);
      } else {
        showToast(`${drugName} timing updated — estimated consequence shown`);
      }
    },
    [showToast],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        onLayout={(e) => setChartWidth(e.nativeEvent.layout.width)}
        stickyHeaderIndices={[0]}
      >
        {/* ── Sticky header ── */}
        <Animated.View
          style={[
            styles.header,
            {
              opacity: headerOpacity,
              transform: [{ translateY: headerTranslateY }],
            },
          ]}
        >
          <View style={styles.headerContent}>
            <View>
              <Text style={styles.headerTitle}>The body, observed</Text>
              <Text style={styles.headerSubtitle}>Maya · past 24 hours</Text>
            </View>
            <View style={styles.headerBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveBadgeText}>
                {pdtcSnapshot.nObservations > 0 ? "LIVE TWIN" : "LIVE SIM"}
              </Text>
            </View>
          </View>

          {/* Patient context strip — "Calibration" reflects live PDTC state
              when the hook is mounted so the DemoModeBadge stays accurate. */}
          <View style={styles.contextStrip}>
            {[
              { label: "Drugs", value: "4 active" },
              {
                label: "Calibration",
                value:
                  pdtcSnapshot.nObservations > 0
                    ? `${pdtcSnapshot.nObservations} obs`
                    : "3 / 4 params",
              },
              { label: "Last gap", value: "14:00h" },
              { label: "Model age", value: "18 days" },
            ].map(({ label, value }) => (
              <View key={label} style={styles.contextItem}>
                <Text style={styles.contextLabel}>{label}</Text>
                <Text style={styles.contextValue}>{value}</Text>
              </View>
            ))}
          </View>
        </Animated.View>

        {/* ── Multi-track chart ── */}
        <View
          style={styles.chartSection}
          onLayout={(e) => setChartWidth(e.nativeEvent.layout.width)}
        >
          <MultiTrackChart
            tracks={tracks}
            drugCurves={drugCurves}
            onDeltaTap={handleDeltaTap}
            trackHeight={110}
            drugTrackHeight={130}
          />
        </View>

        {/* ── Intervention slider ── */}
        <InterventionSlider
          drugCurves={drugCurves}
          timelineWidth={chartWidth}
          onInterventionChange={handleInterventionChange}
          style={styles.interventionSlider}
        />

        {/* ── Calibration panel ── */}
        <CalibrationPanel
          params={CALIBRATION_PARAMS}
          selfCorrectionLog={SELF_CORRECTION_LOG}
          style={styles.calibrationPanel}
        />

        {/* Bottom safe area padding */}
        <View style={styles.bottomPad} />
      </ScrollView>

      {/* ── "Why?" drawer ── */}
      <WhyDrawer
        visible={drawerVisible}
        track={drawerTrack}
        tHour={drawerHour}
        onClose={handleDrawerClose}
      />

      {/* ── Intervention toast ── */}
      <InterventionToast message={toastMessage} visible={toastVisible} />

      {/* Demo mode badge — bottom-right, muted */}
      <DemoModeBadge screenId="BodyScope" />
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.bg.app,
  },
  scroll: {
    flex: 1,
  },

  // Header
  header: {
    backgroundColor: Colors.bg.app,
    borderBottomWidth: 1,
    borderBottomColor: Colors.bg.border,
    paddingTop: Spacing.md,
  },
  headerContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  headerTitle: {
    fontFamily: Typography.family.display,
    fontSize: 24,
    fontWeight: Typography.weight.regular,
    color: Colors.text.primary,
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    fontFamily: Typography.family.display,
    fontSize: 13,
    fontStyle: "italic",
    color: Colors.text.muted,
    marginTop: 2,
  },
  headerBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    backgroundColor: Colors.semantic.successFaint,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: `${Colors.semantic.success}44`,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.semantic.success,
  },
  liveBadgeText: {
    fontSize: 9,
    fontWeight: Typography.weight.bold,
    color: Colors.semantic.success,
    letterSpacing: 1,
  },
  contextStrip: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: Colors.bg.border,
  },
  contextItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: Spacing.sm,
    borderRightWidth: 1,
    borderRightColor: Colors.bg.border,
  },
  contextLabel: {
    fontSize: 9,
    color: Colors.text.muted,
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  contextValue: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.secondary,
    marginTop: 2,
  },

  // Chart
  chartSection: {
    backgroundColor: Colors.bg.app,
  },

  // Intervention slider
  interventionSlider: {
    marginTop: 0,
  },

  // Calibration panel
  calibrationPanel: {
    marginTop: 0,
  },

  // Bottom padding
  bottomPad: {
    height: Spacing.xxxl,
  },

  // "Why?" drawer
  drawerOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  drawerBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  drawerSheet: {
    backgroundColor: Colors.bg.elevated,
    borderTopLeftRadius: Radius.xxl,
    borderTopRightRadius: Radius.xxl,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.section,
    paddingHorizontal: Spacing.xl,
    ...Shadow.lg,
    borderTopWidth: 1,
    borderTopColor: Colors.bg.border,
  },
  drawerHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.text.muted,
    alignSelf: "center",
    marginBottom: Spacing.lg,
  },
  drawerTitle: {
    fontSize: Typography.size.subheading,
    fontWeight: Typography.weight.bold,
    color: Colors.text.primary,
    letterSpacing: Typography.tracking.tight,
  },
  drawerTimestamp: {
    fontSize: Typography.size.caption,
    color: Colors.text.muted,
    marginTop: 2,
    marginBottom: Spacing.md,
  },
  drawerDivider: {
    height: 1,
    backgroundColor: Colors.bg.border,
    marginBottom: Spacing.md,
  },
  drawerSection: {
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  drawerBullet: {
    flexDirection: "row",
    gap: Spacing.sm,
    alignItems: "flex-start",
  },
  drawerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 4,
    flexShrink: 0,
  },
  drawerBulletText: {
    flex: 1,
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    lineHeight: 20,
  },
  drawerInsightBox: {
    backgroundColor: Colors.accent.cyanFaint,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: `${Colors.accent.cyan}33`,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  drawerInsightLabel: {
    fontSize: Typography.size.micro,
    color: Colors.accent.cyan,
    fontWeight: Typography.weight.semibold,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  drawerInsightValue: {
    fontSize: Typography.size.bodyLg,
    fontWeight: Typography.weight.bold,
    color: Colors.text.primary,
    marginTop: 2,
  },
  drawerInsightSub: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    marginTop: 3,
  },
  drawerWellness: {
    fontSize: Typography.size.micro,
    color: Colors.text.muted,
    fontStyle: "italic",
    textAlign: "center",
    marginBottom: Spacing.md,
  },
  drawerCloseBtn: {
    backgroundColor: Colors.accent.cyanFaint,
    borderRadius: Radius.full,
    paddingVertical: Spacing.md,
    alignItems: "center",
    borderWidth: 1,
    borderColor: `${Colors.accent.cyan}44`,
  },
  drawerCloseBtnText: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
    color: Colors.accent.cyan,
  },

  // Toast
  toast: {
    position: "absolute",
    bottom: Spacing.section,
    left: Spacing.xl,
    right: Spacing.xl,
    backgroundColor: Colors.bg.elevated,
    borderRadius: Radius.full,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.bg.border,
    ...Shadow.md,
  },
  toastText: {
    fontSize: Typography.size.caption,
    color: Colors.text.secondary,
    textAlign: "center",
  },
});
