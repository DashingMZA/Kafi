import type { PositionEvent, WordRef } from "@tilawa/core";

/**
 * Follows the learner's place in a Tasmi' take from what TajweedFormer heard, to light the current
 * word. Following the place is not a judgement: this never marks anything as wrong or right. What was
 * heard differently from the ayah is decided once the take has ended, by the documented engine
 * (quranlab-engine.ts, through tajweed-feedback.ts).
 *
 * It lines the heard tokens up with the passage's units (the model's own reference, ayah by ayah)
 * with an edit distance whose end is free: the take so far matches the start of the passage, and
 * wherever it stops is where the reciter is. Settled sounds move an anchor forward, so each chunk
 * only re-aligns the last stretch of the take.
 */

export interface ExpectedUnit {
  id: number;
  /** Null for the word bar and for the optional basmalah before a surah. */
  word: WordRef | null;
  /** The optional basmalah: leaving it out costs nothing. */
  optional?: boolean;
}

export interface AyahUnits {
  surah: number;
  ayah: number;
  /** Unit ids in reading order, the word bar between words included. */
  units: number[];
  /** Each unit's word in the ayah, from 0, as `model.reference` gives it. */
  words: number[];
}

export interface HeardToken {
  id: number;
  lastMs: number;
}

/** Where the take got to: the furthest word heard, and whether it opened with the basmalah. */
export interface Reached {
  frontier: WordRef | null;
  basmalah: boolean;
}

/** Sounds re-aligned behind the settled point, so an anchor never sits on a sound still changing. */
const ANCHOR_MARGIN = 6;
/** How far past the heard sounds the window of expected sounds reaches. */
const WINDOW_SLACK = 60;
/** Edit costs: a sound left out costs less than a swapped one, so a skipped word reads as skipped. */
const SUB = 5;
const INS = 5;
const DEL = 3;

const enum Op {
  Match,
  Sub,
  /** An expected sound that was not heard. */
  Del,
  /** A heard sound that was not expected. */
  Ins,
}

export function buildExpected(ayahs: AyahUnits[], wordBar: number, basmalah: number[] | null): ExpectedUnit[] {
  const out: ExpectedUnit[] = [];
  if (basmalah) {
    for (const id of basmalah) out.push({ id, word: null, optional: true });
    out.push({ id: wordBar, word: null, optional: true });
  }
  ayahs.forEach((a, i) => {
    if (i > 0) out.push({ id: wordBar, word: null });
    a.units.forEach((id, k) => {
      out.push({ id, word: id === wordBar ? null : { surah: a.surah, ayah: a.ayah, word: a.words[k] + 1 } });
    });
  });
  return out;
}

const wordKey = (w: WordRef): string => `${w.surah}:${w.ayah}:${w.word}`;

export interface TajweedTracker {
  update(tokens: HeardToken[], settled: number, timeMs: number): PositionEvent | null;
  /** The end of the take. */
  finish(tokens: HeardToken[], timeMs: number): PositionEvent | null;
  reached(): Reached;
}

export function createTajweedTracker(expected: ExpectedUnit[], referenceVersion = "tajweedformer"): TajweedTracker {
  let anchorHeard = 0;
  let anchorExp = 0;
  let locked = false;
  let lastFrontier: WordRef | null = null;
  let furthest: WordRef | null = null;
  let basmalahMatched = 0;
  const basmalahUnits = expected.filter((u) => u.optional && u.word === null).length - 1;
  const firstWord = expected.find((u) => u.word)?.word ?? null;

  function align(heard: number[], expStart: number): Op[] {
    const expEnd = Math.min(expected.length, expStart + heard.length * 2 + WINDOW_SLACK);
    const m = expEnd - expStart;
    const n = heard.length;
    const delCost = (j: number) => (expected[expStart + j].optional ? 0 : DEL);
    const width = m + 1;
    const dp = new Float64Array((n + 1) * width);
    for (let j = 1; j <= m; j += 1) dp[j] = dp[j - 1] + delCost(j - 1);
    for (let i = 1; i <= n; i += 1) {
      const row = i * width;
      const prev = row - width;
      dp[row] = dp[prev] + INS;
      const h = heard[i - 1];
      for (let j = 1; j <= m; j += 1) {
        const diag = dp[prev + j - 1] + (expected[expStart + j - 1].id === h ? 0 : SUB);
        const up = dp[prev + j] + INS;
        const left = dp[row + j - 1] + delCost(j - 1);
        dp[row + j] = diag <= up ? (diag <= left ? diag : left) : up <= left ? up : left;
      }
    }
    // Free end: the take may stop anywhere in the passage. Prefer the furthest of equal costs.
    let best = 0;
    const last = n * width;
    for (let j = 1; j <= m; j += 1) if (dp[last + j] <= dp[last + best]) best = j;
    const ops: Op[] = [];
    let i = n;
    let j = best;
    while (i > 0 || j > 0) {
      const here = dp[i * width + j];
      const same = i > 0 && j > 0 && expected[expStart + j - 1].id === heard[i - 1];
      if (same && here === dp[(i - 1) * width + j - 1]) {
        ops.push(Op.Match);
        i -= 1;
        j -= 1;
      } else if (j > 0 && here === dp[i * width + j - 1] + delCost(j - 1)) {
        ops.push(Op.Del);
        j -= 1;
      } else if (i > 0 && here === dp[(i - 1) * width + j] + INS) {
        ops.push(Op.Ins);
        i -= 1;
      } else {
        ops.push(Op.Sub);
        i -= 1;
        j -= 1;
      }
    }
    return ops.reverse();
  }

  function nearestWord(expIdx: number): WordRef | null {
    for (let k = expIdx; k >= 0; k -= 1) {
      const w = expected[k].word;
      if (w) return w;
    }
    return null;
  }

  function nextWord(expIdx: number): WordRef | null {
    const here = nearestWord(expIdx);
    for (let k = expIdx + 1; k < expected.length; k += 1) {
      const w = expected[k].word;
      if (w && (!here || wordKey(w) !== wordKey(here))) return w;
    }
    return null;
  }

  function run(tokens: HeardToken[], settled: number, timeMs: number, final: boolean): PositionEvent | null {
    const heard = tokens.slice(anchorHeard).map((t) => t.id);
    const ops = align(heard, anchorExp);
    let h = anchorHeard;
    let e = anchorExp;
    let frontierExp = anchorExp - 1;
    let matches = 0;
    let barAnchor: { heard: number; exp: number } | null = null;
    let optionalMatched = 0;
    for (const op of ops) {
      if (op === Op.Ins) {
        h += 1;
        continue;
      }
      const unit = expected[e];
      if (op === Op.Match) {
        frontierExp = e;
        matches += 1;
        if (unit.optional && unit.word === null) optionalMatched += 1;
        if (unit.word === null && !unit.optional) barAnchor = { heard: h + 1, exp: e + 1 };
      } else if (op === Op.Sub) {
        frontierExp = e;
      }
      if (op !== Op.Del) h += 1;
      e += 1;
    }
    if (anchorExp === 0) basmalahMatched = optionalMatched;

    if (!final && barAnchor && barAnchor.heard <= settled - ANCHOR_MARGIN && barAnchor.exp > anchorExp) {
      anchorHeard = barAnchor.heard;
      anchorExp = barAnchor.exp;
    }

    const frontierWord = frontierExp >= 0 ? nearestWord(frontierExp) : null;
    if (frontierWord) furthest = frontierWord;
    if (!locked && matches >= 4) locked = true;
    if (!frontierWord || !firstWord) return null;
    const moved = !lastFrontier || wordKey(lastFrontier) !== wordKey(frontierWord) || final;
    if (!moved && !locked) return null;
    lastFrontier = frontierWord;
    return {
      type: "position",
      v: 1,
      timeMs,
      referenceVersion,
      expected: nextWord(frontierExp),
      observed: [
        {
          // The span starts at the ayah's first word, so the words before it are credited.
          word: frontierWord,
          span: { start: { surah: frontierWord.surah, ayah: frontierWord.ayah, word: 1 }, end: frontierWord },
          confidence: 0.9,
          cost: 0,
          per: 0,
        },
      ],
      state: locked ? "locked" : "acquiring",
    };
  }

  return {
    update: (tokens, settled, timeMs) => run(tokens, settled, timeMs, false),
    finish: (tokens, timeMs) => run(tokens, tokens.length, timeMs, true),
    reached: () => ({
      frontier: furthest,
      basmalah: basmalahUnits > 0 && basmalahMatched >= basmalahUnits / 2,
    }),
  };
}
