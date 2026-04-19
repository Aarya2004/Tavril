/**
 * DiagOverlay — floating diagnostic panel that traces the pipeline live.
 *
 * Positioned bottom-left as a small FAB; tap to expand into a scrollable
 * panel showing the last 30 events (newest first). Events are color-coded
 * by level: green=ok, yellow=warn, red=error, muted=info.
 *
 * Not shown by default — must be opted in via the isVisible prop or the
 * corner FAB. The goal is to diagnose STT/TTS/model issues during the
 * demo without polluting the rest of the UI.
 */

import React, { useEffect, useState, useCallback } from "react";
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  subscribe,
  getEvents,
  clearDiag,
  emit,
  type DiagEvent,
  type DiagLevel,
} from "../lib/diag/diag";
import { modelManager } from "../lib/modelDownload/modelManager";
import {
  getLastPersistedCaptureUri,
  setUseGemmaAudio,
  isUsingGemmaAudio,
} from "../hooks/useAudioCapture";

function colorFor(level: DiagLevel): string {
  switch (level) {
    case "ok":
      return "#10B981";
    case "warn":
      return "#F59E0B";
    case "error":
      return "#EF4444";
    case "info":
    default:
      return "#9CA3AF";
  }
}

function formatMeta(meta: Record<string, unknown> | undefined): string {
  if (!meta) return "";
  try {
    return JSON.stringify(meta);
  } catch {
    return "[meta-serialize-error]";
  }
}

function formatTime(at: number, base: number): string {
  const delta = at - base;
  if (delta < 0) return "-";
  if (delta < 1000) return `+${delta}ms`;
  return `+${(delta / 1000).toFixed(1)}s`;
}

export function DiagOverlay(): React.ReactElement {
  const [events, setEvents] = useState<DiagEvent[]>(getEvents());
  const [expanded, setExpanded] = useState<boolean>(false);

  useEffect(() => {
    const unsub = subscribe(() => {
      setEvents(getEvents());
    });
    return unsub;
  }, []);

  const errorCount = events.filter((e) => e.level === "error").length;
  const warnCount = events.filter((e) => e.level === "warn").length;
  const baseTime = events.length > 0 ? events[0].at : Date.now();

  const handleClear = useCallback(() => {
    clearDiag();
  }, []);

  const [gemmaAudio, setGemmaAudio] = useState<boolean>(isUsingGemmaAudio());
  const handleToggleGemmaAudio = useCallback(() => {
    const next = !gemmaAudio;
    setUseGemmaAudio(next);
    setGemmaAudio(next);
  }, [gemmaAudio]);

  const [sharing, setSharing] = useState(false);
  const handleShareCapture = useCallback(async () => {
    if (sharing) return;
    const uri = getLastPersistedCaptureUri();
    if (!uri) {
      emit("rec:share_noop", "warn", {
        reason: "no persisted capture yet — record something first",
      });
      return;
    }
    setSharing(true);
    emit("rec:share_open", "info", { uri });
    try {
      // iOS Share.share accepts a file:// URL directly. AirDrop appears in the
      // resulting sheet as long as the URL is a real on-disk file.
      const shareUrl = uri.startsWith("file://") ? uri : `file://${uri}`;
      const result = await Share.share({ url: shareUrl });
      emit("rec:share_done", "ok", {
        action: "action" in result ? result.action : "unknown",
      });
    } catch (err) {
      emit("rec:share_fail", "error", {
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSharing(false);
    }
  }, [sharing]);

  const [nuking, setNuking] = useState(false);
  const handleForceClean = useCallback(async () => {
    if (nuking) return;
    setNuking(true);
    emit("models:force_clean_start", "warn");
    try {
      await modelManager.forceCleanReinstall();
      emit(
        "models:force_clean_ok",
        "ok",
        { next: "force-quit the app and reopen to trigger fresh download" },
      );
    } catch (err) {
      emit("models:force_clean_error", "error", {
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setNuking(false);
    }
  }, [nuking]);

  if (!expanded) {
    return (
      <Pressable
        onPress={() => setExpanded(true)}
        accessibilityRole="button"
        accessibilityLabel="Open diagnostics"
        style={[
          styles.fab,
          errorCount > 0 && styles.fabError,
          warnCount > 0 && errorCount === 0 && styles.fabWarn,
        ]}
      >
        <Text style={styles.fabText}>
          {errorCount > 0
            ? `⚠ ${errorCount}`
            : warnCount > 0
              ? `! ${warnCount}`
              : `${events.length}`}
        </Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.panel} pointerEvents="box-none">
      <View style={styles.header}>
        <Text style={styles.title}>Pipeline trace</Text>
        <View style={styles.headerActions}>
          <Pressable
            onPress={handleToggleGemmaAudio}
            accessibilityLabel="Toggle Gemma 4 audio-in transcription"
          >
            <Text
              style={[
                styles.headerAction,
                gemmaAudio && styles.headerActionActive,
              ]}
            >
              {gemmaAudio ? "gemma ✓" : "gemma"}
            </Text>
          </Pressable>
          <Pressable
            onPress={handleShareCapture}
            accessibilityLabel="Share last captured recording"
            disabled={sharing}
          >
            <Text
              style={[styles.headerAction, sharing && { opacity: 0.5 }]}
            >
              {sharing ? "sharing…" : "share wav"}
            </Text>
          </Pressable>
          <Pressable
            onPress={handleForceClean}
            accessibilityLabel="Force clean model re-download"
            disabled={nuking}
          >
            <Text
              style={[
                styles.headerAction,
                styles.headerActionDanger,
                nuking && { opacity: 0.5 },
              ]}
            >
              {nuking ? "nuking…" : "nuke models"}
            </Text>
          </Pressable>
          <Pressable onPress={handleClear} accessibilityLabel="Clear trace">
            <Text style={styles.headerAction}>clear</Text>
          </Pressable>
          <Pressable
            onPress={() => setExpanded(false)}
            accessibilityLabel="Close diagnostics"
          >
            <Text style={styles.headerAction}>×</Text>
          </Pressable>
        </View>
      </View>
      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        {events.length === 0 ? (
          <Text style={styles.emptyLine}>
            No events yet — press the mic or open a screen to populate.
          </Text>
        ) : (
          events
            .slice()
            .reverse()
            .map((e) => (
              <View key={e.seq} style={styles.row}>
                <Text style={[styles.time, { color: colorFor(e.level) }]}>
                  {formatTime(e.at, baseTime)}
                </Text>
                <View style={styles.rowBody}>
                  <Text style={[styles.event, { color: colorFor(e.level) }]}>
                    {e.event}
                  </Text>
                  {e.meta ? (
                    <Text style={styles.meta} numberOfLines={3}>
                      {formatMeta(e.meta)}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: "absolute",
    left: 12,
    bottom: 24,
    backgroundColor: "rgba(17,24,39,0.92)",
    borderColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 40,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
  },
  fabWarn: {
    borderColor: "#F59E0B",
  },
  fabError: {
    borderColor: "#EF4444",
  },
  fabText: {
    color: "#E5E7EB",
    fontSize: 11,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  panel: {
    position: "absolute",
    left: 8,
    right: 8,
    bottom: 12,
    maxHeight: 360,
    backgroundColor: "rgba(9,14,33,0.96)",
    borderColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    zIndex: 1000,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  title: {
    color: "#E5E7EB",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  headerActions: {
    flexDirection: "row",
    gap: 12,
  },
  headerAction: {
    color: "#9CA3AF",
    fontSize: 12,
  },
  headerActionDanger: {
    color: "#C25A3E",
    fontWeight: "600",
  },
  headerActionActive: {
    color: "#10B981",
    fontWeight: "600",
  },
  list: {
    maxHeight: 320,
  },
  listContent: {
    gap: 4,
  },
  emptyLine: {
    color: "#6B7280",
    fontSize: 11,
    fontStyle: "italic",
    paddingVertical: 8,
  },
  row: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 3,
    borderBottomColor: "rgba(255,255,255,0.04)",
    borderBottomWidth: 1,
  },
  time: {
    fontSize: 10,
    fontVariant: ["tabular-nums"],
    width: 60,
    paddingTop: 1,
  },
  rowBody: {
    flex: 1,
  },
  event: {
    fontSize: 11,
    fontWeight: "600",
  },
  meta: {
    color: "#6B7280",
    fontSize: 10,
    marginTop: 1,
    lineHeight: 14,
  },
});
