import type { CheckerEvent, WordRef } from "@tilawa/core";
import { runEngine, type EngineHeads, type EngineResult } from "./quranlab-engine";
import type { Reached } from "./tajweed-tracker";

/**
 * Turns a finished TajweedFormer take into Tasmi' marks with the documented engine: what the model
 * heard against what the ayah has, at the `strict` set, validated checks only. Never a ruling.
 *
 * The engine reads a take as the units from its start to its stop, so the path is the passage from
 * its first ayah to the word the learner reached (with the basmalah when it was recited). Where the
 * engine's reading may not hold, nothing is shown: the last word of each ayah but the final one
 * (two ayat joined change it), the word the take stopped inside, and the basmalah.
 */

export type HeardClass = "heard_vowel" | "heard_length" | "heard_letter" | "heard_word";

const SITE_CLASS: Record<string, HeardClass> = {
  vowel_sub: "heard_vowel",
  vowel_del: "heard_vowel",
  vowel_ins: "heard_vowel",
  short_to_long: "heard_length",
  long_to_short: "heard_length",
  cons_sub: "heard_letter",
  cons_del: "heard_letter",
};

export const FEEDBACK_SET = "strict";

export interface ReferenceSource {
  units(surah: number, ayah: number): Promise<{ units: number[]; words: number[]; wordCount: number }>;
}

export interface TakeFeedbackInput {
  heads: EngineHeads;
  /** The loaded model's calibration (`model.calibration.json`); null means nothing is judged. */
  calibration: Record<string, unknown> | null;
  context: string;
  reference: ReferenceSource;
  wordBar: number;
  passage: { surah: number; fromAyah: number; toAyah: number };
  reached: Reached;
  timeMs: number;
}

export interface TakeFeedback {
  marks: CheckerEvent[];
  /** The calibration's check ids behind the marks, for `reportRecited`. */
  rules: string[];
  /** How many ayat the path covered. */
  ayahs: number;
}

interface PathPiece {
  units: number[];
  /** Per unit: the word's ref, or null where no mark may show. */
  refs: Array<WordRef | null>;
  /** Per unit: the word's number across the whole path. */
  words: number[];
}

/** The path from the passage's start to where the take reached, and which words may carry a mark. */
export async function buildPath(input: TakeFeedbackInput): Promise<PathPiece & { ayahs: number } | null> {
  const { passage, reached, reference, wordBar } = input;
  const frontier = reached.frontier;
  if (!frontier || frontier.surah !== passage.surah || frontier.ayah < passage.fromAyah) return null;
  const lastAyah = Math.min(frontier.ayah, passage.toAyah);
  const out: PathPiece = { units: [], refs: [], words: [] };
  let wordBase = 0;
  const push = (units: number[], words: number[], refOf: (w: number) => WordRef | null) => {
    if (out.units.length > 0) {
      out.units.push(wordBar);
      out.refs.push(null);
      out.words.push(out.words[out.words.length - 1]);
    }
    let maxWord = 0;
    units.forEach((u, k) => {
      out.units.push(u);
      out.refs.push(u === wordBar ? null : refOf(words[k]));
      out.words.push(wordBase + words[k]);
      maxWord = Math.max(maxWord, words[k]);
    });
    wordBase += maxWord + 1;
  };
  const opensSurah = passage.fromAyah === 1 && passage.surah !== 1 && passage.surah !== 9;
  if (opensSurah && reached.basmalah) {
    const b = await reference.units(1, 1);
    push(b.units, b.words, () => null);
  }
  for (let a = passage.fromAyah; a <= lastAyah; a += 1) {
    const r = await reference.units(passage.surah, a);
    let units = r.units;
    let words = r.words;
    const isLast = a === lastAyah;
    // The take stopped inside this ayah: the path ends at the word reached.
    const cut = isLast && frontier.ayah === a && frontier.word < r.wordCount ? frontier.word - 1 : null;
    if (cut !== null) {
      const keep = units.findIndex((u, k) => words[k] > cut || (u === wordBar && words[k] === cut));
      if (keep >= 0) {
        units = units.slice(0, keep);
        words = words.slice(0, keep);
      }
    }
    const lastWord = words.length ? words[words.length - 1] : -1;
    push(units, words, (w) => {
      // The last word of an ayah joined to the next, and the word the take stopped in, show nothing.
      if (w === lastWord && (!isLast || cut !== null)) return null;
      return { surah: passage.surah, ayah: a, word: w + 1 };
    });
  }
  return { ...out, ayahs: lastAyah - passage.fromAyah + 1 };
}

/**
 * The marks of one engine result, one per word at most. `refOfPath` is each unit's word ref in the
 * engine's path (the units without the word bars), or null where no mark may show.
 */
export function marksFrom(result: EngineResult, refOfPath: Array<WordRef | null>, timeMs: number): TakeFeedback {
  const byWord = new Map<number, { ref: WordRef; cls: HeardClass; fused: number; rule: string; site: boolean }>();
  const consider = (word: number, ref: WordRef | null, cls: HeardClass, fused: number, rule: string, site: boolean) => {
    if (!ref) return;
    const have = byWord.get(word);
    // A site's mark says more than the word readout; between two of a kind, the stronger.
    const better = !have || (site && !have.site) || (site === have.site && fused > have.fused);
    if (better) byWord.set(word, { ref, cls, fused, rule, site });
  };
  for (const site of result.sites) {
    const cls = site.flagged[FEEDBACK_SET]?.site_class;
    if (!cls || !SITE_CLASS[cls]) continue;
    consider(site.word, refOfPath[site.i] ?? null, SITE_CLASS[cls], site.classes[cls].fused, cls, true);
  }
  for (const w of result.words) {
    if (!w.flagged[FEEDBACK_SET]) continue;
    const i = result.path_word.indexOf(w.word);
    consider(w.word, i >= 0 ? refOfPath[i] ?? null : null, "heard_word", w.fused, "word", false);
  }
  const marks: CheckerEvent[] = [];
  const rules = new Set<string>();
  for (const m of [...byWord.values()].sort((a, b) => a.ref.ayah - b.ref.ayah || a.ref.word - b.ref.word)) {
    rules.add(m.rule);
    marks.push({
      type: "checker",
      v: 1,
      id: `tf-${m.ref.surah}:${m.ref.ayah}:${m.ref.word}`,
      timeMs,
      state: "confirmed",
      // Kafi's own classes for what was heard; they are shown with their own labels.
      errorClass: m.cls as unknown as CheckerEvent["errorClass"],
      location: m.ref,
      confidence: 0.9,
    });
  }
  return { marks, rules: [...rules], ayahs: 0 };
}

/** The whole reading of a finished take. Without a calibration nothing is judged. */
export async function feedbackForTake(input: TakeFeedbackInput): Promise<TakeFeedback> {
  if (!input.calibration) return { marks: [], rules: [], ayahs: 0 };
  const path = await buildPath(input);
  if (!path) return { marks: [], rules: [], ayahs: 0 };
  const result = runEngine({
    heads: input.heads,
    calibration: input.calibration,
    context: input.context,
    units: path.units,
    words: path.words,
    // Kafi has no lengthening and shadda table yet: those readings are left out.
    lengthening: [],
    geminate: [],
    optIn: [],
  });
  const refOfPath = path.refs.filter((_, k) => path.units[k] !== input.wordBar);
  const fb = marksFrom(result, refOfPath, input.timeMs);
  return { ...fb, ayahs: path.ayahs };
}
