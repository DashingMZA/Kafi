import type { LengtheningEntry } from "./quranlab-engine";
import rulesData from "../data/quranlab-tajweed/rules.json";

/**
 * The lengthening and shadda table the Quran Lab engine needs, made once from the dataset
 * quran-tajweed-phonetics by scripts/build-quranlab-tajweed.mjs (the table is NPL-1.2, with its
 * LICENSE beside it). One file per surah, loaded when a take of that surah ends.
 *
 * Positions count the ayah's units without the word bars, as `model.reference` gives them.
 */

export const MADD_CLASSES = ["lazim", "muttasil", "free", "fixed2"] as const;

export interface TableLengthening extends LengtheningEntry {
  /** The rule id its citation shows. */
  rule: string;
  /** The phone carries R189_AARED, the citation of a long vowel read with the stop. */
  aared: boolean;
}

export interface AyahTajweed {
  lengthening: TableLengthening[];
  /** Each geminate letter, with the rule id its citation shows (null: no citation there). */
  geminate: Array<{ unit: number; rule: string | null }>;
  /** Each qalqalah letter's rule id, for its citation; the engine finds the letters itself. */
  qalqalah: Array<{ unit: number; rule: string }>;
}

type RawAyah = { l: Array<[number, number, number[], string, number]>; g: Array<[number, string | null]>; q: Array<[number, string]> };

const files = import.meta.glob<Record<string, RawAyah>>("../data/quranlab-tajweed/s*.json", { import: "default" });
const loaded = new Map<number, Promise<Record<string, RawAyah> | null>>();

function surahFile(surah: number): Promise<Record<string, RawAyah> | null> {
  let p = loaded.get(surah);
  if (!p) {
    const load = files[`../data/quranlab-tajweed/s${String(surah).padStart(3, "0")}.json`];
    p = load ? load().catch(() => null) : Promise.resolve(null);
    loaded.set(surah, p);
  }
  return p;
}

/** The ayah's entries, or null when the table has none for it. */
export async function ayahTajweed(surah: number, ayah: number): Promise<AyahTajweed | null> {
  const raw = (await surahFile(surah))?.[ayah];
  if (!raw) return null;
  return {
    lengthening: raw.l.map(([unit, cls, scoring, rule, aared]) => ({
      unit,
      class: MADD_CLASSES[cls] ?? "fixed2",
      scoring,
      rule,
      aared: aared === 1,
    })),
    geminate: raw.g.map(([unit, rule]) => ({ unit, rule })),
    qalqalah: raw.q.map(([unit, rule]) => ({ unit, rule })),
  };
}

export type CitationStatus = "quoted" | "bayt" | "on_cited_page" | "located";

export interface RuleInfo {
  name_ar: string | null;
  name_en: string | null;
  citation: {
    status: CitationStatus;
    work: string;
    work_ar: string;
    edition: string;
    volume: number | null;
    page: number | null;
    bayt: number | string | null;
    url: string | null;
    excerpt: string | null;
  } | null;
}

const RULES = rulesData as unknown as Record<string, RuleInfo>;

/** The names of a rule and the one citation row it shows, as the dataset gives them. */
export function tajweedRule(id: string | undefined | null): RuleInfo | null {
  return id ? RULES[id] ?? null : null;
}
