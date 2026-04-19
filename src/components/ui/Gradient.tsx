/**
 * Gradient — thin wrapper around expo-linear-gradient with View fallback.
 * If expo-linear-gradient is not installed (web / bare jest) we render the
 * first color as a solid background so layouts never break.
 */

import React from "react";
import { View, ViewStyle, StyleSheet } from "react-native";

interface GradientProps {
  colors: readonly string[];
  /** 0 = top→bottom (default), 90 = left→right, 135 = diagonal */
  angle?: number;
  style?: ViewStyle;
  children?: React.ReactNode;
}

let LinearGradient: React.ComponentType<{
  colors: string[];
  start?: { x: number; y: number };
  end?: { x: number; y: number };
  style?: ViewStyle;
  children?: React.ReactNode;
}> | null = null;

try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  LinearGradient = require("expo-linear-gradient").LinearGradient;
} catch {
  LinearGradient = null;
}

function angleToVectors(deg: number): {
  start: { x: number; y: number };
  end: { x: number; y: number };
} {
  const rad = (deg * Math.PI) / 180;
  const x = Math.cos(rad);
  const y = Math.sin(rad);
  // Normalize to [0,1] range
  const startX = (1 - x) / 2;
  const startY = (1 + y) / 2;
  const endX = (1 + x) / 2;
  const endY = (1 - y) / 2;
  return {
    start: { x: startX, y: startY },
    end: { x: endX, y: endY },
  };
}

export function Gradient({
  colors,
  angle = 0,
  style,
  children,
}: GradientProps): React.ReactElement {
  if (LinearGradient) {
    const { start, end } = angleToVectors(angle);
    return (
      <LinearGradient
        colors={[...colors]}
        start={start}
        end={end}
        style={style}
      >
        {children}
      </LinearGradient>
    );
  }

  // Fallback: solid fill with first color
  return (
    <View style={[style, { backgroundColor: colors[0] ?? "transparent" }]}>
      {children}
    </View>
  );
}

const _styles = StyleSheet.create({
  fill: { flex: 1 },
});
void _styles; // suppress unused warning
