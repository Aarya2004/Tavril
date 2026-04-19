/**
 * VisitScribe — top-level screen orchestrating the 3-state visit flow.
 *
 * State machine:
 *   pre_visit → recording → processing → complete
 *
 * Demo mode: uses MOCK_TRANSCRIPT + SARAH_PROFILE.
 * processTranscript() is called synchronously (no network call needed).
 *
 * FUTURE HOOK: Swap MOCK_TRANSCRIPT for live Whisper streaming output.
 * The state machine is unchanged — only the transcript source differs.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View, SafeAreaView } from "react-native";
import { StatusBar } from "expo-status-bar";

import {
  VisitRecorder,
  type RecordingState,
} from "../components/scribe/VisitRecorder";
import { VisitSummary } from "../components/scribe/VisitSummary";
import { Colors } from "../theme";
import {
  processTranscript,
  type TranscriptSummary,
} from "../lib/scribe/transcriptProcessor";
import { DemoModeBadge } from "../components/ui/DemoModeBadge";
import {
  MOCK_TRANSCRIPT,
  MOCK_VISIT_DURATION_SECONDS,
} from "../lib/scribe/mockVisit";
import { SARAH_PROFILE } from "../lib/database/sarah_profile";
import { dispatchTool } from "../lib/tools/dispatcher";
import type { PKSimulationResult } from "../types/pk";

// ---------------------------------------------------------------------------
// Screen state
// ---------------------------------------------------------------------------

type ScribePhase = "pre_visit" | "recording" | "processing" | "complete";

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function VisitScribe(): React.ReactElement {
  const [phase, setPhase] = useState<ScribePhase>("pre_visit");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [summary, setSummary] = useState<TranscriptSummary | null>(null);
  const [savedToRecord, setSavedToRecord] = useState(false);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const processingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Tick timer while recording
  useEffect(() => {
    if (phase === "recording") {
      timerRef.current = setInterval(() => {
        setElapsedSeconds((s) => s + 1);
      }, 1000);
    } else {
      if (timerRef.current !== null) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
    return () => {
      if (timerRef.current !== null) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [phase]);

  // Cancel processing timer on unmount to prevent setState after unmount.
  useEffect(() => {
    return () => {
      if (processingTimerRef.current !== null) {
        clearTimeout(processingTimerRef.current);
        processingTimerRef.current = null;
      }
    };
  }, []);

  const handleStartVisit = useCallback(() => {
    setElapsedSeconds(0);
    setPhase("recording");
  }, []);

  const handleEndVisit = useCallback(() => {
    setPhase("processing");

    // In demo mode: process mock transcript after a short deliberate delay
    // so the user sees the "Analysing visit" state. FUTURE HOOK: await
    // whisperStream.finalise() here instead.
    processingTimerRef.current = setTimeout(() => {
      void (async () => {
        const patientMeds = SARAH_PROFILE.medications.map((m) => m.name);
        const result = processTranscript(MOCK_TRANSCRIPT, patientMeds);

        // Live PK engine call — use the REAL dispatchTool cascade when the
        // extracted drug is modelled by the PK engine. For drugs outside the
        // engine (e.g. tramadol currently), dispatchTool returns an empty
        // cascade; we fall back to `result.conflicts` rendered by
        // VisitSummary. This keeps the hardcoded "tramadol + sertraline"
        // demo working while also propagating live rule output when it exists.
        const firstDrug = result.drugs[0];
        let cascadeAlerts: PKSimulationResult["cascadeAlerts"] | undefined;
        if (firstDrug) {
          try {
            const dispatchResult = await dispatchTool(
              "model_interaction",
              {
                substance: firstDrug.name,
                dose: firstDrug.dose,
              },
              SARAH_PROFILE,
            );
            const simResult = dispatchResult.result as PKSimulationResult;
            if (simResult?.cascadeAlerts?.length > 0) {
              cascadeAlerts = simResult.cascadeAlerts;
            }
          } catch {
            // dispatchTool never throws today, but guard defensively so a
            // future exception path doesn't wipe out the mock-only summary.
          }
        }

        const finalSummary: TranscriptSummary = {
          ...result,
          cascadeAlerts,
        };

        setSummary(finalSummary);
        setPhase("complete");
      })();
    }, 2200);
  }, []);

  const handleSave = useCallback(() => {
    // FUTURE HOOK: persist summary to health profile store.
    setSavedToRecord(true);
  }, []);

  const recordingState: RecordingState =
    phase === "recording"
      ? "recording"
      : phase === "processing"
        ? "processing"
        : "pre_visit";

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.content}>
        {phase !== "complete" && (
          <VisitRecorder
            state={recordingState}
            onStartVisit={handleStartVisit}
            onEndVisit={handleEndVisit}
            elapsedSeconds={elapsedSeconds}
          />
        )}
        {phase === "complete" && summary !== null && (
          <VisitSummary
            summary={summary}
            visitDurationSeconds={MOCK_VISIT_DURATION_SECONDS}
            onSave={handleSave}
          />
        )}
      </View>

      {/* Demo mode badge — bottom-right, muted */}
      <DemoModeBadge screenId="VisitScribe" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg.app,
  },
  content: {
    flex: 1,
  },
});
