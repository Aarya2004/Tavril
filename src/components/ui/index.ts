/**
 * Tavril UI Primitives — Barrel Export
 */

export { GlassCard } from "./GlassCard";
export { GradientButton } from "./GradientButton";
export { Gradient } from "./Gradient";
export { HeroNumber } from "./HeroNumber";
export { PulseDot } from "./PulseDot";
export { StatusPill } from "./StatusPill";
export { AnimatedTabBar } from "./AnimatedTabBar";
export type { TabItem } from "./AnimatedTabBar";
export { haptic } from "./Haptic";

// ─── New design-reference primitives ─────────────────────────────────────────
export { RiskRing } from "./RiskRing";
export type { RiskRingProps } from "./RiskRing";

export { StrainGradientBar, SegmentedStrainBar } from "./StrainGradientBar";
export type {
  StrainGradientBarProps,
  StrainZone,
  SegmentedStrainBarProps,
  LatencySegment,
} from "./StrainGradientBar";

export { SpaceSwitcher, JOURNEY_ITEMS } from "./SpaceSwitcher";
export type { SpaceItem, SpaceSwitcherProps } from "./SpaceSwitcher";
