/**
 * VitalsPanel.tsx — Live display of 5 voice biomarker cards.
 *
 * Wellness framing throughout. No diagnostic language.
 * Oura-ring-style ring indicators for each metric.
 * Signal quality badge shown per card.
 */

import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Animated,
  TouchableOpacity,
} from "react-native";
import type { VoiceBiomarker } from "../../lib/voiceVitals/biomarkerEstimator";

// ============================================================================
// Types
// ============================================================================

interface VitalsPanelProps {
  biomarkers: VoiceBiomarker[];
  /** Whether a recording session is actively in progress. */
  isRecording: boolean;
  /** Overall session confidence [0,1]. */
  overallConfidence: number;
  /** Called when user taps "PK Correlation" button. */
  onShowPKCorrelation: () => void;
}

// ============================================================================
// Constants — theme tokens (matches existing Oura/Whoop aesthetic)
// ============================================================================

const COLORS = {
  bg: "#F4EDE0",
  card: "#FAF5EA",
  cardBorder: "#E4D8C1",
  accent: "#2F4A3A", // Tavril green
  accentDim: "#C5D3C2",
  text: "#FFFFFF",
  textMuted: "#9CA3AF",
  textDim: "#6B7280",
  trendUp: "#34D399",
  trendDown: "#F87171",
  trendNeutral: "#9CA3AF",
  warningBg: "#78350F",
  warningText: "#FCD34D",
  ring: "#FAF5EA",
  ringFill: "#2F4A3A",
  ringFillLow: "#6B7280",
};

const ICONS: Record<string, string> = {
  speech_rate: "🎵",
  pitch_variability: "🎶",
  respiration_rate: "🫁",
  voice_clarity: "🔊",
  speech_smoothness: "💨",
};

// ============================================================================
// Sub-components
// ============================================================================

interface RingProps {
  /** Progress fraction [0, 1]. */
  progress: number;
  size: number;
  strokeWidth: number;
  color: string;
}

/**
 * Simple circular progress ring using border-radius trick.
 * Avoids react-native-svg dependency for this simple use case.
 */
function ProgressRing({
  progress,
  size,
  strokeWidth,
  color,
}: RingProps): React.ReactElement {
  const clamped = Math.max(0, Math.min(1, progress));
  const inner = size - strokeWidth * 2;
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* Background ring */}
      <View
        style={{
          position: "absolute",
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: strokeWidth,
          borderColor: COLORS.ring,
        }}
      />
      {/* Fill arc — approximate with opacity scaling on a colored ring */}
      <View
        style={{
          position: "absolute",
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: strokeWidth,
          borderColor: color,
          opacity: 0.2 + clamped * 0.8,
        }}
      />
      {/* Inner fill showing the percentage */}
      <View
        style={{
          width: inner,
          height: inner,
          borderRadius: inner / 2,
          backgroundColor: COLORS.card,
          alignItems: "center",
          justifyContent: "center",
        }}
      />
    </View>
  );
}

interface TrendBadgeProps {
  trendPercent: number;
}

function TrendBadge({
  trendPercent,
}: TrendBadgeProps): React.ReactElement | null {
  if (trendPercent === 0) return null;
  const isUp = trendPercent > 0;
  const color = isUp ? COLORS.trendUp : COLORS.trendDown;
  const arrow = isUp ? "↑" : "↓";
  return (
    <View style={[styles.trendBadge, { borderColor: color }]}>
      <Text style={[styles.trendText, { color }]}>
        {arrow} {Math.abs(trendPercent)}%
      </Text>
    </View>
  );
}

interface BiomarkerCardProps {
  marker: VoiceBiomarker;
  index: number;
}

function BiomarkerCard({
  marker,
  index,
}: BiomarkerCardProps): React.ReactElement {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 400,
        delay: index * 80,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 400,
        delay: index * 80,
        useNativeDriver: true,
      }),
    ]).start();
  }, [fadeAnim, slideAnim, index]);

  const ringColor =
    marker.confidence > 0.5 ? COLORS.ringFill : COLORS.ringFillLow;
  const icon = ICONS[marker.key] ?? "📊";

  // Normalize value to [0,1] for ring display based on expected ranges
  const ringProgress =
    marker.key === "voice_clarity" || marker.key === "speech_smoothness"
      ? marker.value / 100
      : marker.confidence;

  return (
    <Animated.View
      style={[
        styles.card,
        { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
      ]}
    >
      <View style={styles.cardLeft}>
        <ProgressRing
          progress={ringProgress}
          size={48}
          strokeWidth={4}
          color={ringColor}
        />
        <View style={[styles.iconOverlay]}>
          <Text style={styles.cardIcon}>{icon}</Text>
        </View>
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.cardLabel}>{marker.label}</Text>
        <View style={styles.cardValueRow}>
          {marker.value > 0 ? (
            <>
              <Text style={styles.cardValue}>{marker.value}</Text>
              <Text style={styles.cardUnit}> {marker.unit}</Text>
            </>
          ) : (
            <Text style={styles.cardNoData}>Measuring…</Text>
          )}
        </View>
        <Text style={styles.cardDescription} numberOfLines={2}>
          {marker.description}
        </Text>
      </View>

      <View style={styles.cardRight}>
        <TrendBadge trendPercent={marker.trendPercent} />
        {marker.confidence > 0 && (
          <Text style={styles.confidenceLabel}>
            {Math.round(marker.confidence * 100)}% signal
          </Text>
        )}
      </View>
    </Animated.View>
  );
}

// ============================================================================
// Main component
// ============================================================================

export function VitalsPanel({
  biomarkers,
  isRecording,
  overallConfidence,
  onShowPKCorrelation,
}: VitalsPanelProps): React.ReactElement {
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (isRecording) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.06,
            duration: 600,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 600,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    } else {
      pulseAnim.setValue(1);
      return undefined;
    }
  }, [isRecording, pulseAnim]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={styles.header}>
        <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
          <View
            style={[styles.statusDot, isRecording && styles.statusDotActive]}
          />
        </Animated.View>
        <Text style={styles.headerTitle}>The voice, observed</Text>
        {overallConfidence > 0 && (
          <Text style={styles.headerConfidence}>
            {Math.round(overallConfidence * 100)}% confidence
          </Text>
        )}
      </View>

      {/* Bias disclosure — shown on every session per compliance spec */}
      <View style={styles.biasNotice}>
        <Text style={styles.biasNoticeText}>
          Voice analysis has known accuracy limitations across accents,
          languages, and vocal traits. Tavril tracks YOUR baseline — not
          compares you to populations.
        </Text>
      </View>

      {/* Biomarker cards */}
      {biomarkers.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyStateText}>
            {isRecording
              ? "Analyzing your voice…"
              : "Say anything for 10 seconds to see your voice patterns."}
          </Text>
        </View>
      ) : (
        biomarkers.map((marker, i) => (
          <BiomarkerCard key={marker.key} marker={marker} index={i} />
        ))
      )}

      {/* PK Correlation button — only shown when we have data */}
      {biomarkers.length > 0 && (
        <TouchableOpacity
          style={styles.pkButton}
          onPress={onShowPKCorrelation}
          accessibilityRole="button"
          accessibilityLabel="Show PK correlation overlay"
        >
          <Text style={styles.pkButtonText}>PK Correlation</Text>
          <Text style={styles.pkButtonSub}>
            Voice patterns vs drug concentration
          </Text>
        </TouchableOpacity>
      )}

      {/* Mandatory wellness footer */}
      <View style={styles.footer}>
        <Text style={styles.footerText}>
          Educational only. These acoustic observations are not medical advice
          or diagnosis. Discuss patterns with your prescriber.
        </Text>
      </View>
    </ScrollView>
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
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
    gap: 8,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.textDim,
  },
  statusDotActive: {
    backgroundColor: COLORS.accent,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.text,
  },
  headerConfidence: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  biasNotice: {
    backgroundColor: COLORS.accentDim,
    borderRadius: 8,
    padding: 10,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  biasNoticeText: {
    fontSize: 11,
    color: COLORS.accent,
    lineHeight: 16,
  },
  emptyState: {
    paddingVertical: 40,
    alignItems: "center",
  },
  emptyStateText: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: "center",
    lineHeight: 20,
  },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: 14,
    marginBottom: 10,
    gap: 12,
  },
  cardLeft: {
    position: "relative",
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  iconOverlay: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  cardIcon: {
    fontSize: 18,
  },
  cardBody: {
    flex: 1,
    gap: 2,
  },
  cardLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.text,
  },
  cardValueRow: {
    flexDirection: "row",
    alignItems: "baseline",
  },
  cardValue: {
    fontSize: 22,
    fontWeight: "700",
    color: COLORS.accent,
  },
  cardUnit: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
  cardNoData: {
    fontSize: 14,
    color: COLORS.textDim,
    fontStyle: "italic",
  },
  cardDescription: {
    fontSize: 11,
    color: COLORS.textMuted,
    lineHeight: 15,
    marginTop: 2,
  },
  cardRight: {
    alignItems: "flex-end",
    gap: 6,
    minWidth: 70,
  },
  trendBadge: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  trendText: {
    fontSize: 11,
    fontWeight: "600",
  },
  confidenceLabel: {
    fontSize: 10,
    color: COLORS.textDim,
  },
  pkButton: {
    backgroundColor: COLORS.accentDim,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.accent,
    padding: 16,
    alignItems: "center",
    marginTop: 8,
    marginBottom: 16,
  },
  pkButtonText: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.accent,
  },
  pkButtonSub: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  footer: {
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.cardBorder,
  },
  footerText: {
    fontSize: 11,
    color: COLORS.textDim,
    textAlign: "center",
    lineHeight: 16,
  },
});
