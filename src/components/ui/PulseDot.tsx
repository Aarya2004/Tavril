/**
 * PulseDot — Animated pulsing indicator dot.
 * Used for live/active states, data feeds, AI processing.
 * Concentric rings expand and fade on loop.
 */

import React, { useEffect, useRef } from "react";
import { View, Animated, StyleSheet, ViewStyle } from "react-native";
import { Colors } from "../../theme";

interface PulseDotProps {
  /** Dot color. Defaults to cyan. */
  color?: string;
  /** Core dot size in pts. Default 10. */
  size?: number;
  /** Whether animation is running. Default true. */
  active?: boolean;
  style?: ViewStyle;
}

export function PulseDot({
  color = Colors.accent.cyan,
  size = 10,
  active = true,
  style,
}: PulseDotProps): React.ReactElement {
  const ring1Scale = useRef(new Animated.Value(1)).current;
  const ring1Opacity = useRef(new Animated.Value(0.7)).current;
  const ring2Scale = useRef(new Animated.Value(1)).current;
  const ring2Opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    if (!active) return;

    const pulse = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.parallel([
            Animated.timing(ring1Scale, {
              toValue: 2.8,
              duration: 900,
              useNativeDriver: true,
            }),
            Animated.timing(ring1Opacity, {
              toValue: 0,
              duration: 900,
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(ring1Scale, {
              toValue: 1,
              duration: 0,
              useNativeDriver: true,
            }),
            Animated.timing(ring1Opacity, {
              toValue: 0.7,
              duration: 0,
              useNativeDriver: true,
            }),
          ]),
        ]),
        Animated.sequence([
          Animated.delay(300),
          Animated.parallel([
            Animated.timing(ring2Scale, {
              toValue: 2.4,
              duration: 900,
              useNativeDriver: true,
            }),
            Animated.timing(ring2Opacity, {
              toValue: 0,
              duration: 900,
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(ring2Scale, {
              toValue: 1,
              duration: 0,
              useNativeDriver: true,
            }),
            Animated.timing(ring2Opacity, {
              toValue: 0.4,
              duration: 0,
              useNativeDriver: true,
            }),
          ]),
        ]),
      ]),
    );

    pulse.start();
    return () => pulse.stop();
  }, [active, ring1Scale, ring1Opacity, ring2Scale, ring2Opacity]);

  const ringSize = size * 2;

  return (
    <View
      style={[
        styles.wrapper,
        { width: ringSize * 2, height: ringSize * 2 },
        style,
      ]}
    >
      {/* Outer ring 2 */}
      <Animated.View
        style={[
          styles.ring,
          {
            width: ringSize,
            height: ringSize,
            borderRadius: ringSize / 2,
            borderColor: color,
            opacity: ring2Opacity,
            transform: [{ scale: ring2Scale }],
          },
        ]}
      />
      {/* Outer ring 1 */}
      <Animated.View
        style={[
          styles.ring,
          {
            width: ringSize,
            height: ringSize,
            borderRadius: ringSize / 2,
            borderColor: color,
            opacity: ring1Opacity,
            transform: [{ scale: ring1Scale }],
          },
        ]}
      />
      {/* Core dot */}
      <View
        style={[
          styles.dot,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    position: "absolute",
    borderWidth: 1.5,
  },
  dot: {
    position: "absolute",
  },
});
