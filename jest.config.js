/** @type {import('jest').Config} */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/src"],
  testMatch: ["**/__tests__/**/*.test.ts"],
  transform: {
    "^.+\\.tsx?$": [
      "ts-jest",
      {
        tsconfig: {
          strict: true,
          target: "ES2020",
          module: "CommonJS",
          moduleResolution: "node",
          esModuleInterop: true,
          allowSyntheticDefaultImports: true,
          jsx: "react",
          baseUrl: ".",
          paths: {
            "@/*": ["src/*"],
          },
        },
      },
    ],
  },
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
    "^@components/(.*)$": "<rootDir>/src/components/$1",
    "^@hooks/(.*)$": "<rootDir>/src/hooks/$1",
    "^@lib/(.*)$": "<rootDir>/src/lib/$1",
    "^@types/(.*)$": "<rootDir>/src/types/$1",
    "^cactus-react-native$":
      "<rootDir>/src/lib/cactus/__mocks__/cactus-react-native.ts",
    "^cactus-react-native/lib/module/native$":
      "<rootDir>/src/lib/cactus/__mocks__/cactus-react-native-native.ts",
    "^react-native$": "<rootDir>/src/__mocks__/react-native.js",
    "^expo-haptics$": "<rootDir>/src/__mocks__/expo-haptics.js",
    "^expo-linear-gradient$": "<rootDir>/src/__mocks__/expo-linear-gradient.js",
    "^expo-sqlite$": "<rootDir>/src/lib/cactus/__mocks__/expo-sqlite.ts",
    "^react-native-svg$": "<rootDir>/src/__mocks__/react-native-svg.js",
    "^expo-file-system/legacy$":
      "<rootDir>/src/__mocks__/expo-file-system-legacy.js",
    "^expo-file-system$": "<rootDir>/src/__mocks__/expo-file-system-legacy.js",
  },
  collectCoverageFrom: [
    "src/lib/pk/**/*.ts",
    "src/lib/cactus/**/*.ts",
    "src/lib/tools/**/*.ts",
    "!src/lib/**/__tests__/**",
    "!src/lib/**/__mocks__/**",
  ],
};
