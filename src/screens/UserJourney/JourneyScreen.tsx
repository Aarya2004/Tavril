/**
 * JourneyScreen — 5-state segmented demo navigator.
 * Perfect for YC pitch: tap through the full arc of a user's life with Tavril.
 * Each segment shows a standalone, fully demoable journey state.
 */

import React, { useState, useCallback } from "react";
import { StyleSheet, SafeAreaView, Animated } from "react-native";
import { AnimatedTabBar, TabItem } from "../../components/ui/AnimatedTabBar";
import { haptic } from "../../components/ui/Haptic";
import { Colors } from "../../theme";

import { Day0_Onboarding } from "./Day0_Onboarding";
import { Day14_EarlyCalibration } from "./Day14_EarlyCalibration";
import { Day30_TwinDiverges } from "./Day30_TwinDiverges";
import { Year1_LongitudinalCatches } from "./Year1_LongitudinalCatches";
import { Year10_LifespanBuyback } from "./Year10_LifespanBuyback";

type JourneyKey = "day0" | "day14" | "day30" | "year1" | "year10";

const TABS: TabItem[] = [
  { key: "day0", label: "Day 0", shortLabel: "Day 0" },
  { key: "day14", label: "Day 14", shortLabel: "Day 14" },
  { key: "day30", label: "Day 30", shortLabel: "Day 30" },
  { key: "year1", label: "Year 1", shortLabel: "Yr 1" },
  { key: "year10", label: "Year 10", shortLabel: "Yr 10" },
];

export function JourneyScreen(): React.ReactElement {
  const [activeKey, setActiveKey] = useState<JourneyKey>("day0");
  const fadeAnim = React.useRef(new Animated.Value(1)).current;

  const handleTabChange = useCallback(
    (key: string) => {
      haptic("light");
      // Fade out, swap content at mid-point, fade back in
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 120,
        useNativeDriver: true,
      }).start(() => {
        setActiveKey(key as JourneyKey);
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }).start();
      });
    },
    [fadeAnim],
  );

  return (
    <SafeAreaView style={styles.container}>
      <AnimatedTabBar
        tabs={TABS}
        activeKey={activeKey}
        onTabChange={handleTabChange}
        scrollable
      />
      <Animated.View style={[styles.content, { opacity: fadeAnim }]}>
        {activeKey === "day0" && <Day0_Onboarding />}
        {activeKey === "day14" && <Day14_EarlyCalibration />}
        {activeKey === "day30" && <Day30_TwinDiverges />}
        {activeKey === "year1" && <Year1_LongitudinalCatches />}
        {activeKey === "year10" && <Year10_LifespanBuyback />}
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg.app,
  },
  content: {
    flex: 1,
  },
});
