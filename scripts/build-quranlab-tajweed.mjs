#!/usr/bin/env node
/**
 * Builds the lengthening and shadda table the Quran Lab engine needs (engine.md, "The table it needs
 * once"), from the dataset Quran-Lab/quran-tajweed-phonetics (NPL-1.2). Run it once, by hand, after
 * downloading the dataset's files into one folder:
 *
 *   node scripts/build-quranlab-tajweed.mjs <folder with quran_phonetics.jsonl, rulings.jsonl,
 *     rule_citations.jsonl and LICENSE>
 *
 * The join: every phone is one unit of `model.reference`, except a madd letter, which joins the vowel
 * before it into one long vowel (aa, ii, uu). Positions count the units without the word bars. The
 * test checks this against the engine vectors' `lengthening` and `geminate`.
 *
 * Out: src/data/quranlab-tajweed/s<surah>.json (per ayah: `l` lengthening, `g` geminate letters, `q`
 * qalqalah letters with their rule ids), rules.json (the names and the one citation row each rule
 * shows), and the dataset's LICENSE beside them, since the table is a derivative under NPL-1.2.
 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join, resolve } from "node:path";

const src = process.argv[2];
if (!src) {
  console.error("Usage: node scripts/build-quranlab-tajweed.mjs <dataset folder>");
  process.exit(1);
}
const out = resolve("src/data/quranlab-tajweed");
mkdirSync(out, { recursive: true });

const jsonl = (name) =>
  readFileSync(join(src, name), "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));

export const MADD_CLASSES = ["lazim", "muttasil", "free", "fixed2"];
const starts = (rules, prefixes) => rules.find((r) => prefixes.some((p) => r.startsWith(p))) ?? null;

/** Step 11's class, and the rule id its citation shows ("Which rule id"). */
function maddClass(rules) {
  const lazim = starts(rules, ["R187", "R188", "R011_MUQATTAAT"]);
  if (lazim) return { cls: "lazim", rule: lazim };
  const muttasil = starts(rules, ["R185_MUTTASIL"]);
  if (muttasil) return { cls: "muttasil", rule: muttasil };
  const free = starts(rules, ["R186_MUNFASIL", "R189_AARED", "R184_SILAH_KUBRA"]);
  if (free) return { cls: "free", rule: free };
  const fixed = ["R181_BADAL", "R121_MADD_EWAD", "R180_PAUSAL_GLIDE"].find((id) => rules.includes(id));
  return { cls: "fixed2", rule: fixed ?? "R180_TABEEI" };
}

const QALQALAH_RULES = ["R200_QALQALAH_SUGHRA", "R201_QALQALAH_KUBRA", "R202_QALQALAH_AKBAR"];
const SHADDA_RULES = [
  "R141_IDGHAM_GHUNNA",
  "R141_IDGHAM_GHUNNA_NAQIS",
  "R142_IDGHAM_BILA_GHUNNA",
  "R160_MUTAMATHILAYN",
  "R170_GHUNNA_MUSHADDADAH",
  "R133_R160_IDGHAM_KAMIL",
];
const stripMarks = (w) => w.replace(/[ؐ-ًؚ-ٰٟۖ-ۭ]/g, "");

const usedRules = new Set();
const bySurah = new Map();
let units = 0;

for (const row of jsonl("quran_phonetics.jsonl")) {
  const phones = row.phones;
  const written = row.text.split(/\s+/);
  const entry = { l: [], g: [], q: [] };
  let unit = -1;
  for (let k = 0; k < phones.length; k += 1) {
    const p = phones[k];
    const rules = (p.rules ?? []).filter((r) => r !== "EMIT");
    if (p.kind === "madd") {
      // The madd letter joins the vowel before it: the same unit, now a long vowel.
      if (p.length) {
        const { cls, rule } = maddClass(rules);
        const aared = rules.includes("R189_AARED") ? 1 : 0;
        entry.l.push([unit, MADD_CLASSES.indexOf(cls), p.length.scoring, rule, aared]);
        usedRules.add(rule);
        if (aared) usedRules.add("R189_AARED");
      }
      continue;
    }
    unit += 1;
    if (p.kind !== "consonant") continue;
    const qal = QALQALAH_RULES.find((id) => rules.includes(id));
    if (qal) {
      entry.q.push([unit, qal]);
      usedRules.add(qal);
    }
    if (p.geminated) {
      let rule = SHADDA_RULES.find((id) => rules.includes(id)) ?? null;
      // The 338 noon-into-ra or lam places carry the general id: no citation there.
      const opensWord = k === 0 || phones[k - 1].word_index !== p.word_index;
      const prevWritten = written[p.word_index - 1];
      if (
        rule === "R133_R160_IDGHAM_KAMIL" &&
        (p.base === "reh" || p.base === "lam") &&
        opensWord &&
        prevWritten &&
        stripMarks(prevWritten).endsWith("ن") &&
        !phones.some((x) => x.word_index === p.word_index - 1 && x.base === "noon")
      ) {
        rule = null;
      }
      entry.g.push([unit, rule]);
      if (rule) usedRules.add(rule);
    }
  }
  units += unit + 1;
  if (!bySurah.has(row.surah)) bySurah.set(row.surah, {});
  bySurah.get(row.surah)[row.ayah] = entry;
}

for (const [surah, ayat] of bySurah) {
  writeFileSync(join(out, `s${String(surah).padStart(3, "0")}.json`), JSON.stringify(ayat));
}

// One row per rule: its names, and the first citation row whose status may show ("Which row").
const SHOWN = new Set(["quoted", "bayt", "on_cited_page", "located"]);
const names = new Map(jsonl("rulings.jsonl").map((r) => [r.rule_id, r]));
const citations = jsonl("rule_citations.jsonl");
const rulesOut = {};
for (const id of [...usedRules].sort()) {
  const name = names.get(id);
  const row = citations
    .filter((c) => c.rule_id === id)
    .sort((a, b) => a.n - b.n)
    .find((c) => SHOWN.has(c.status));
  rulesOut[id] = {
    name_ar: name?.name_ar ?? null,
    name_en: name?.name_en ?? null,
    citation: row
      ? {
          status: row.status,
          work: row.work,
          work_ar: row.work_ar,
          edition: row.edition,
          volume: row.volume ?? null,
          page: row.page ?? null,
          bayt: row.bayt ?? null,
          url: row.url ?? null,
          excerpt: row.remark ? null : row.excerpt ?? null,
        }
      : null,
  };
}
writeFileSync(join(out, "rules.json"), JSON.stringify(rulesOut, null, 1));
copyFileSync(join(src, "LICENSE"), join(out, "LICENSE"));
console.log(`${bySurah.size} surahs, ${units} units, ${usedRules.size} rules -> ${out}`);
