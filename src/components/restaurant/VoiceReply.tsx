/**
 * VoiceReply — typewriter text reveal at 18ms/character.
 * Bubble springs in, then characters stream left-to-right.
 */

import React, { useEffect, useRef, useState } from "react";
import { View, Text, Animated, StyleSheet } from "react-native";
import { Colors, Spacing, Radius, Typography } from "../../theme";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface VoiceReplyProps {
  text: string;
  /** ms per character — spec says 18ms */
  charDelayMs?: number;
  visible: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

const MS_PER_CHAR = 18;

export function VoiceReply({
  text,
  charDelayMs = MS_PER_CHAR,
  visible,
}: VoiceReplyProps): React.ReactElement | null {
  const [displayed, setDisplayed] = useState("");
  const [done, setDone] = useState(false);

  // Bubble spring entrance
  const scale = useRef(new Animated.Value(0.85)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  // Typewriter interval ref
  const indexRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset when text/visible changes
  useEffect(() => {
    if (!visible) {
      setDisplayed("");
      setDone(false);
      indexRef.current = 0;
      if (timerRef.current) clearTimeout(timerRef.current);
      scale.setValue(0.85);
      opacity.setValue(0);
      return;
    }

    // Bubble entrance spring
    Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        damping: 16,
        stiffness: 260,
        mass: 0.9,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start();

    // Typewriter loop
    indexRef.current = 0;
    setDisplayed("");
    setDone(false);

    const tick = () => {
      indexRef.current += 1;
      setDisplayed(text.slice(0, indexRef.current));
      if (indexRef.current < text.length) {
        timerRef.current = setTimeout(tick, charDelayMs);
      } else {
        setDone(true);
      }
    };
    timerRef.current = setTimeout(tick, charDelayMs);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [visible, text, charDelayMs, scale, opacity]);

  if (!visible) return null;

  return (
    <Animated.View
      style={[styles.bubble, { transform: [{ scale }], opacity }]}
      accessibilityRole="text"
      accessibilityLabel={done ? text : "Loading voice reply"}
      accessibilityLiveRegion="polite"
    >
      {/* Avatar pip */}
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>T</Text>
      </View>

      <View style={styles.textArea}>
        <Text style={styles.label}>Tavril</Text>
        <Text style={styles.body}>
          {displayed}
          {!done && <Text style={styles.cursor}>|</Text>}
        </Text>
      </View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  bubble: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.md,
    backgroundColor: Colors.bg.elevated,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.bg.glassBorder,
    padding: Spacing.lg,
    // Subtle cyan glow
    shadowColor: Colors.accent.cyan,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 8,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.accent.cyanFaint,
    borderWidth: 1,
    borderColor: Colors.accent.cyan,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  avatarText: {
    color: Colors.accent.cyan,
    fontSize: 16,
    fontWeight: Typography.weight.bold,
  },
  textArea: {
    flex: 1,
    gap: Spacing.xs,
  },
  label: {
    fontSize: Typography.size.micro,
    fontWeight: Typography.weight.semibold,
    color: Colors.accent.cyan,
    letterSpacing: Typography.tracking.wide,
    textTransform: "uppercase",
  },
  body: {
    fontSize: Typography.size.bodySm,
    fontWeight: Typography.weight.regular,
    color: Colors.text.primary,
    lineHeight: Typography.size.bodySm * 1.55,
  },
  cursor: {
    color: Colors.accent.cyan,
    fontWeight: Typography.weight.bold,
  },
});
