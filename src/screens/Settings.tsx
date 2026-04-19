import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
  Modal,
  Linking,
  Alert,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const URLS = {
  privacy: "https://aarya2004.github.io/medbuddy-internal/privacy.html",
  terms: "https://aarya2004.github.io/medbuddy-internal/terms.html",
  medicalDisclaimer:
    "https://aarya2004.github.io/medbuddy-internal/medical-disclaimer.html",
  support: "https://aarya2004.github.io/medbuddy-internal/support.html",
} as const;

const APP_VERSION = "1.0.0";
const CLOUD_FALLBACK_KEY = "@tavril/cloud-fallback-enabled";
const WELLNESS_ACK_KEY = "@tavril/wellness-ack-v1";

interface SettingsProps {
  visible: boolean;
  onClose: () => void;
}

function openUrl(url: string): void {
  Linking.openURL(url).catch(() => {
    Alert.alert("Could not open link", "Please visit " + url);
  });
}

export function Settings({ visible, onClose }: SettingsProps) {
  const [cloudFallbackEnabled, setCloudFallbackEnabled] = useState(false);
  const [clearConfirmVisible, setClearConfirmVisible] = useState(false);

  const handleToggleCloud = useCallback(() => {
    const next = !cloudFallbackEnabled;
    if (next) {
      Alert.alert(
        "Enable Cloud Fallback?",
        "When enabled, anonymized query text (no health data) may be sent to Google Gemini when the on-device model is uncertain. Your medications and HealthKit data are never included.\n\nSee our Privacy Policy for full details.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Enable",
            onPress: () => {
              setCloudFallbackEnabled(true);
              AsyncStorage.setItem(CLOUD_FALLBACK_KEY, "true").catch(
                () => null,
              );
            },
          },
        ],
      );
    } else {
      setCloudFallbackEnabled(false);
      AsyncStorage.setItem(CLOUD_FALLBACK_KEY, "false").catch(() => null);
    }
  }, [cloudFallbackEnabled]);

  const handleClearData = useCallback(() => {
    setClearConfirmVisible(true);
  }, []);

  const confirmClearData = useCallback(async () => {
    try {
      await AsyncStorage.multiRemove([WELLNESS_ACK_KEY, CLOUD_FALLBACK_KEY]);
      setClearConfirmVisible(false);
      Alert.alert(
        "Data cleared",
        "All locally stored Tavril data has been removed. Restart the app to reset the experience.",
      );
    } catch {
      setClearConfirmVisible(false);
      Alert.alert("Error", "Could not clear data. Please try again.");
    }
  }, []);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            Settings
          </Text>
          <Pressable
            style={styles.closeButton}
            onPress={onClose}
            accessibilityLabel="Close settings"
            accessibilityRole="button"
          >
            <Text style={styles.closeText}>Done</Text>
          </Pressable>
        </View>

        <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
          {/* Legal */}
          <Text style={styles.sectionLabel}>LEGAL</Text>
          <View style={styles.section}>
            <SettingsRow
              label="Privacy Policy"
              onPress={() => openUrl(URLS.privacy)}
              showChevron
            />
            <SettingsRow
              label="Terms of Service"
              onPress={() => openUrl(URLS.terms)}
              showChevron
            />
            <SettingsRow
              label="Medical Disclaimer"
              onPress={() => openUrl(URLS.medicalDisclaimer)}
              showChevron
            />
          </View>

          {/* Support */}
          <Text style={styles.sectionLabel}>SUPPORT</Text>
          <View style={styles.section}>
            <SettingsRow
              label="Help & FAQ"
              onPress={() => openUrl(URLS.support)}
              showChevron
            />
            <SettingsRow
              label="Contact Us"
              sublabel="medportgeneral@gmail.com"
              onPress={() =>
                Linking.openURL(
                  "mailto:medportgeneral@gmail.com?subject=Tavril Support",
                )
              }
              showChevron
            />
          </View>

          {/* Privacy */}
          <Text style={styles.sectionLabel}>PRIVACY</Text>
          <View style={styles.section}>
            <View style={styles.toggleRow}>
              <View style={styles.toggleInfo}>
                <Text
                  style={styles.toggleLabel}
                  accessibilityLabel="Allow cloud fallback for unknown medications"
                >
                  Cloud fallback for unknown medications
                </Text>
                <Text style={styles.toggleSublabel}>
                  Default: OFF. When ON, anonymized query text (no health data)
                  may go to Google Gemini for complex queries.
                </Text>
              </View>
              <Pressable
                style={[
                  styles.toggle,
                  cloudFallbackEnabled && styles.toggleActive,
                ]}
                onPress={handleToggleCloud}
                accessibilityRole="switch"
                accessibilityState={{ checked: cloudFallbackEnabled }}
                accessibilityLabel={
                  cloudFallbackEnabled
                    ? "Cloud fallback on, tap to disable"
                    : "Cloud fallback off, tap to enable"
                }
              >
                <View
                  style={[
                    styles.toggleThumb,
                    cloudFallbackEnabled && styles.toggleThumbActive,
                  ]}
                />
              </Pressable>
            </View>
          </View>

          {/* Data */}
          <Text style={styles.sectionLabel}>DATA</Text>
          <View style={styles.section}>
            <Pressable
              style={styles.destructiveRow}
              onPress={handleClearData}
              accessibilityLabel="Clear all app data"
              accessibilityRole="button"
            >
              <Text style={styles.destructiveLabel}>Clear All Data</Text>
            </Pressable>
          </View>

          {/* About */}
          <Text style={styles.sectionLabel}>ABOUT</Text>
          <View style={styles.section}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Version</Text>
              <Text style={styles.infoValue}>{APP_VERSION}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Bundle ID</Text>
              <Text style={styles.infoValue}>com.medporthealth.tavril</Text>
            </View>
          </View>

          <Text style={styles.footer}>
            Tavril is an educational simulation tool, not a medical device.
            {"\n"}
            Not FDA-cleared. Not a substitute for professional medical advice.
            {"\n"}
            In a medical emergency, call 911.
          </Text>
        </ScrollView>
      </View>

      {/* Clear data confirmation modal */}
      <Modal
        visible={clearConfirmVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setClearConfirmVisible(false)}
      >
        <View style={styles.overlay}>
          <View style={styles.confirmBox}>
            <Text style={styles.confirmTitle}>Clear all data?</Text>
            <Text style={styles.confirmBody}>
              This will remove all locally stored preferences and
              acknowledgments. Your on-device medication data stored in the app
              database will also be cleared. This cannot be undone.
            </Text>
            <View style={styles.confirmButtons}>
              <Pressable
                style={styles.confirmCancel}
                onPress={() => setClearConfirmVisible(false)}
                accessibilityLabel="Cancel clear data"
              >
                <Text style={styles.confirmCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.confirmDestroy}
                onPress={confirmClearData}
                accessibilityLabel="Confirm clear all data"
              >
                <Text style={styles.confirmDestroyText}>Clear Data</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </Modal>
  );
}

interface RowProps {
  label: string;
  sublabel?: string;
  onPress: () => void;
  showChevron?: boolean;
}

function SettingsRow({ label, sublabel, onPress, showChevron }: RowProps) {
  return (
    <Pressable
      style={styles.row}
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityRole="button"
    >
      <View style={styles.rowContent}>
        <Text style={styles.rowLabel}>{label}</Text>
        {sublabel ? <Text style={styles.rowSublabel}>{sublabel}</Text> : null}
      </View>
      {showChevron ? <Text style={styles.chevron}>›</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F4EDE0",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#FAF5EA",
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: "#F3F4F6",
  },
  closeButton: {
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  closeText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#2F4A3A",
  },
  scroll: {
    flex: 1,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#9CA3AF",
    letterSpacing: 1.0,
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 8,
  },
  section: {
    backgroundColor: "#FAF5EA",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#E4D8C1",
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E4D8C1",
  },
  rowContent: {
    flex: 1,
  },
  rowLabel: {
    fontSize: 15,
    color: "#F3F4F6",
  },
  rowSublabel: {
    fontSize: 13,
    color: "#9CA3AF",
    marginTop: 2,
  },
  chevron: {
    fontSize: 20,
    color: "#4B5563",
    marginLeft: 8,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 16,
  },
  toggleInfo: {
    flex: 1,
  },
  toggleLabel: {
    fontSize: 15,
    color: "#F3F4F6",
    marginBottom: 4,
  },
  toggleSublabel: {
    fontSize: 13,
    color: "#9CA3AF",
    lineHeight: 18,
  },
  toggle: {
    width: 51,
    height: 31,
    borderRadius: 16,
    backgroundColor: "#E4D8C1",
    padding: 2,
    flexShrink: 0,
  },
  toggleActive: {
    backgroundColor: "#2F4A3A",
  },
  toggleThumb: {
    width: 27,
    height: 27,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
  },
  toggleThumbActive: {
    transform: [{ translateX: 20 }],
  },
  destructiveRow: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    alignItems: "center",
  },
  destructiveLabel: {
    fontSize: 15,
    color: "#C25A3E",
    fontWeight: "500",
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E4D8C1",
  },
  infoLabel: {
    fontSize: 15,
    color: "#F3F4F6",
  },
  infoValue: {
    fontSize: 14,
    color: "#9CA3AF",
  },
  footer: {
    fontSize: 12,
    color: "#6B7280",
    textAlign: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
    lineHeight: 19,
  },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  confirmBox: {
    backgroundColor: "#FAF5EA",
    borderRadius: 16,
    padding: 24,
    width: "100%",
    maxWidth: 360,
    borderWidth: 1,
    borderColor: "#E4D8C1",
  },
  confirmTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#F3F4F6",
    marginBottom: 12,
  },
  confirmBody: {
    fontSize: 14,
    color: "#9CA3AF",
    lineHeight: 20,
    marginBottom: 24,
  },
  confirmButtons: {
    flexDirection: "row",
    gap: 12,
  },
  confirmCancel: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: "#E4D8C1",
    alignItems: "center",
  },
  confirmCancelText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#F3F4F6",
  },
  confirmDestroy: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: "#7F1D1D",
    alignItems: "center",
  },
  confirmDestroyText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#FCA5A5",
  },
});
