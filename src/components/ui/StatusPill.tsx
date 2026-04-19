/**
 * StatusPill — Compact status badge with semantic color.
 * Used for insight flags, health states, progress markers.
 */

import React from "react";
import { View, Text, StyleSheet, ViewStyle } from "react-native";
import { Colors, Typography, Spacing, Radius } from "../../theme";

type PillVariant =
  | "success"
  | "warning"
  | "error"
  | "info"
  | "muted"
  | "cyan"
  | "violet";

interface StatusPillProps {
  label: string;
  variant?: PillVariant;
  /** Show a dot indicator before the label. Default true. */
  dot?: boolean;
  style?: ViewStyle;
}

const VARIANT_COLORS: Record<
  PillVariant,
  { bg: string; text: string; dot: string }
> = {
  success: {
    bg: Colors.semantic.successFaint,
    text: Colors.semantic.success,
    dot: Colors.semantic.success,
  },
  warning: {
    bg: Colors.semantic.warningFaint,
    text: Colors.semantic.warning,
    dot: Colors.semantic.warning,
  },
  error: {
    bg: Colors.semantic.errorFaint,
    text: Colors.semantic.error,
    dot: Colors.semantic.error,
  },
  info: {
    bg: Colors.accent.cyanFaint,
    text: Colors.accent.cyan,
    dot: Colors.accent.cyan,
  },
  cyan: {
    bg: Colors.accent.cyanFaint,
    text: Colors.accent.cyan,
    dot: Colors.accent.cyan,
  },
  violet: {
    bg: Colors.accent.violetFaint,
    text: Colors.accent.violet,
    dot: Colors.accent.violet,
  },
  muted: {
    bg: Colors.bg.elevated,
    text: Colors.text.muted,
    dot: Colors.text.muted,
  },
};

export function StatusPill({
  label,
  variant = "info",
  dot = true,
  style,
}: StatusPillProps): React.ReactElement {
  const colors = VARIANT_COLORS[variant];

  return (
    <View style={[styles.pill, { backgroundColor: colors.bg }, style]}>
      {dot && <View style={[styles.dot, { backgroundColor: colors.dot }]} />}
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: Radius.full,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    gap: Spacing.xs,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    fontFamily: "System",
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.semibold,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
});
