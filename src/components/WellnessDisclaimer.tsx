import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, palette, radius, space, type } from "../theme/tokens";

interface WellnessDisclaimerProps {
  compact?: boolean;
}

// Apothecary footnote — flows like a journal annotation rather than a banner.
export function WellnessDisclaimer({
  compact = false,
}: WellnessDisclaimerProps) {
  if (compact) {
    return (
      <View style={styles.compactWrap}>
        <View style={styles.compactRule} />
        <Text style={styles.compactText}>
          Educational simulation · not medical advice · consult your provider
        </Text>
        <View style={styles.compactRule} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>A FOOTNOTE</Text>
      <Text style={styles.text}>
        Tavril illustrates potential interactions using general pharmacology. It
        is an <Text style={styles.emph}>educational simulation</Text>, not medical
        advice. Always consult your healthcare provider before making
        medication decisions.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: space.lg,
    marginBottom: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: palette.parchmentSoft,
    borderRadius: radius.md,
    borderCurve: "continuous",
    borderLeftWidth: 2,
    borderLeftColor: colors.accent,
    gap: 6,
  },
  label: {
    ...type.label,
    color: colors.accent,
    fontSize: 9.5,
  },
  text: {
    ...type.bodySoft,
    color: colors.textSoft,
    fontSize: 13.5,
    lineHeight: 20,
  },
  emph: {
    fontStyle: "italic",
    color: colors.text,
  },

  compactWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
    paddingHorizontal: space.xl,
    paddingVertical: space.sm,
  },
  compactRule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.divider,
  },
  compactText: {
    ...type.label,
    color: colors.textMute,
    fontSize: 8.5,
    letterSpacing: 1.3,
  },
});
