/**
 * Tavril Design System — Barrel Export
 */

export { Colors } from "./colors";
export type { ColorToken } from "./colors";
export { Typography, TextStyles } from "./typography";
export { Spacing, Radius, Shadow } from "./spacing";
export {
  Spring,
  Duration,
  Easing,
  PRESS_SCALE,
  DISABLED_OPACITY,
  TAB_ACTIVE_SCALE,
} from "./animations";

// ─── Reference-app design tokens (additive) ───────────────────────────────────
export { OuraPalette, WhoopPalette, ArcPalette } from "./palette";
export type {
  OuraPaletteType,
  WhoopPaletteType,
  ArcPaletteType,
} from "./palette";

export {
  Motion,
  MotionDuration,
  easeOutCubic,
  easeInOutCubic,
  PRESS_SCALE_THINGS3,
} from "./motion";
