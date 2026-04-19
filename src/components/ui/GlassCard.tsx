/**
 * GlassCard — Glassmorphism surface.
 * Deep navy background + subtle border + backdrop feel.
 * Uses RN Animated for entrance fade/scale.
 */

import React, { useEffect, useRef } from "react";
import { View, Animated, ViewStyle, StyleSheet } from "react-native";
import { Colors, Radius, Spacing, Shadow } from "../../theme";

interface GlassCardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  /** Glow accent color for border. Defaults to cyan. */
  glowColor?: string;
  /** Whether to animate entrance (fade+scale). Default true. */
  animate?: boolean;
  /** Delay before entrance animation fires (ms). Default 0. */
  delay?: number;
}

export function GlassCard({
  children,
  style,
  glowColor = Colors.accent.cyan,
  animate = true,
  delay = 0,
}: GlassCardProps): React.ReactElement {
  const opacity = useRef(new Animated.Value(animate ? 0 : 1)).current;
  const scale = useRef(new Animated.Value(animate ? 0.94 : 1)).current;

  useEffect(() => {
    if (!animate) return;
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 400,
        delay,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 18,
        stiffness: 260,
        mass: 1,
        delay,
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [animate, delay, opacity, scale]);

  return (
    <Animated.View
      style={[
        styles.card,
        Shadow.md,
        { borderColor: `${glowColor}22` },
        { opacity, transform: [{ scale }] },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.bg.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.bg.glassBorder,
    padding: Spacing.xl,
    overflow: "hidden",
  },
});
