import { describe, it, expect, vi } from "vitest";
import {
  createEngineSwitch,
  createTajweedController,
  tajweedFormerAvailable,
} from "../src/services/tajweed-controller";
import type { TilawaController } from "../src/services/tilawa-controller";

const BAR = 99;

function fakeEngine(): TilawaController & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    warmupIfCached: async () => void calls.push("warmup"),
    ensureReady: async () => void calls.push("ready"),
    startFree: async () => void calls.push("free"),
    startMemorization: async () => void calls.push("memo"),
    stop: async () => {
      calls.push("stop");
      return [];
    },
    dispose: () => void calls.push("dispose"),
  };
}

/** A stand-in SDK whose microphone "hears" the given unit ids, then the take ends. */
function fakeSdk(heard: number[]) {
  // 1:1 is the basmalah, which a surah recited from its start may open with.
  const units: Record<string, number[]> = { "1:1": [60, 61, BAR, 62], "2:1": [1, 2, BAR, 3, 4], "2:2": [5, 6, BAR, 7, 8] };
  const words: Record<string, number[]> = { "1:1": [1, 1, 0, 2], "2:1": [1, 1, 0, 2, 2], "2:2": [1, 1, 0, 2, 2] };
  const tokens = heard.map((id, i) => ({ id, name: String(id), firstMs: i * 40, peakMs: i * 40, lastMs: i * 40, confidence: 1 }));
  const decoded = { text: "", tokens, words: [], frames: [], settled: tokens.length, isFinal: true };
  const reportRecited = vi.fn();
  const session = {
    chunks: (async function* () {
      yield { index: 0, startMs: 0, endMs: 320, decoded };
    })(),
    finish: async () => ({ decoded: () => decoded }),
    cancel: async () => {},
    reportRecited,
  };
  const model = {
    version: "4.0",
    tokens: { wordBar: BAR },
    reference: {
      fetch: async () => {},
      units: async (s: number, a: number) => ({ units: units[`${s}:${a}`] ?? [], words: words[`${s}:${a}`] ?? [], wordCount: 2 }),
    },
    listen: async () => session,
  };
  const client = { prefetch: async () => ({}), model: async () => model, close: async () => {} };
  return {
    sdk: { TajweedClient: { create: async () => client } } as never,
    reportRecited,
  };
}

describe("TajweedFormer engine", () => {
  it("is offered on the web with a key, never in the native apps", () => {
    expect(tajweedFormerAvailable(false, "qlk_v1_abc")).toBe(true);
    expect(tajweedFormerAvailable(true, "qlk_v1_abc")).toBe(false);
    expect(tajweedFormerAvailable(false, "")).toBe(false);
  });

  it("checks a passage and reports a skipped word, then tells Quran Lab how it went", async () => {
    // 2:1 then 2:2 with 2:2's first word left out.
    const { sdk, reportRecited } = fakeSdk([1, 2, BAR, 3, 4, BAR, 7, 8]);
    const ctrl = createTajweedController({ key: "qlk_v1_x", loadSdk: async () => sdk });
    const events: string[] = [];
    await ctrl.ensureReady();
    await ctrl.startMemorization({ surah: 2, fromAyah: 1, toAyah: 2 }, (e) => {
      if (e.type === "checker") events.push(`${e.state} ${e.errorClass} ${e.location.ayah}:${e.location.word}`);
    });
    await new Promise((r) => setTimeout(r, 0));
    const mistakes = await ctrl.stop();
    expect(mistakes.map((m) => `${m.errorClass} ${m.location.ayah}:${m.location.word}`)).toEqual(["omitted_word 2:1"]);
    expect(events).toContain("confirmed omitted_word 2:1");
    expect(reportRecited).toHaveBeenCalledWith(2, 1, 2, { outcome: { correct: false, mistakes: 1 } });
  });

  it("sends Tilawah to Tilawa and a passage to the chosen engine", async () => {
    const tilawa = fakeEngine();
    const tajweed = fakeEngine();
    let want = true;
    const sw = createEngineSwitch(tilawa, tajweed, () => want);
    await sw.ensureReady(undefined, undefined, false);
    await sw.startFree(() => {});
    await sw.stop();
    expect(tilawa.calls).toEqual(["ready", "free", "stop"]);
    await sw.ensureReady(undefined, undefined, true);
    await sw.startMemorization({ surah: 1, fromAyah: 1, toAyah: 7 }, () => {});
    await sw.stop();
    expect(tajweed.calls).toEqual(["ready", "memo", "stop"]);
    want = false;
    await sw.startMemorization({ surah: 1, fromAyah: 1, toAyah: 7 }, () => {});
    expect(tilawa.calls.at(-1)).toBe("memo");
  });

  it("falls back to Tilawa when TajweedFormer is not offered here", async () => {
    const tilawa = fakeEngine();
    const sw = createEngineSwitch(tilawa, null, () => true);
    await sw.startMemorization({ surah: 1, fromAyah: 1, toAyah: 7 }, () => {});
    expect(tilawa.calls).toEqual(["memo"]);
  });
});
