/**
 * Unit tests for the voice-selection logic.
 *
 * We mock expo-speech so we can simulate an iOS device with various voice
 * configurations (all premium, enhanced-only, compact-only, empty).
 */

jest.mock("expo-speech", () => ({
  VoiceQuality: {
    Default: "Default",
    Enhanced: "Enhanced",
  },
  getAvailableVoicesAsync: jest.fn(),
}));

import * as Speech from "expo-speech";
import {
  resolveBestVoiceId,
  getCachedVoiceId,
  __resetVoiceCacheForTests,
} from "../selectVoice";

type Voice = {
  identifier: string;
  name: string;
  quality: "Default" | "Enhanced";
  language: string;
};

const mockedGet = Speech.getAvailableVoicesAsync as unknown as jest.Mock;

describe("resolveBestVoiceId", () => {
  beforeEach(() => {
    __resetVoiceCacheForTests();
    mockedGet.mockReset();
  });

  it("should prefer premium Ava when it is available on the device", async () => {
    const voices: Voice[] = [
      {
        identifier: "com.apple.voice.premium.en-US.Ava",
        name: "Ava",
        quality: "Enhanced",
        language: "en-US",
      },
      {
        identifier: "com.apple.voice.compact.en-US.Samantha",
        name: "Samantha",
        quality: "Default",
        language: "en-US",
      },
    ];
    mockedGet.mockResolvedValue(voices);

    const id = await resolveBestVoiceId();
    expect(id).toBe("com.apple.voice.premium.en-US.Ava");
    expect(getCachedVoiceId()).toBe("com.apple.voice.premium.en-US.Ava");
  });

  it("should fall back to any Enhanced-quality en voice when no premium is present", async () => {
    const voices: Voice[] = [
      {
        identifier: "com.apple.voice.enhanced.en-GB.Daniel",
        name: "Daniel",
        quality: "Enhanced",
        language: "en-GB",
      },
      {
        identifier: "com.apple.voice.compact.en-US.Samantha",
        name: "Samantha",
        quality: "Default",
        language: "en-US",
      },
    ];
    mockedGet.mockResolvedValue(voices);

    const id = await resolveBestVoiceId();
    expect(id).toBe("com.apple.voice.enhanced.en-GB.Daniel");
  });

  it("should return null when only compact voices are available and cache the null", async () => {
    const voices: Voice[] = [
      {
        identifier: "com.apple.voice.compact.en-US.Samantha",
        name: "Samantha",
        quality: "Default",
        language: "en-US",
      },
    ];
    mockedGet.mockResolvedValue(voices);

    const id = await resolveBestVoiceId();
    expect(id).toBeNull();
    // Second call must hit cache — getAvailableVoicesAsync called only once.
    await resolveBestVoiceId();
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });

  it("should return null and NOT cache when getAvailableVoicesAsync throws", async () => {
    mockedGet.mockRejectedValueOnce(new Error("native bridge unavailable"));
    const id = await resolveBestVoiceId();
    expect(id).toBeNull();

    // Next call should retry (no caching on hard error).
    mockedGet.mockResolvedValueOnce([
      {
        identifier: "com.apple.voice.premium.en-US.Ava",
        name: "Ava",
        quality: "Enhanced",
        language: "en-US",
      },
    ] as Voice[]);
    const second = await resolveBestVoiceId();
    expect(second).toBe("com.apple.voice.premium.en-US.Ava");
    expect(mockedGet).toHaveBeenCalledTimes(2);
  });

  it("should dedupe concurrent resolveBestVoiceId calls (single native query)", async () => {
    let resolveVoices!: (v: Voice[]) => void;
    const pending = new Promise<Voice[]>((r) => (resolveVoices = r));
    mockedGet.mockReturnValue(pending);

    const p1 = resolveBestVoiceId();
    const p2 = resolveBestVoiceId();
    const p3 = resolveBestVoiceId();
    resolveVoices([
      {
        identifier: "com.apple.voice.premium.en-US.Ava",
        name: "Ava",
        quality: "Enhanced",
        language: "en-US",
      },
    ]);

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(r1).toBe("com.apple.voice.premium.en-US.Ava");
    expect(r2).toBe(r1);
    expect(r3).toBe(r1);
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });

  it("should tolerate getAvailableVoicesAsync returning an empty array", async () => {
    mockedGet.mockResolvedValue([]);
    const id = await resolveBestVoiceId();
    expect(id).toBeNull();
  });
});
