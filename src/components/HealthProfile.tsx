import React from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import { HealthProfile as HealthProfileType } from "../types";

interface HealthProfileProps {
  profile: HealthProfileType | null;
}

export function HealthProfile({ profile }: HealthProfileProps) {
  if (!profile) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>The profile</Text>
        </View>
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>
            No profile inscribed yet — begin a consultation.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>The profile</Text>
        <Text style={styles.lastUpdated}>
          As of {new Date(profile.lastUpdated).toLocaleDateString()}
        </Text>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Medications */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionIcon}>💊</Text>
            <Text style={styles.sectionTitle}>Medications</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countText}>{profile.medications.length}</Text>
            </View>
          </View>
          {profile.medications.length === 0 ? (
            <Text style={styles.noItems}>No medications recorded</Text>
          ) : (
            profile.medications.map((med, index) => (
              <View key={index} style={styles.item}>
                <Text style={styles.itemName}>{med.name}</Text>
                <Text style={styles.itemDetails}>
                  {[med.dose, med.frequency].filter(Boolean).join(" • ")}
                </Text>
              </View>
            ))
          )}
        </View>

        {/* Supplements */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionIcon}>🌿</Text>
            <Text style={styles.sectionTitle}>Supplements</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countText}>{profile.supplements.length}</Text>
            </View>
          </View>
          {profile.supplements.length === 0 ? (
            <Text style={styles.noItems}>No supplements recorded</Text>
          ) : (
            profile.supplements.map((supp, index) => (
              <View key={index} style={styles.item}>
                <Text style={styles.itemName}>{supp.name}</Text>
                {supp.dose && (
                  <Text style={styles.itemDetails}>{supp.dose}</Text>
                )}
              </View>
            ))
          )}
        </View>

        {/* Foods to Watch */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionIcon}>🍽️</Text>
            <Text style={styles.sectionTitle}>Foods to Watch</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countText}>{profile.foods.length}</Text>
            </View>
          </View>
          {profile.foods.length === 0 ? (
            <Text style={styles.noItems}>No relevant foods recorded</Text>
          ) : (
            profile.foods.map((food, index) => (
              <View key={index} style={styles.item}>
                <Text style={styles.itemName}>{food.name}</Text>
                <Text style={styles.itemDetails}>{food.frequency}</Text>
              </View>
            ))
          )}
        </View>

        {/* Conditions */}
        {profile.conditions.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionIcon}>🏥</Text>
              <Text style={styles.sectionTitle}>Conditions</Text>
            </View>
            <View style={styles.tagContainer}>
              {profile.conditions.map((condition, index) => (
                <View key={index} style={styles.tag}>
                  <Text style={styles.tagText}>{condition}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Allergies */}
        {profile.allergies.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionIcon}>⚠️</Text>
              <Text style={styles.sectionTitle}>Allergies</Text>
            </View>
            <View style={styles.tagContainer}>
              {profile.allergies.map((allergy, index) => (
                <View key={index} style={[styles.tag, styles.allergyTag]}>
                  <Text style={styles.tagText}>{allergy}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FAF5EA",
    borderRadius: 12,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#F4EDE0",
    borderBottomWidth: 1,
    borderBottomColor: "#E4D8C1",
  },
  headerTitle: {
    fontFamily: "Hoefler Text",
    fontSize: 17,
    fontWeight: "400",
    fontStyle: "italic",
    color: "#1F1913",
  },
  lastUpdated: {
    fontSize: 11,
    color: "#6B5E4F",
    fontStyle: "italic",
    letterSpacing: 0.3,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 12,
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 40,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 12,
  },
  emptyText: {
    fontFamily: "Hoefler Text",
    fontSize: 14,
    fontStyle: "italic",
    color: "#6B5E4F",
  },
  section: {
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    gap: 8,
  },
  sectionIcon: {
    fontSize: 14,
  },
  sectionTitle: {
    flex: 1,
    fontFamily: "Hoefler Text",
    fontSize: 14,
    fontStyle: "italic",
    color: "#3D332A",
  },
  countBadge: {
    backgroundColor: "#E4D8C1",
    borderRadius: 10,
    borderCurve: "continuous",
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countText: {
    fontSize: 11,
    color: "#3D332A",
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  noItems: {
    fontFamily: "Hoefler Text",
    fontSize: 13,
    color: "#6B5E4F",
    fontStyle: "italic",
    marginLeft: 22,
  },
  item: {
    backgroundColor: "#F4EDE0",
    borderRadius: 8,
    borderCurve: "continuous",
    padding: 10,
    marginBottom: 6,
    borderLeftWidth: 2,
    borderLeftColor: "#C5D3C2",
  },
  itemName: {
    fontSize: 14,
    fontWeight: "500",
    color: "#1F1913",
    textTransform: "capitalize",
  },
  itemDetails: {
    fontFamily: "Hoefler Text",
    fontSize: 12.5,
    fontStyle: "italic",
    color: "#6B5E4F",
    marginTop: 2,
  },
  tagContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  tag: {
    backgroundColor: "#E4D8C1",
    borderRadius: 12,
    borderCurve: "continuous",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  allergyTag: {
    backgroundColor: "#E8C9BD",
    borderWidth: 1,
    borderColor: "#C25A3E",
  },
  tagText: {
    fontSize: 12,
    color: "#1F1913",
    textTransform: "capitalize",
  },
});
