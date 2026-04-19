/**
 * Tavril Extended Palette — Reference App Tokens
 *
 * Additive to colors.ts. Never import colors.ts here to avoid circular deps.
 * Each palette is traced to its source reference app.
 *
 * Reference map:
 *   OuraPalette  → Oura Ring app (ring gradients: Readiness/Sleep/Activity)
 *   WhoopPalette → Whoop app (Strain/Recovery color language)
 *   ArcPalette   → Arc Browser (vibrant workspace accent tokens)
 */

// Apothecary remap — the ring/strain palettes keep their semantic gradients
// but shift to earthy tones (moss, ochre, terracotta, plum) so nothing feels
// like neon-on-black anymore.

export const OuraPalette = {
  /** Readiness: moss tint → moss */
  readiness: ["#8FAE8D", "#2F4A3A"] as const,
  /** Sleep: plum tint → plum */
  sleep: ["#D4BCC9", "#6B4464"] as const,
  /** Activity: ochre → terracotta */
  activity: ["#B8893C", "#C25A3E"] as const,

  readinessPrimary: "#2F4A3A",
  readinessSecondary: "#8FAE8D",
  sleepPrimary: "#6B4464",
  sleepSecondary: "#D4BCC9",
  activityPrimary: "#C25A3E",
  activitySecondary: "#B8893C",

  readinessFaint: "rgba(47,74,58,0.10)",
  sleepFaint: "rgba(107,68,100,0.10)",
  activityFaint: "rgba(194,90,62,0.10)",
} as const;

export const WhoopPalette = {
  /** Strain gradient: ochreTint → ochre → terracotta (low → max) */
  strain: ["#E8D5A8", "#B8893C", "#C25A3E"] as const,
  /** Recovery: moss → ochre → terracotta (high → low) */
  recoveryHigh: "#2F4A3A",
  recoveryMid: "#B8893C",
  recoveryLow: "#C25A3E",

  strainLowGlow: "rgba(232,213,168,0.35)",
  strainMidGlow: "rgba(184,137,60,0.35)",
  strainHighGlow: "rgba(194,90,62,0.40)",

  cardSurface: "#FAF5EA",
  cardBorder: "rgba(31,25,19,0.08)",
} as const;

export const ArcPalette = {
  /** "Sunny" → ochre range */
  sunny: ["#E8D5A8", "#B8893C"] as const,
  sunnyPrimary: "#B8893C",

  /** "Mint" → moss range */
  mint: ["#C5D3C2", "#2F4A3A"] as const,
  mintPrimary: "#2F4A3A",

  /** "Plasma" → plum range */
  plasma: ["#D4BCC9", "#6B4464"] as const,
  plasmaPrimary: "#6B4464",

  switcherBackground: "rgba(31,25,19,0.04)",
  switcherIndicator: "rgba(31,25,19,0.08)",
  switcherBorder: "rgba(31,25,19,0.06)",

  spaceDotSize: 10,
} as const;

export type OuraPaletteType = typeof OuraPalette;
export type WhoopPaletteType = typeof WhoopPalette;
export type ArcPaletteType = typeof ArcPalette;
