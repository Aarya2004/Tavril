import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, View, ViewStyle } from "react-native";
import Svg, { Defs, RadialGradient, Stop, Circle } from "react-native-svg";
import { colors, motion, palette } from "../../theme/tokens";

interface BreathingOrbProps {
  /** "rest" | "listening" | "speaking" | "processing" — drives color + rate */
  mode: "rest" | "listening" | "speaking" | "processing";
  /** 0..1 live audio level — subtle expansion on top of base breath */
  level?: number;
  size?: number;
  style?: ViewStyle;
}

const MODE_COLORS: Record<BreathingOrbProps["mode"], [string, string, string]> =
  {
    rest: [palette.mossLight, palette.moss, palette.mossDeep],
    listening: [palette.ochreTint, palette.ochre, palette.ochreDeep],
    speaking: [palette.mossTint, palette.mossGlow, palette.moss],
    processing: [palette.plumTint, palette.plum, palette.plumDeep],
  };

const MODE_RATE: Record<BreathingOrbProps["mode"], number> = {
  rest: motion.breatheLong,
  listening: motion.breathe,
  speaking: motion.breathe,
  processing: motion.gentle * 3,
};

// Organic breathing orb — radial gradient sphere that inhales/exhales at a
// calm cadence. Level input expands it slightly on speech peaks. Two offset
// halo rings drift out of phase to keep the silhouette alive.
export const BreathingOrb: React.FC<BreathingOrbProps> = ({
  mode,
  level = 0,
  size = 160,
  style,
}) => {
  const breath = useRef(new Animated.Value(0)).current;
  const halo1 = useRef(new Animated.Value(0)).current;
  const halo2 = useRef(new Animated.Value(0)).current;
  const levelAnim = useRef(new Animated.Value(0)).current;
  const loopRef = useRef<Animated.CompositeAnimation | null>(null);

  // Core breath loop — retriggered on mode change so rate shifts feel alive.
  useEffect(() => {
    loopRef.current?.stop();

    const rate = MODE_RATE[mode];
    loopRef.current = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(breath, {
            toValue: 1,
            duration: rate / 2,
            useNativeDriver: true,
          }),
          Animated.timing(breath, {
            toValue: 0,
            duration: rate / 2,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(halo1, {
            toValue: 1,
            duration: rate * 1.1,
            useNativeDriver: true,
          }),
          Animated.timing(halo1, {
            toValue: 0,
            duration: rate * 1.1,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(halo2, {
            toValue: 1,
            duration: rate * 1.6,
            useNativeDriver: true,
          }),
          Animated.timing(halo2, {
            toValue: 0,
            duration: rate * 1.6,
            useNativeDriver: true,
          }),
        ]),
      ]),
    );
    loopRef.current.start();
    return () => loopRef.current?.stop();
  }, [mode, breath, halo1, halo2]);

  // Smooth the raw audio level so it doesn't jitter — spring lag is the whole point.
  useEffect(() => {
    Animated.spring(levelAnim, {
      toValue: Math.min(1, Math.max(0, level)),
      damping: 14,
      stiffness: 80,
      mass: 0.8,
      useNativeDriver: true,
    }).start();
  }, [level, levelAnim]);

  const [light, mid, deep] = MODE_COLORS[mode];

  // Core orb scale — breath (0.94-1.04) + level (up to +0.08)
  const coreScale = Animated.add(
    breath.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.04] }),
    levelAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 0.08] }),
  );

  const halo1Scale = halo1.interpolate({
    inputRange: [0, 1],
    outputRange: [1.0, 1.22],
  });
  const halo1Opacity = halo1.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.25, 0.12, 0],
  });

  const halo2Scale = halo2.interpolate({
    inputRange: [0, 1],
    outputRange: [1.1, 1.48],
  });
  const halo2Opacity = halo2.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.18, 0.06, 0],
  });

  return (
    <View
      style={[
        { width: size, height: size, alignItems: "center", justifyContent: "center" },
        style,
      ]}
    >
      {/* Outer halo */}
      <Animated.View
        style={[
          StyleSheet.absoluteFillObject,
          {
            borderRadius: size / 2,
            backgroundColor: light,
            opacity: halo2Opacity,
            transform: [{ scale: halo2Scale }],
          },
        ]}
      />
      {/* Inner halo */}
      <Animated.View
        style={[
          StyleSheet.absoluteFillObject,
          {
            borderRadius: size / 2,
            backgroundColor: mid,
            opacity: halo1Opacity,
            transform: [{ scale: halo1Scale }],
          },
        ]}
      />
      {/* Core orb — SVG radial gradient for actual depth */}
      <Animated.View style={{ transform: [{ scale: coreScale }] }}>
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id="orb" cx="35%" cy="32%" r="75%">
              <Stop offset="0%" stopColor={light} stopOpacity={1} />
              <Stop offset="55%" stopColor={mid} stopOpacity={1} />
              <Stop offset="100%" stopColor={deep} stopOpacity={1} />
            </RadialGradient>
            <RadialGradient id="glint" cx="30%" cy="28%" r="30%">
              <Stop offset="0%" stopColor={colors.bgRaised} stopOpacity={0.55} />
              <Stop offset="100%" stopColor={colors.bgRaised} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={size / 2} cy={size / 2} r={size / 2 - 4} fill="url(#orb)" />
          <Circle cx={size / 2} cy={size / 2} r={size / 2 - 4} fill="url(#glint)" />
        </Svg>
      </Animated.View>
    </View>
  );
};
