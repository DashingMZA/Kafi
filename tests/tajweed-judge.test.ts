import { describe, it, expect } from "vitest";
import { buildExpected, createTajweedJudge, type AyahUnits, type HeardToken } from "../src/services/tajweed-judge";

const BAR = 99;

/** An ayah of `words` words, each made of the given unit ids, with word bars between. */
function ayah(surah: number, n: number, words: number[][]): AyahUnits {
  const units: number[] = [];
  const idx: number[] = [];
  words.forEach((w, i) => {
    if (i > 0) {
      units.push(BAR);
      idx.push(0);
    }
    for (const u of w) {
      units.push(u);
      idx.push(i + 1);
    }
  });
  return { surah, ayah: n, units, words: idx };
}

const heard = (ids: number[]): HeardToken[] => ids.map((id, i) => ({ id, lastMs: i * 40 }));

// Two ayahs: [1 2 3][4 5 6][7 8] and [10 11 12][13 14 15].
const A1 = ayah(2, 1, [[1, 2, 3], [4, 5, 6], [7, 8]]);
const A2 = ayah(2, 2, [[10, 11, 12], [13, 14, 15]]);
const flat = (a: AyahUnits) => a.units;

describe("tajweed judge", () => {
  it("follows a clean recitation to its end with no mistakes", () => {
    const judge = createTajweedJudge(buildExpected([A1, A2], BAR, null));
    const all = [...flat(A1), BAR, ...flat(A2)];
    const mid = judge.update(heard(all.slice(0, 9)), 9, 400);
    expect(mid.position?.state).toBe("locked");
    expect(mid.position?.observed[0].word).toEqual({ surah: 2, ayah: 1, word: 3 });
    const end = judge.finish(heard(all), 900);
    expect(end.position?.observed[0].word).toEqual({ surah: 2, ayah: 2, word: 2 });
    expect(judge.mistakes()).toEqual([]);
  });

  it("flags a skipped word once the reciter is past it", () => {
    const judge = createTajweedJudge(buildExpected([A1, A2], BAR, null));
    // Word 2 of ayah 1 left out.
    const take = [1, 2, 3, BAR, 7, 8, BAR, 10, 11, 12, BAR, 13];
    const r = judge.update(heard(take), take.length, 600);
    expect(r.checker).toHaveLength(1);
    expect(r.checker[0]).toMatchObject({
      state: "confirmed",
      errorClass: "omitted_word",
      location: { surah: 2, ayah: 1, word: 2 },
    });
  });

  it("flags a wrong word, and waits on the word still being recited", () => {
    const judge = createTajweedJudge(buildExpected([A1], BAR, null));
    const take = [1, 2, 3, BAR, 40, 41, 42, BAR, 7];
    const r = judge.update(heard(take), take.length, 500);
    expect(r.checker.map((c) => [c.errorClass, c.location.word])).toEqual([["wrong_word", 2]]);
    // Word 3 is where the reciter is: not judged yet.
    expect(judge.mistakes().some((m) => m.location.word === 3)).toBe(false);
  });

  it("does not judge sounds that may still change", () => {
    const judge = createTajweedJudge(buildExpected([A1], BAR, null));
    const take = [1, 2, 3, BAR, 40, 41, 42, BAR, 7];
    const r = judge.update(heard(take), 3, 500);
    expect(r.checker).toEqual([]);
  });

  it("withdraws a mistake when a correction makes the word fit", () => {
    const judge = createTajweedJudge(buildExpected([A1], BAR, null));
    const first = judge.update(heard([1, 2, 3, BAR, 40, 41, 42, BAR, 7]), 4, 400);
    expect(first.checker).toEqual([]);
    // The unsettled sounds were re-decoded as the right word.
    const second = judge.update(heard([1, 2, 3, BAR, 4, 5, 6, BAR, 7]), 9, 500);
    expect(second.checker).toEqual([]);
    expect(judge.mistakes()).toEqual([]);
  });

  it("lets a basmalah before the first ayah through without a mistake", () => {
    const basmalah = [70, 71, 72];
    const judge = createTajweedJudge(buildExpected([A1], BAR, basmalah));
    const withBasmalah = judge.finish(heard([70, 71, 72, BAR, ...flat(A1)]), 500);
    expect(withBasmalah.checker).toEqual([]);
    const judge2 = createTajweedJudge(buildExpected([A1], BAR, basmalah));
    judge2.finish(heard(flat(A1)), 500);
    expect(judge2.mistakes()).toEqual([]);
  });

  it("keeps verdicts behind the anchor while a long take goes on", () => {
    const many: AyahUnits[] = [];
    for (let a = 1; a <= 30; a += 1) many.push(ayah(3, a, [[a * 3, a * 3 + 1], [a * 3 + 2, 500 + a]]));
    const judge = createTajweedJudge(buildExpected(many, BAR, null));
    const take: number[] = [];
    many.forEach((a, i) => {
      if (i > 0) take.push(BAR);
      // Ayah 5's second word is recited wrong.
      take.push(...(a.ayah === 5 ? [a.units[0], a.units[1], BAR, 900, 901] : a.units));
    });
    for (let n = 20; n <= take.length; n += 15) judge.update(heard(take.slice(0, n)), n, n * 40);
    judge.finish(heard(take), take.length * 40);
    expect(judge.mistakes().map((m) => `${m.location.ayah}:${m.location.word}`)).toEqual(["5:2"]);
  });
});
