/**
 * Jest manual mock for react-native.
 * Stubs the subset of RN APIs used by code under test.
 */

export const Platform = { OS: 'ios', Version: '16' };
export const Alert = { alert: () => {} };
export const NativeModules = {};
export const NativeEventEmitter = class {};
export const StyleSheet = { create: (s: object) => s };
