/**
 * SpaceSwitcher — Arc Browser-inspired sliding segmented control.
 *
 * Reference: Arc Browser — Space switcher uses a smooth spring-physics
 * indicator that slides between tabs. Vibrant accent color per space.
 * Tap fires selection haptic. Indicator has a subtle glow matching the
 * active segment color.
 *
 * Features:
 *   - Sliding indicator with spring physics (Things 3 caliber)
 *   - Per-segment accent color tinting on active state
 *   - Haptic selection on every tap
 *   - Fully accessible (accessibilityRole="tab")
 *   - Works as drop-in replacement for AnimatedTabBar in Journey screen
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  LayoutChangeEvent,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
  ViewStyle,
} from "react-native";
import { haptic } from "./Haptic";
import { Colors, Radius, Typography } from "../../theme";
import { Motion } from "../../theme/motion";
import { ArcPalette } from "../../theme/palette";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SpaceItem {
  key: string;
  label: string;
  /** Optional per-space accent color. Defaults to cyan. */
  accentColor?: string;
  /** Optional short label for compact display. */
  shortLabel?: string;
}

export interface SpaceSwitcherProps {
  items: SpaceItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  /** Container style. */
  style?: ViewStyle;
  /** Height of the switcher. Default 44. */
  height?: number;
  /** Whether to use short labels when available. Default false. */
  compact?: boolean;
}

// ---------------------------------------------------------------------------
// SpaceSwitcher
// ---------------------------------------------------------------------------

export function SpaceSwitcher({
  items,
  activeKey,
  onSelect,
  style,
  height = 44,
  compact = false,
}: SpaceSwitcherProps): React.ReactElement {
  const [containerWidth, setContainerWidth] = useState(0);
  const indicatorX = useRef(new Animated.Value(0)).current;
  const indicatorOpacity = useRef(new Animated.Value(0)).current;
  // Track per-item opacity anims for label color transitions
  const labelAnims = useRef(items.map(() => new Animated.Value(0))).current;

  const activeIndex = items.findIndex((item) => item.key === activeKey);
  const safeIndex = activeIndex < 0 ? 0 : activeIndex;

  const itemWidth = containerWidth > 0 ? containerWidth / items.length : 0;

  // Slide indicator to active index whenever it changes
  useEffect(() => {
    if (itemWidth === 0) return;

    const targetX = safeIndex * itemWidth;

    Animated.spring(indicatorX, {
      toValue: targetX,
      ...Motion.springSlide,
      useNativeDriver: true,
    }).start();

    // Show indicator once we have a width
    Animated.timing(indicatorOpacity, {
      toValue: 1,
      duration: 150,
      useNativeDriver: true,
    }).start();

    // Animate label brightness — active = 1, inactive = 0
    items.forEach((_, i) => {
      Animated.spring(labelAnims[i] ?? new Animated.Value(0), {
        toValue: i === safeIndex ? 1 : 0,
        damping: 20,
        stiffness: 300,
        useNativeDriver: false,
      }).start();
    });
  }, [safeIndex, itemWidth, indicatorX, indicatorOpacity, labelAnims, items]);

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    setContainerWidth(e.nativeEvent.layout.width);
  }, []);

  const handlePress = useCallback(
    (key: string) => {
      haptic("light");
      onSelect(key);
    },
    [onSelect],
  );

  const activeItem = items[safeIndex];
  const activeAccent = activeItem?.accentColor ?? Colors.accent.cyan;

  return (
    <View
      style={[styles.container, { height }, style]}
      onLayout={handleLayout}
      accessibilityRole="tablist"
    >
      {/* Sliding indicator */}
      {itemWidth > 0 && (
        <Animated.View
          style={[
            styles.indicator,
            {
              width: itemWidth - 6,
              height: height - 8,
              borderRadius: (height - 8) / 2,
              backgroundColor: ArcPalette.switcherIndicator,
              borderColor: `${activeAccent}28`,
              shadowColor: activeAccent,
              shadowOpacity: 0.35,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 0 },
              transform: [
                {
                  translateX: Animated.add(indicatorX, new Animated.Value(3)),
                },
              ],
              opacity: indicatorOpacity,
            },
          ]}
          pointerEvents="none"
        />
      )}

      {/* Tab items */}
      {items.map((item, i) => {
        const labelAnim =
          labelAnims[i] ?? new Animated.Value(i === safeIndex ? 1 : 0);
        const isActive = i === safeIndex;
        const accent = item.accentColor ?? Colors.accent.cyan;
        const label = compact && item.shortLabel ? item.shortLabel : item.label;

        return (
          <TouchableWithoutFeedback
            key={item.key}
            onPress={() => handlePress(item.key)}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: isActive }}
          >
            <Animated.View style={[styles.tab, { height }]}>
              <Animated.Text
                numberOfLines={1}
                style={[
                  styles.tabLabel,
                  {
                    color: labelAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [Colors.text.muted, accent],
                    }),
                    fontWeight: isActive
                      ? Typography.weight.bold
                      : Typography.weight.medium,
                  },
                ]}
              >
                {label}
              </Animated.Text>
            </Animated.View>
          </TouchableWithoutFeedback>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Journey-specific variant: 5 journey states with Oura/Whoop/Arc colors
// ---------------------------------------------------------------------------

export const JOURNEY_ITEMS: SpaceItem[] = [
  {
    key: "day0",
    label: "Day 0",
    shortLabel: "D0",
    accentColor: Colors.accent.cyan,
  },
  { key: "day14", label: "Day 14", shortLabel: "D14", accentColor: "#5B6DFF" }, // Oura sleep indigo
  { key: "day30", label: "Day 30", shortLabel: "D30", accentColor: "#B026FF" }, // Arc plasma
  { key: "year1", label: "Year 1", shortLabel: "Y1", accentColor: "#00D9A3" }, // Arc mint
  {
    key: "year10",
    label: "Year 10",
    shortLabel: "Y10",
    accentColor: "#8FAE8D",
  }, // Success green
];

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    backgroundColor: ArcPalette.switcherBackground,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: ArcPalette.switcherBorder,
    position: "relative",
    overflow: "hidden",
  },
  indicator: {
    position: "absolute",
    top: 4,
    left: 0,
    zIndex: 1,
    borderWidth: 1,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
    paddingHorizontal: 4,
  },
  tabLabel: {
    fontSize: Typography.size.caption,
    letterSpacing: 0.2,
    textAlign: "center",
  },
});
