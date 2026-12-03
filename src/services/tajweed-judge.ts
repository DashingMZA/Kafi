import type { CheckerEvent, PositionEvent, WordRef } from "@tilawa/core";

/**
 * Judges a Tasmi' take from what TajweedFormer heard. The model only reports the sounds it heard;
 * this lines them up with the sounds the declared passage should have (the model's own reference
 * units, ayah by ayah) and turns that into the same position and mistake events the Tilawa engine
 * sends, so the Tasmi' screen works the same with either engine.
 *
 * The alignment is an edit distance with a free end: the take so far must match the start of the
 * passage, and wherever it stops is where the reciter is. Settled sounds move an anchor forward, so
 * each chunk only re-aligns the last stretch of the take.
 */

export interface ExpectedUnit {
  id: number;
  /** Null for the word bar and for the optional basmalah before a surah. */
  word: WordRef | null;
  /** The optional basmalah: leaving it out costs nothing and is never a mistake. */
  optional?: boolean;
}

export interface AyahUnits {
  surah: number;
  ayah: number;
  /** Unit ids in reading order, the word bar between words included. */
  units: number[];
  /** Each unit's word in the ayah, from 1 (as the reference gives it). */
  words: number[];
}

export interface HeardToken {
  id: number;
  lastMs: number;
}

export interface JudgeUpdate {
  position: PositionEvent | null;
  /** Mistakes found or withdrawn since the last update. */
  checker: CheckerEvent[];
}

/** A word whose sounds matched less than this share is flagged. */
const MATCH_SHARE = 0.5;
/** Sounds re-aligned behind the settled point, so an anchor never sits on a sound still changing. */
const ANCHOR_MARGIN = 6;
/** How far past the heard sounds the window of expected sounds reaches. */
const WINDOW_SLACK = 60;
/**
 * Edit costs. A sound left out costs less than a swapped one, so skipping a word reads as a skip
 * and the next words still line up, instead of the next word being forced onto the skipped one.
 */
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

export function buildExpected(
  ayahs: AyahUnits[],
  wordBar: number,
  basmalah: number[] | null,
): ExpectedUnit[] {
  const out: ExpectedUnit[] = [];
  if (basmalah) {
    for (const id of basmalah) out.push({ id, word: null, optional: true });
    out.push({ id: wordBar, word: null, optional: true });
  }
  ayahs.forEach((a, i) => {
    if (i > 0) out.push({ id: wordBar, word: null });
    a.units.forEach((id, k) => {
      const w = a.words[k];
      out.push({
        id,
        word: id === wordBar || !w ? null : { surah: a.surah, ayah: a.ayah, word: w },
      });
    });
  });
  return out;
}

const wordKey = (w: WordRef): string => `${w.surah}:${w.ayah}:${w.word}`;

interface WordTally {
  word: WordRef;
  units: number;
  matched: number;
  deleted: number;
  /** The last heard token index aligned to this word, or -1. */
  lastHeard: number;
}

export interface TajweedJudge {
  update(tokens: HeardToken[], settled: number, timeMs: number): JudgeUpdate;
  /** The end of the take: every word up to where the reciter stopped is judged. */
  finish(tokens: HeardToken[], timeMs: number): JudgeUpdate;
  /** Mistakes standing now. */
  mistakes(): CheckerEvent[];
}

export function createTajweedJudge(expected: ExpectedUnit[], referenceVersion = "tajweedformer"): TajweedJudge {
  let anchorHeard = 0;
  let anchorExp = 0;
  /** Verdicts of words behind the anchor; they no longer change. */
  const finalMistakes = new Map<string, CheckerEvent>();
  /** Every mistake standing, as last reported. */
  const reported = new Map<string, CheckerEvent>();
  let locked = false;
  let lastFrontier: WordRef | null = null;

  const firstWord = expected.find((u) => u.word)?.word ?? null;

  function align(heard: number[], expStart: number): { ops: Op[]; end: number } {
    const expEnd = Math.min(expected.length, expStart + heard.length * 2 + WINDOW_SLACK);
    const m = expEnd - expStart;
    const n = heard.length;
    const delCost = (j: number) => (expected[expStart + j].optional ? 0 : DEL);
    // dp[i][j]: cost of heard[0..i) against expected[expStart..expStart+j).
    const width = m + 1;
    const dp = new Float64Array((n + 1) * width);
    for (let j = 1; j <= m; j += 1) dp[j] = dp[j - 1] + delCost(j - 1);
    for (let i = 1; i <= n; i += 1) {
      const row = i * width;
      const prev = row - width;
      dp[row] = dp[prev] + INS;
      const h = heard[i - 1];
      for (let j = 1; j <= m; j += 1) {
        const same = expected[expStart + j - 1].id === h;
        const diag = dp[prev + j - 1] + (same ? 0 : SUB);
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
      // On equal cost: a match, then a sound left out or added, and a swapped sound last, so a
      // skipped word reads as skipped rather than as a wrong word.
      const same = i > 0 && j > 0 && expected[expStart + j - 1].id === heard[i - 1];
      if (same && here === dp[(i - 1) * width + j - 1]) {
        ops.push(Op.Match);
        i -= 1;
        j -= 1;
        continue;
      }
      if (j > 0 && here === dp[i * width + j - 1] + delCost(j - 1)) {
        ops.push(Op.Del);
        j -= 1;
        continue;
      }
      if (i > 0 && here === dp[(i - 1) * width + j] + INS) {
        ops.push(Op.Ins);
        i -= 1;
        continue;
      }
      ops.push(Op.Sub);
      i -= 1;
      j -= 1;
    }
    ops.reverse();
    return { ops, end: expStart + best };
  }

  function tally(ops: Op[]): { words: WordTally[]; frontierExp: number; anchor: { heard: number; exp: number } | null; matchedAt: number[] } {
    const words = new Map<string, WordTally>();
    const order: WordTally[] = [];
    let h = anchorHeard;
    let e = anchorExp;
    let frontierExp = anchorExp - 1;
    const matchedAt: number[] = [];
    // Word-bar matches, as candidate anchors: [heard index after it, expected index after it].
    const bars: Array<{ heard: number; exp: number }> = [];
    for (const op of ops) {
      if (op === Op.Ins) {
        h += 1;
        continue;
      }
      const unit = expected[e];
      if (unit.word) {
        const key = wordKey(unit.word);
        let t = words.get(key);
        if (!t) {
          t = { word: unit.word, units: 0, matched: 0, deleted: 0, lastHeard: -1 };
          words.set(key, t);
          order.push(t);
        }
        t.units += 1;
        if (op === Op.Match) t.matched += 1;
        if (op === Op.Del) t.deleted += 1;
        if (op !== Op.Del) t.lastHeard = h;
      }
      if (op === Op.Match) {
        frontierExp = e;
        matchedAt.push(h);
        if (unit.word === null && !unit.optional) {
          bars.push({ heard: h + 1, exp: e + 1 });
        }
      } else if (op === Op.Sub) {
        frontierExp = e;
      }
      if (op !== Op.Del) h += 1;
      e += 1;
    }
    return { words: order, frontierExp, anchor: bars.length ? bars[bars.length - 1] : null, matchedAt };
  }

  function verdict(t: WordTally): CheckerEvent | null {
    if (t.units === 0) return null;
    if (t.matched / t.units >= MATCH_SHARE) return null;
    const omitted = t.deleted === t.units;
    return {
      type: "checker",
      v: 1,
      id: `tf-${wordKey(t.word)}`,
      timeMs: 0,
      state: "confirmed",
      errorClass: omitted ? "omitted_word" : "wrong_word",
      location: t.word,
      confidence: omitted ? 0.9 : 0.7,
    };
  }

  function run(tokens: HeardToken[], settled: number, timeMs: number, final: boolean): JudgeUpdate {
    const heard = tokens.slice(anchorHeard).map((t) => t.id);
    const { ops } = align(heard, anchorExp);
    const { words, frontierExp, anchor, matchedAt } = tally(ops);

    // The word being recited, and the words still within reach of sounds that may change, wait.
    const frontierWord = frontierExp >= 0 ? nearestWord(frontierExp) : null;
    const standing = new Map(finalMistakes);
    for (const t of words) {
      const behindFrontier =
        final ||
        (frontierWord !== null &&
          (t.word.ayah < frontierWord.ayah ||
            (t.word.ayah === frontierWord.ayah && t.word.word < frontierWord.word)));
      if (!behindFrontier) continue;
      if (!final && t.lastHeard >= settled) continue;
      const v = verdict(t);
      if (v) standing.set(v.id, { ...v, timeMs });
    }

    // Move the anchor to the last settled word bar, and keep the verdicts behind it.
    if (!final && anchor && anchor.heard <= settled - ANCHOR_MARGIN && anchor.exp > anchorExp) {
      for (const t of words) {
        if (expIndexOfWordEnd(t.word) < anchor.exp) {
          const v = verdict(t);
          if (v) finalMistakes.set(v.id, { ...v, timeMs });
        }
      }
      anchorHeard = anchor.heard;
      anchorExp = anchor.exp;
    }

    const checker: CheckerEvent[] = [];
    for (const [id, ev] of standing) {
      if (!reported.has(id)) checker.push(ev);
    }
    for (const [id, ev] of reported) {
      if (!standing.has(id)) checker.push({ ...ev, state: "uncertain", timeMs });
    }
    reported.clear();
    for (const [id, ev] of standing) reported.set(id, ev);

    let position: PositionEvent | null = null;
    // A few matching sounds before the position counts as found.
    if (!locked && matchedAt.length >= 4) locked = true;
    if (frontierWord && firstWord) {
      const moved =
        !lastFrontier || wordKey(lastFrontier) !== wordKey(frontierWord) || final;
      if (moved || locked) {
        lastFrontier = frontierWord;
        position = {
          type: "position",
          v: 1,
          timeMs,
          referenceVersion,
          expected: nextWord(frontierExp),
          observed: [
            {
              word: frontierWord,
              span: { start: spanStart(frontierWord), end: frontierWord },
              confidence: 0.9,
              cost: 0,
              per: 0,
            },
          ],
          state: locked ? "locked" : "acquiring",
        };
      }
    }
    return { position, checker };
  }

  /** The span reported with a position starts at the ayah's first word, so the words before are credited. */
  function spanStart(w: WordRef): WordRef {
    return { surah: w.surah, ayah: w.ayah, word: 1 };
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

  const wordEnds = new Map<string, number>();
  expected.forEach((u, i) => {
    if (u.word) wordEnds.set(wordKey(u.word), i);
  });
  function expIndexOfWordEnd(w: WordRef): number {
    return wordEnds.get(wordKey(w)) ?? -1;
  }

  return {
    update(tokens, settled, timeMs) {
      return run(tokens, settled, timeMs, false);
    },
    finish(tokens, timeMs) {
      return run(tokens, tokens.length, timeMs, true);
    },
    mistakes() {
      return Array.from(reported.values());
    },
  };
}
