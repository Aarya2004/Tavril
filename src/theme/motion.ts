/**
 * Tavril Motion Tokens — Things 3 caliber spring physics
 *
 * Reference: Things 3 by Cultured Code — every interaction has a precise
 * spring config. 60fps. Haptic on every press. No easing that feels "off."
 *
 * Usage with react-native Animated.spring():
 *   Animated.spring(anim, { ...Motion.springSnappy, useNativeDriver: true })
 *
 * Usage as an easing function:
 *   Motion.easeOutCubic(ratio) → eased value in [0, 1]
 */

// ─── Spring configs (Animated.spring compatible) ──────────────────────────────

export const Motion = {
  /**
   * springSnappy — buttons, toggles, chips.
   * Fast response, minimal overshoot. Things 3 tap feedback.
   */
  springSnappy: {
    damping: 20,
    stiffness: 300,
    mass: 0.8,
  },

  /**
   * springBouncy — hero number reveals, card entrances, ring fills.
   * Pronounced bounce. Oura ring count-up feel.
   */
  springBouncy: {
    damping: 12,
    stiffness: 180,
    mass: 0.9,
  },

  /**
   * springSlow — page transitions, modal sheets.
   * Gentle, purposeful. No overshoot.
   */
  springSlow: {
    damping: 30,
    stiffness: 100,
    mass: 1.2,
  },

  /**
   * springSlide — Arc-style segment indicator sliding.
   * Fast settle, just a touch of spring.
   */
  springSlide: {
    damping: 22,
    stiffness: 260,
    mass: 0.9,
  },

  /**
   * springDramatic — Year 10 hero ring reveal.
   * Slow build, full overshoot. Cinematic.
   */
  springDramatic: {
    damping: 8,
    stiffness: 80,
    mass: 1.4,
  },
} as const;

// ─── Duration constants (ms) ──────────────────────────────────────────────────

export const MotionDuration = {
  /** 150ms — button press, haptic response */
  fast: 150,
  /** 250ms — standard transition */
  standard: 250,
  /** 400ms — card reveal, indicator slide */
  slow: 400,
  /** 800ms — ring fill animation */
  ring: 800,
  /** 1200ms — count-up hero number */
  countUp: 1200,
  /** 2000ms — dramatic Year 10 reveal */
  dramatic: 2000,
} as const;

// ─── Easing function ──────────────────────────────────────────────────────────

/**
 * easeOutCubic — smooth deceleration.
 * @param t Normalized time [0, 1]
 * @returns Eased value [0, 1]
 */
export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * easeInOutCubic — acceleration then deceleration.
 * @param t Normalized time [0, 1]
 * @returns Eased value [0, 1]
 */
export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// ─── Press scale constant (Things 3 spec) ─────────────────────────────────────

/** Standard press scale for all interactive elements. 0.97 per Things 3 spec. */
export const PRESS_SCALE_THINGS3 = 0.97;
