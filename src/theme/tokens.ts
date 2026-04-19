import { Platform } from "react-native";

// Apothecary theme — organic/natural palette inspired by herbal journals,
// apothecary shopfronts, and botanical illustration. Deep moss, warm parchment,
// terracotta alerts. Every color chosen to feel considered, not clinical.

export const palette = {
  // Base surfaces — warm parchment, layered
  parchment: "#F4EDE0", // primary background
  parchmentDeep: "#EBE2D1", // card/elevated surface
  parchmentSoft: "#FAF5EA", // highest-elevation surface
  vellum: "#E4D8C1", // subtle divider tone

  // Ink — text & structural
  ink: "#1F1913", // primary text, near-black but warm
  inkSoft: "#3D332A",
  inkMute: "#6B5E4F",
  inkFaint: "#9C8E7D",
  inkGhost: "#C6B9A5",

  // Moss — signature green, deep and considered
  moss: "#2F4A3A",
  mossDeep: "#1E3128",
  mossLight: "#6B8A74",
  mossTint: "#C5D3C2",
  mossGlow: "#8FAE8D",

  // Terracotta — single warning accent, earthy not alarming
  terracotta: "#C25A3E",
  terracottaDeep: "#8E3B25",
  terracottaTint: "#E8C9BD",

  // Ochre — informational / secondary accent (amber tones for latency, etc.)
  ochre: "#B8893C",
  ochreDeep: "#7E5A20",
  ochreTint: "#E8D5A8",

  // Plum — tertiary accent for routing/function categories
  plum: "#6B4464",
  plumDeep: "#3E2739",
  plumTint: "#D4BCC9",

  // Slate — neutral accent when moss would crowd
  slate: "#4A5650",
  slateTint: "#C3C9C4",

  // Utility
  shadow: "rgba(31, 25, 19, 0.14)",
  shadowSoft: "rgba(31, 25, 19, 0.06)",
  veil: "rgba(244, 237, 224, 0.88)",
  overlay: "rgba(31, 25, 19, 0.55)",
} as const;

// Semantic aliases — prefer these in components so theme swaps cleanly later.
export const colors = {
  bg: palette.parchment,
  bgElevated: palette.parchmentDeep,
  bgRaised: palette.parchmentSoft,

  text: palette.ink,
  textSoft: palette.inkSoft,
  textMute: palette.inkMute,
  textFaint: palette.inkFaint,
  textGhost: palette.inkGhost,

  accent: palette.moss,
  accentDeep: palette.mossDeep,
  accentSoft: palette.mossLight,
  accentTint: palette.mossTint,
  accentGlow: palette.mossGlow,

  alert: palette.terracotta,
  alertDeep: palette.terracottaDeep,
  alertTint: palette.terracottaTint,

  info: palette.ochre,
  infoDeep: palette.ochreDeep,
  infoTint: palette.ochreTint,

  accent2: palette.plum,
  accent2Deep: palette.plumDeep,
  accent2Tint: palette.plumTint,

  neutral: palette.slate,
  neutralTint: palette.slateTint,

  divider: palette.vellum,
  border: palette.inkGhost,

  shadow: palette.shadow,
  shadowSoft: palette.shadowSoft,
} as const;

// Stage-specific colors (LatencyBreakdown, FunctionTrace) — remapped to
// apothecary palette. Keeps the semantic mapping (fast/synth/routing/physics)
// but swaps the neon-web palette for earthy tones.
export const stageColors = {
  whisper: palette.ochre, // STT — warm ochre
  functionGemma: palette.plum, // routing — plum
  gemma4: palette.moss, // synth — moss (hero accent)
  pkEngine: palette.terracotta, // physics — terracotta
} as const;

export const toolColors = {
  extract_health_entities: palette.ochre,
  update_health_profile: palette.plum,
  check_interactions: palette.terracotta,
  calibrate_severity: palette.terracottaDeep,
  generate_response: palette.moss,
} as const;

// Typography — iOS system serif (New York / Hoefler Text fall-through) is the
// hero font. On Android we fall to `serif`. This avoids shipping font files
// while still escaping the Inter/Roboto cliché. Body uses system sans for
// legibility on small UI chrome.
const displayStack = Platform.select({
  ios: "Hoefler Text", // ships on iOS, elegant serif ductus
  android: "serif",
  default: "Georgia",
});

const bodyStack = Platform.select({
  ios: "Avenir Next", // humanist sans, pairs well with Hoefler
  android: "sans-serif",
  default: "system-ui",
});

const monoStack = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "ui-monospace",
});

export const fonts = {
  display: displayStack!,
  body: bodyStack!,
  mono: monoStack!,
} as const;

export const type = {
  // Display
  hero: {
    fontFamily: fonts.display,
    fontSize: 48,
    lineHeight: 52,
    letterSpacing: -0.8,
    fontWeight: "400" as const,
  },
  display: {
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.4,
    fontWeight: "400" as const,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.2,
    fontWeight: "400" as const,
  },
  subtitle: {
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: 0,
    fontWeight: "400" as const,
    fontStyle: "italic" as const,
  },

  // Body
  body: {
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "400" as const,
  },
  bodySoft: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 23,
    fontWeight: "400" as const,
  },
  caption: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "400" as const,
  },
  micro: {
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "500" as const,
    letterSpacing: 0.6,
  },

  // Label — uppercase hairline label, apothecary-catalog feel
  label: {
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "600" as const,
    letterSpacing: 1.6,
    textTransform: "uppercase" as const,
  },

  // Numeric — tabular figures for the HUD
  numeric: {
    fontFamily: fonts.display,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "500" as const,
    fontVariant: ["tabular-nums"] as ["tabular-nums"],
  },
  numericLarge: {
    fontFamily: fonts.display,
    fontSize: 22,
    lineHeight: 26,
    fontWeight: "500" as const,
    fontVariant: ["tabular-nums"] as ["tabular-nums"],
  },
} as const;

// Spacing — 4px grid
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

// Radii — rounded but organic, never pill-sharp except on CTAs
export const radius = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  pill: 999,
} as const;

// Elevation — warm, not crisp. CSS boxShadow string syntax (RN 0.76+)
// renders consistently across iOS and Android; Platform.select no longer needed.
export const elevation = {
  card: { boxShadow: "0 2px 8px rgba(31, 25, 19, 0.06)" },
  raised: { boxShadow: "0 6px 18px rgba(31, 25, 19, 0.10)" },
  glow: (color: string) => ({ boxShadow: `0 0 14px ${color}` }),
} as const;

// Motion tokens — all durations in ms
export const motion = {
  instant: 120,
  quick: 220,
  gentle: 360,
  breathe: 2600, // the characteristic apothecary breath
  breatheLong: 4200,
} as const;

export const theme = {
  palette,
  colors,
  stageColors,
  toolColors,
  fonts,
  type,
  space,
  radius,
  elevation,
  motion,
} as const;

export type Theme = typeof theme;
