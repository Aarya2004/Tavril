/**
 * Haptic feedback utility — wraps expo-haptics with safe fallback.
 * Every important action gets haptic feedback per spec.
 */

type HapticStyle =
  | "light"
  | "medium"
  | "heavy"
  | "success"
  | "warning"
  | "error";

/**
 * Fire haptic feedback. Silently no-ops if expo-haptics is unavailable
 * (web, simulators without haptic support, jest).
 */
export async function haptic(style: HapticStyle = "medium"): Promise<void> {
  try {
    // Dynamic import so this doesn't crash in jest / web environments
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore — expo-haptics types not declared; mocked in tests
    const Haptics = await import("expo-haptics");

    switch (style) {
      case "light":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        break;
      case "medium":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        break;
      case "heavy":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        break;
      case "success":
        await Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        );
        break;
      case "warning":
        await Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Warning,
        );
        break;
      case "error":
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        break;
    }
  } catch {
    // Silent no-op — haptics are enhancement, never load-bearing
  }
}
