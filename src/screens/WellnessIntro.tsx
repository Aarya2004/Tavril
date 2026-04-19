import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Linking,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { BreathingOrb } from "../components/ui/BreathingOrb";
import { Hairline, PaperBackdrop } from "../components/ui/PaperBackdrop";
import { colors, motion, palette, radius, space, type } from "../theme/tokens";

const LEGAL_URLS = {
  privacy: "https://aarya2004.github.io/medbuddy-internal/privacy.html",
  terms: "https://aarya2004.github.io/medbuddy-internal/terms.html",
  medicalDisclaimer:
    "https://aarya2004.github.io/medbuddy-internal/medical-disclaimer.html",
} as const;

function openUrl(url: string): void {
  Linking.openURL(url).catch(() => null);
}

interface WellnessIntroProps {
  visible: boolean;
  onAccept: () => void;
}

const PRINCIPLES: { roman: string; lede: string; body: string }[] = [
  {
    roman: "I",
    lede: "An educational simulation",
    body:
      "Tavril models general pharmacology to illustrate potential interactions. It is not a medical device and does not render clinical decisions.",
  },
  {
    roman: "II",
    lede: "Always confirm with your provider",
    body:
      "Speak with your prescriber before altering a medication, a supplement, a dose, or the timing of either.",
  },
  {
    roman: "III",
    lede: "Flags are prompts to discuss",
    body:
      "Interaction alerts are informational — they surface what is worth considering with your clinician, not directives to act alone.",
  },
  {
    roman: "IV",
    lede: "In an emergency, dial 911",
    body:
      "If you feel unwell, suspect an overdose, or are in crisis, call 911 or go to the nearest emergency room.",
  },
];

// Staggered reveal — each principle fades in with a slight y-offset
const PrincipleRow: React.FC<{
  roman: string;
  lede: string;
  body: string;
  index: number;
}> = ({ roman, lede, body, index }) => {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: motion.gentle,
      delay: 240 + index * 110,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [anim, index]);
  return (
    <Animated.View
      style={{
        opacity: anim,
        transform: [
          {
            translateY: anim.interpolate({
              inputRange: [0, 1],
              outputRange: [12, 0],
            }),
          },
        ],
      }}
    >
      <View style={styles.principle}>
        <View style={styles.romanCol}>
          <Text style={styles.roman}>{roman}</Text>
          <View style={styles.romanBar} />
        </View>
        <View style={styles.principleBody}>
          <Text style={styles.principleLede}>{lede}</Text>
          <Text style={styles.principleText}>{body}</Text>
        </View>
      </View>
    </Animated.View>
  );
};

export function WellnessIntro({ visible, onAccept }: WellnessIntroProps) {
  const [understood, setUnderstood] = useState(false);
  const headerAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      headerAnim.setValue(0);
      return;
    }
    Animated.timing(headerAnim, {
      toValue: 1,
      duration: motion.gentle,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [headerAnim, visible]);

  const headerTranslate = headerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [14, 0],
  });

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={false}
      statusBarTranslucent
    >
      <View style={styles.root}>
        <PaperBackdrop accented />
        <SafeAreaView style={styles.safe}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
          >
            {/* Masthead */}
            <Animated.View
              style={[
                styles.masthead,
                {
                  opacity: headerAnim,
                  transform: [{ translateY: headerTranslate }],
                },
              ]}
            >
              <Text style={styles.issueLine}>No. I · MMXXVI</Text>
              <View style={styles.mastheadRow}>
                <Hairline style={{ flex: 1 }} />
                <Text style={styles.wordmark}>TAVRIL</Text>
                <Hairline style={{ flex: 1 }} />
              </View>
              <Text style={styles.subtitle}>
                A medication interaction simulator,{" "}
                <Text style={styles.subtitleEmph}>educationally read</Text>
              </Text>
            </Animated.View>

            {/* Orb */}
            <View style={styles.orbWrap}>
              <BreathingOrb mode="rest" size={132} />
            </View>

            {/* Preface */}
            <View style={styles.prefaceWrap}>
              <Text style={styles.prefaceLabel}>— Before you begin</Text>
              <Text style={styles.preface}>
                Four notes to read before stepping in. Tavril is a considered
                simulator; it will illustrate, flag, and prompt — it will never
                diagnose, prescribe, or stand in for your clinician.
              </Text>
            </View>

            {/* Principles */}
            <View style={styles.principles}>
              {PRINCIPLES.map((p, i) => (
                <PrincipleRow key={p.roman} {...p} index={i} />
              ))}
            </View>

            {/* Footnote */}
            <View style={styles.footnote}>
              <Text style={styles.footnoteText}>
                Tavril is not a substitute for professional medical advice,
                diagnosis, or treatment. It does not diagnose, treat, cure, or
                prevent any medical condition.
              </Text>
            </View>

            {/* Legal */}
            <View style={styles.legal}>
              <Pressable
                onPress={() => openUrl(LEGAL_URLS.privacy)}
                accessibilityRole="link"
              >
                <Text style={styles.legalLink}>Privacy</Text>
              </Pressable>
              <Text style={styles.legalSep}>·</Text>
              <Pressable
                onPress={() => openUrl(LEGAL_URLS.terms)}
                accessibilityRole="link"
              >
                <Text style={styles.legalLink}>Terms</Text>
              </Pressable>
              <Text style={styles.legalSep}>·</Text>
              <Pressable
                onPress={() => openUrl(LEGAL_URLS.medicalDisclaimer)}
                accessibilityRole="link"
              >
                <Text style={styles.legalLink}>Medical Disclaimer</Text>
              </Pressable>
            </View>

            {/* Checkbox — organic tick */}
            <Pressable
              style={styles.check}
              onPress={() => setUnderstood((prev) => !prev)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: understood }}
              accessibilityLabel="I understand Tavril is an educational simulation, not medical advice"
            >
              <View
                style={[
                  styles.checkBox,
                  understood && styles.checkBoxActive,
                ]}
              >
                {understood ? <Text style={styles.checkTick}>✓</Text> : null}
              </View>
              <Text style={styles.checkLabel}>
                I understand Tavril is an educational simulation, not medical
                advice.
              </Text>
            </Pressable>

            {/* CTA */}
            <Pressable
              style={[
                styles.cta,
                !understood && styles.ctaDisabled,
              ]}
              onPress={onAccept}
              disabled={!understood}
              accessibilityRole="button"
              accessibilityLabel="Continue to Tavril"
              accessibilityState={{ disabled: !understood }}
            >
              <Text
                style={[
                  styles.ctaText,
                  !understood && styles.ctaTextDisabled,
                ]}
              >
                Enter the apothecary
              </Text>
              <Text
                style={[
                  styles.ctaSub,
                  !understood && styles.ctaSubDisabled,
                ]}
              >
                Continue →
              </Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  scroll: {
    paddingHorizontal: space.xl,
    paddingTop: space.xl,
    paddingBottom: space.xxl,
  },

  masthead: {
    alignItems: "center",
    gap: space.sm,
    marginBottom: space.xl,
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
    fontSize: 30,
    letterSpacing: 6,
  },
  subtitle: {
    ...type.subtitle,
    color: colors.textSoft,
    fontSize: 15,
    textAlign: "center",
  },
  subtitleEmph: {
    color: colors.accent,
    fontStyle: "italic",
  },

  orbWrap: {
    alignItems: "center",
    marginBottom: space.xl,
  },

  prefaceWrap: {
    marginBottom: space.xl,
    paddingHorizontal: space.xs,
  },
  prefaceLabel: {
    ...type.subtitle,
    fontSize: 14,
    color: colors.accentDeep,
    marginBottom: space.xs,
  },
  preface: {
    ...type.body,
    fontSize: 17,
    lineHeight: 26,
    color: colors.textSoft,
    fontStyle: "italic",
    fontFamily: type.title.fontFamily,
  },

  principles: {
    gap: space.xl,
    marginBottom: space.xl,
  },
  principle: {
    flexDirection: "row",
    gap: space.lg,
    alignItems: "flex-start",
  },
  romanCol: {
    width: 36,
    alignItems: "center",
    gap: space.xs,
  },
  roman: {
    ...type.title,
    color: colors.accent,
    fontSize: 20,
    fontStyle: "italic",
  },
  romanBar: {
    width: 16,
    height: StyleSheet.hairlineWidth * 2,
    backgroundColor: colors.accent,
  },
  principleBody: {
    flex: 1,
    gap: space.xs,
  },
  principleLede: {
    ...type.subtitle,
    color: colors.text,
    fontSize: 17,
    lineHeight: 22,
    fontStyle: "italic",
  },
  principleText: {
    ...type.body,
    color: colors.textSoft,
    fontSize: 14.5,
    lineHeight: 22,
  },

  footnote: {
    backgroundColor: palette.parchmentSoft,
    borderRadius: radius.md,
    borderCurve: "continuous",
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderLeftWidth: 2,
    borderLeftColor: colors.textGhost,
    marginBottom: space.lg,
  },
  footnoteText: {
    ...type.caption,
    color: colors.textMute,
    lineHeight: 20,
    fontStyle: "italic",
  },

  legal: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: space.sm,
    marginBottom: space.xl,
    flexWrap: "wrap",
  },
  legalLink: {
    ...type.caption,
    color: colors.accentDeep,
    fontSize: 12.5,
    textDecorationLine: "underline",
  },
  legalSep: {
    ...type.caption,
    color: colors.textGhost,
  },

  check: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.md,
    marginBottom: space.xl,
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: colors.textMute,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.parchmentSoft,
    marginTop: 2,
  },
  checkBoxActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accent,
  },
  checkTick: {
    fontSize: 13,
    color: palette.parchmentSoft,
    fontWeight: "600",
  },
  checkLabel: {
    flex: 1,
    ...type.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSoft,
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
  ctaDisabled: {
    backgroundColor: palette.parchmentDeep,
    boxShadow: "none",
  },
  ctaText: {
    ...type.title,
    color: palette.parchmentSoft,
    fontSize: 18,
  },
  ctaTextDisabled: {
    color: colors.textMute,
  },
  ctaSub: {
    ...type.label,
    color: palette.mossTint,
    fontSize: 10,
  },
  ctaSubDisabled: {
    color: colors.textGhost,
  },
});
