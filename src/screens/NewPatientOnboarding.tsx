/**
 * NewPatientOnboarding — Day 0 live-voice flow for the keynote demo.
 *
 * Full-screen takeover that opens the demo:
 *   1. Tavril introduces herself via TTS.
 *   2. Presenter taps to start "listening" (or speaks if STT is wired).
 *   3. Medications tapped / heard appear as animated chips.
 *   4. Each chip fires `dispatchTool('update_profile', ...)` so the
 *      downstream PK engine and scopes have real data, not stubs.
 *   5. "Show my body's response" advances the demo phase to `week-1`.
 *
 * Apothecary theme — parchment, moss, italic serif hero.
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Easing,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from "react-native";

import { BreathingOrb } from "../components/ui/BreathingOrb";
import { Hairline, PaperBackdrop } from "../components/ui/PaperBackdrop";
import { haptic } from "../components/ui/Haptic";
import { DemoBadge } from "../components/demo/DemoBadge";
import {
  colors,
  motion as motionTokens,
  palette,
  radius,
  space,
  type,
} from "../theme/tokens";

import { useDemoPhase } from "../lib/demo/demoPhase";
import { getScenarioForPhase } from "../lib/demo/phaseScenarios";
import type { HealthProfile } from "../types/pk";
import { dispatchTool } from "../lib/tools/dispatcher";
import { speak, stopSpeaking } from "../lib/voice/speak";
import { resetModelsAndSttState } from "../hooks/useAudioCapture";

// ---------------------------------------------------------------------------
// Demo config
// ---------------------------------------------------------------------------

const QUICK_PICK_MEDS: ReadonlyArray<{
  key: string;
  name: string;
  doseMg: number;
  blurb: string;
  mark: string; // apothecary mark / sigil
}> = [
  {
    key: "metformin",
    name: "Metformin",
    doseMg: 500,
    blurb: "500 mg · twice daily",
    mark: "M",
  },
  {
    key: "lisinopril",
    name: "Lisinopril",
    doseMg: 10,
    blurb: "10 mg · morning",
    mark: "L",
  },
  {
    key: "atorvastatin",
    name: "Atorvastatin",
    doseMg: 20,
    blurb: "20 mg · evening",
    mark: "A",
  },
  {
    key: "sertraline",
    name: "Sertraline",
    doseMg: 50,
    blurb: "50 mg · morning",
    mark: "S",
  },
];

const EMPTY_PROFILE: HealthProfile = {
  userId: "demo-tavril-001",
  patient: { name: "Alex", age: 54 },
  medications: [],
  supplements: [],
  foods: [],
  conditions: [],
  allergies: [],
  lastUpdatedIso: new Date(0).toISOString(),
  isCalibrated: false,
};

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface IdentifiedMed {
  id: string;
  name: string;
  doseMg: number;
  blurb: string;
  mark: string;
}

interface NewPatientOnboardingProps {
  onProfileUpdated?: (profile: HealthProfile) => void;
  onComplete?: () => void;
  onCaptureMedication?: () => Promise<string | null>;
  muted?: boolean;
}

// ---------------------------------------------------------------------------
// Animated entries
// ---------------------------------------------------------------------------

// MedEntry — inscribed-ledger row with serif mark, name, italic dose.
function MedEntry({
  med,
  index,
  style,
}: {
  med: IdentifiedMed;
  index: number;
  style?: ViewStyle;
}): React.ReactElement {
  const fade = useRef(new Animated.Value(0)).current;
  const translate = useRef(new Animated.Value(10)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: motionTokens.gentle,
        delay: index * 70,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(translate, {
        toValue: 0,
        damping: 16,
        stiffness: 240,
        delay: index * 70,
        useNativeDriver: true,
      }),
    ]).start();
  }, [fade, translate, index]);

  return (
    <Animated.View
      style={[
        styles.entry,
        style,
        { opacity: fade, transform: [{ translateY: translate }] },
      ]}
    >
      <View style={styles.entryMark}>
        <Text style={styles.entryMarkText}>{med.mark}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.entryName}>{med.name}</Text>
        <Text style={styles.entryBlurb}>{med.blurb}</Text>
      </View>
      <Text style={styles.entryCheck}>✓</Text>
    </Animated.View>
  );
}

// Staggered fade-in for the masthead.
function FadeIn({
  children,
  delay = 0,
  offset = 10,
}: {
  children: React.ReactNode;
  delay?: number;
  offset?: number;
}): React.ReactElement {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: motionTokens.gentle,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [anim, delay]);
  return (
    <Animated.View
      style={{
        opacity: anim,
        transform: [
          {
            translateY: anim.interpolate({
              inputRange: [0, 1],
              outputRange: [offset, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

function resolveMedFromUtterance(
  raw: string,
): (typeof QUICK_PICK_MEDS)[number] | null {
  const q = raw.toLowerCase();
  for (const m of QUICK_PICK_MEDS) {
    if (q.includes(m.key)) return m;
    if (q.includes(m.name.toLowerCase())) return m;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Main screen
// ---------------------------------------------------------------------------

export function NewPatientOnboarding({
  onProfileUpdated,
  onComplete,
  onCaptureMedication,
  muted = false,
}: NewPatientOnboardingProps): React.ReactElement {
  const { advance, setPhase } = useDemoPhase();
  const scenario = getScenarioForPhase("new-patient");

  const [profile, setProfile] = useState<HealthProfile>(EMPTY_PROFILE);
  const [meds, setMeds] = useState<IdentifiedMed[]>([]);
  const [isListening, setIsListening] = useState(false);
  // `isProcessing` is distinct from `isListening`. Gemma 4 audio-in can take
  // 15–25 seconds on simulator; without a visible "thinking" state the UI
  // stays frozen in listening mode and users assume the app hung.
  const [isProcessing, setIsProcessing] = useState(false);
  const [status, setStatus] = useState<string>(
    "Tap a medication or hold the stone to tell me aloud.",
  );

  const micPress = useRef(new Animated.Value(1)).current;
  const ctaPress = useRef(new Animated.Value(1)).current;

  const pressIn = (v: Animated.Value) =>
    Animated.spring(v, {
      toValue: 0.94,
      damping: 18,
      stiffness: 340,
      useNativeDriver: true,
    }).start();
  const pressOut = (v: Animated.Value) =>
    Animated.spring(v, {
      toValue: 1,
      damping: 14,
      stiffness: 260,
      useNativeDriver: true,
    }).start();

  useEffect(() => {
    setPhase("new-patient");
  }, [setPhase]);

  useEffect(() => {
    if (muted) return undefined;
    let cancelled = false;
    (async () => {
      try {
        await speak(scenario.voiceLine);
      } catch {
        // Silent no-op.
      }
      if (cancelled) setStatus("Ready when you are.");
    })();
    return () => {
      cancelled = true;
      void stopSpeaking();
    };
  }, [muted, scenario.voiceLine]);

  const addMedication = useCallback(
    async (entry: (typeof QUICK_PICK_MEDS)[number], spoken = false) => {
      if (meds.some((m) => m.id === entry.key)) return;
      void haptic("light");
      try {
        const { updatedProfile } = await dispatchTool(
          "update_profile",
          { substance: entry.key, action: "add", dose: String(entry.doseMg) },
          profile,
        );
        if (updatedProfile) {
          setProfile(updatedProfile);
          onProfileUpdated?.(updatedProfile);
        }
      } catch {
        // PK dispatcher failures must not break the demo.
      }
      setMeds((prev) => [
        ...prev,
        {
          id: entry.key,
          name: entry.name,
          doseMg: entry.doseMg,
          blurb: entry.blurb,
          mark: entry.mark,
        },
      ]);
      setStatus(`Inscribed — ${entry.name}.`);
      // When the medication came from Gemma's STT (not a quick-pick tap),
      // speak a confirmation so the user hears Tavril respond.
      if (spoken && !muted) {
        void speak(
          `Got it — ${entry.name}, ${entry.doseMg} milligrams. Inscribed.`,
        ).catch(() => {});
      }
    },
    [meds, profile, onProfileUpdated, muted],
  );

  const handleMicPress = useCallback(async () => {
    if (!onCaptureMedication) {
      setStatus("Voice offline — tap a quick-pick below.");
      void haptic("warning");
      return;
    }
    if (isListening) return;

    setIsListening(true);
    setIsProcessing(false);
    setStatus("Listening carefully…");
    void haptic("medium");

    // Flip from listening → processing after ~5.2s so the UI visibly hands
    // off from "recording" to "thinking" once the capture window closes.
    // App.tsx's onCaptureMedication sleeps 5000ms before stopRecording, so
    // the real mic-closed moment is ~5.2s after this call starts.
    const handoff = setTimeout(() => {
      setIsListening(false);
      setIsProcessing(true);
      setStatus("Thinking · running Tavril on-device…");
    }, 5200);

    try {
      const utterance = await onCaptureMedication();
      clearTimeout(handoff);
      if (!utterance) {
        setStatus(
          "Couldn't hear anything — type the med below, or tap a quick-pick.",
        );
        return;
      }
      const match = resolveMedFromUtterance(utterance);
      if (match) {
        await addMedication(match, true);
      } else {
        setStatus(
          `Heard "${utterance.slice(0, 40)}" — tap the matching quick-pick or type it.`,
        );
        if (!muted) {
          void speak(
            `I heard you say "${utterance.slice(0, 60)}" — but I'm not sure which medication. Tap one below or try again.`,
          ).catch(() => {});
        }
      }
    } catch (err) {
      clearTimeout(handoff);
      const msg = err instanceof Error ? err.message : String(err);
      // Surface permission / mic-busy errors so the user can actually fix
      // them instead of assuming the model is broken.
      if (/permission/i.test(msg)) {
        setStatus("Mic permission denied — grant it in iOS Settings → Tavril.");
      } else if (/recording/i.test(msg) || /audio/i.test(msg)) {
        setStatus(`Mic error: ${msg}. Type the med below to continue.`);
      } else {
        setStatus(`Voice failed: ${msg}. Type or tap a quick-pick.`);
      }
    } finally {
      clearTimeout(handoff);
      setIsListening(false);
      setIsProcessing(false);
    }
  }, [onCaptureMedication, isListening, addMedication]);

  const handleShowResponse = useCallback(() => {
    void haptic("success");
    void stopSpeaking();
    if (onComplete) {
      onComplete();
    } else {
      advance();
    }
  }, [advance, onComplete]);

  // Typed input — keynote safety valve. If STT flakes during the live demo
  // the presenter can type a medication name and the same `dispatchTool`
  // pipeline fires. Looks up against QUICK_PICK_MEDS first; if no match,
  // adds a free-text chip that still participates in the narrative.
  const [typedMed, setTypedMed] = useState<string>("");
  const handleSubmitTyped = useCallback(async () => {
    const raw = typedMed.trim();
    if (!raw) return;
    setTypedMed("");
    const match = resolveMedFromUtterance(raw);
    if (match) {
      await addMedication(match);
      setStatus(`Added ${match.name}.`);
    } else {
      // Free-text med the quick-pick table doesn't know — still show it as
      // an identified chip so the demo doesn't silently drop the input.
      void haptic("light");
      setMeds((prev) => [
        ...prev,
        {
          id: `typed-${raw.toLowerCase().replace(/\s+/g, "-")}`,
          name: raw,
          doseMg: 0,
          blurb: "typed",
          mark: raw.charAt(0).toUpperCase() || "?",
        },
      ]);
      setStatus(`Inscribed — ${raw}.`);
    }
  }, [typedMed, addMedication]);

  const showCta = meds.length > 0;
  const orbMode: "rest" | "listening" | "processing" = isProcessing
    ? "processing"
    : isListening
      ? "listening"
      : "rest";

  const statusColor = useMemo(() => {
    if (isProcessing) return colors.accentDeep;
    if (isListening) return colors.info;
    if (meds.length > 0) return colors.accent;
    return colors.textMute;
  }, [isListening, isProcessing, meds.length]);

  return (
    <View style={styles.root}>
      <PaperBackdrop accented />
      <SafeAreaView style={styles.safe}>
        <DemoBadge phaseOverride="new-patient" />

        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {/* Masthead — issue line + wordmark + italic subtitle */}
          <FadeIn>
            <View style={styles.masthead}>
              <Text style={styles.issueLine}>DAY 0 · FIRST CONSULTATION</Text>
              <View style={styles.mastheadRow}>
                <Hairline style={{ flex: 1 }} />
                <Text style={styles.wordmark}>TAVRIL</Text>
                <Hairline style={{ flex: 1 }} />
              </View>
            </View>
          </FadeIn>

          {/* Breathing orb hero */}
          <FadeIn delay={120}>
            <View style={styles.orbWrap}>
              <BreathingOrb mode={orbMode} size={148} />
            </View>
          </FadeIn>

          {/* Greeting */}
          <FadeIn delay={220}>
            <Text style={styles.greeting}>
              Hello, I'm <Text style={styles.greetingEmph}>Tavril</Text>.
            </Text>
            <Text style={styles.subtitle}>
              Tell me what you're taking — and I'll begin to model how your body
              responds.
            </Text>
          </FadeIn>

          {/* Mic (the stone) */}
          <FadeIn delay={320}>
            <View style={styles.micWrap}>
              <Animated.View style={{ transform: [{ scale: micPress }] }}>
                <Pressable
                  onPressIn={() => {
                    if (isProcessing) return;
                    pressIn(micPress);
                    handleMicPress();
                  }}
                  onPressOut={() => pressOut(micPress)}
                  disabled={isProcessing}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isProcessing
                      ? "Tavril is thinking"
                      : "Hold to speak a medication"
                  }
                  accessibilityState={{
                    busy: isListening || isProcessing,
                    disabled: isProcessing,
                  }}
                  style={[
                    styles.mic,
                    isListening && styles.micActive,
                    isProcessing && styles.micProcessing,
                  ]}
                >
                  <Text
                    style={[
                      styles.micGlyph,
                      isListening && styles.micGlyphActive,
                      isProcessing && styles.micGlyphProcessing,
                    ]}
                  >
                    {isProcessing ? "⋯" : "◉"}
                  </Text>
                </Pressable>
              </Animated.View>
              <Text style={styles.micHint}>
                {isProcessing
                  ? "Running Tavril on-device…"
                  : isListening
                    ? "Hold as you speak"
                    : "Hold to speak"}
              </Text>
            </View>
          </FadeIn>

          {/* Typed fallback — works even if mic permission is denied */}
          <FadeIn delay={360}>
            <View style={styles.typedRow}>
              <TextInput
                value={typedMed}
                onChangeText={setTypedMed}
                placeholder="Or type a medication…"
                placeholderTextColor={colors.textMute}
                style={styles.typedInput}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={handleSubmitTyped}
                accessibilityLabel="Type a medication name"
              />
              <Pressable
                onPress={handleSubmitTyped}
                disabled={!typedMed.trim()}
                accessibilityRole="button"
                accessibilityLabel="Add typed medication"
                style={({ pressed }) => [
                  styles.typedSubmit,
                  !typedMed.trim() && styles.typedSubmitDisabled,
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Text style={styles.typedSubmitText}>Add</Text>
              </Pressable>
            </View>
          </FadeIn>

          {/* Status line */}
          <FadeIn delay={400}>
            <Text style={[styles.status, { color: statusColor }]}>
              {status}
            </Text>
          </FadeIn>

          {/* Quick picks */}
          <FadeIn delay={480}>
            <Text style={styles.sectionLabel}>— Quick picks</Text>
            <View style={styles.quickPickGrid}>
              {QUICK_PICK_MEDS.map((m, i) => {
                const added = meds.some((x) => x.id === m.key);
                return (
                  <QuickPickCard
                    key={m.key}
                    med={m}
                    added={added}
                    onPress={() => addMedication(m)}
                    index={i}
                  />
                );
              })}
            </View>
          </FadeIn>

          {/* Inscribed ledger */}
          {meds.length > 0 ? (
            <View style={styles.ledgerWrap}>
              <Text style={styles.sectionLabel}>— Inscribed</Text>
              <View style={styles.ledger}>
                {meds.map((m, i) => (
                  <MedEntry key={m.id} med={m} index={i} />
                ))}
              </View>
            </View>
          ) : null}

          {/* CTA */}
          {showCta ? (
            <Animated.View
              style={[styles.ctaWrap, { transform: [{ scale: ctaPress }] }]}
            >
              <Pressable
                onPressIn={() => pressIn(ctaPress)}
                onPressOut={() => pressOut(ctaPress)}
                onPress={handleShowResponse}
                accessibilityRole="button"
                accessibilityLabel="Show my body's response"
                style={styles.cta}
              >
                <Text style={styles.ctaText}>Show my body's response</Text>
                <Text style={styles.ctaSub}>— continue →</Text>
              </Pressable>
            </Animated.View>
          ) : null}

          {/* Recovery: if STT keeps failing with "empty error", the Cactus
              model folder is likely corrupt from a previous partial download.
              This button wipes + forces a fresh re-download. */}
          <Pressable
            onPress={async () => {
              setStatus("Resetting models — close and reopen the app…");
              void haptic("warning");
              await resetModelsAndSttState();
              setStatus(
                "Done. Close the app fully, reopen, and let it re-download.",
              );
            }}
            accessibilityRole="button"
            accessibilityLabel="Reset models if voice keeps failing"
            style={styles.resetLink}
          >
            <Text style={styles.resetLinkText}>
              voice failing? reset models
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

// ---------------------------------------------------------------------------
// QuickPickCard — separate so it can own its own press-scale
// ---------------------------------------------------------------------------

function QuickPickCard({
  med,
  added,
  onPress,
  index,
}: {
  med: (typeof QUICK_PICK_MEDS)[number];
  added: boolean;
  onPress: () => void;
  index: number;
}): React.ReactElement {
  const scale = useRef(new Animated.Value(1)).current;
  const enter = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: motionTokens.gentle,
      delay: 520 + index * 60,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [enter, index]);

  return (
    <Animated.View
      style={{
        flex: 1,
        minWidth: "47%",
        opacity: enter,
        transform: [
          { scale },
          {
            translateY: enter.interpolate({
              inputRange: [0, 1],
              outputRange: [8, 0],
            }),
          },
        ],
      }}
    >
      <Pressable
        onPressIn={() =>
          Animated.spring(scale, {
            toValue: 0.95,
            damping: 18,
            stiffness: 340,
            useNativeDriver: true,
          }).start()
        }
        onPressOut={() =>
          Animated.spring(scale, {
            toValue: 1,
            damping: 14,
            stiffness: 260,
            useNativeDriver: true,
          }).start()
        }
        onPress={added ? undefined : onPress}
        disabled={added}
        accessibilityRole="button"
        accessibilityLabel={`Add ${med.name} ${med.doseMg} milligrams`}
        accessibilityState={{ disabled: added }}
        style={[styles.quickPick, added && styles.quickPickAdded]}
      >
        <View style={styles.quickPickHead}>
          <View style={[styles.quickMark, added && styles.quickMarkAdded]}>
            <Text
              style={[styles.quickMarkText, added && styles.quickMarkTextAdded]}
            >
              {added ? "✓" : med.mark}
            </Text>
          </View>
          <Text style={styles.quickName}>{med.name}</Text>
        </View>
        <Text style={styles.quickBlurb}>{med.blurb}</Text>
      </Pressable>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  scroll: {
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.xxxl,
    gap: space.lg,
  },

  // Masthead
  masthead: {
    alignItems: "center",
    gap: space.sm,
    paddingTop: space.sm,
  },
  issueLine: {
    ...type.label,
    color: colors.textMute,
    fontSize: 10,
  },
  mastheadRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    width: "100%",
  },
  wordmark: {
    ...type.title,
    color: colors.text,
    fontSize: 28,
    letterSpacing: 6,
  },

  // Orb
  orbWrap: {
    alignItems: "center",
    marginTop: space.sm,
  },

  // Greeting
  greeting: {
    ...type.display,
    fontSize: 32,
    lineHeight: 38,
    color: colors.text,
    textAlign: "center",
  },
  greetingEmph: {
    fontStyle: "italic",
    color: colors.accent,
  },
  subtitle: {
    ...type.subtitle,
    color: colors.textSoft,
    fontSize: 17,
    textAlign: "center",
    paddingHorizontal: space.md,
    marginTop: space.sm,
  },

  // Mic
  micWrap: {
    alignItems: "center",
    gap: space.sm,
    marginTop: space.sm,
  },
  mic: {
    width: 104,
    height: 104,
    borderRadius: 52,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.parchmentSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
    boxShadow: "0 6px 14px rgba(31, 25, 19, 0.08)",
  },
  micActive: {
    backgroundColor: palette.mossTint,
    borderColor: colors.accent,
  },
  micProcessing: {
    backgroundColor: palette.parchmentDeep,
    borderColor: colors.accentDeep,
    opacity: 0.85,
  },
  micGlyph: {
    fontSize: 32,
    color: colors.accentDeep,
  },
  micGlyphActive: {
    color: colors.accent,
  },
  micGlyphProcessing: {
    color: colors.accentDeep,
    fontSize: 38,
  },
  micHint: {
    ...type.label,
    color: colors.textMute,
    fontSize: 9.5,
  },

  // Status
  status: {
    ...type.subtitle,
    fontSize: 15,
    textAlign: "center",
    minHeight: 22,
    paddingHorizontal: space.md,
  },

  // Section label
  sectionLabel: {
    ...type.subtitle,
    fontSize: 14,
    color: colors.textSoft,
    fontStyle: "italic",
    marginBottom: space.sm,
  },

  // Quick picks
  quickPickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.md,
  },
  quickPick: {
    backgroundColor: palette.parchmentSoft,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
    padding: space.lg,
    gap: 6,
  },
  quickPickAdded: {
    backgroundColor: palette.mossTint,
    borderColor: colors.accent,
  },
  quickPickHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
  },
  quickMark: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.parchmentDeep,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
  },
  quickMarkAdded: {
    backgroundColor: colors.accent,
    borderColor: colors.accentDeep,
  },
  quickMarkText: {
    ...type.title,
    color: colors.textSoft,
    fontSize: 14,
    fontStyle: "italic",
  },
  quickMarkTextAdded: {
    color: palette.parchmentSoft,
    fontStyle: "normal",
  },
  quickName: {
    ...type.subtitle,
    color: colors.text,
    fontSize: 16,
    flex: 1,
  },
  quickBlurb: {
    ...type.caption,
    color: colors.textMute,
    fontStyle: "italic",
    fontSize: 12.5,
  },

  // Ledger
  ledgerWrap: {
    gap: space.sm,
  },
  ledger: {
    backgroundColor: palette.parchmentSoft,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    borderLeftWidth: 2,
    borderLeftColor: colors.accent,
    padding: space.md,
    gap: 2,
  },
  entry: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
  },
  entryMark: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.parchmentDeep,
  },
  entryMarkText: {
    ...type.title,
    color: colors.accentDeep,
    fontSize: 14,
    fontStyle: "italic",
  },
  entryName: {
    ...type.subtitle,
    fontSize: 15,
    color: colors.text,
  },
  entryBlurb: {
    ...type.caption,
    color: colors.textMute,
    fontStyle: "italic",
    fontSize: 12,
    marginTop: 1,
  },
  entryCheck: {
    ...type.title,
    color: colors.accent,
    fontSize: 16,
  },

  // CTA
  ctaWrap: {
    marginTop: space.md,
  },
  cta: {
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    boxShadow: "0 8px 18px rgba(30, 49, 40, 0.22)",
  },
  ctaText: {
    ...type.title,
    color: palette.parchmentSoft,
    fontSize: 18,
  },
  ctaSub: {
    ...type.label,
    color: palette.mossTint,
    fontSize: 10,
  },
  resetLink: {
    alignSelf: "center",
    marginTop: space.xl,
    paddingVertical: space.xs,
    paddingHorizontal: space.md,
    opacity: 0.5,
  },
  resetLinkText: {
    ...type.label,
    fontSize: 10,
    letterSpacing: 1,
    color: palette.ink,
    textDecorationLine: "underline",
  },
  typedRow: {
    flexDirection: "row",
    gap: space.sm,
    alignItems: "center",
    marginTop: space.sm,
  },
  typedInput: {
    flex: 1,
    paddingVertical: space.md,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
    backgroundColor: palette.parchmentSoft,
    color: colors.text,
    fontSize: 15,
    fontFamily: type.body.fontFamily,
  },
  typedSubmit: {
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderCurve: "continuous",
    backgroundColor: colors.accent,
    boxShadow: "0 4px 10px rgba(30, 49, 40, 0.18)",
  },
  typedSubmitDisabled: {
    opacity: 0.35,
    boxShadow: "none",
  },
  typedSubmitText: {
    ...type.label,
    color: palette.parchmentSoft,
    fontSize: 11,
  },
});
