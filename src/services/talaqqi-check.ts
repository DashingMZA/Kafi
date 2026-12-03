import type { AyahKey, TasmiMistakeRecord } from "../data/types";
import type { TasmiLiveState } from "./tasmi-logic";

/**
 * What the engine heard in one talaqqi turn: the learner repeating the ayah the reciter just read.
 * "complete": every word was heard and nothing was heard differently; "notes": every word was heard
 * but the engine heard something differently; "partial": some words were not heard; "silent":
 * nothing from the ayah was heard.
 */
export type TalaqqiStatus = "complete" | "notes" | "partial" | "silent";

export interface TalaqqiAyahResult {
  ayah: AyahKey;
  words: number;
  heardWords: number;
  status: TalaqqiStatus;
  mistakes: TasmiMistakeRecord[];
  /** When the turn ended, in ms since epoch. */
  at: number;
}

export interface TalaqqiTally {
  ayahs: number;
  complete: number;
  notes: number;
  partial: number;
  silent: number;
}

/** How long the learner's turn may last: room to breathe after the reciter's own pace, within bounds. */
export function talaqqiListenMs(ayahMs: number): number {
  const base = Number.isFinite(ayahMs) && ayahMs > 0 ? ayahMs : 3000;
  return Math.round(Math.min(45_000, Math.max(4_000, base * 1.6 + 1_500)));
}

/** Reads a finished turn from the live state the engine events built for that one ayah. */
export function evaluateTalaqqiTurn(
  state: TasmiLiveState,
  ayah: AyahKey,
  wordCount: number,
  at: number = Date.now(),
): TalaqqiAyahResult {
  let heard = 0;
  for (let w = 1; w <= wordCount; w += 1) {
    if (state.recitedWords.has(`${ayah}:${w}`)) heard += 1;
  }
  const [surah, num] = ayah.split(":").map(Number);
  const mistakes = state.confirmedMistakes.filter((m) => m.surah === surah && m.ayah === num);
  const status: TalaqqiStatus =
    heard === 0 && mistakes.length === 0
      ? "silent"
      : heard < wordCount
        ? "partial"
        : mistakes.length > 0
          ? "notes"
          : "complete";
  return { ayah, words: wordCount, heardWords: heard, status, mistakes, at };
}

/** One result per ayah: a later turn on the same ayah (a repeat) replaces the earlier one. */
export function addTalaqqiResult(
  list: readonly TalaqqiAyahResult[],
  result: TalaqqiAyahResult,
): TalaqqiAyahResult[] {
  return [...list.filter((r) => r.ayah !== result.ayah), result];
}

export function tallyTalaqqi(list: readonly TalaqqiAyahResult[]): TalaqqiTally {
  const tally: TalaqqiTally = { ayahs: list.length, complete: 0, notes: 0, partial: 0, silent: 0 };
  for (const r of list) tally[r.status] += 1;
  return tally;
}

/** Ayahs worth another turn, in reading order. */
export function talaqqiAyahsToRepeat(list: readonly TalaqqiAyahResult[]): AyahKey[] {
  return list
    .filter((r) => r.status !== "complete")
    .map((r) => r.ayah)
    .sort((a, b) => {
      const [sa, aa] = a.split(":").map(Number);
      const [sb, ab] = b.split(":").map(Number);
      return sa - sb || aa - ab;
    });
}
