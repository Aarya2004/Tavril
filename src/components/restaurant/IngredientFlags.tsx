/**
 * IngredientFlags — pill-shaped chips for detected plate ingredients.
 * Spring-in with 50ms stagger. Uses StatusPill color vocabulary.
 */

import React, { useEffect, useRef } from "react";
import { View, Text, Animated, StyleSheet } from "react-native";
import { Colors, Spacing, Radius, Typography } from "../../theme";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Ingredient {
  label: string;
  emoji: string;
  /** Semantic colour variant */
  variant: "warning" | "error" | "info" | "success";
  /** Short interaction note */
  note: string;
}

interface IngredientFlagsProps {
  ingredients: Ingredient[];
  /** Whether to trigger the spring-in animation */
  animate?: boolean;
}

// ---------------------------------------------------------------------------
// Color map (matches StatusPill variants exactly)
// ---------------------------------------------------------------------------

const VARIANT_COLORS: Record<
  Ingredient["variant"],
  { bg: string; text: string; border: string }
> = {
  warning: {
    bg: Colors.semantic.warningFaint,
    text: Colors.semantic.warning,
    border: Colors.semantic.warning,
  },
  error: {
    bg: Colors.semantic.errorFaint,
    text: Colors.semantic.error,
    border: Colors.semantic.error,
  },
  info: {
    bg: Colors.accent.cyanFaint,
    text: Colors.accent.cyan,
    border: Colors.accent.cyan,
  },
  success: {
    bg: Colors.semantic.successFaint,
    text: Colors.semantic.success,
    border: Colors.semantic.success,
  },
};

// ---------------------------------------------------------------------------
// Single animated chip
// ---------------------------------------------------------------------------

interface ChipProps {
  ingredient: Ingredient;
  delay: number;
  animate: boolean;
}

function IngredientChip({
  ingredient,
  delay,
  animate,
}: ChipProps): React.ReactElement {
  const scale = useRef(new Animated.Value(animate ? 0 : 1)).current;
  const opacity = useRef(new Animated.Value(animate ? 0 : 1)).current;

  useEffect(() => {
    if (!animate) return;
    const timer = setTimeout(() => {
      Animated.parallel([
        Animated.spring(scale, {
          toValue: 1,
          damping: 14,
          stiffness: 280,
          mass: 0.8,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 120,
          useNativeDriver: true,
        }),
      ]).start();
    }, delay);
    return () => clearTimeout(timer);
  }, [animate, delay, scale, opacity]);

  const { bg, text, border } = VARIANT_COLORS[ingredient.variant];

  return (
    <Animated.View
      style={[
        styles.chip,
        { backgroundColor: bg, borderColor: border },
        { transform: [{ scale }], opacity },
      ]}
    >
      <Text style={styles.emoji}>{ingredient.emoji}</Text>
      <View style={styles.chipText}>
        <Text style={[styles.label, { color: text }]}>{ingredient.label}</Text>
        <Text style={[styles.note, { color: text }]} numberOfLines={1}>
          {ingredient.note}
        </Text>
      </View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Container
// ---------------------------------------------------------------------------

export function IngredientFlags({
  ingredients,
  animate = true,
}: IngredientFlagsProps): React.ReactElement {
  return (
    <View style={styles.row}>
      {ingredients.map((ing, i) => (
        <IngredientChip
          key={ing.label}
          ingredient={ing}
          delay={i * 50}
          animate={animate}
        />
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: Radius.full,
    borderWidth: 1,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    gap: Spacing.xs,
  },
  emoji: {
    fontSize: 14,
  },
  chipText: {
    flexDirection: "column",
    gap: 1,
  },
  label: {
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.semibold,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  note: {
    fontSize: 10,
    fontWeight: Typography.weight.regular,
    opacity: 0.8,
  },
});
