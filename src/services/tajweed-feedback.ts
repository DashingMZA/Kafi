import type { CheckerEvent, WordRef } from "@tilawa/core";
import type { RecitationStrictness } from "../data/types";
import { runEngine, type EngineHeads, type EngineResult, type LengtheningEntry } from "./quranlab-engine";
import type { AyahTajweed } from "./quranlab-tajweed-table";
import type { Reached } from "./tajweed-tracker";

/**
 * Turns a finished TajweedFormer take into Tasmi' marks with the documented engine: what the model
 * heard against what the ayah has, at the `strict` set, validated checks only unless the learner
 * chose another (qalqalah). Never a ruling.
 *
 * The engine reads a take as the units from its start to its stop, so the path is the passage from
 * its first ayah to the word the learner reached (with the basmalah when it was recited). Where the
 * engine's reading may not hold, nothing is shown: the last word of each ayah but the final one
 * (two ayat joined change it), the word the take stopped inside, and the basmalah.
 *
 * Lengthening and shadda come from the dataset table (quranlab-tajweed-table.ts), placed on the path
 * ayah by ayah. An ayah whose table does not fit its units (a long vowel where the reference has none,
 * say) gives the engine none of its entries.
 */

export type HeardClass =
  | "heard_vowel"
  | "heard_length"
  | "heard_letter"
  | "heard_word"
  | "heard_madd"
  | "heard_qalqalah"
  | "heard_shadda";

const SITE_CLASS: Record<string, HeardClass> = {
  vowel_sub: "heard_vowel",
  vowel_del: "heard_vowel",
  vowel_ins: "heard_vowel",
  short_to_long: "heard_length",
  long_to_short: "heard_length",
  cons_sub: "heard_letter",
  cons_del: "heard_letter",
};

const STRICTNESS_CLASSES: Record<RecitationStrictness, ReadonlySet<HeardClass>> = {
  easy: new Set<HeardClass>(["heard_word", "heard_letter"]),
  normal: new Set<HeardClass>(["heard_word", "heard_letter", "heard_vowel", "heard_length"]),
  strict: new Set<HeardClass>([
    "heard_word",
    "heard_letter",
    "heard_vowel",
    "heard_length",
    "heard_madd",
    "heard_qalqalah",
    "heard_shadda",
  ]),
};

export function allowedClassesForStrictness(strictness: RecitationStrictness = "strict"): ReadonlySet<HeardClass> {
  return STRICTNESS_CLASSES[strictness] ?? STRICTNESS_CLASSES.strict;
}

export const FEEDBACK_SET = "strict";

/** Token ids of the model's vocabulary (engine.md, "The steps"). */
const CONSONANT = (id: number) => id >= 2 && id <= 29;
const LONG_VOWEL = (id: number) => id >= 34 && id <= 36;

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
  /** The lengthening and shadda table; without it those readings are left out. */
  table?: (surah: number, ayah: number) => Promise<AyahTajweed | null>;
  /** Checks the learner chose beyond `validated` (shown as not validated yet). */
  optIn?: string[];
  /** How detailed the reported marks should be (default "strict"). */
  strictness?: RecitationStrictness;
}

/** What a mark carries beyond its place: what was heard, what the ayah has, and the rule's id. */
export interface MarkDetail {
  /** Lengthening: the counts heard, and the counts the ayah has there. */
  heardCount?: number;
  expectedCounts?: number[];
  /** The dataset's rule id, for "where the books state this rule". */
  rule?: string;
  /** A check that is not validated yet. */
  unverified?: boolean;
}

export type FeedbackMark = CheckerEvent & MarkDetail;

export interface TakeFeedback {
  marks: FeedbackMark[];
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

export interface PathTable {
  lengthening: Array<LengtheningEntry & { rule: string; aared: boolean }>;
  geminate: Array<{ unit: number; rule: string | null }>;
  qalqalah: Array<{ unit: number; rule: string }>;
}

/** The path from the passage's start to where the take reached, which words may carry a mark, and the table on it. */
export async function buildPath(
  input: TakeFeedbackInput,
): Promise<(PathPiece & { ayahs: number; table: PathTable }) | null> {
  const { passage, reached, reference, wordBar } = input;
  const frontier = reached.frontier;
  if (!frontier || frontier.surah !== passage.surah || frontier.ayah < passage.fromAyah) return null;
  const lastAyah = Math.min(frontier.ayah, passage.toAyah);
  const out: PathPiece = { units: [], refs: [], words: [] };
  const table: PathTable = { lengthening: [], geminate: [], qalqalah: [] };
  let wordBase = 0;
  /** Units without the word bars before this piece. */
  let unitBase = 0;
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
  /** The ayah's table entries that fall inside the kept units, moved to their place on the path. */
  const place = (entries: AyahTajweed | null, kept: number[]) => {
    if (!entries) return;
    const fits =
      entries.lengthening.every((e) => e.unit >= kept.length || LONG_VOWEL(kept[e.unit])) &&
      entries.geminate.every((e) => e.unit >= kept.length || CONSONANT(kept[e.unit])) &&
      entries.qalqalah.every((e) => e.unit >= kept.length || CONSONANT(kept[e.unit]));
    if (!fits) return;
    for (const e of entries.lengthening) if (e.unit < kept.length) table.lengthening.push({ ...e, unit: unitBase + e.unit });
    for (const e of entries.geminate) if (e.unit < kept.length) table.geminate.push({ ...e, unit: unitBase + e.unit });
    for (const e of entries.qalqalah) if (e.unit < kept.length) table.qalqalah.push({ ...e, unit: unitBase + e.unit });
  };
  const opensSurah = passage.fromAyah === 1 && passage.surah !== 1 && passage.surah !== 9;
  if (opensSurah && reached.basmalah) {
    const b = await reference.units(1, 1);
    push(b.units, b.words, () => null);
    unitBase += b.units.filter((u) => u !== wordBar).length;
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
    const kept = units.filter((u) => u !== wordBar);
    place(input.table ? await input.table(passage.surah, a).catch(() => null) : null, kept);
    unitBase += kept.length;
  }
  return { ...out, ayahs: lastAyah - passage.fromAyah + 1, table };
}

interface Candidate {
  ref: WordRef;
  cls: HeardClass;
  fused: number;
  rule: string;
  detail: MarkDetail;
}

/**
 * The marks of one engine result. A word carries at most one mark of what was heard in its letters
 * and vowels (a site, else the word readout), and beside it one mark of each tajweed check that
 * flagged a letter or long vowel in it. `refOfPath` is each unit's word ref in the engine's path (the
 * units without the word bars), or null where no mark may show.
 */
export function marksFrom(
  result: EngineResult,
  refOfPath: Array<WordRef | null>,
  timeMs: number,
  table: PathTable = { lengthening: [], geminate: [], qalqalah: [] },
  optIn: string[] = [],
  status: (check: string) => unknown = () => "validated",
  strictness: RecitationStrictness = "strict",
): TakeFeedback {
  const allowed = allowedClassesForStrictness(strictness);
  const byWord = new Map<number, Candidate & { site: boolean }>();
  const consider = (word: number, ref: WordRef | null, cls: HeardClass, fused: number, rule: string, site: boolean) => {
    if (!ref || !allowed.has(cls)) return;
    const have = byWord.get(word);
    // A site's mark says more than the word readout; between two of a kind, the stronger.
    const better = !have || (site && !have.site) || (site === have.site && fused > have.fused);
    if (better) byWord.set(word, { ref, cls, fused, rule, site, detail: {} });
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

  // The tajweed checks: one mark per word and check.
  const tajweed = new Map<string, Candidate>();
  const unverified = (check: string) => (status(check) !== "validated" && optIn.includes(check)) || undefined;
  const add = (i: number, cls: HeardClass, rule: string, detail: MarkDetail) => {
    if (!allowed.has(cls)) return;
    const ref = refOfPath[i] ?? null;
    const word = result.path_word[i];
    if (!ref || word === undefined) return;
    // A long vowel already heard at the other length says the same thing as its lengthening.
    if (cls === "heard_madd" && byWord.get(word)?.cls === "heard_length") return;
    const key = `${word}:${cls}`;
    if (!tajweed.has(key)) tajweed.set(key, { ref, cls, fused: 0, rule, detail });
  };
  const maddRule = new Map(table.lengthening.map((e) => [e.unit, e]));
  for (const item of result.madd.items) {
    if (!item.flagged[FEEDBACK_SET]) continue;
    const entry = maddRule.get(item.i);
    // At the stop the citation is the aared one where the phone carries it, and none otherwise.
    const rule = item.aared_at_stop ? (entry?.aared ? "R189_AARED" : undefined) : entry?.rule;
    add(item.i, "heard_madd", item.class === "lazim" ? "lazim" : "madd", {
      heardCount: item.count[FEEDBACK_SET] ?? undefined,
      expectedCounts: item.scoring,
      rule,
      unverified: unverified(item.class === "lazim" ? "lazim" : "madd"),
    });
  }
  const qalRule = new Map(table.qalqalah.map((e) => [e.unit, e.rule]));
  for (const q of result.qalqalah) {
    if (!q.flagged[FEEDBACK_SET]) continue;
    add(q.i, "heard_qalqalah", "qalqalah", { rule: qalRule.get(q.i), unverified: unverified("qalqalah") });
  }
  const gemRule = new Map(table.geminate.map((e) => [e.unit, e.rule]));
  for (const g of result.gemination) {
    if (!g.flagged[FEEDBACK_SET]) continue;
    add(g.i, "heard_shadda", "gemination", {
      rule: gemRule.get(g.i) ?? undefined,
      unverified: unverified("gemination"),
    });
  }

  const order = (a: Candidate, b: Candidate) => a.ref.ayah - b.ref.ayah || a.ref.word - b.ref.word;
  const marks: FeedbackMark[] = [];
  const rules = new Set<string>();
  const emit = (m: Candidate, id: string) => {
    rules.add(m.rule);
    marks.push({
      type: "checker",
      v: 1,
      id,
      timeMs,
      state: "confirmed",
      // Kafi's own classes for what was heard; they are shown with their own labels.
      errorClass: m.cls as unknown as CheckerEvent["errorClass"],
      location: m.ref,
      confidence: 0.9,
      ...m.detail,
    });
  };
  for (const m of [...byWord.values()].sort(order)) emit(m, `tf-${m.ref.surah}:${m.ref.ayah}:${m.ref.word}`);
  for (const m of [...tajweed.values()].sort(order)) {
    emit(m, `tf-${m.ref.surah}:${m.ref.ayah}:${m.ref.word}:${m.cls}`);
  }
  return { marks, rules: [...rules], ayahs: 0 };
}

/** A check's status in the calibration at the take's context (engine.md, "What may show"). */
function statusOf(calibration: Record<string, unknown>, context: string) {
  const ctx = ((calibration.contexts as Record<string, unknown> | undefined)?.[context] ?? {}) as Record<string, any>;
  return (check: string): unknown => {
    if (check === "lazim") return ctx.madd?.cuts?.lazim?.status;
    return ctx[check]?.status;
  };
}

/** The whole reading of a finished take. Without a calibration nothing is judged. */
export async function feedbackForTake(input: TakeFeedbackInput): Promise<TakeFeedback> {
  if (!input.calibration) return { marks: [], rules: [], ayahs: 0 };
  const path = await buildPath(input);
  if (!path) return { marks: [], rules: [], ayahs: 0 };
  const optIn = input.optIn ?? [];
  const result = runEngine({
    heads: input.heads,
    calibration: input.calibration,
    context: input.context,
    units: path.units,
    words: path.words,
    lengthening: path.table.lengthening.map(({ unit, class: cls, scoring }) => ({ unit, class: cls, scoring })),
    geminate: path.table.geminate.map((g) => g.unit),
    optIn,
  });
  const refOfPath = path.refs.filter((_, k) => path.units[k] !== input.wordBar);
  const fb = marksFrom(
    result,
    refOfPath,
    input.timeMs,
    path.table,
    optIn,
    statusOf(input.calibration, input.context),
    input.strictness ?? "strict",
  );
  return { ...fb, ayahs: path.ayahs };
}
