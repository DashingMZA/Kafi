import { createContext, useContext } from "react";
import type { WordRef } from "@tilawa/core";
import type { AyahKey } from "../data/types";

/**
 * Read-along during Tasmi': the word the reciter is on is marked on the page, and words hidden by the
 * Hifz blur appear one by one as they are recited instead of waiting for the whole ayah.
 */
export interface ReadAlong {
  /** True when the 0-based glyph `wordIndex` of `ayah` has been recited (the ayah-end mark follows its last word). */
  isRecited(ayah: AyahKey, wordIndex: number): boolean;
  /** True when the 0-based glyph `wordIndex` of `ayah` is the word being recited now. */
  isCurrent(ayah: AyahKey, wordIndex: number): boolean;
}

export const ReadAlongContext = createContext<ReadAlong | null>(null);

export function useReadAlong(): ReadAlong | null {
  return useContext(ReadAlongContext);
}

/**
 * `recited` holds 1-based "surah:ayah:word" keys from the Tasmi' state. Glyph pages index words from 0 and
 * add the ayah-end ornament as one extra glyph after the last word; `wordCount` tells the two apart.
 */
export function createReadAlong(
  recited: ReadonlySet<string>,
  current: WordRef | null,
  wordCount: (surah: number, ayah: number) => number,
): ReadAlong {
  const currentAyah = current ? `${current.surah}:${current.ayah}` : null;
  return {
    isRecited(ayah, wordIndex) {
      if (recited.has(`${ayah}:${wordIndex + 1}`)) return true;
      const [s, a] = ayah.split(":").map(Number);
      const count = wordCount(s, a);
      return count > 0 && wordIndex >= count && recited.has(`${ayah}:${count}`);
    },
    isCurrent(ayah, wordIndex) {
      return currentAyah === ayah && current !== null && current.word === wordIndex + 1;
    },
  };
}
