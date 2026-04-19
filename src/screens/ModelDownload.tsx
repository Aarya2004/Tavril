/**
 * ModelDownload.tsx — first-launch model download screen.
 *
 * Shows three per-model progress cards and an aggregate bar while Cactus
 * downloads the ~1.95 GB of on-device weights. Auto-dismisses when complete.
 *
 * WiFi gating: if the user has the "WiFi only" toggle ON and they are not on
 * WiFi, the download is paused and a waiting state is shown. NetInfo is
 * accessed via the React Native built-in `NetInfo` (available from RN 0.60+
 * via @react-native-community/netinfo). Since that package is not yet in
 * package.json we fall back to a no-op that always allows downloading — this
 * is conservative (downloads proceed on any connection) and can be tightened
 * once netinfo is added.
 *
 * Progress bars use React Native's Animated API (no Reanimated dependency
 * needed — the file spec allows either).
 */

import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from "react";
import {
  View,
  Text,
  Switch,
  StyleSheet,
  SafeAreaView,
  Animated,
  TouchableOpacity,
  ScrollView,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import {
  modelManager,
  DownloadProgress,
  ModelStatus,
  StatusSnapshot,
} from "../lib/modelDownload/modelManager";
import {
  MODELS,
  ModelKey,
  TOTAL_SIZE_BYTES,
} from "../lib/modelDownload/modelPaths";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Props {
  onComplete: () => void;
}

interface ModelProgressState {
  fraction: number;
  bytesDownloaded: number;
  status: ModelStatus;
}

type ProgressMap = Record<ModelKey, ModelProgressState>;
type NetInfoState = {
  type?: string | null;
};

type OptionalNetInfoModule = {
  fetch: () => Promise<NetInfoState>;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatMB(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(0)} MB`;
}

function formatGB(bytes: number): string {
  return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
}

function loadOptionalNetInfo(): OptionalNetInfoModule | null {
  try {
    const globalRequire = (
      globalThis as { require?: (name: string) => unknown }
    ).require;
    if (!globalRequire) return null;

    const mod = globalRequire("@react-native-community/netinfo") as
      | { default?: OptionalNetInfoModule }
      | OptionalNetInfoModule
      | null;
    if (!mod) return null;
    const candidate =
      typeof mod === "object" && "default" in mod
        ? (mod.default ?? null)
        : (mod as OptionalNetInfoModule);
    return candidate && typeof candidate.fetch === "function"
      ? candidate
      : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// ProgressBar — Animated single bar
// ---------------------------------------------------------------------------

interface ProgressBarProps {
  fraction: number;
  color?: string;
  height?: number;
}

function ProgressBar({
  fraction,
  color = "#2F4A3A",
  height = 6,
}: ProgressBarProps) {
  const animatedWidth = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(animatedWidth, {
      toValue: fraction,
      duration: 120,
      useNativeDriver: false,
    }).start();
  }, [fraction, animatedWidth]);

  const widthInterpolated = animatedWidth.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
    extrapolate: "clamp",
  });

  return (
    <View style={[styles.progressTrack, { height }]}>
      <Animated.View
        style={[
          styles.progressFill,
          { width: widthInterpolated, backgroundColor: color, height },
        ]}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------
// ModelCard — per-model download card
// ---------------------------------------------------------------------------

interface ModelCardProps {
  modelKey: ModelKey;
  progressState: ModelProgressState;
}

function ModelCard({ modelKey, progressState }: ModelCardProps) {
  const model = MODELS[modelKey];
  const { fraction, bytesDownloaded, status } = progressState;

  const statusLabel =
    status === "ready"
      ? "Ready"
      : status === "downloading"
        ? `${formatMB(bytesDownloaded)} / ${formatMB(model.sizeBytes)}`
        : status === "error"
          ? "Failed"
          : formatMB(model.sizeBytes);

  const barColor =
    status === "ready" ? "#2F4A3A" : status === "error" ? "#C25A3E" : "#B8893C";

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View>
          <Text style={styles.cardTitle}>{model.displayName}</Text>
          <Text style={styles.cardRole}>{model.role}</Text>
        </View>
        <View style={styles.cardMeta}>
          {status === "ready" && <Text style={styles.checkmark}>&#10003;</Text>}
          {status === "error" && <Text style={styles.errorIcon}>&#33;</Text>}
        </View>
      </View>
      <ProgressBar fraction={fraction} color={barColor} />
      <Text style={styles.cardBytes}>{statusLabel}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// ModelDownload screen
// ---------------------------------------------------------------------------

const MODEL_KEYS: ModelKey[] = ["whisper", "functionGemma", "gemma4"];

const initialProgress = (): ProgressMap =>
  Object.fromEntries(
    MODEL_KEYS.map((key) => [
      key,
      { fraction: 0, bytesDownloaded: 0, status: "missing" as ModelStatus },
    ]),
  ) as ProgressMap;

export function ModelDownload({ onComplete }: Props) {
  const [progressMap, setProgressMap] = useState<ProgressMap>(initialProgress);
  const [wifiOnly, setWifiOnly] = useState(true);
  const [isWaiting, setIsWaiting] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const isMounted = useRef(true);

  // NetInfo is optional in this demo build. If it is unavailable, fail open
  // rather than blocking model downloads.
  const checkIsOnWifi = useCallback(async (): Promise<boolean> => {
    try {
      const netInfo = loadOptionalNetInfo();
      if (!netInfo) return true;
      const state = await netInfo.fetch();
      return state?.type === "wifi" || state?.type === "ethernet";
    } catch {
      return true;
    }
  }, []);

  // Seed UI with models that are already on-device (e.g. re-launches).
  useEffect(() => {
    modelManager.getStatusAll().then((snapshot: StatusSnapshot) => {
      if (!isMounted.current) return;
      setProgressMap((prev) => {
        const next = { ...prev };
        for (const key of MODEL_KEYS) {
          if (snapshot[key] === "ready") {
            next[key] = {
              fraction: 1,
              bytesDownloaded: MODELS[key].sizeBytes,
              status: "ready",
            };
          }
        }
        return next;
      });
    });
  }, []);

  const runDownload = useCallback(async () => {
    if (isRunning) return;

    if (wifiOnly) {
      const onWifi = await checkIsOnWifi();
      if (!onWifi) {
        setIsWaiting(true);
        return;
      }
    }

    setIsWaiting(false);
    setHasError(false);
    setLastError(null);
    setIsRunning(true);

    try {
      await modelManager.downloadAll((progress: DownloadProgress) => {
        if (!isMounted.current) return;
        const status: ModelStatus =
          progress.fraction >= 1 ? "ready" : "downloading";
        setProgressMap((prev) => ({
          ...prev,
          [progress.modelKey]: {
            fraction: progress.fraction,
            bytesDownloaded: progress.bytesDownloaded,
            status,
          },
        }));
      });

      if (!isMounted.current) return;

      // Mark all ready in one pass.
      setProgressMap(
        Object.fromEntries(
          MODEL_KEYS.map((key) => [
            key,
            {
              fraction: 1,
              bytesDownloaded: MODELS[key].sizeBytes,
              status: "ready" as ModelStatus,
            },
          ]),
        ) as ProgressMap,
      );

      // Brief pause so the user sees all bars fill before dismissal.
      setTimeout(() => {
        if (isMounted.current) onComplete();
      }, 600);
    } catch (err) {
      if (!isMounted.current) return;
      setHasError(true);
      setLastError(err instanceof Error ? err.message : String(err));
      // Mark any still-downloading models as errored.
      setProgressMap((prev) => {
        const next = { ...prev };
        for (const key of MODEL_KEYS) {
          if (next[key].status === "downloading") {
            next[key] = { ...next[key], status: "error" };
          }
        }
        return next;
      });
    } finally {
      if (isMounted.current) setIsRunning(false);
    }
  }, [isRunning, wifiOnly, checkIsOnWifi, onComplete]);

  // Start download on mount.
  useEffect(() => {
    runDownload();
    return () => {
      isMounted.current = false;
    };
    // runDownload is stable across initial mount; intentional empty dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Aggregate progress across all models, weighted by size.
  const aggregateFraction = useMemo(() => {
    let totalDownloaded = 0;
    for (const key of MODEL_KEYS) {
      totalDownloaded += progressMap[key].fraction * MODELS[key].sizeBytes;
    }
    return totalDownloaded / TOTAL_SIZE_BYTES;
  }, [progressMap]);

  const aggregatePercent = Math.round(aggregateFraction * 100);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero */}
        <View style={styles.hero}>
          <Text style={styles.logo}>M</Text>
          <Text style={styles.heroTitle}>Preparing Tavril</Text>
          <Text style={styles.heroSubtitle}>
            First-time setup{"\n"}
            Downloading your personal AI models
          </Text>
        </View>

        {/* WiFi toggle */}
        <View style={styles.wifiRow}>
          <View>
            <Text style={styles.wifiLabel}>Download on WiFi only</Text>
            <Text style={styles.wifiSub}>
              Recommended — saves cellular data
            </Text>
          </View>
          <Switch
            value={wifiOnly}
            onValueChange={setWifiOnly}
            trackColor={{ false: "#E4D8C1", true: "#059669" }}
            thumbColor="#FFFFFF"
          />
        </View>

        {/* Waiting for WiFi */}
        {isWaiting && (
          <View style={styles.waitingBox}>
            <Text style={styles.waitingText}>Waiting for WiFi...</Text>
            <Text style={styles.waitingSub}>
              Connect to WiFi or turn off the toggle to download on cellular.
            </Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={runDownload}
              accessibilityRole="button"
              accessibilityLabel="Retry download"
            >
              <Text style={styles.retryButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Error state */}
        {hasError && !isWaiting && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>
              Download interrupted. If "Try Again" keeps failing, use "Force
              clean re-download" — a previous crash may have left partial files
              that Cactus mistakes for a complete download.
            </Text>
            {lastError ? (
              <Text style={styles.errorDetailText}>{lastError}</Text>
            ) : null}
            <TouchableOpacity
              style={styles.retryButton}
              onPress={runDownload}
              accessibilityRole="button"
              accessibilityLabel="Retry download"
            >
              <Text style={styles.retryButtonText}>Try Again</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.retryButton, styles.forceCleanButton]}
              onPress={async () => {
                await modelManager.forceCleanReinstall();
                setProgressMap(initialProgress());
                setHasError(false);
                setLastError(null);
                runDownload();
              }}
              accessibilityRole="button"
              accessibilityLabel="Force clean re-download"
            >
              <Text style={styles.retryButtonText}>
                Force clean re-download
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Aggregate progress */}
        <View style={styles.aggregateSection}>
          <View style={styles.aggregateHeader}>
            <Text style={styles.aggregateLabel}>Overall</Text>
            <Text style={styles.aggregatePercent}>{aggregatePercent}%</Text>
          </View>
          <ProgressBar fraction={aggregateFraction} height={8} />
          <Text style={styles.aggregateSize}>
            {formatGB(TOTAL_SIZE_BYTES)} total
          </Text>
        </View>

        {/* Per-model cards */}
        <View style={styles.cards}>
          {MODEL_KEYS.map((key) => (
            <ModelCard
              key={key}
              modelKey={key}
              progressState={progressMap[key]}
            />
          ))}
        </View>

        {/* Footer note */}
        <Text style={styles.footerNote}>
          Models run entirely on your device. Nothing is sent to the cloud
          unless you choose to share.
        </Text>
      </ScrollView>
    </SafeAreaView>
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
  scrollContent: {
    padding: 24,
    paddingBottom: 40,
  },
  hero: {
    alignItems: "center",
    marginBottom: 32,
    marginTop: 12,
  },
  logo: {
    fontSize: 56,
    fontWeight: "bold",
    color: "#2F4A3A",
    marginBottom: 8,
  },
  heroTitle: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#1F1913",
    marginBottom: 8,
    textAlign: "center",
  },
  heroSubtitle: {
    fontSize: 15,
    color: "#9CA3AF",
    textAlign: "center",
    lineHeight: 22,
  },
  wifiRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FAF5EA",
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  wifiLabel: {
    fontSize: 15,
    fontWeight: "600",
    color: "#F9FAFB",
    marginBottom: 2,
  },
  wifiSub: {
    fontSize: 12,
    color: "#6B7280",
  },
  waitingBox: {
    backgroundColor: "#1E3A5F",
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    alignItems: "center",
  },
  waitingText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#93C5FD",
    marginBottom: 6,
  },
  waitingSub: {
    fontSize: 13,
    color: "#9CA3AF",
    textAlign: "center",
    marginBottom: 14,
    lineHeight: 18,
  },
  errorBox: {
    backgroundColor: "#3B0F0F",
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    alignItems: "center",
  },
  errorText: {
    fontSize: 14,
    color: "#FCA5A5",
    textAlign: "center",
    marginBottom: 14,
    lineHeight: 20,
  },
  errorDetailText: {
    fontSize: 12,
    color: "#FECACA",
    textAlign: "center",
    marginBottom: 12,
    lineHeight: 17,
  },
  retryButton: {
    backgroundColor: "#2F4A3A",
    borderRadius: 8,
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  forceCleanButton: {
    backgroundColor: "#7F1D1D",
    marginTop: 8,
  },
  retryButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1F1913",
  },
  aggregateSection: {
    marginBottom: 24,
  },
  aggregateHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  aggregateLabel: {
    fontSize: 13,
    color: "#9CA3AF",
    fontWeight: "500",
  },
  aggregatePercent: {
    fontSize: 13,
    color: "#2F4A3A",
    fontWeight: "700",
  },
  aggregateSize: {
    fontSize: 11,
    color: "#6B7280",
    marginTop: 4,
    textAlign: "right",
  },
  progressTrack: {
    backgroundColor: "#E4D8C1",
    borderRadius: 4,
    overflow: "hidden",
  },
  progressFill: {
    borderRadius: 4,
  },
  cards: {
    gap: 12,
    marginBottom: 28,
  },
  card: {
    backgroundColor: "#FAF5EA",
    borderRadius: 12,
    padding: 16,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: "#F9FAFB",
    marginBottom: 2,
  },
  cardRole: {
    fontSize: 12,
    color: "#6B7280",
  },
  cardMeta: {
    alignItems: "flex-end",
  },
  checkmark: {
    fontSize: 18,
    color: "#2F4A3A",
    fontWeight: "bold",
  },
  errorIcon: {
    fontSize: 18,
    color: "#C25A3E",
    fontWeight: "bold",
  },
  cardBytes: {
    fontSize: 11,
    color: "#9CA3AF",
    marginTop: 6,
    textAlign: "right",
  },
  footerNote: {
    fontSize: 12,
    color: "#4B5563",
    textAlign: "center",
    lineHeight: 18,
  },
});
