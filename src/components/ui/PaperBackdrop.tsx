import React from "react";
import { StyleSheet, View, ViewStyle } from "react-native";
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { palette } from "../../theme/tokens";

interface PaperBackdropProps {
  /** Tone — parchment (warm) or ink (dark). */
  tone?: "parchment" | "ink";
  /** Render an extra moss wash at the top for the hero zone. */
  accented?: boolean;
  style?: ViewStyle;
}

// PaperBackdrop — warm parchment gradient mesh with a subtle moss wash.
// Replaces flat backgrounds. SVG gradients render once and are cheap.
export const PaperBackdrop: React.FC<PaperBackdropProps> = ({
  tone = "parchment",
  accented = false,
  style,
}) => {
  if (tone === "ink") {
    return (
      <View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="ink-base" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={palette.mossDeep} stopOpacity={1} />
              <Stop offset="1" stopColor={palette.ink} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#ink-base)" />
        </Svg>
      </View>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="paper-base" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={palette.parchmentSoft} stopOpacity={1} />
            <Stop offset="1" stopColor={palette.parchmentDeep} stopOpacity={1} />
          </LinearGradient>
          <RadialGradient id="paper-wash" cx="50%" cy="0%" r="80%">
            <Stop
              offset="0"
              stopColor={accented ? palette.mossTint : palette.parchmentSoft}
              stopOpacity={accented ? 0.85 : 1}
            />
            <Stop offset="1" stopColor={palette.parchment} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="paper-vignette" cx="50%" cy="100%" r="90%">
            <Stop offset="0" stopColor={palette.vellum} stopOpacity={0} />
            <Stop offset="1" stopColor={palette.vellum} stopOpacity={0.45} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#paper-base)" />
        <Rect width="100%" height="100%" fill="url(#paper-wash)" />
        <Rect width="100%" height="100%" fill="url(#paper-vignette)" />
      </Svg>
    </View>
  );
};

interface HairlineProps {
  color?: string;
  style?: ViewStyle;
  vertical?: boolean;
}

// Hairline — 1px organic divider with a slight fade. Warmer than a hard border.
export const Hairline: React.FC<HairlineProps> = ({
  color = palette.vellum,
  style,
  vertical = false,
}) => {
  if (vertical) {
    return (
      <View
        style={[
          { width: StyleSheet.hairlineWidth, backgroundColor: color, alignSelf: "stretch" },
          style,
        ]}
      />
    );
  }
  return (
    <View
      style={[
        { height: StyleSheet.hairlineWidth, backgroundColor: color, alignSelf: "stretch" },
        style,
      ]}
    />
  );
};
