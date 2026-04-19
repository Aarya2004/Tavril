/**
 * Tavril Design System — Animation Tokens
 * Spring physics, 60fps, Reanimated-compatible config.
 */

/** Spring presets for withSpring() */
export const Spring = {
  /** Snappy button press / micro-interaction */
  snappy: {
    damping: 20,
    stiffness: 400,
    mass: 0.8,
  },
  /** Standard interactive spring */
  standard: {
    damping: 18,
    stiffness: 280,
    mass: 1,
  },
  /** Bouncy — count-up reveals, hero number entrances */
  bouncy: {
    damping: 12,
    stiffness: 200,
    mass: 0.9,
  },
  /** Gentle settle — tab transitions, card reveals */
  gentle: {
    damping: 25,
    stiffness: 180,
    mass: 1.1,
  },
  /** Slow dramatic — Year 10 lifespan reveal */
  dramatic: {
    damping: 30,
    stiffness: 120,
    mass: 1.4,
  },
} as const;

/** Timing durations in ms */
export const Duration = {
  /** 80ms — instant micro feedback */
  instant: 80,
  /** 150ms — button press visual */
  fast: 150,
  /** 200ms — tab switch, small transitions */
  quick: 200,
  /** 300ms — standard fade/slide */
  normal: 300,
  /** 500ms — card entrance */
  medium: 500,
  /** 800ms — hero entrance, screen transitions */
  slow: 800,
  /** 1200ms — count-up animations */
  countUp: 1200,
  /** 2000ms — dramatic reveal sequences */
  dramatic: 2000,
} as const;

/** Easing curves (for non-spring animations) */
export const Easing = {
  /** Standard ease-out */
  out: "easeOut" as const,
  /** Ease-in for exits */
  in: "easeIn" as const,
  /** Ease-in-out for repositioning */
  inOut: "easeInOut" as const,
  /** Linear — progress bars, shimmer */
  linear: "linear" as const,
};

/** Button press scale — always 0.97 per spec */
export const PRESS_SCALE = 0.97;

/** Opacity for disabled states */
export const DISABLED_OPACITY = 0.4;

/** Active tab indicator scale */
export const TAB_ACTIVE_SCALE = 1.08;
