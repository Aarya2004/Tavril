// Jest mock for react-native — Node-safe stubs for all primitives used by MedBuddy screens.

class AnimatedValue {
  constructor(val) {
    this._val = val;
  }
  interpolate() {
    return this;
  }
  setValue(v) {
    this._val = v;
  }
}

const Animated = {
  Value: AnimatedValue,
  timing: () => ({
    start: (cb) => cb && cb({ finished: true }),
    stop: () => {},
  }),
  spring: () => ({
    start: (cb) => cb && cb({ finished: true }),
    stop: () => {},
  }),
  sequence: () => ({
    start: (cb) => cb && cb({ finished: true }),
    stop: () => {},
  }),
  parallel: () => ({
    start: (cb) => cb && cb({ finished: true }),
    stop: () => {},
  }),
  loop: () => ({ start: () => {}, stop: () => {} }),
  delay: () => ({
    start: (cb) => cb && cb({ finished: true }),
    stop: () => {},
  }),
  View: "Animated.View",
  Text: "Animated.Text",
  Image: "Animated.Image",
  createAnimatedComponent: (c) => c,
  event: () => () => {},
  add: (a, b) => a,
  multiply: (a, b) => a,
  divide: (a, b) => a,
  subtract: (a, b) => a,
};

const StyleSheet = {
  create: (styles) => styles,
  flatten: (style) => style,
  hairlineWidth: 1,
};

const Dimensions = {
  get: () => ({ width: 390, height: 844 }),
  addEventListener: () => ({ remove: () => {} }),
};

const Platform = {
  OS: "ios",
  select: (obj) => obj.ios ?? obj.default ?? Object.values(obj)[0],
  Version: 16,
};

module.exports = {
  // Core primitives
  View: "View",
  Text: "Text",
  Image: "Image",
  ScrollView: "ScrollView",
  FlatList: "FlatList",
  SectionList: "SectionList",
  SafeAreaView: "SafeAreaView",
  Modal: "Modal",
  ActivityIndicator: "ActivityIndicator",
  TextInput: "TextInput",

  // Touchables
  TouchableOpacity: "TouchableOpacity",
  TouchableHighlight: "TouchableHighlight",
  TouchableWithoutFeedback: "TouchableWithoutFeedback",
  Pressable: "Pressable",

  // Utilities
  Animated,
  StyleSheet,
  Dimensions,
  Platform,

  // APIs
  Linking: { openURL: async () => {} },
  Alert: { alert: () => {} },
  Keyboard: { dismiss: () => {}, addListener: () => ({ remove: () => {} }) },
  Vibration: { vibrate: () => {}, cancel: () => {} },
  AppState: {
    currentState: "active",
    addEventListener: () => ({ remove: () => {} }),
  },
  PixelRatio: { get: () => 3, getPixelSizeForLayoutSize: (s) => s * 3 },
  AccessibilityInfo: { isReduceMotionEnabled: async () => false },

  // useRef / useState / useEffect not from RN — but some imports accidentally grab them
  // Return undefined so tests that mock React separately still work
  useWindowDimensions: () => ({
    width: 390,
    height: 844,
    scale: 3,
    fontScale: 1,
  }),
};
