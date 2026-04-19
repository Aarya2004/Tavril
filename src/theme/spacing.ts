/**
 * Tavril Design System — Spacing + Layout Tokens
 * 4pt base grid. Consistent rhythm throughout.
 */

export const Spacing = {
  /** 2pt */
  xxs: 2,
  /** 4pt */
  xs: 4,
  /** 8pt */
  sm: 8,
  /** 12pt */
  md: 12,
  /** 16pt */
  lg: 16,
  /** 20pt */
  xl: 20,
  /** 24pt */
  xxl: 24,
  /** 32pt */
  xxxl: 32,
  /** 40pt */
  section: 40,
  /** 56pt */
  hero: 56,
  /** 72pt */
  heroLg: 72,
} as const;

export const Radius = {
  /** 4pt — small inline elements */
  xs: 4,
  /** 8pt — pills, tags */
  sm: 8,
  /** 12pt — small cards */
  md: 12,
  /** 16pt — standard cards */
  lg: 16,
  /** 20pt — large cards */
  xl: 20,
  /** 24pt — sheets, modals */
  xxl: 24,
  /** 999pt — fully rounded (pills, buttons) */
  full: 999,
} as const;

// Shadow tokens — migrated from legacy shadowColor/shadowOffset/Opacity/Radius
// objects to CSS boxShadow string syntax (RN 0.76+). All shadows tinted to
// ink (rgba(31,25,19,*)) so they feel at home on parchment instead of glowing
// neon on black.
export const Shadow = {
  sm: { boxShadow: "0 2px 8px rgba(31, 25, 19, 0.08)" },
  md: { boxShadow: "0 4px 16px rgba(31, 25, 19, 0.10)" },
  lg: { boxShadow: "0 8px 24px rgba(31, 25, 19, 0.14)" },
  // Legacy glow names kept so existing callsites compile; tinted to moss /
  // plum / ochre instead of cyan / violet / mint.
  glowCyan: { boxShadow: "0 0 18px rgba(47, 74, 58, 0.35)" },
  glowViolet: { boxShadow: "0 0 18px rgba(107, 68, 100, 0.30)" },
  glowMint: { boxShadow: "0 0 18px rgba(143, 174, 141, 0.40)" },
} as const;
