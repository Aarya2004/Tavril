/**
 * AnimatedTabBar — Horizontal segmented control with sliding indicator.
 * Haptic on every tab change. Spring-animated underline + text color shift.
 */

import React, { useRef, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Animated,
  ScrollView,
  StyleSheet,
  ViewStyle,
} from "react-native";
import { haptic } from "./Haptic";
import { Colors, Typography, Spacing, Radius } from "../../theme";

export interface TabItem {
  key: string;
  label: string;
  /** Optional short label for narrow screens */
  shortLabel?: string;
}

interface AnimatedTabBarProps {
  tabs: TabItem[];
  activeKey: string;
  onTabChange: (key: string) => void;
  style?: ViewStyle;
  scrollable?: boolean;
}

export function AnimatedTabBar({
  tabs,
  activeKey,
  onTabChange,
  style,
  scrollable = false,
}: AnimatedTabBarProps): React.ReactElement {
  const activeIndex = tabs.findIndex((t) => t.key === activeKey);
  const animatedIndex = useRef(new Animated.Value(activeIndex)).current;

  const handlePress = useCallback(
    (key: string, index: number) => {
      if (key === activeKey) return;
      haptic("light");
      Animated.spring(animatedIndex, {
        toValue: index,
        damping: 20,
        stiffness: 300,
        mass: 0.9,
        useNativeDriver: false,
      }).start();
      onTabChange(key);
    },
    [activeKey, animatedIndex, onTabChange],
  );

  const tabWidth = scrollable ? 120 : undefined;

  const tabItems = tabs.map((tab, index) => {
    const isActive = tab.key === activeKey;
    return (
      <TouchableOpacity
        key={tab.key}
        style={[styles.tab, tabWidth ? { width: tabWidth } : { flex: 1 }]}
        onPress={() => handlePress(tab.key, index)}
        activeOpacity={0.7}
        accessibilityRole="tab"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={tab.label}
      >
        <Text
          style={[
            styles.tabLabel,
            isActive ? styles.tabLabelActive : styles.tabLabelInactive,
          ]}
          numberOfLines={1}
        >
          {tab.shortLabel ?? tab.label}
        </Text>
        {isActive && <View style={styles.activeIndicator} />}
      </TouchableOpacity>
    );
  });

  return (
    <View style={[styles.wrapper, style]}>
      {scrollable ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tabRow}
        >
          {tabItems}
        </ScrollView>
      ) : (
        <View style={styles.tabRow}>{tabItems}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: Colors.bg.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.bg.border,
  },
  tabRow: {
    flexDirection: "row",
  },
  tab: {
    paddingVertical: Spacing.md,
    alignItems: "center",
    position: "relative",
  },
  tabLabel: {
    fontFamily: Typography.family.display,
    fontSize: 14,
    fontStyle: "italic",
    fontWeight: "400",
    letterSpacing: 0,
  },
  tabLabelActive: {
    color: Colors.accent.cyan,
  },
  tabLabelInactive: {
    color: Colors.text.muted,
  },
  activeIndicator: {
    position: "absolute",
    bottom: 0,
    left: Spacing.lg,
    right: Spacing.lg,
    height: 2,
    backgroundColor: Colors.accent.cyan,
    borderRadius: Radius.full,
  },
});
