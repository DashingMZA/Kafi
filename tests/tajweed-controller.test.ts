import { readFileSync } from "node:fs";
import { describe, it, expect, vi } from "vitest";
import {
  createEngineSwitch,
  createTajweedController,
  tajweedFormerAvailable,
} from "../src/services/tajweed-controller";
import { allowedClassesForStrictness } from "../src/services/tajweed-feedback";
import type { TilawaController } from "../src/services/tilawa-controller";

// A real take: the vectors' planted case of 112:1 (a vowel and a letter recited differently), with
// the model's own heads and calibration, as the SDK hands them over at the end of a take.
const vectors = JSON.parse(readFileSync("tests/fixtures/quranlab/engine-vectors-v4.0.json", "utf8"));
const planted = vectors.cases.find((c: { id: string }) => c.id === "c16_l64/Husary_112001_vsub2");
const fatiha1 = vectors.cases.find((c: { id: string }) => c.id === "c16_l64/Husary_001001");
const BAR = 1;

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

function heads(source: { heads: Record<string, { frames: number; classes: number; float32le_base64: string }> }) {
  const out = new Map<string, { frames: number; classes: number; values: Float32Array }>();
  for (const [name, h] of Object.entries(source.heads)) {
    const buf = Buffer.from(h.float32le_base64, "base64");
    out.set(name, { frames: h.frames, classes: h.classes, values: new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)) });
  }
  return out;
}

/** A stand-in SDK whose microphone hears the planted 112:1 take, then the take ends. */
function fakeSdk() {
  const units: Record<string, { units: number[]; words: number[] }> = {
    "1:1": fatiha1.input,
    "112:1": planted.input,
  };
  const heard = (planted.input.units as number[]).filter((u) => u !== BAR);
  const tokens = heard.map((id, i) => ({ id, name: String(id), firstMs: i * 40, peakMs: i * 40, lastMs: i * 40, confidence: 1 }));
  const decoded = { text: "", tokens, words: [], frames: [], settled: tokens.length, isFinal: true };
  const take = heads(planted);
  const reportRecited = vi.fn();
  const listen = vi.fn(async () => session);
  const session = {
    chunks: (async function* () {
      yield { index: 0, startMs: 0, endMs: 320, decoded };
    })(),
    finish: async () => ({ decoded: () => decoded, get: (n: string) => take.get(n) ?? null }),
    cancel: async () => {},
    reportRecited,
  };
  const model = {
    version: "4.0.0",
    defaultContext: "c16_l64",
    tokens: { wordBar: BAR },
    calibration: { json: JSON.parse(vectors.calibration) },
    reference: {
      fetch: async () => {},
      units: async (s: number, a: number) => {
        const r = units[`${s}:${a}`];
        return { units: r.units, words: r.words, wordCount: Math.max(...r.words) + 1 };
      },
    },
    listen,
  };
  const client = {
    prefetch: async () => ({}),
    model: async () => model,
    diagnose: async () => ({ context: "c16_l64" }),
    close: async () => {},
  };
  return { sdk: { TajweedClient: { create: async () => client } } as never, reportRecited, listen };
}

describe("TajweedFormer engine", () => {
  it("is offered on the web with a key, never in the native apps", () => {
    expect(tajweedFormerAvailable(false, "qlk_v1_abc")).toBe(true);
    expect(tajweedFormerAvailable(true, "qlk_v1_abc", "tauri://localhost")).toBe(false);
    expect(tajweedFormerAvailable(true, "qlk_v1_abc", "http://tauri.localhost")).toBe(false);
    expect(tajweedFormerAvailable(true, "qlk_v1_abc", "https://tauri.localhost")).toBe(true);
    expect(tajweedFormerAvailable(true, "", "https://tauri.localhost")).toBe(false);
    expect(tajweedFormerAvailable(false, "")).toBe(false);
  });

  it("marks what the engine heard differently once the take ends, and tells Quran Lab how it went", async () => {
    const { sdk, reportRecited, listen } = fakeSdk();
    const ctrl = createTajweedController({ key: "qlk_v1_x", loadSdk: async () => sdk });
    const live: string[] = [];
    await ctrl.ensureReady();
    await ctrl.startMemorization({ surah: 112, fromAyah: 1, toAyah: 1 }, (e) => {
      if (e.type === "checker") live.push(e.errorClass);
    });
    // The take asks for the engine's five heads, in the context it read.
    expect(listen).toHaveBeenCalledWith(expect.objectContaining({ context: "c16_l64", heads: expect.arrayContaining(["log_probs", "gem"]) }));
    await new Promise((r) => setTimeout(r, 0));
    // Nothing is marked while the learner recites.
    expect(live).toEqual([]);
    const marks = await ctrl.stop();
    // The planted case flags sites 3 (vowel_sub) and 5 (cons_sub) at strict. Both are in word 2 (from 1):
    // one mark per word, the stronger evidence of the two.
    const site = (i: number) => planted.sites.find((x: { i: number }) => x.i === i);
    expect(planted.path_word[3]).toBe(planted.path_word[5]);
    const vowel = site(3).classes.vowel_sub.fused;
    const letter = site(5).classes.cons_sub.fused;
    const expected = letter > vowel ? "heard_letter" : "heard_vowel";
    expect(marks.map((m) => `${m.errorClass} ${m.location.surah}:${m.location.ayah}:${m.location.word}`)).toEqual([
      `${expected} 112:1:${planted.path_word[3] + 1}`,
    ]);
    expect(live).toEqual(marks.map((m) => m.errorClass));
    expect(reportRecited).toHaveBeenCalledWith(112, 1, 1, {
      outcome: { correct: false, mistakes: marks.length, rules: [letter > vowel ? "cons_sub" : "vowel_sub"] },
    });
  });

  it("follows Tilawah from a chosen ayah without judging or reporting it", async () => {
    const { sdk, reportRecited } = fakeSdk();
    const ctrl = createTajweedController({ key: "qlk_v1_x", loadSdk: async () => sdk, savedMark: null });
    const kinds: string[] = [];
    await ctrl.startFollow!({ surah: 112, fromAyah: 1, toAyah: 1 }, (e) => void kinds.push(e.type));
    await new Promise((r) => setTimeout(r, 0));
    const marks = await ctrl.stop();
    expect(marks).toEqual([]);
    expect(kinds).not.toContain("checker");
    expect(kinds).toContain("position");
    expect(reportRecited).not.toHaveBeenCalled();
  });

  it("sends each flow to the engine picked for it", async () => {
    const tilawa = fakeEngine();
    const tajweed = { ...fakeEngine(), startFollow: async () => void tajweed.calls.push("follow") };
    const want = { tasmi: true, tilawah: false };
    const sw = createEngineSwitch(tilawa, tajweed, (use) => want[use]);
    await sw.ensureReady(undefined, undefined, false);
    await sw.startFollow!({ surah: 1, fromAyah: 1, toAyah: 7 }, () => {});
    await sw.stop();
    // Tilawa finds its own place: a chosen ayah still starts its free reading.
    expect(tilawa.calls).toEqual(["ready", "free", "stop"]);
    await sw.ensureReady(undefined, undefined, true);
    await sw.startMemorization({ surah: 1, fromAyah: 1, toAyah: 7 }, () => {});
    await sw.stop();
    expect(tajweed.calls).toEqual(["ready", "memo", "stop"]);
    want.tilawah = true;
    await sw.startFollow!({ surah: 1, fromAyah: 1, toAyah: 7 }, () => {});
    expect(tajweed.calls.at(-1)).toBe("follow");
    want.tasmi = false;
    await sw.startMemorization({ surah: 1, fromAyah: 1, toAyah: 7 }, () => {});
    // Switching engines stops the one that was listening.
    expect(tajweed.calls.at(-1)).toBe("stop");
    expect(tilawa.calls.at(-1)).toBe("memo");
  });

  it("falls back to Tilawa when TajweedFormer is not offered here", async () => {
    const tilawa = fakeEngine();
    const sw = createEngineSwitch(tilawa, null, () => true);
    await sw.startMemorization({ surah: 1, fromAyah: 1, toAyah: 7 }, () => {});
    expect(tilawa.calls).toEqual(["memo"]);
  });

  it("maps recitation strictness levels to calibrated feedback classes", () => {
    const easy = allowedClassesForStrictness("easy");
    expect(easy.has("heard_word")).toBe(true);
    expect(easy.has("heard_letter")).toBe(true);
    expect(easy.has("heard_vowel")).toBe(false);
    expect(easy.has("heard_madd")).toBe(false);

    const normal = allowedClassesForStrictness("normal");
    expect(normal.has("heard_vowel")).toBe(true);
    expect(normal.has("heard_length")).toBe(true);
    expect(normal.has("heard_madd")).toBe(false);
    expect(normal.has("heard_qalqalah")).toBe(false);

    const strict = allowedClassesForStrictness("strict");
    expect(strict.has("heard_madd")).toBe(true);
    expect(strict.has("heard_qalqalah")).toBe(true);
    expect(strict.has("heard_shadda")).toBe(true);
  });
});
