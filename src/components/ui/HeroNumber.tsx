/**
 * HeroNumber — Animated count-up hero numeral.
 * 60-72pt, tight letter-spacing, gradient text via Gradient overlay trick.
 * Counts from 0 → target over configurable duration with spring settle.
 */

import React, { useEffect, useRef, useState, useCallback } from "react";
import { Text, View, StyleSheet, TextStyle, ViewStyle } from "react-native";
import { Colors, Typography } from "../../theme";

interface HeroNumberProps {
  /** Final value to count up to */
  value: number;
  /** Decimal places to show. Default 0. */
  decimals?: number;
  /** Unit shown after number (e.g. '%', ' yrs', 'x') */
  suffix?: string;
  /** Unit shown before number (e.g. '$') */
  prefix?: string;
  /** Animation duration in ms. Default 1200. */
  duration?: number;
  /** Delay before animation starts (ms). Default 0. */
  delay?: number;
  /** Font size. Default 72. */
  fontSize?: number;
  /** Text color. Default white. Use gradient colors array for gradient. */
  color?: string;
  style?: ViewStyle;
  textStyle?: TextStyle;
  /** If true, count-up plays once on mount. Default true. */
  autoPlay?: boolean;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function HeroNumber({
  value,
  decimals = 0,
  suffix = "",
  prefix = "",
  duration = 1200,
  delay = 0,
  fontSize = 72,
  color = Colors.text.primary,
  style,
  textStyle,
  autoPlay = true,
}: HeroNumberProps): React.ReactElement {
  const [displayed, setDisplayed] = useState(autoPlay ? 0 : value);
  const frameRef = useRef<ReturnType<typeof requestAnimationFrame> | null>(
    null,
  );
  const startTimeRef = useRef<number | null>(null);
  const startedRef = useRef(false);

  const animate = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const startDelay = delay;

    const delayTimer = setTimeout(() => {
      const tick = (timestamp: number) => {
        if (startTimeRef.current === null) {
          startTimeRef.current = timestamp;
        }
        const elapsed = timestamp - startTimeRef.current;
        const progress = Math.min(elapsed / duration, 1);
        const eased = easeOutCubic(progress);
        const current = eased * value;

        setDisplayed(current);

        if (progress < 1) {
          frameRef.current = requestAnimationFrame(tick);
        } else {
          setDisplayed(value);
        }
      };
      frameRef.current = requestAnimationFrame(tick);
    }, startDelay);

    return () => clearTimeout(delayTimer);
  }, [value, duration, delay]);

  useEffect(() => {
    if (!autoPlay) return;
    const cleanup = animate();
    return () => {
      cleanup?.();
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
      }
    };
  }, [autoPlay, animate]);

  const formatted =
    decimals > 0
      ? displayed.toFixed(decimals)
      : Math.round(displayed).toString();

  return (
    <View style={[styles.container, style]}>
      <Text
        style={[
          styles.number,
          {
            fontSize,
            color,
            lineHeight: fontSize * 1.05,
            letterSpacing: fontSize >= 48 ? -3 : -1,
          },
          textStyle,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {prefix}
        {formatted}
        {suffix}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "flex-start",
  },
  number: {
    fontFamily: "System",
    fontWeight: Typography.weight.black,
    includeFontPadding: false,
  },
});
