/**
 * Picks the best-sounding en-US voice available on the device for Speech.speak.
 *
 * iOS ships two quality tiers through expo-speech:
 *   - Enhanced: larger neural voices the user downloaded via Settings → Accessibility
 *   - Default:  the built-in robotic compact voice (the "dudu" voice)
 *
 * Known good Enhanced/Premium identifiers on iOS (may or may not be downloaded):
 *   com.apple.voice.premium.en-US.Ava       — natural, warm (preferred)
 *   com.apple.voice.premium.en-US.Zoe
 *   com.apple.voice.premium.en-US.Evan
 *   com.apple.voice.enhanced.en-US.Ava
 *   com.apple.voice.enhanced.en-US.Samantha
 *
 * Selection order:
 *   1. Any premium en-US voice (exact identifier match against known list)
 *   2. Any Enhanced-quality en-US voice
 *   3. Default (undefined → system fallback)
 *
 * Result is memoized since getAvailableVoicesAsync is expensive. We cache
 * "resolved to no good voice" separately from "not yet resolved" so we
 * don't re-query on every speak() when the device has no enhanced voices
 * downloaded.
 */

import * as Speech from "expo-speech";

const PREFERRED_PREMIUM_IDS = [
  "com.apple.voice.premium.en-US.Ava",
  "com.apple.voice.premium.en-US.Zoe",
  "com.apple.voice.premium.en-US.Evan",
  "com.apple.voice.premium.en-US.Allison",
  "com.apple.voice.premium.en-US.Nathan",
  "com.apple.voice.premium.en-US.Noelle",
  "com.apple.voice.premium.en-US.Joelle",
  "com.apple.voice.enhanced.en-US.Ava",
  "com.apple.voice.enhanced.en-US.Evan",
  "com.apple.voice.enhanced.en-US.Samantha",
  "com.apple.voice.enhanced.en-US.Allison",
  "com.apple.voice.enhanced.en-US.Tom",
  "com.apple.voice.enhanced.en-US.Nicky",
  "com.apple.ttsbundle.siri_female_en-US_premium",
  "com.apple.ttsbundle.siri_male_en-US_premium",
];

type ResolvedVoice = { id: string | null };
let cachedVoice: ResolvedVoice | null = null;
let lookupPromise: Promise<string | null> | null = null;

export function getCachedVoiceId(): string | null {
  return cachedVoice?.id ?? null;
}

export async function resolveBestVoiceId(): Promise<string | null> {
  if (cachedVoice) return cachedVoice.id;
  if (lookupPromise) return lookupPromise;

  lookupPromise = (async () => {
    try {
      const voices = await Speech.getAvailableVoicesAsync();
      // Defensive: getAvailableVoicesAsync is documented to return Voice[]
      // but has been observed to return undefined on simulator in some
      // SDK versions — fall back to null so Speech.speak uses system default.
      if (!Array.isArray(voices) || voices.length === 0) {
        cachedVoice = { id: null };
        return null;
      }
      // Match by known preferred identifiers first.
      for (const id of PREFERRED_PREMIUM_IDS) {
        if (voices.some((v) => v.identifier === id)) {
          cachedVoice = { id };
          return id;
        }
      }
      // Fall back to any Enhanced-quality en-US voice.
      const enhanced = voices.find(
        (v) =>
          v.language.toLowerCase().startsWith("en") &&
          v.quality === Speech.VoiceQuality.Enhanced,
      );
      if (enhanced) {
        cachedVoice = { id: enhanced.identifier };
        return enhanced.identifier;
      }
      // Final fallback: cache a null result so we don't re-query on every
      // speak() call on devices with only compact voices installed.
      cachedVoice = { id: null };
      return null;
    } catch (err) {
      console.warn("[selectVoice] failed to list voices:", err);
      // Do NOT cache on hard error — next call should retry in case the
      // native bridge is temporarily unavailable (first-launch race).
      return null;
    } finally {
      lookupPromise = null;
    }
  })();

  return lookupPromise;
}

/**
 * Reset the memoized voice (test / dev helper — clears both cache tiers).
 */
export function __resetVoiceCacheForTests(): void {
  cachedVoice = null;
  lookupPromise = null;
}
