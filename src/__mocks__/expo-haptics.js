// Jest mock for expo-haptics
const ImpactFeedbackStyle = {
  Light: "Light",
  Medium: "Medium",
  Heavy: "Heavy",
};
const NotificationFeedbackType = {
  Success: "Success",
  Warning: "Warning",
  Error: "Error",
};

module.exports = {
  impactAsync: async () => {},
  notificationAsync: async () => {},
  ImpactFeedbackStyle,
  NotificationFeedbackType,
};
