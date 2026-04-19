/**
 * Tavril Design System — Typography Tokens
 * SF Pro Display on iOS (via 'System'), Inter fallback elsewhere.
 * Tight letter-spacing on hero numbers. Cinematic scale.
 *
 * No react-native imports — pure JS so this module works in Jest/Node.
 */

// Apothecary typography — Hoefler Text (iOS) / serif (Android) for display,
// Avenir Next (iOS) / sans-serif (Android) for body. Matches src/theme/tokens.ts.
// Using bare family names avoids pulling Platform into this pure module.
const DISPLAY = "Hoefler Text";
const BODY = "Avenir Next";
const MONO = "Menlo";

export const Typography = {
  // ---- Font families ----
  family: {
    display: DISPLAY,
    body: BODY,
    mono: MONO,
  },

  // ---- Scale ----
  size: {
    /** 72pt — hero numerals (Day 0 splash, Year 10) */
    hero: 72,
    /** 60pt — large hero numbers */
    heroLg: 60,
    /** 48pt — section hero numbers */
    heroMd: 48,
    /** 36pt — screen titles */
    title: 36,
    /** 28pt — card headings */
    heading: 28,
    /** 22pt — sub-headings */
    subheading: 22,
    /** 18pt — large body */
    bodyLg: 18,
    /** 16pt — body */
    body: 16,
    /** 14pt — secondary body */
    bodySm: 14,
    /** 12pt — captions, labels */
    caption: 12,
    /** 11pt — fine print */
    micro: 11,
  },

  // ---- Weights ----
  weight: {
    thin: "100" as const,
    light: "300" as const,
    regular: "400" as const,
    medium: "500" as const,
    semibold: "600" as const,
    bold: "700" as const,
    heavy: "800" as const,
    black: "900" as const,
  },

  // ---- Letter spacing ----
  tracking: {
    /** Hero numerals — tightest */
    heroTight: -3,
    /** Large headings */
    tight: -1,
    /** Normal body */
    normal: 0,
    /** Uppercase labels — widened */
    wide: 1.5,
    /** All-caps metadata */
    widest: 2.5,
  },

  // ---- Line heights ----
  leading: {
    none: 1,
    tight: 1.15,
    snug: 1.25,
    normal: 1.5,
    relaxed: 1.65,
  },
} as const;

/** Pre-composed text styles for common patterns */
export const TextStyles = {
  heroNumber: {
    fontFamily: Typography.family.display,
    fontSize: Typography.size.hero,
    fontWeight: Typography.weight.black,
    letterSpacing: Typography.tracking.heroTight,
    lineHeight: Typography.size.hero * Typography.leading.none,
  },
  heroNumberMd: {
    fontFamily: Typography.family.display,
    fontSize: Typography.size.heroMd,
    fontWeight: Typography.weight.black,
    letterSpacing: Typography.tracking.heroTight,
    lineHeight: Typography.size.heroMd * Typography.leading.none,
  },
  screenTitle: {
    fontFamily: Typography.family.display,
    fontSize: Typography.size.title,
    fontWeight: Typography.weight.bold,
    letterSpacing: Typography.tracking.tight,
  },
  cardHeading: {
    fontFamily: Typography.family.display,
    fontSize: Typography.size.heading,
    fontWeight: Typography.weight.bold,
    letterSpacing: Typography.tracking.tight,
  },
  sectionLabel: {
    fontFamily: Typography.family.body,
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    letterSpacing: Typography.tracking.widest,
    textTransform: "uppercase" as const,
  },
  body: {
    fontFamily: Typography.family.body,
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.regular,
    lineHeight: Typography.size.body * Typography.leading.normal,
  },
  caption: {
    fontFamily: Typography.family.body,
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.regular,
    lineHeight: Typography.size.caption * Typography.leading.relaxed,
  },
};
