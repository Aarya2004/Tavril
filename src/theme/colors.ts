/**
 * Tavril Design System — Color Tokens (Apothecary)
 *
 * Remapped to the apothecary palette so every legacy screen inherits the
 * new theme without individual rewrites. The token shape is preserved
 * (bg/accent/semantic/text/gradient) for drop-in compatibility; only the
 * underlying color values now pull from the warm parchment + moss +
 * terracotta palette in src/theme/tokens.ts.
 */

// Apothecary palette — kept as literal hex so this module stays free of
// cross-module imports that could pull Platform code into early eval paths.
const P = {
  parchment: "#F4EDE0",
  parchmentDeep: "#EBE2D1",
  parchmentSoft: "#FAF5EA",
  vellum: "#E4D8C1",
  ink: "#1F1913",
  inkSoft: "#3D332A",
  inkMute: "#6B5E4F",
  inkFaint: "#9C8E7D",
  inkGhost: "#C6B9A5",
  moss: "#2F4A3A",
  mossDeep: "#1E3128",
  mossLight: "#6B8A74",
  mossTint: "#C5D3C2",
  mossGlow: "#8FAE8D",
  terracotta: "#C25A3E",
  terracottaDeep: "#8E3B25",
  terracottaTint: "#E8C9BD",
  ochre: "#B8893C",
  ochreDeep: "#7E5A20",
  ochreTint: "#E8D5A8",
  plum: "#6B4464",
  plumDeep: "#3E2739",
  plumTint: "#D4BCC9",
} as const;

export const Colors = {
  // ---- Backgrounds (were: deep blacks) → parchment layers ----
  bg: {
    base: P.parchment,
    app: P.parchment,
    surface: P.parchmentSoft,
    elevated: P.parchmentDeep,
    border: P.vellum,
    glass: "rgba(31,25,19,0.04)",
    glassBorder: "rgba(31,25,19,0.08)",
  },

  // ---- Accent Palette (were: neon cyan + violet) → moss + plum ----
  accent: {
    cyan: P.moss, // moss is the hero accent (replaces cyan)
    violet: P.plum, // plum replaces violet
    indigo: P.mossLight, // mid-stop
    cyanFaint: "rgba(47,74,58,0.10)",
    violetFaint: "rgba(107,68,100,0.10)",
  },

  // ---- Semantic Colors ----
  semantic: {
    success: P.moss,
    successFaint: "rgba(47,74,58,0.10)",
    warning: P.ochre,
    warningFaint: "rgba(184,137,60,0.14)",
    error: P.terracotta,
    errorFaint: "rgba(194,90,62,0.14)",
    info: P.ochre,
  },

  // ---- Typography (were: white on dark) → ink on parchment ----
  text: {
    primary: P.ink,
    secondary: P.inkSoft,
    muted: P.inkMute,
    disabled: P.inkGhost,
    inverse: P.parchmentSoft,
  },

  // ---- Gradients ----
  gradient: {
    primary: [P.moss, P.mossDeep] as const,
    hero: [P.mossTint, P.moss, P.mossDeep] as const,
    warning: [P.terracottaTint, P.terracotta] as const,
    success: [P.mossTint, P.moss] as const,
    surface: [P.parchmentSoft, P.parchmentDeep] as const,
    shimmer: [
      "rgba(31,25,19,0)",
      "rgba(31,25,19,0.03)",
      "rgba(31,25,19,0)",
    ] as const,
    gold: [P.ochreTint, P.ochre] as const,
    bgDeep: [P.parchmentSoft, P.parchment, P.parchmentDeep] as const,
  },
} as const;

export type ColorToken = typeof Colors;
