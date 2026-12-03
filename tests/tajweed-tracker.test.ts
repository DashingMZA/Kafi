import { describe, it, expect } from "vitest";
import { buildExpected, createTajweedTracker, type AyahUnits, type HeardToken } from "../src/services/tajweed-tracker";

const BAR = 1;

/** An ayah of words made of the given unit ids, with word bars between; words from 0 as the reference gives them. */
function ayah(surah: number, n: number, words: number[][]): AyahUnits {
  const units: number[] = [];
  const idx: number[] = [];
  words.forEach((w, i) => {
    if (i > 0) {
      units.push(BAR);
      idx.push(i - 1);
    }
    for (const u of w) {
      units.push(u);
      idx.push(i);
    }
  });
  return { surah, ayah: n, units, words: idx };
}

const heard = (ids: number[]): HeardToken[] => ids.map((id, i) => ({ id, lastMs: i * 40 }));

// Two ayahs: [2 31 3][4 32 5][6 33] and [10 31 11][12 32 13].
const A1 = ayah(2, 1, [[2, 31, 3], [4, 32, 5], [6, 33]]);
const A2 = ayah(2, 2, [[10, 31, 11], [12, 32, 13]]);

describe("tajweed tracker", () => {
  it("follows a recitation to its end, words counted from 1", () => {
    const tracker = createTajweedTracker(buildExpected([A1, A2], BAR, null));
    const all = [...A1.units, BAR, ...A2.units];
    const mid = tracker.update(heard(all.slice(0, 9)), 9, 400);
    expect(mid?.state).toBe("locked");
    expect(mid?.observed[0].word).toEqual({ surah: 2, ayah: 1, word: 3 });
    const end = tracker.finish(heard(all), 900);
    expect(end?.observed[0].word).toEqual({ surah: 2, ayah: 2, word: 2 });
    expect(tracker.reached()).toEqual({ frontier: { surah: 2, ayah: 2, word: 2 }, basmalah: false });
  });

  it("keeps following past a word that was left out, and judges nothing", () => {
    const tracker = createTajweedTracker(buildExpected([A1, A2], BAR, null));
    const take = [2, 31, 3, BAR, 6, 33, BAR, 10, 31, 11];
    const p = tracker.update(heard(take), take.length, 600);
    expect(p?.observed[0].word).toEqual({ surah: 2, ayah: 2, word: 1 });
    expect(p && "checker" in p).toBe(false);
  });

  it("knows whether the take opened with the basmalah", () => {
    const basmalah = [20, 31, 21, 32];
    const withIt = createTajweedTracker(buildExpected([A1], BAR, basmalah));
    withIt.finish(heard([...basmalah, BAR, ...A1.units]), 500);
    expect(withIt.reached().basmalah).toBe(true);
    const without = createTajweedTracker(buildExpected([A1], BAR, basmalah));
    without.finish(heard(A1.units), 500);
    expect(without.reached().basmalah).toBe(false);
    expect(without.reached().frontier).toEqual({ surah: 2, ayah: 1, word: 3 });
  });

  it("keeps its place behind the anchor while a long take goes on", () => {
    const many: AyahUnits[] = [];
    for (let a = 1; a <= 30; a += 1) many.push(ayah(3, a, [[2 + (a % 20), 31], [3 + (a % 20), 32, 4]]));
    const tracker = createTajweedTracker(buildExpected(many, BAR, null));
    const take: number[] = [];
    many.forEach((a, i) => {
      if (i > 0) take.push(BAR);
      take.push(...a.units);
    });
    for (let n = 20; n <= take.length; n += 15) tracker.update(heard(take.slice(0, n)), n, n * 40);
    tracker.finish(heard(take), take.length * 40);
    expect(tracker.reached().frontier).toEqual({ surah: 3, ayah: 30, word: 2 });
  });
});
