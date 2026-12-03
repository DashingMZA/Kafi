import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { ayahTajweed, tajweedRule, type AyahTajweed } from "../src/services/quranlab-tajweed-table";
import { buildPath, marksFrom, type PathTable } from "../src/services/tajweed-feedback";
import type { EngineResult } from "../src/services/quranlab-engine";
import { formatCounts, formatMistakeAdvice } from "../src/services/tasmi-logic";

/**
 * The lengthening and shadda table (scripts/build-quranlab-tajweed.mjs) must give the engine exactly
 * what the published engine vectors give it, ayah by ayah, and land on the right units of the path.
 */

const vectors = JSON.parse(readFileSync("tests/fixtures/quranlab/engine-vectors-v4.0.json", "utf8"));
const WORD_BAR = 1;

describe("Quran Lab tajweed table", () => {
  const clean = new Map<string, any>();
  for (const c of vectors.cases) if (c.kind === "clean") clean.set(`${c.ayah[0]}:${c.ayah[1]}`, c);

  for (const [key, c] of clean) {
    it(`matches the vectors' lengthening and geminate at ${key}`, async () => {
      const [surah, ayah] = key.split(":").map(Number);
      const t = await ayahTajweed(surah, ayah);
      expect(t).not.toBeNull();
      expect(t!.lengthening.map(({ unit, class: cls, scoring }) => ({ unit, class: cls, scoring }))).toEqual(
        c.input.lengthening,
      );
      expect(t!.geminate.map((g) => g.unit)).toEqual(c.input.geminate);
      // Every entry sits on a unit of its kind in the reference's units.
      const units = (c.input.units as number[]).filter((u) => u !== WORD_BAR);
      for (const e of t!.lengthening) expect(units[e.unit]).toBeGreaterThanOrEqual(34);
      for (const g of t!.geminate) expect(units[g.unit]).toBeLessThanOrEqual(29);
    });
  }

  it("names the rules it cites, with rows that may show", () => {
    expect(tajweedRule("R189_AARED")?.name_ar).toBeTruthy();
    const c = tajweedRule("R201_QALQALAH_KUBRA")?.citation;
    if (c) expect(["quoted", "bayt", "on_cited_page", "located"]).toContain(c.status);
    expect(tajweedRule("NOPE")).toBeNull();
  });

  it("places each ayah's entries on the path, after the earlier ayat, and cuts where the take stopped", async () => {
    // Two made-up ayat: 4 units then 5 (without the bars). Long vowel 34, consonants 2..29.
    const ref: Record<number, { units: number[]; words: number[] }> = {
      1: { units: [3, 34, WORD_BAR, 25, 32], words: [0, 0, 0, 1, 1] },
      2: { units: [9, 35, WORD_BAR, 11, 33, WORD_BAR, 3], words: [0, 0, 0, 1, 1, 1, 2] },
    };
    const table: Record<number, AyahTajweed> = {
      1: { lengthening: [{ unit: 1, class: "fixed2", scoring: [2], rule: "R180_TABEEI", aared: false }], geminate: [{ unit: 2, rule: null }], qalqalah: [] },
      2: {
        lengthening: [{ unit: 1, class: "free", scoring: [2, 4, 6], rule: "R189_AARED", aared: true }],
        geminate: [],
        // Unit 4 is in the third word, past where the take stopped.
        qalqalah: [{ unit: 0, rule: "R200_QALQALAH_SUGHRA" }, { unit: 4, rule: "R201_QALQALAH_KUBRA" }],
      },
    };
    const path = await buildPath({
      heads: { get: () => null },
      calibration: {},
      context: "c",
      reference: {
        units: async (_s, a) => ({ ...ref[a], wordCount: Math.max(...ref[a].words) + 1 }),
      },
      wordBar: WORD_BAR,
      passage: { surah: 50, fromAyah: 1, toAyah: 2 },
      reached: { frontier: { surah: 50, ayah: 2, word: 2 }, basmalah: false },
      timeMs: 0,
      table: async (_s, a) => table[a],
    });
    expect(path).not.toBeNull();
    const t = path!.table;
    expect(t.lengthening.map((e) => e.unit)).toEqual([1, 5]);
    expect(t.geminate.map((e) => e.unit)).toEqual([2]);
    expect(t.qalqalah.map((e) => e.unit)).toEqual([4]);
  });

  it("leaves out an ayah whose table does not fit its units", async () => {
    const path = await buildPath({
      heads: { get: () => null },
      calibration: {},
      context: "c",
      reference: { units: async () => ({ units: [3, 32, 25], words: [0, 0, 0], wordCount: 1 }) },
      wordBar: WORD_BAR,
      passage: { surah: 50, fromAyah: 1, toAyah: 1 },
      reached: { frontier: { surah: 50, ayah: 1, word: 1 }, basmalah: false },
      timeMs: 0,
      // Unit 1 is a short vowel, not a long one.
      table: async () => ({ lengthening: [{ unit: 1, class: "fixed2", scoring: [2], rule: "R180_TABEEI", aared: false }], geminate: [], qalqalah: [] }),
    });
    expect(path!.table.lengthening).toEqual([]);
  });
});

describe("TajweedFormer tajweed marks", () => {
  const ref = (word: number) => ({ surah: 50, ayah: 1, word });
  const base = (): EngineResult => ({
    path: [3, 34, 25, 9],
    path_word: [0, 0, 1, 1],
    sites: [],
    words: [],
    spans: [],
    madd: {
      short_vowel_median_frames: 5,
      items: [
        { i: 1, class: "muttasil", scoring: [4, 5], aared_at_stop: false, ratio: 1, count: { strict: 2 }, flagged: { strict: true } },
      ],
    },
    qalqalah: [{ i: 3, p_burst: 0.01, flagged: { strict: true } }],
    gemination: [],
    must_flag: {},
  });
  const table: PathTable = {
    lengthening: [{ unit: 1, class: "muttasil", scoring: [4, 5], rule: "R185_MUTTASIL", aared: false }],
    geminate: [],
    qalqalah: [{ unit: 3, rule: "R200_QALQALAH_SUGHRA" }],
  };
  const refs = [ref(1), ref(1), ref(2), ref(2)];
  const status = (check: string) => (check === "qalqalah" ? "experimental" : "validated");

  it("marks a lengthening with the counts heard and the rule, and a chosen qalqalah as not validated", () => {
    const fb = marksFrom(base(), refs, 100, table, ["qalqalah"], status);
    const madd = fb.marks.find((m) => (m.errorClass as string) === "heard_madd")!;
    expect(madd.location).toEqual(ref(1));
    expect(madd.heardCount).toBe(2);
    expect(madd.expectedCounts).toEqual([4, 5]);
    expect(madd.rule).toBe("R185_MUTTASIL");
    expect(madd.unverified).toBeUndefined();
    const qal = fb.marks.find((m) => (m.errorClass as string) === "heard_qalqalah")!;
    expect(qal.location).toEqual(ref(2));
    expect(qal.unverified).toBe(true);
    expect(fb.rules.sort()).toEqual(["madd", "qalqalah"]);
  });

  it("leaves the lengthening mark out where the same word already shows the vowel at the other length", () => {
    const r = base();
    r.sites = [
      {
        i: 1,
        window: [1],
        word: 0,
        classes: { long_to_short: { alternative: [], label: "", llr_log_probs: 0, llr_inter1: 0, fused: 5 } },
        flagged: { strict: { classes: ["long_to_short"], site_class: "long_to_short" } },
      },
    ];
    const fb = marksFrom(r, refs, 100, table, [], status);
    const classes = fb.marks.map((m) => m.errorClass as string);
    expect(classes).toContain("heard_length");
    expect(classes).not.toContain("heard_madd");
  });

  it("cites no rule for a long vowel read with the stop when the phone has no aared id", () => {
    const r = base();
    r.madd.items[0] = { ...r.madd.items[0], class: "free", scoring: [2, 4, 6], aared_at_stop: true };
    const fb = marksFrom(r, refs, 100, table, [], status);
    expect(fb.marks.find((m) => (m.errorClass as string) === "heard_madd")!.rule).toBeUndefined();
  });
});

describe("mark advice", () => {
  it("writes counts plainly", () => {
    expect(formatCounts([2])).toBe("2 harakat");
    expect(formatCounts([4, 5])).toBe("4 sampai 5 harakat");
    expect(formatCounts([2, 4, 6])).toBe("2, 4, atau 6 harakat");
    expect(formatCounts([2, 4, 6], "en")).toBe("2, 4 or 6 counts");
  });

  it("says what was heard and the length to read, and flags an unvalidated check", () => {
    const m = { id: "x", errorClass: "heard_madd", surah: 1, ayah: 1, heardCount: 2, expectedCounts: [4, 5] };
    expect(formatMistakeAdvice(m)).toBe(
      "Mad di kata ini terdengar sekitar 2 harakat. Di sini dibaca 4 sampai 5 harakat. Ulangi dengan panjang itu.",
    );
    expect(formatMistakeAdvice(m, "en")).toBe(
      "This madd sounded about 2 counts. Here it is read 4 to 5 counts. Say it again at that length.",
    );
    const q = formatMistakeAdvice({ id: "q", errorClass: "heard_qalqalah", surah: 1, ayah: 1, unverified: true });
    expect(q).toContain("belum tervalidasi");
    expect(formatMistakeAdvice({ id: "w", errorClass: "wrong_word", surah: 1, ayah: 1 })).toBeNull();
  });
});
