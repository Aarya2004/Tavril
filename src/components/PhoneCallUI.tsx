import React, { useEffect, useMemo, useRef } from "react";
import {
  Animated,
  Easing,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { BreathingOrb } from "./ui/BreathingOrb";
import { Hairline, PaperBackdrop } from "./ui/PaperBackdrop";
import { colors, motion, palette, radius, space, type } from "../theme/tokens";

interface PhoneCallUIProps {
  isActive: boolean;
  isListening: boolean;
  isProcessing: boolean;
  isSpeaking: boolean;
  audioLevel: number;
  transcript: string;
  response: string;
  onStartCall: () => void;
  onEndCall: () => void;
  onStartListening: () => void;
  onStopListening: () => void;
}

type OrbMode = "rest" | "listening" | "speaking" | "processing";

function resolveOrbMode(
  isActive: boolean,
  isListening: boolean,
  isProcessing: boolean,
  isSpeaking: boolean,
): OrbMode {
  if (!isActive) return "rest";
  if (isProcessing) return "processing";
  if (isSpeaking) return "speaking";
  if (isListening) return "listening";
  return "rest";
}

function resolveStatus(
  isActive: boolean,
  isListening: boolean,
  isProcessing: boolean,
  isSpeaking: boolean,
): { label: string; eyebrow: string } {
  if (!isActive) return { eyebrow: "Apothecary · Session dormant", label: "Begin a consultation" };
  if (isProcessing) return { eyebrow: "Tavril · Considering", label: "Consulting the compendium" };
  if (isSpeaking) return { eyebrow: "Tavril · Speaking", label: "Listen — the simulator is reading" };
  if (isListening) return { eyebrow: "You · Speaking", label: "Listening carefully" };
  return { eyebrow: "Tavril · Ready", label: "Hold the stone to speak" };
}

// Fades/translates in child when mounted. Used for transcript cards.
const InkReveal: React.FC<{
  children: React.ReactNode;
  delay?: number;
}> = ({ children, delay = 0 }) => {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: motion.gentle,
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
              outputRange: [8, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
};

export function PhoneCallUI({
  isActive,
  isListening,
  isProcessing,
  isSpeaking,
  audioLevel,
  transcript,
  response,
  onStartCall,
  onEndCall,
  onStartListening,
  onStopListening,
}: PhoneCallUIProps) {
  const orbMode = resolveOrbMode(isActive, isListening, isProcessing, isSpeaking);
  const status = resolveStatus(isActive, isListening, isProcessing, isSpeaking);

  // Press scale on call/end buttons — tactile without being bouncy
  const callPress = useRef(new Animated.Value(1)).current;
  const endPress = useRef(new Animated.Value(1)).current;
  const micPress = useRef(new Animated.Value(1)).current;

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

  // Micro pulse on the mic-hint dot when listening — tiny heartbeat
  const heartbeat = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!isListening) {
      heartbeat.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(heartbeat, {
          toValue: 1,
          duration: 480,
          useNativeDriver: true,
        }),
        Animated.timing(heartbeat, {
          toValue: 0,
          duration: 520,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [heartbeat, isListening]);

  const hint = useMemo(() => {
    if (isProcessing) return "Consulting";
    if (isListening) return "Release to send";
    if (isSpeaking) return "Hold to interrupt";
    return "Hold to speak";
  }, [isListening, isProcessing, isSpeaking]);

  return (
    <View style={styles.root}>
      <PaperBackdrop accented />
      <SafeAreaView style={styles.safe}>
        {/* Masthead — apothecary-journal header */}
        <View style={styles.masthead}>
          <Text style={styles.mastheadEyebrow}>MMXXVI · EDUCATIONAL SIMULATION</Text>
          <View style={styles.mastheadRow}>
            <Hairline style={{ flex: 1 }} />
            <Text style={styles.mastheadMark}>T · A · V · R · I · L</Text>
            <Hairline style={{ flex: 1 }} />
          </View>
          <Text style={styles.mastheadSub}>
            A considered simulator for medication interactions
          </Text>
        </View>

        {/* Hero — breathing orb */}
        <View style={styles.hero}>
          <BreathingOrb mode={orbMode} level={audioLevel} size={184} />
          <View style={styles.heroCopy}>
            <Text style={styles.heroEyebrow}>{status.eyebrow}</Text>
            <Text style={styles.heroTitle}>{status.label}</Text>
          </View>
        </View>

        {/* Transcript ledger — only when there's content */}
        {isActive && (transcript || response) ? (
          <View style={styles.ledger}>
            {transcript ? (
              <InkReveal>
                <View style={styles.ledgerEntry}>
                  <Text style={styles.ledgerCue}>— You spoke</Text>
                  <Text style={styles.ledgerText}>{transcript}</Text>
                </View>
              </InkReveal>
            ) : null}
            {response ? (
              <InkReveal delay={80}>
                <View style={[styles.ledgerEntry, styles.ledgerEntryReply]}>
                  <Text style={[styles.ledgerCue, styles.ledgerCueReply]}>
                    — Tavril replies
                  </Text>
                  <Text style={[styles.ledgerText, styles.ledgerTextReply]}>
                    {response}
                  </Text>
                </View>
              </InkReveal>
            ) : null}
          </View>
        ) : (
          <View style={styles.idleCopy}>
            <Text style={styles.idleLead}>
              {isActive
                ? isSpeaking
                  ? "Hold the stone to interrupt — you can cut in while Tavril is speaking."
                  : "Hold the stone and speak plainly — your dosage, a question, a concern."
                : "Tap the seal below to begin. Tavril will illustrate potential interactions and flag what to discuss with your prescriber."}
            </Text>
          </View>
        )}

        {/* Controls */}
        <View style={styles.controls}>
          {!isActive ? (
            <Animated.View style={{ transform: [{ scale: callPress }] }}>
              <Pressable
                onPressIn={() => pressIn(callPress)}
                onPressOut={() => pressOut(callPress)}
                onPress={onStartCall}
                accessibilityLabel="Begin consultation with Tavril"
                accessibilityRole="button"
                style={styles.sealButton}
              >
                <View style={styles.sealRing}>
                  <View style={styles.sealInner}>
                    <Text style={styles.sealText}>Begin</Text>
                    <Text style={styles.sealSub}>consultation</Text>
                  </View>
                </View>
              </Pressable>
            </Animated.View>
          ) : (
            <View style={styles.activeRow}>
              <Animated.View
                style={{ transform: [{ scale: endPress }] }}
              >
                <Pressable
                  onPressIn={() => pressIn(endPress)}
                  onPressOut={() => pressOut(endPress)}
                  onPress={onEndCall}
                  accessibilityLabel="End consultation"
                  accessibilityRole="button"
                  style={styles.endBtn}
                >
                  <Text style={styles.endBtnGlyph}>✕</Text>
                  <Text style={styles.endBtnLabel}>End</Text>
                </Pressable>
              </Animated.View>

              <Animated.View style={{ transform: [{ scale: micPress }] }}>
                <Pressable
                  onPressIn={() => {
                    pressIn(micPress);
                    if (!isProcessing) onStartListening();
                  }}
                  onPressOut={() => {
                    pressOut(micPress);
                    if (!isProcessing) onStopListening();
                  }}
                  disabled={isProcessing}
                  accessibilityLabel={hint}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isProcessing }}
                  style={[
                    styles.micBtn,
                    isListening && styles.micBtnActive,
                    isProcessing && styles.micBtnDisabled,
                  ]}
                >
                  <View style={styles.micInner}>
                    <Animated.View
                      style={[
                        styles.micPulse,
                        {
                          opacity: heartbeat.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.25, 0.7],
                          }),
                          transform: [
                            {
                              scale: heartbeat.interpolate({
                                inputRange: [0, 1],
                                outputRange: [1, 1.28],
                              }),
                            },
                          ],
                        },
                      ]}
                    />
                    <Text style={styles.micGlyph}>◉</Text>
                  </View>
                  <Text style={styles.micLabel}>{hint}</Text>
                </Pressable>
              </Animated.View>

              <View style={styles.endBtnSpacer} />
            </View>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  safe: {
    flex: 1,
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.xl,
    justifyContent: "space-between",
  },

  // Masthead
  masthead: {
    alignItems: "center",
    gap: space.sm,
    paddingTop: space.sm,
  },
  mastheadEyebrow: {
    ...type.label,
    color: colors.textMute,
  },
  mastheadRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    width: "100%",
  },
  mastheadMark: {
    ...type.title,
    color: colors.text,
    letterSpacing: 4,
    fontSize: 18,
  },
  mastheadSub: {
    ...type.subtitle,
    fontSize: 14,
    color: colors.textSoft,
    textAlign: "center",
  },

  // Hero
  hero: {
    alignItems: "center",
    gap: space.lg,
  },
  heroCopy: {
    alignItems: "center",
    gap: 6,
    paddingHorizontal: space.md,
  },
  heroEyebrow: {
    ...type.label,
    color: colors.accent,
    fontSize: 10.5,
  },
  heroTitle: {
    ...type.display,
    fontSize: 28,
    lineHeight: 34,
    color: colors.text,
    textAlign: "center",
  },

  // Ledger
  ledger: {
    gap: space.md,
    paddingHorizontal: space.xs,
  },
  ledgerEntry: {
    backgroundColor: colors.bgRaised,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderLeftWidth: 2,
    borderLeftColor: colors.textGhost,
  },
  ledgerEntryReply: {
    backgroundColor: palette.mossTint,
    borderLeftColor: colors.accent,
  },
  ledgerCue: {
    ...type.subtitle,
    fontSize: 13,
    color: colors.textMute,
    marginBottom: 4,
  },
  ledgerCueReply: {
    color: colors.accentDeep,
  },
  ledgerText: {
    ...type.body,
    color: colors.text,
    fontSize: 16,
    lineHeight: 24,
  },
  ledgerTextReply: {
    color: colors.accentDeep,
    fontFamily: type.title.fontFamily,
    fontSize: 17,
    lineHeight: 26,
  },

  // Idle copy
  idleCopy: {
    paddingHorizontal: space.lg,
    alignItems: "center",
  },
  idleLead: {
    ...type.subtitle,
    color: colors.textSoft,
    fontSize: 16,
    lineHeight: 24,
    textAlign: "center",
  },

  // Controls
  controls: {
    alignItems: "center",
    paddingBottom: space.md,
  },
  sealButton: {
    alignItems: "center",
    justifyContent: "center",
  },
  sealRing: {
    width: 148,
    height: 148,
    borderRadius: 74,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  sealInner: {
    width: 128,
    height: 128,
    borderRadius: 64,
    borderCurve: "continuous",
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 10px 22px rgba(30, 49, 40, 0.22)",
  },
  sealText: {
    ...type.title,
    color: palette.parchmentSoft,
    fontSize: 22,
  },
  sealSub: {
    ...type.label,
    color: palette.mossTint,
    fontSize: 9,
    marginTop: 2,
  },

  activeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    paddingHorizontal: space.sm,
  },
  endBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderCurve: "continuous",
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.alert,
    alignItems: "center",
    justifyContent: "center",
  },
  endBtnSpacer: {
    width: 64,
  },
  endBtnGlyph: {
    ...type.title,
    color: colors.alert,
    fontSize: 20,
  },
  endBtnLabel: {
    ...type.label,
    color: colors.alert,
    fontSize: 8,
    marginTop: 2,
  },

  micBtn: {
    width: 126,
    height: 126,
    borderRadius: 63,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.parchmentSoft,
    borderWidth: 1,
    borderColor: colors.divider,
    boxShadow: "0 6px 14px rgba(31, 25, 19, 0.08)",
  },
  micBtnActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accentDeep,
  },
  micBtnDisabled: {
    opacity: 0.5,
  },
  micInner: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  micPulse: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 36,
    borderCurve: "continuous",
    backgroundColor: palette.parchmentSoft,
    opacity: 0.4,
  },
  micGlyph: {
    fontSize: 28,
    color: colors.accentDeep,
  },
  micLabel: {
    ...type.label,
    color: colors.accentDeep,
    fontSize: 9,
    marginTop: 4,
  },
});
