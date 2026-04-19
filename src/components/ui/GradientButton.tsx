/**
 * GradientButton — Primary CTA button.
 * Press = haptic + scale 0.97 + color shift. Spring release back.
 * Gradient fill with neon glow shadow.
 */

import React, { useRef, useCallback } from "react";
import {
  TouchableWithoutFeedback,
  Animated,
  Text,
  StyleSheet,
  ViewStyle,
  TextStyle,
  ActivityIndicator,
} from "react-native";
import { Gradient } from "./Gradient";
import { haptic } from "./Haptic";
import { Colors, Typography, Spacing, Radius, Shadow } from "../../theme";

interface GradientButtonProps {
  label: string;
  onPress: () => void;
  /** Gradient colors. Defaults to primary cyan→violet. */
  colors?: readonly string[];
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
  /** Haptic style fired on press. Default 'medium'. */
  hapticStyle?: "light" | "medium" | "heavy" | "success";
  /** Glow shadow color. Defaults to cyan. */
  glowColor?: string;
}

export function GradientButton({
  label,
  onPress,
  colors = Colors.gradient.primary,
  disabled = false,
  loading = false,
  style,
  textStyle,
  hapticStyle = "medium",
  glowColor = Colors.accent.cyan,
}: GradientButtonProps): React.ReactElement {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  const handlePressIn = useCallback(() => {
    haptic(hapticStyle);
    Animated.parallel([
      Animated.spring(scale, {
        toValue: 0.97,
        damping: 20,
        stiffness: 400,
        mass: 0.8,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0.85,
        duration: 80,
        useNativeDriver: true,
      }),
    ]).start();
  }, [scale, opacity, hapticStyle]);

  const handlePressOut = useCallback(() => {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        damping: 18,
        stiffness: 280,
        mass: 1,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start();
  }, [scale, opacity]);

  const isDisabled = disabled || loading;

  return (
    <TouchableWithoutFeedback
      onPress={isDisabled ? undefined : onPress}
      onPressIn={isDisabled ? undefined : handlePressIn}
      onPressOut={isDisabled ? undefined : handlePressOut}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled }}
    >
      <Animated.View
        style={[
          styles.container,
          isDisabled ? styles.disabled : Shadow.glowCyan,
          isDisabled
            ? {}
            : { shadowColor: glowColor, shadowOpacity: 0.45, shadowRadius: 18 },
          { transform: [{ scale }], opacity },
          style,
        ]}
      >
        <Gradient
          colors={isDisabled ? ["#252A47", "#FAF5EA"] : colors}
          angle={135}
          style={styles.gradient}
        >
          {loading ? (
            <ActivityIndicator size="small" color={Colors.text.primary} />
          ) : (
            <Text style={[styles.label, textStyle]}>{label}</Text>
          )}
        </Gradient>
      </Animated.View>
    </TouchableWithoutFeedback>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: Radius.full,
    overflow: "hidden",
  },
  gradient: {
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.xxxl,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 56,
  },
  label: {
    fontFamily: "System",
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.bold,
    color: Colors.text.primary,
    letterSpacing: 0.3,
  },
  disabled: {
    opacity: 0.5,
  },
});
