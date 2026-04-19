import { StageTimer, ALL_STAGES, Stage } from "../stageTimings";

describe("StageTimer", () => {
  let timer: StageTimer;

  beforeEach(() => {
    timer = new StageTimer();
  });

  describe("start() / stop()", () => {
    it("should record a positive ms value after start→stop for each stage", async () => {
      for (const stage of ALL_STAGES) {
        const t = new StageTimer();
        const stop = t.start(stage);
        await new Promise<void>((r) => setTimeout(r, 5));
        stop();
        const snap = t.snapshot();
        expect(snap[stage]).toBeGreaterThan(0);
      }
    });

    it("should record approximately the elapsed wall-clock time", async () => {
      const stop = timer.start("whisper");
      await new Promise<void>((r) => setTimeout(r, 20));
      stop();
      const snap = timer.snapshot();
      expect(snap.whisper).toBeGreaterThanOrEqual(18); // allow ±2ms scheduling jitter
      expect(snap.whisper).toBeLessThan(100);
    });

    it("should leave other stages at 0 when only one stage is timed", async () => {
      const stop = timer.start("pkEngine");
      await new Promise<void>((r) => setTimeout(r, 5));
      stop();
      const snap = timer.snapshot();
      expect(snap.whisper).toBe(0);
      expect(snap.functionGemma).toBe(0);
      expect(snap.gemma4).toBe(0);
      expect(snap.pkEngine).toBeGreaterThan(0);
    });

    it("should not accumulate if stop is never called", () => {
      timer.start("gemma4");
      // do NOT call stop
      const snap = timer.snapshot();
      expect(snap.gemma4).toBe(0);
    });

    it("should restart timing if start is called twice for the same stage", async () => {
      timer.start("functionGemma");
      await new Promise<void>((r) => setTimeout(r, 30));
      const stop2 = timer.start("functionGemma"); // restart
      await new Promise<void>((r) => setTimeout(r, 5));
      stop2();
      const snap = timer.snapshot();
      // Should be ~5ms from second start, not ~35ms
      expect(snap.functionGemma).toBeLessThan(25);
      expect(snap.functionGemma).toBeGreaterThan(0);
    });
  });

  describe("snapshot()", () => {
    it("should return all 4 stage keys", () => {
      const snap = timer.snapshot();
      const keys = Object.keys(snap).sort();
      expect(keys).toEqual([...ALL_STAGES].sort());
    });

    it("should return a copy — mutations do not affect internal state", async () => {
      const stop = timer.start("whisper");
      await new Promise<void>((r) => setTimeout(r, 5));
      stop();
      const snap = timer.snapshot();
      const originalWhisper = snap.whisper;
      snap.whisper = 9999; // mutate the returned copy
      expect(timer.snapshot().whisper).toBe(originalWhisper); // internal state unchanged
    });

    it("should reflect all stages timed in a single query cycle", async () => {
      const stages: Stage[] = [
        "whisper",
        "functionGemma",
        "gemma4",
        "pkEngine",
      ];
      for (const stage of stages) {
        const stop = timer.start(stage);
        await new Promise<void>((r) => setTimeout(r, 3));
        stop();
      }
      const snap = timer.snapshot();
      for (const stage of stages) {
        expect(snap[stage]).toBeGreaterThan(0);
      }
    });
  });

  describe("history", () => {
    it("should be empty before any commit()", () => {
      expect(timer.history).toHaveLength(0);
    });

    it("should retain one entry after one commit", async () => {
      const stop = timer.start("gemma4");
      await new Promise<void>((r) => setTimeout(r, 3));
      stop();
      timer.commit();
      expect(timer.history).toHaveLength(1);
      expect(timer.history[0].timings.gemma4).toBeGreaterThan(0);
    });

    it("should retain up to the last N entries (capped at 20)", async () => {
      for (let i = 0; i < 25; i++) {
        const stop = timer.start("pkEngine");
        stop();
        timer.commit();
      }
      expect(timer.history.length).toBeLessThanOrEqual(20);
    });

    it("should reset current snapshot after commit", async () => {
      const stop = timer.start("whisper");
      await new Promise<void>((r) => setTimeout(r, 3));
      stop();
      timer.commit();
      // After commit, current snapshot should be zeroed
      const snap = timer.snapshot();
      expect(snap.whisper).toBe(0);
      expect(snap.functionGemma).toBe(0);
    });

    it("should accumulate multiple commits in chronological order", async () => {
      for (let i = 0; i < 3; i++) {
        const stop = timer.start("gemma4");
        await new Promise<void>((r) => setTimeout(r, 5));
        stop();
        timer.commit();
      }
      expect(timer.history).toHaveLength(3);
      // Each entry has a ts increasing over time
      for (let i = 1; i < timer.history.length; i++) {
        expect(timer.history[i].ts).toBeGreaterThanOrEqual(
          timer.history[i - 1].ts,
        );
      }
    });
  });

  describe("reset()", () => {
    it("should zero all current timings without clearing history", async () => {
      const stop = timer.start("whisper");
      await new Promise<void>((r) => setTimeout(r, 3));
      stop();
      timer.commit(); // puts one entry in history
      timer.start("gemma4")(); // quick start/stop
      timer.reset();
      expect(timer.snapshot().gemma4).toBe(0);
      expect(timer.history).toHaveLength(1); // history untouched
    });
  });

  describe("total()", () => {
    it("should return 0 when no stages have been timed", () => {
      expect(timer.total()).toBe(0);
    });

    it("should sum all stage timings", async () => {
      const stages: Stage[] = [
        "whisper",
        "functionGemma",
        "gemma4",
        "pkEngine",
      ];
      for (const stage of stages) {
        const stop = timer.start(stage);
        await new Promise<void>((r) => setTimeout(r, 3));
        stop();
      }
      const snap = timer.snapshot();
      const expected = ALL_STAGES.reduce((s, st) => s + snap[st], 0);
      expect(timer.total()).toBe(expected);
    });
  });

  describe("lastN()", () => {
    it("should return entries newest-first", async () => {
      for (let i = 0; i < 3; i++) {
        const stop = timer.start("pkEngine");
        await new Promise<void>((r) => setTimeout(r, 2));
        stop();
        timer.commit();
      }
      const entries = timer.lastN(3);
      expect(entries).toHaveLength(3);
      for (let i = 1; i < entries.length; i++) {
        expect(entries[i - 1].ts).toBeGreaterThanOrEqual(entries[i].ts);
      }
    });
  });
});
