/**
 * Day 0 — New User Onboarding
 * Full-bleed gradient splash → welcome copy → HealthKit prompt → ready state.
 * Cinematic entrance. Every reveal is haptic + animated.
 */

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  Animated,
  Dimensions,
  ScrollView,
  TouchableOpacity,
} from "react-native";
import { Gradient } from "../../components/ui/Gradient";
import { GradientButton } from "../../components/ui/GradientButton";
import { GlassCard } from "../../components/ui/GlassCard";
import { PulseDot } from "../../components/ui/PulseDot";
import { StatusPill } from "../../components/ui/StatusPill";
import { haptic } from "../../components/ui/Haptic";
import { Colors, Typography, Spacing, Radius } from "../../theme";

const { width: SW, height: SH } = Dimensions.get("window");

type OnboardingStep = "splash" | "welcome" | "healthkit" | "ready";

interface Day0OnboardingProps {
  /** Called when user completes onboarding */
  onComplete?: () => void;
}

// ─── Splash Screen ───────────────────────────────────────────────────────────

function SplashScreen({ onNext }: { onNext: () => void }): React.ReactElement {
  const logoScale = useRef(new Animated.Value(0.6)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const pulseOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.delay(200),
      Animated.parallel([
        Animated.spring(logoScale, {
          toValue: 1,
          damping: 12,
          stiffness: 180,
          mass: 1,
          useNativeDriver: true,
        }),
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ]),
      Animated.delay(300),
      Animated.timing(taglineOpacity, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.delay(200),
      Animated.timing(pulseOpacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
    ]).start();
  }, [logoScale, logoOpacity, taglineOpacity, pulseOpacity]);

  useEffect(() => {
    const timer = setTimeout(() => {
      haptic("medium");
      onNext();
    }, 2800);
    return () => clearTimeout(timer);
  }, [onNext]);

  return (
    <Gradient colors={Colors.gradient.bgDeep} style={styles.splashFill}>
      {/* Ambient glow orb */}
      <View style={styles.glowOrbTop} />
      <View style={styles.glowOrbBottom} />

      <Animated.View
        style={[
          styles.splashCenter,
          { opacity: logoOpacity, transform: [{ scale: logoScale }] },
        ]}
      >
        <View style={styles.logoRing}>
          <PulseDot color={Colors.accent.cyan} size={14} active />
        </View>
        <Text style={styles.splashLogoText}>TAVRIL</Text>
        <Animated.Text
          style={[styles.splashTagline, { opacity: taglineOpacity }]}
        >
          A considered simulator for your medications.
        </Animated.Text>
      </Animated.View>

      <Animated.View style={[styles.splashBottom, { opacity: pulseOpacity }]}>
        <Text style={styles.splashSubtext}>Tap to continue</Text>
      </Animated.View>
    </Gradient>
  );
}

// ─── Welcome Screen ───────────────────────────────────────────────────────────

function WelcomeScreen({ onNext }: { onNext: () => void }): React.ReactElement {
  const containerOpacity = useRef(new Animated.Value(0)).current;
  const containerY = useRef(new Animated.Value(30)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(containerOpacity, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.spring(containerY, {
        toValue: 0,
        damping: 20,
        stiffness: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [containerOpacity, containerY]);

  return (
    <Gradient colors={Colors.gradient.bgDeep} style={styles.fill}>
      <View style={styles.glowOrbTop} />
      <SafeAreaView style={styles.fill}>
        <Animated.View
          style={[
            styles.welcomeContent,
            {
              opacity: containerOpacity,
              transform: [{ translateY: containerY }],
            },
          ]}
        >
          <StatusPill label="Day 0 — First Session" variant="cyan" />

          <Text style={styles.welcomeHeadline}>
            Your medications{"\n"}have never had{"\n"}
            <Text style={styles.welcomeHeadlineAccent}>an advocate.</Text>
            {"\n"}Until today.
          </Text>

          <Text style={styles.welcomeBody}>
            Tavril builds a living pharmacokinetic twin of you — learning how
            your body actually processes your medications over time.
          </Text>

          <View style={styles.featureList}>
            {[
              {
                icon: "⚗️",
                text: "On-device PK simulation — nothing leaves your phone",
              },
              {
                icon: "🧬",
                text: "Personalises to your metabolism, genetics, and labs",
              },
              { icon: "📈", text: "Gets smarter every day you use it" },
            ].map(({ icon, text }) => (
              <GlassCard
                key={text}
                style={styles.featureCard}
                animate
                delay={200}
              >
                <View style={styles.featureRow}>
                  <Text style={styles.featureIcon}>{icon}</Text>
                  <Text style={styles.featureText}>{text}</Text>
                </View>
              </GlassCard>
            ))}
          </View>

          <GradientButton
            label="Start My Journey"
            onPress={onNext}
            hapticStyle="success"
            style={styles.ctaButton}
          />
        </Animated.View>
      </SafeAreaView>
    </Gradient>
  );
}

// ─── HealthKit Prompt ─────────────────────────────────────────────────────────

function HealthKitScreen({
  onNext,
}: {
  onNext: () => void;
}): React.ReactElement {
  const [granted, setGranted] = useState(false);
  const cardOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(cardOpacity, {
      toValue: 1,
      duration: 400,
      delay: 100,
      useNativeDriver: true,
    }).start();
  }, [cardOpacity]);

  const handleGrant = useCallback(() => {
    haptic("success");
    setGranted(true);
    setTimeout(onNext, 700);
  }, [onNext]);

  const handleSkip = useCallback(() => {
    haptic("light");
    onNext();
  }, [onNext]);

  const DATA_TYPES = [
    "Medications",
    "Lab results (A1c, CBC, lipids)",
    "Vitals (HR, BP, SpO₂)",
    "Activity & sleep",
  ];

  return (
    <Gradient colors={Colors.gradient.bgDeep} style={styles.fill}>
      <SafeAreaView style={styles.fill}>
        <Animated.View style={[styles.hkContent, { opacity: cardOpacity }]}>
          <View style={styles.hkIconWrap}>
            <Text style={styles.hkIcon}>🏥</Text>
          </View>

          <Text style={styles.hkTitle}>Connect Apple Health</Text>
          <Text style={styles.hkBody}>
            Tavril reads your health data locally to personalise your
            simulation. All processing stays on your device — nothing is
            uploaded.
          </Text>

          <GlassCard style={styles.hkCard} animate>
            <Text style={styles.hkCardTitle}>Data Tavril reads:</Text>
            {DATA_TYPES.map((d) => (
              <View key={d} style={styles.hkDataRow}>
                <View style={styles.hkDataDot} />
                <Text style={styles.hkDataText}>{d}</Text>
              </View>
            ))}
          </GlassCard>

          {granted ? (
            <View style={styles.grantedRow}>
              <StatusPill label="Apple Health Connected" variant="success" />
            </View>
          ) : (
            <View style={styles.hkButtons}>
              <GradientButton
                label="Connect Apple Health"
                onPress={handleGrant}
                hapticStyle="success"
                style={styles.hkPrimaryBtn}
              />
              <TouchableOpacity onPress={handleSkip} style={styles.hkSkip}>
                <Text style={styles.hkSkipText}>Skip for now</Text>
              </TouchableOpacity>
            </View>
          )}
        </Animated.View>
      </SafeAreaView>
    </Gradient>
  );
}

// ─── Ready Screen ─────────────────────────────────────────────────────────────

function ReadyScreen({
  onComplete,
}: {
  onComplete?: () => void;
}): React.ReactElement {
  const scale = useRef(new Animated.Value(0.7)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    haptic("success");
    Animated.sequence([
      Animated.parallel([
        Animated.spring(scale, {
          toValue: 1,
          damping: 10,
          stiffness: 160,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
      ]),
      Animated.delay(300),
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
    ]).start();
  }, [scale, opacity, textOpacity]);

  return (
    <Gradient colors={Colors.gradient.bgDeep} style={styles.fill}>
      <View style={styles.glowOrbCenter} />
      <SafeAreaView style={styles.readyCenter}>
        <Animated.View style={{ opacity, transform: [{ scale }] }}>
          <View style={styles.readyIconWrap}>
            <PulseDot color={Colors.semantic.success} size={20} active />
          </View>
        </Animated.View>

        <Animated.View style={[styles.readyTextWrap, { opacity: textOpacity }]}>
          <Text style={styles.readyTitle}>Maya is ready.</Text>
          <Text style={styles.readyBody}>
            Your digital twin has been seeded with population pharmacokinetics.
            Over the next 30 days, Maya will learn how your body uniquely
            processes your medications.
          </Text>

          <GlassCard style={styles.readyStat} animate delay={400}>
            <Text style={styles.readyStatLabel}>Starting with</Text>
            <Text style={styles.readyStatValue}>Population PK baseline</Text>
            <Text style={styles.readyStatSub}>
              Personalisation begins at Day 14
            </Text>
          </GlassCard>

          <GradientButton
            label="Start First Simulation"
            onPress={onComplete ?? (() => null)}
            hapticStyle="success"
            style={styles.ctaButton}
          />
        </Animated.View>
      </SafeAreaView>
    </Gradient>
  );
}

// ─── Orchestrator ──────────────────────────────────────────────────────────────

export function Day0_Onboarding({
  onComplete,
}: Day0OnboardingProps): React.ReactElement {
  const [step, setStep] = useState<OnboardingStep>("splash");
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const transition = useCallback(
    (nextStep: OnboardingStep) => {
      // Fade out, switch content at mid-point, fade back in
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }).start(() => {
        setStep(nextStep);
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }).start();
      });
    },
    [fadeAnim],
  );

  return (
    <Animated.View style={[styles.fill, { opacity: fadeAnim }]}>
      {step === "splash" && (
        <SplashScreen onNext={() => transition("welcome")} />
      )}
      {step === "welcome" && (
        <WelcomeScreen onNext={() => transition("healthkit")} />
      )}
      {step === "healthkit" && (
        <HealthKitScreen onNext={() => transition("ready")} />
      )}
      {step === "ready" && <ReadyScreen onComplete={onComplete} />}
    </Animated.View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  fill: { flex: 1 },
  splashFill: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  glowOrbTop: {
    position: "absolute",
    top: -100,
    left: SW * 0.5 - 200,
    width: 400,
    height: 400,
    borderRadius: 200,
    backgroundColor: Colors.accent.cyan,
    opacity: 0.06,
  },
  glowOrbBottom: {
    position: "absolute",
    bottom: -80,
    right: -100,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: Colors.accent.violet,
    opacity: 0.08,
  },
  glowOrbCenter: {
    position: "absolute",
    top: SH * 0.3 - 150,
    left: SW * 0.5 - 150,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: Colors.semantic.success,
    opacity: 0.06,
  },
  splashCenter: {
    alignItems: "center",
    gap: Spacing.lg,
  },
  logoRing: {
    marginBottom: Spacing.sm,
  },
  splashLogoText: {
    fontFamily: Typography.family.display,
    fontSize: 54,
    fontWeight: "400",
    color: Colors.text.primary,
    letterSpacing: 14,
  },
  splashTagline: {
    fontFamily: Typography.family.display,
    fontSize: 17,
    fontStyle: "italic",
    fontWeight: "400",
    color: Colors.text.secondary,
    textAlign: "center",
    paddingHorizontal: Spacing.section,
    marginTop: Spacing.md,
  },
  splashBottom: {
    position: "absolute",
    bottom: 60,
  },
  splashSubtext: {
    fontSize: Typography.size.caption,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  welcomeContent: {
    flex: 1,
    paddingHorizontal: Spacing.xxl,
    paddingTop: Spacing.section,
    paddingBottom: Spacing.xxxl,
    gap: Spacing.xl,
  },
  welcomeHeadline: {
    fontFamily: "System",
    fontSize: 38,
    fontWeight: "800",
    color: Colors.text.primary,
    letterSpacing: -1.5,
    lineHeight: 46,
  },
  welcomeHeadlineAccent: {
    color: Colors.accent.cyan,
  },
  welcomeBody: {
    fontFamily: "System",
    fontSize: Typography.size.body,
    color: Colors.text.secondary,
    lineHeight: 26,
  },
  featureList: {
    gap: Spacing.sm,
    flex: 1,
  },
  featureCard: {
    padding: Spacing.lg,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
  },
  featureIcon: {
    fontSize: 22,
  },
  featureText: {
    flex: 1,
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    lineHeight: 20,
  },
  ctaButton: {
    marginTop: Spacing.sm,
  },
  hkContent: {
    flex: 1,
    paddingHorizontal: Spacing.xxl,
    paddingTop: Spacing.section,
    paddingBottom: Spacing.xxxl,
    gap: Spacing.xl,
    alignItems: "center",
  },
  hkIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 20,
    backgroundColor: Colors.bg.elevated,
    alignItems: "center",
    justifyContent: "center",
  },
  hkIcon: { fontSize: 40 },
  hkTitle: {
    fontFamily: "System",
    fontSize: Typography.size.heading,
    fontWeight: Typography.weight.bold,
    color: Colors.text.primary,
    textAlign: "center",
    letterSpacing: -1,
  },
  hkBody: {
    fontFamily: "System",
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    textAlign: "center",
    lineHeight: 22,
  },
  hkCard: {
    width: "100%",
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  hkCardTitle: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
    marginBottom: Spacing.xs,
  },
  hkDataRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
  },
  hkDataDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.accent.cyan,
  },
  hkDataText: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
  },
  grantedRow: {
    alignItems: "center",
    paddingTop: Spacing.md,
  },
  hkButtons: {
    width: "100%",
    gap: Spacing.md,
    alignItems: "center",
  },
  hkPrimaryBtn: {
    width: "100%",
  },
  hkSkip: {
    paddingVertical: Spacing.md,
  },
  hkSkipText: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.muted,
  },
  readyCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.xxl,
    gap: Spacing.xxl,
  },
  readyIconWrap: {
    width: 80,
    height: 80,
    alignItems: "center",
    justifyContent: "center",
  },
  readyTextWrap: {
    alignItems: "center",
    gap: Spacing.xl,
    width: "100%",
  },
  readyTitle: {
    fontFamily: "System",
    fontSize: Typography.size.title,
    fontWeight: Typography.weight.bold,
    color: Colors.text.primary,
    letterSpacing: -1,
    textAlign: "center",
  },
  readyBody: {
    fontSize: Typography.size.bodySm,
    color: Colors.text.secondary,
    textAlign: "center",
    lineHeight: 22,
  },
  readyStat: {
    width: "100%",
    alignItems: "center",
    gap: Spacing.xs,
  },
  readyStatLabel: {
    fontSize: Typography.size.caption,
    color: Colors.text.muted,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  readyStatValue: {
    fontSize: Typography.size.bodyLg,
    fontWeight: Typography.weight.semibold,
    color: Colors.accent.cyan,
  },
  readyStatSub: {
    fontSize: Typography.size.caption,
    color: Colors.text.muted,
  },
});
