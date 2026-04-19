import React, { useMemo } from "react";
import { View, Text, StyleSheet, Dimensions } from "react-native";
import Svg, { Line, Circle } from "react-native-svg";
import { VoiceMetrics as VoiceMetricsType } from "../types";

interface VoiceMetricsProps {
  currentMetrics: VoiceMetricsType | null;
  historicalMetrics: VoiceMetricsType[];
  baseline?: {
    avgSpeakingRate: number;
    avgPitch: number;
    avgEnergy: number;
  };
}

function MiniChart({
  data,
  color,
  height = 40,
  width = 120,
}: {
  data: number[];
  color: string;
  height?: number;
  width?: number;
}) {
  if (data.length < 2) {
    return (
      <View style={[styles.miniChart, { width, height }]}>
        <Text style={styles.noData}>--</Text>
      </View>
    );
  }

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  const points = data.map((value, index) => ({
    x: (index / (data.length - 1)) * width,
    y: height - ((value - min) / range) * (height - 10) - 5,
  }));

  const pathData = points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
    .join(" ");

  return (
    <Svg width={width} height={height}>
      {/* Line */}
      <Line
        x1={0}
        y1={height - 1}
        x2={width}
        y2={height - 1}
        stroke="#E4D8C1"
        strokeWidth={1}
      />
      {points.map((point, index) => (
        <React.Fragment key={index}>
          {index > 0 && (
            <Line
              x1={points[index - 1].x}
              y1={points[index - 1].y}
              x2={point.x}
              y2={point.y}
              stroke={color}
              strokeWidth={2}
            />
          )}
        </React.Fragment>
      ))}
      {/* Current point */}
      <Circle
        cx={points[points.length - 1].x}
        cy={points[points.length - 1].y}
        r={4}
        fill={color}
      />
    </Svg>
  );
}

function MetricCard({
  label,
  value,
  unit,
  icon,
  color,
  trend,
  historicalData,
}: {
  label: string;
  value: number | null;
  unit: string;
  icon: string;
  color: string;
  trend?: "up" | "down" | "stable";
  historicalData: number[];
}) {
  const trendIcon = trend === "up" ? "↑" : trend === "down" ? "↓" : "→";
  const trendColor =
    trend === "up" ? "#2F4A3A" : trend === "down" ? "#C25A3E" : "#9CA3AF";

  return (
    <View style={styles.metricCard}>
      <View style={styles.metricHeader}>
        <Text style={styles.metricIcon}>{icon}</Text>
        <Text style={styles.metricLabel}>{label}</Text>
        {trend && (
          <Text style={[styles.trendIcon, { color: trendColor }]}>
            {trendIcon}
          </Text>
        )}
      </View>
      <View style={styles.metricBody}>
        <Text style={[styles.metricValue, { color }]}>
          {value !== null ? value.toFixed(1) : "--"}
        </Text>
        <Text style={styles.metricUnit}>{unit}</Text>
      </View>
      <MiniChart data={historicalData} color={color} />
    </View>
  );
}

export function VoiceMetrics({
  currentMetrics,
  historicalMetrics,
  baseline,
}: VoiceMetricsProps) {
  const chartData = useMemo(() => {
    const last10 = historicalMetrics.slice(-10);
    return {
      speakingRate: last10.map((m) => m.speakingRate),
      pitch: last10.map((m) => m.pitchMean),
      energy: last10.map((m) => m.energy * 100),
      pauseDuration: last10.map((m) => m.pauseDuration * 1000),
    };
  }, [historicalMetrics]);

  const calculateTrend = (
    current: number | undefined,
    baselineVal: number | undefined,
  ): "up" | "down" | "stable" => {
    if (!current || !baselineVal) return "stable";
    const diff = ((current - baselineVal) / baselineVal) * 100;
    if (diff > 5) return "up";
    if (diff < -5) return "down";
    return "stable";
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>The voice, measured</Text>
        <View style={styles.liveIndicator}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>LIVE</Text>
        </View>
      </View>

      <View style={styles.metricsGrid}>
        <MetricCard
          label="Speaking Rate"
          value={currentMetrics?.speakingRate ?? null}
          unit="wpm"
          icon="🗣️"
          color="#B8893C"
          trend={calculateTrend(
            currentMetrics?.speakingRate,
            baseline?.avgSpeakingRate,
          )}
          historicalData={chartData.speakingRate}
        />
        <MetricCard
          label="Pitch (F0)"
          value={currentMetrics?.pitchMean ?? null}
          unit="Hz"
          icon="🎵"
          color="#6B4464"
          trend={calculateTrend(currentMetrics?.pitchMean, baseline?.avgPitch)}
          historicalData={chartData.pitch}
        />
        <MetricCard
          label="Energy"
          value={currentMetrics ? currentMetrics.energy * 100 : null}
          unit="%"
          icon="⚡"
          color="#B8893C"
          trend={calculateTrend(currentMetrics?.energy, baseline?.avgEnergy)}
          historicalData={chartData.energy}
        />
        <MetricCard
          label="Pause Duration"
          value={currentMetrics ? currentMetrics.pauseDuration * 1000 : null}
          unit="ms"
          icon="⏸️"
          color="#2F4A3A"
          trend="stable"
          historicalData={chartData.pauseDuration}
        />
      </View>

      {baseline && (
        <View style={styles.baselineInfo}>
          <Text style={styles.baselineTitle}>21-DAY BASELINE</Text>
          <Text style={styles.baselineText}>
            Rate {baseline.avgSpeakingRate.toFixed(0)} wpm · Pitch{" "}
            {baseline.avgPitch.toFixed(0)} Hz · Energy{" "}
            {(baseline.avgEnergy * 100).toFixed(0)}%
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#FAF5EA",
    borderRadius: 12,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#F4EDE0",
    borderBottomWidth: 1,
    borderBottomColor: "#E4D8C1",
  },
  headerTitle: {
    fontFamily: "Hoefler Text",
    fontSize: 17,
    fontStyle: "italic",
    fontWeight: "400",
    color: "#1F1913",
  },
  liveIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#C25A3E",
  },
  liveText: {
    fontSize: 9,
    fontWeight: "600",
    letterSpacing: 1.2,
    color: "#8E3B25",
  },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    padding: 8,
    gap: 8,
  },
  metricCard: {
    flex: 1,
    minWidth: "45%",
    backgroundColor: "#F4EDE0",
    borderRadius: 8,
    borderCurve: "continuous",
    padding: 12,
    borderWidth: 0.5,
    borderColor: "#E4D8C1",
  },
  metricHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  metricIcon: {
    fontSize: 14,
  },
  metricLabel: {
    flex: 1,
    fontFamily: "Hoefler Text",
    fontStyle: "italic",
    fontSize: 12,
    color: "#6B5E4F",
  },
  trendIcon: {
    fontSize: 12,
    fontWeight: "bold",
  },
  metricBody: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
    marginBottom: 8,
  },
  metricValue: {
    fontFamily: "Hoefler Text",
    fontSize: 26,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
    letterSpacing: -0.3,
  },
  metricUnit: {
    fontFamily: "Hoefler Text",
    fontSize: 11,
    fontStyle: "italic",
    color: "#6B5E4F",
  },
  miniChart: {
    justifyContent: "center",
    alignItems: "center",
  },
  noData: {
    color: "#6B5E4F",
    fontSize: 13,
    fontStyle: "italic",
  },
  baselineInfo: {
    backgroundColor: "#F4EDE0",
    margin: 8,
    marginTop: 0,
    padding: 12,
    borderRadius: 8,
    borderCurve: "continuous",
    borderLeftWidth: 2,
    borderLeftColor: "#C5D3C2",
  },
  baselineTitle: {
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 1.5,
    textTransform: "uppercase",
    color: "#6B5E4F",
    marginBottom: 4,
  },
  baselineText: {
    fontFamily: "Hoefler Text",
    fontSize: 12.5,
    fontStyle: "italic",
    color: "#3D332A",
    lineHeight: 18,
  },
});
