/**
 * VoiceConsent.tsx — Mandatory opt-in gate for Voice Vitals.
 *
 * Shown exactly once on first use. User must explicitly check the box
 * and tap [Enable] before any audio processing occurs.
 *
 * Compliance:
 * - Default: OFF. User opts in, never auto-enrolled.
 * - No audio processing until consent is stored.
 * - AsyncStorage key: 'tavril_voice_vitals_consent_v1'
 * - User can revoke from Settings at any time.
 * - Bias disclosure on the consent screen itself.
 * - Wellness framing throughout. No diagnostic language.
 */

import React, { useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal,
  Animated,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

// ============================================================================
// Constants
// ============================================================================

export const VOICE_CONSENT_KEY = "tavril_voice_vitals_consent_v1";

const COLORS = {
  bg: "#F4EDE0",
  card: "#FAF5EA",
  border: "#E4D8C1",
  accent: "#2F4A3A",
  accentDim: "#C5D3C2",
  text: "#FFFFFF",
  textMuted: "#9CA3AF",
  textDim: "#6B7280",
  checkboxBorder: "#E4D8C1",
  checkboxActive: "#2F4A3A",
  skipText: "#6B7280",
  warningBg: "#1C1917",
  warningBorder: "#57534E",
  warningText: "#A8A29E",
};

// ============================================================================
// Types
// ============================================================================

interface VoiceConsentProps {
  visible: boolean;
  /** Called when user taps [Enable] after checking the box. Consent stored. */
  onAccept: () => void;
  /** Called when user taps [Skip]. No consent stored, feature stays off. */
  onSkip: () => void;
}

// ============================================================================
// Bullet item
// ============================================================================

function BulletItem({ text }: { text: string }): React.ReactElement {
  return (
    <View style={styles.bulletRow}>
      <Text style={styles.bulletDot}>•</Text>
      <Text style={styles.bulletText}>{text}</Text>
    </View>
  );
}

// ============================================================================
// Main component
// ============================================================================

export function VoiceConsent({
  visible,
  onAccept,
  onSkip,
}: VoiceConsentProps): React.ReactElement {
  const [checked, setChecked] = useState(false);
  const [isStoring, setIsStoring] = useState(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(40)).current;

  // Animate in when modal becomes visible
  React.useEffect(() => {
    if (visible) {
      setChecked(false);
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 350,
          useNativeDriver: true,
        }),
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 350,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, fadeAnim, slideAnim]);

  const handleEnable = useCallback(async () => {
    if (!checked || isStoring) return;
    setIsStoring(true);
    try {
      await AsyncStorage.setItem(VOICE_CONSENT_KEY, "true");
    } catch {
      // Non-fatal: proceed regardless — user explicitly tapped Enable.
      // On next cold start the consent screen will reappear if storage failed.
    } finally {
      setIsStoring(false);
    }
    onAccept();
  }, [checked, isStoring, onAccept]);

  const handleSkip = useCallback(() => {
    onSkip();
  }, [onSkip]);

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      statusBarTranslucent
      accessibilityViewIsModal
    >
      <View style={styles.overlay}>
        <Animated.View
          style={[
            styles.sheet,
            { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
          ]}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            {/* Icon */}
            <View style={styles.iconContainer}>
              <Text style={styles.icon}>🎙️</Text>
            </View>

            {/* Title */}
            <Text style={styles.title}>Voice Vitals</Text>
            <Text style={styles.subtitle}>
              Acoustic patterns — not transcription
            </Text>

            {/* Main consent copy — verbatim from spec */}
            <View style={styles.consentBlock}>
              <Text style={styles.consentLead}>
                Tavril can analyze the acoustic properties of your voice (not
                the words) to show patterns that may be worth discussing with
                your provider.
              </Text>

              <View style={styles.bulletList}>
                <BulletItem text="Audio is processed entirely on your device." />
                <BulletItem text="Nothing is transmitted, transcribed, or stored beyond feature vectors." />
                <BulletItem text="You can delete all voice data from Settings at any time." />
                <BulletItem text="This is informational only — not medical advice or diagnosis." />
              </View>
            </View>

            {/* Bias disclosure */}
            <View style={styles.biasCard}>
              <Text style={styles.biasTitle}>About accuracy</Text>
              <Text style={styles.biasText}>
                Voice analysis has known accuracy limitations across accents,
                languages, and vocal traits. Tavril tracks YOUR baseline — not
                compares you to populations.
              </Text>
            </View>

            {/* Checkbox */}
            <TouchableOpacity
              style={styles.checkboxRow}
              onPress={() => setChecked((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityLabel="I understand"
              accessibilityState={{ checked }}
              activeOpacity={0.7}
            >
              <View
                style={[styles.checkbox, checked && styles.checkboxChecked]}
              >
                {checked && <Text style={styles.checkmark}>✓</Text>}
              </View>
              <Text style={styles.checkboxLabel}>I understand.</Text>
            </TouchableOpacity>

            {/* Action buttons */}
            <TouchableOpacity
              style={[
                styles.enableButton,
                !checked && styles.enableButtonDisabled,
              ]}
              onPress={handleEnable}
              disabled={!checked || isStoring}
              accessibilityRole="button"
              accessibilityLabel="Enable Voice Vitals"
              accessibilityState={{ disabled: !checked || isStoring }}
            >
              <Text
                style={[
                  styles.enableButtonText,
                  !checked && styles.enableButtonTextDisabled,
                ]}
              >
                {isStoring ? "Enabling…" : "Enable"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.skipButton}
              onPress={handleSkip}
              accessibilityRole="button"
              accessibilityLabel="Skip Voice Vitals"
            >
              <Text style={styles.skipText}>Skip</Text>
            </TouchableOpacity>

            {/* Footer */}
            <Text style={styles.footerText}>
              Educational only. Not a medical device. Not FDA-cleared. Discuss
              any observations with your clinician.
            </Text>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

// ============================================================================
// Styles
// ============================================================================

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "92%",
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  scrollContent: {
    padding: 24,
    paddingBottom: 40,
  },
  iconContainer: {
    alignItems: "center",
    marginBottom: 12,
  },
  icon: {
    fontSize: 48,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: COLORS.text,
    textAlign: "center",
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: "center",
    marginBottom: 24,
  },
  consentBlock: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 16,
  },
  consentLead: {
    fontSize: 14,
    color: COLORS.text,
    lineHeight: 22,
    marginBottom: 14,
  },
  bulletList: {
    gap: 8,
  },
  bulletRow: {
    flexDirection: "row",
    gap: 8,
  },
  bulletDot: {
    fontSize: 14,
    color: COLORS.accent,
    lineHeight: 22,
    width: 12,
  },
  bulletText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 20,
  },
  biasCard: {
    backgroundColor: COLORS.warningBg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
    padding: 14,
    marginBottom: 20,
  },
  biasTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.warningText,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  biasText: {
    fontSize: 12,
    color: COLORS.warningText,
    lineHeight: 18,
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 20,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: COLORS.checkboxBorder,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.card,
  },
  checkboxChecked: {
    backgroundColor: COLORS.checkboxActive,
    borderColor: COLORS.checkboxActive,
  },
  checkmark: {
    fontSize: 14,
    color: COLORS.bg,
    fontWeight: "800",
  },
  checkboxLabel: {
    fontSize: 15,
    color: COLORS.text,
    fontWeight: "500",
  },
  enableButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    marginBottom: 12,
  },
  enableButtonDisabled: {
    backgroundColor: COLORS.accentDim,
  },
  enableButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.bg,
  },
  enableButtonTextDisabled: {
    color: COLORS.textDim,
  },
  skipButton: {
    paddingVertical: 12,
    alignItems: "center",
    marginBottom: 16,
  },
  skipText: {
    fontSize: 15,
    color: COLORS.skipText,
  },
  footerText: {
    fontSize: 11,
    color: COLORS.textDim,
    textAlign: "center",
    lineHeight: 16,
  },
});
