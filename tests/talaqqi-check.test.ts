import { describe, it, expect } from "vitest";
import {
  addTalaqqiResult,
  evaluateTalaqqiTurn,
  talaqqiAyahsToRepeat,
  talaqqiListenMs,
  tallyTalaqqi,
} from "../src/services/talaqqi-check";
import { createTasmiState } from "../src/services/tasmi-logic";

function heard(words: number[], mistakes: { ayah: number; errorClass: string }[] = []) {
  const s = createTasmiState("memorization", { surah: 112, fromAyah: 1, toAyah: 1 });
  for (const w of words) s.recitedWords.add(`112:1:${w}`);
  s.confirmedMistakes = mistakes.map((m, i) => ({ id: `m${i}`, surah: 112, ...m }));
  return s;
}

describe("talaqqi check", () => {
  it("names each turn by what was heard", () => {
    expect(evaluateTalaqqiTurn(heard([1, 2, 3, 4]), "112:1", 4).status).toBe("complete");
    expect(evaluateTalaqqiTurn(heard([1, 2, 3, 4], [{ ayah: 1, errorClass: "heard_vowel" }]), "112:1", 4).status).toBe(
      "notes",
    );
    const partial = evaluateTalaqqiTurn(heard([1, 2]), "112:1", 4);
    expect(partial.status).toBe("partial");
    expect(partial.heardWords).toBe(2);
    expect(evaluateTalaqqiTurn(heard([]), "112:1", 4).status).toBe("silent");
  });

  it("ignores notes on other ayahs", () => {
    const r = evaluateTalaqqiTurn(heard([1, 2, 3, 4], [{ ayah: 2, errorClass: "wrong_word" }]), "112:1", 4);
    expect(r.status).toBe("complete");
    expect(r.mistakes).toEqual([]);
  });

  it("keeps the latest turn per ayah and lists what to repeat in reading order", () => {
    const at = 0;
    let list = addTalaqqiResult([], { ayah: "2:5", words: 3, heardWords: 1, status: "partial", mistakes: [], at });
    list = addTalaqqiResult(list, { ayah: "2:3", words: 3, heardWords: 0, status: "silent", mistakes: [], at });
    list = addTalaqqiResult(list, { ayah: "2:4", words: 3, heardWords: 3, status: "complete", mistakes: [], at });
    list = addTalaqqiResult(list, { ayah: "2:3", words: 3, heardWords: 3, status: "complete", mistakes: [], at });
    expect(list).toHaveLength(3);
    expect(tallyTalaqqi(list)).toEqual({ ayahs: 3, complete: 2, notes: 0, partial: 1, silent: 0 });
    expect(talaqqiAyahsToRepeat(list)).toEqual(["2:5"]);
  });

  it("gives the learner a turn a little longer than the reciter's, within bounds", () => {
    expect(talaqqiListenMs(5000)).toBe(9500);
    expect(talaqqiListenMs(500)).toBe(4000);
    expect(talaqqiListenMs(120_000)).toBe(45_000);
    expect(talaqqiListenMs(Number.NaN)).toBe(6300);
  });
});

import { scheduleAdvancedBySession } from "../src/services/murajaah-srs";
import type { MurajaahCard, TasmiSessionRecord } from "../src/data/types";

describe("schedule moves on after its Tasmi'", () => {
  const card: MurajaahCard = {
    id: "67:1-10", surah: 67, fromAyah: 1, toAyah: 10, kind: "murajaah", stabilityDays: 3,
    difficulty: 5, reps: 1, lapses: 0, lastReviewedAt: "2026-12-01T08:00:00Z", dueAt: "2026-12-04T08:00:00Z",
  };
  const rec = (recitedAyahs: number, surah = 67, toAyah = 10): TasmiSessionRecord => ({
    id: "r", startedAt: "2026-12-04T09:00:00Z", durationSec: 200, surah, fromAyah: 1, toAyah,
    mistakes: [{ id: "m", errorClass: "heard_vowel", surah, ayah: 2 }], recitedAyahs,
  });

  it("moves the exact passage once 80% of it was recited, notes or not", () => {
    expect(scheduleAdvancedBySession([card], rec(8))?.id).toBe("67:1-10");
    expect(scheduleAdvancedBySession([card], rec(7))).toBeNull();
  });

  it("leaves other passages and archived schedules alone", () => {
    expect(scheduleAdvancedBySession([card], rec(10, 67, 12))).toBeNull();
    expect(scheduleAdvancedBySession([card], rec(10), new Set(["67:1-10"]))).toBeNull();
  });
});
