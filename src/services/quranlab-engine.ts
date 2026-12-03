/**
 * The feedback engine documented by Quran Lab (https://sdk.quranlab.ai/docs/engine), step by step.
 *
 * TajweedFormer hears a take and reports what it heard; this module is Kafi's own reading of that
 * output, built only as the documented engine: full-sequence CTC likelihoods of the ayah's units
 * against single edits, on two heads, fused and compared with the thresholds of the loaded model's
 * calibration. Every threshold comes from `model.calibration`; none is written here. The engine
 * vectors in tests/quranlab-engine.test.ts prove it gives Quran Lab's numbers.
 *
 * It reads the whole take after it ended, never live chunks.
 */

/** Token ids of the model's vocabulary (the docs page, "The steps"). */
const BLANK = 0;
const WORD_BAR = 1;
const isConsonant = (id: number) => id >= 2 && id <= 29;
/** A consonant or the ikhfa nasal: what a substitution of a consonant may become. */
const isConsonantLike = (id: number) => id >= 2 && id <= 30;
const isVowel = (id: number) => id >= 31 && id <= 36;
const isShortVowel = (id: number) => id >= 31 && id <= 33;
const QALQALAH_LETTERS = new Set([3, 6, 9, 17, 22]);

export interface EngineHead {
  frames: number;
  classes: number;
  /** frames x classes, row major. */
  values: ArrayLike<number>;
}

export interface EngineHeads {
  get(name: string): EngineHead | null;
}

/** The five heads the engine reads; ask for them in the session options. */
export const ENGINE_HEADS = ["log_probs", "inter1_log_probs", "timing_log_probs", "attr_qalqalah", "gem"];

export interface LengtheningEntry {
  /** Position in the units without the word bars. */
  unit: number;
  class: string;
  scoring: number[];
}

export interface EngineInput {
  heads: EngineHeads;
  /** The loaded model's calibration, parsed (`model.calibration.json`). */
  calibration: Record<string, unknown>;
  /** The context the take ran in. */
  context: string;
  /** The units as `model.reference` gives them, word bars included, and each unit's word. */
  units: number[];
  words: number[];
  /** From the dataset join; empty when the app has no table (then no lengthening or shadda reading). */
  lengthening?: LengtheningEntry[];
  geminate?: number[];
  /** Checks chosen beyond `validated`. */
  optIn?: string[];
  tokenName?: (id: number) => string | null;
}

export interface AlternativeResult {
  alternative: number[];
  label: string;
  llr_log_probs: number;
  llr_inter1: number;
  fused: number;
}

export interface SiteFlag {
  classes: string[];
  site_class: string | null;
}

export interface SiteResult {
  i: number;
  window: number[];
  word: number;
  classes: Record<string, AlternativeResult>;
  flagged: Record<string, SiteFlag>;
}

export interface WordResult {
  word: number;
  fused: number;
  label: string;
  class: string;
  flagged: Record<string, boolean>;
}

export interface MaddItem {
  i: number;
  class: string;
  scoring: number[];
  aared_at_stop: boolean;
  ratio: number | null;
  count: Record<string, number | null>;
  flagged: Record<string, boolean>;
}

export interface EngineResult {
  path: number[];
  path_word: number[];
  sites: SiteResult[];
  words: WordResult[];
  /** Per unit: [i, first frame, frame after the last] on timing_log_probs. */
  spans: Array<[number, number, number]>;
  madd: { short_vowel_median_frames: number | null; items: MaddItem[] };
  qalqalah: Array<{ i: number; p_burst: number | null; flagged: Record<string, boolean> }>;
  gemination: Array<{ i: number; p_held: number | null; flagged: Record<string, boolean> }>;
  /** Per set, each flagged site as [i, class]. */
  must_flag: Record<string, Array<[number, string]>>;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A status lets a check show: validated always; experimental or unverified only when chosen; off never. */
function shows(status: unknown, chosen: boolean): boolean {
  if (status === "validated") return true;
  if (status === "experimental" || status === "unverified") return chosen;
  return false;
}

/**
 * One CTC head over the path P, with its scaled forward and backward variables, so that the likelihood
 * of P with one window replaced costs a short forward over that window only (the docs page, step 3).
 */
class CtcHead {
  readonly T: number;
  private readonly C: number;
  private readonly y: Float64Array;
  private readonly P: number[];
  private readonly S: number;
  private readonly alpha: Float64Array;
  private readonly beta: Float64Array;
  private readonly scale: Float64Array;
  /** log(alpha_hat(T-1, last unit) + alpha_hat(T-1, last blank)): LL(P) up to the shared scale. */
  readonly endLog: number;

  constructor(head: EngineHead, P: number[], foldWordBar: boolean) {
    const T = head.frames;
    const C = head.classes;
    this.T = T;
    this.C = C;
    this.P = P;
    const y = new Float64Array(T * C);
    for (let t = 0; t < T; t += 1) {
      const row = t * C;
      for (let c = 0; c < C; c += 1) y[row + c] = Math.exp(head.values[row + c]);
      if (foldWordBar) {
        // inter1: the word bar folded into blank (logaddexp), then minus infinity.
        y[row + BLANK] += y[row + WORD_BAR];
        y[row + WORD_BAR] = 0;
      }
    }
    this.y = y;
    const S = 2 * P.length + 1;
    this.S = S;
    const alpha = new Float64Array(T * S);
    const scale = new Float64Array(T);
    const label = (k: number) => (k % 2 === 0 ? BLANK : P[(k - 1) / 2]);
    // Forward.
    if (T > 0) {
      alpha[0] = y[BLANK];
      if (S > 1) alpha[1] = y[label(1)];
      let c = 0;
      for (let k = 0; k < S; k += 1) c += alpha[k];
      scale[0] = c;
      if (c > 0) for (let k = 0; k < S; k += 1) alpha[k] /= c;
    }
    for (let t = 1; t < T; t += 1) {
      const prev = (t - 1) * S;
      const cur = t * S;
      const yr = t * C;
      let c = 0;
      for (let k = 0; k < S; k += 1) {
        let a = alpha[prev + k];
        if (k >= 1) a += alpha[prev + k - 1];
        if (k % 2 === 1 && k >= 3 && P[(k - 3) / 2] !== P[(k - 1) / 2]) a += alpha[prev + k - 2];
        const v = a * y[yr + label(k)];
        alpha[cur + k] = v;
        c += v;
      }
      scale[t] = c;
      if (c > 0) for (let k = 0; k < S; k += 1) alpha[cur + k] /= c;
    }
    this.alpha = alpha;
    this.scale = scale;
    // Backward, scaled by the same factors.
    const beta = new Float64Array(T * S);
    if (T > 0) {
      const last = (T - 1) * S;
      beta[last + S - 1] = 1;
      if (S > 1) beta[last + S - 2] = 1;
    }
    for (let t = T - 2; t >= 0; t -= 1) {
      const cur = t * S;
      const next = (t + 1) * S;
      const yr = (t + 1) * C;
      const c = scale[t + 1];
      for (let k = 0; k < S; k += 1) {
        let b = beta[next + k] * y[yr + label(k)];
        if (k + 1 < S) b += beta[next + k + 1] * y[yr + label(k + 1)];
        if (k % 2 === 1 && k + 2 < S && P[(k - 1) / 2] !== P[(k + 1) / 2]) b += beta[next + k + 2] * y[yr + label(k + 2)];
        beta[cur + k] = c > 0 ? b / c : 0;
      }
    }
    this.beta = beta;
    const end = T > 0 ? alpha[(T - 1) * S + S - 1] + (S > 1 ? alpha[(T - 1) * S + S - 2] : 0) : 0;
    this.endLog = Math.log(end);
  }

  /** LL(P with P[s..e) replaced by W) minus LL(P), exact (the shared scale cancels). */
  llr(s: number, e: number, W: number[]): number {
    const { T, C, y, P, S, alpha, beta, scale } = this;
    const L = P.length;
    const n = W.length;
    if (T === 0) return Number.NaN;
    if (s === 0 && n === 0 && e === L) {
      // Nothing left of the path: only blanks.
      let ll = 0;
      for (let t = 0; t < T; t += 1) ll += Math.log(y[t * C + BLANK] / scale[t]);
      return ll - this.endLog;
    }
    const pre = 2 * s; // the prefix's last state: the blank after P[s-1] (or the first blank)
    const preUnit = s > 0 ? P[s - 1] : -1;
    const sufLabel = e < L ? P[e] : -1;
    const sufState = 2 * e + 1; // P's state of P[e]
    const M = 2 * n; // mid states: unit, blank for each unit of W
    let prev = new Float64Array(M);
    let cur = new Float64Array(M);
    const lastUnitLabel = n > 0 ? W[n - 1] : preUnit;
    const skipIntoSuffix = e < L && lastUnitLabel !== -1 && lastUnitLabel !== sufLabel;
    let total = 0;
    // Entering the suffix at t = 0: only when it is the first state of the whole sequence.
    if (e < L && s === 0 && n === 0) total += (y[sufLabel] * beta[sufState]) / scale[0];
    // The first frame where the prefix can hand over to the window.
    let t0 = 0;
    if (s > 0) {
      while (t0 < T && alpha[t0 * S + pre] === 0 && alpha[t0 * S + pre - 1] === 0) t0 += 1;
    }
    let started = false;
    let midEnd = { unit: 0, blank: 0 };
    for (let t = 0; t < T; t += 1) {
      if (t === 0) {
        if (s === 0 && n > 0) cur[0] = y[W[0]] / scale[0];
      } else {
        if (t - 1 < t0 && !started) {
          // Nothing reaches the window yet.
          continue;
        }
        started = true;
        const pa = (t - 1) * S;
        const yr = t * C;
        const c = scale[t];
        let any = false;
        for (let m = 1; m <= M; m += 1) {
          let a = prev[m - 1];
          if (m % 2 === 1) {
            const lab = W[(m - 1) / 2];
            a += m === 1 ? alpha[pa + pre] : prev[m - 2];
            // The skip over a blank from the unit before, when its label differs.
            if (m === 1) {
              if (s > 0 && preUnit !== lab) a += alpha[pa + pre - 1];
            } else if (W[(m - 3) / 2] !== lab) {
              a += prev[m - 3];
            }
            cur[m - 1] = (a * y[yr + lab]) / c;
          } else {
            a += prev[m - 2];
            cur[m - 1] = (a * y[yr + BLANK]) / c;
          }
          if (cur[m - 1] !== 0) any = true;
        }
        // Entering the suffix at frame t, from the state before it at t - 1.
        if (e < L) {
          const fm1 = n > 0 ? prev[M - 1] : alpha[pa + pre];
          const fm2 = n > 0 ? prev[M - 2] : s > 0 ? alpha[pa + pre - 1] : 0;
          const into = fm1 + (skipIntoSuffix ? fm2 : 0);
          if (into !== 0) total += (into * y[yr + sufLabel] * beta[t * S + sufState]) / c;
          const preAlive = alpha[t * S + pre] !== 0 || (s > 0 && alpha[t * S + pre - 1] !== 0);
          if (!any && !preAlive && t > t0 + 1) {
            const tmp0 = prev;
            prev = cur;
            cur = tmp0;
            break;
          }
        }
      }
      if (t === T - 1 && e === L) {
        midEnd = {
          unit: n > 0 ? cur[M - 2] : s > 0 ? alpha[t * S + pre - 1] : 0,
          blank: n > 0 ? cur[M - 1] : alpha[t * S + pre],
        };
      }
      const tmp = prev;
      prev = cur;
      cur = tmp;
      cur.fill(0);
    }
    if (e === L) total = midEnd.unit + midEnd.blank;
    return Math.log(total) - this.endLog;
  }
}

interface Alternative {
  /** The changed window. */
  window: number[];
  cls: string;
  label: string;
}

const VOWEL_BASE: Record<number, number> = { 31: 0, 32: 1, 33: 2, 34: 0, 35: 1, 36: 2 };

/** Step 5 and step 6: every single edit of a window, in order, with its class. */
function alternatives(window: number[], tokenName: (id: number) => string): Alternative[] {
  const out: Alternative[] = [];
  for (let j = 0; j < window.length; j += 1) {
    const x = window[j];
    const vowel = isVowel(x);
    const group: number[] = [];
    if (isConsonantLike(x)) for (let g = 2; g <= 30; g += 1) group.push(g);
    else if (vowel) for (let g = 31; g <= 36; g += 1) group.push(g);
    for (const g of group) {
      if (g === x) continue;
      const w = window.slice();
      w[j] = g;
      let cls = "cons_sub";
      if (vowel && isVowel(g)) {
        if (VOWEL_BASE[x] === VOWEL_BASE[g]) cls = isShortVowel(x) ? "short_to_long" : "long_to_short";
        else cls = "vowel_sub";
      }
      out.push({ window: w, cls, label: `sub${j}:${tokenName(g)}` });
    }
    {
      const w = window.slice();
      w.splice(j, 1);
      out.push({ window: w, cls: vowel ? "vowel_del" : "cons_del", label: `del${j}` });
    }
    if (isConsonantLike(x) && !(j + 1 < window.length && isVowel(window[j + 1]))) {
      for (let v = 31; v <= 36; v += 1) {
        const w = window.slice();
        w.splice(j + 1, 0, v);
        out.push({ window: w, cls: "vowel_ins", label: `ins${j}:${tokenName(v)}` });
      }
    }
  }
  return out;
}

/** Step 7: fused = a·llr_A + (1 − a)·llr_B; not a number becomes −30; clipped after fusing. */
function fuse(llrA: number, llrB: number, a: number, clip: [number, number]): number {
  let f = a * llrA + (1 - a) * llrB;
  if (Number.isNaN(f)) f = -30;
  return Math.min(clip[1], Math.max(clip[0], f));
}

const clipEach = (v: number) => (Number.isNaN(v) ? -30 : Math.min(30, Math.max(-30, v)));

/** Step 10: the best path of the units on timing_log_probs, word by word, and each unit's span. */
function spansOf(head: EngineHead, P: number[], pathWord: number[]): Array<[number, number, number]> {
  const T = head.frames;
  const C = head.classes;
  // States: blank, word 1's units, blank, word 2's units, ..., blank.
  const labels: number[] = [BLANK];
  const unitOf: number[] = [-1];
  for (let i = 0; i < P.length; i += 1) {
    if (i > 0 && pathWord[i] !== pathWord[i - 1]) {
      labels.push(BLANK);
      unitOf.push(-1);
    }
    labels.push(P[i]);
    unitOf.push(i);
  }
  labels.push(BLANK);
  unitOf.push(-1);
  const S = labels.length;
  const NEG = Number.NEGATIVE_INFINITY;
  let delta = new Float64Array(S).fill(NEG);
  let next = new Float64Array(S);
  const back = new Uint8Array(T * S); // 0 stay, 1 move, 2 jump
  if (T === 0) return P.map((_, i) => [i, 0, 0]);
  delta[0] = head.values[BLANK];
  if (S > 1) delta[1] = head.values[labels[1]];
  for (let t = 1; t < T; t += 1) {
    const row = t * C;
    for (let k = 0; k < S; k += 1) {
      let best = delta[k];
      let how = 0;
      if (k >= 1 && delta[k - 1] > best) {
        best = delta[k - 1];
        how = 1;
      }
      if (k >= 2 && unitOf[k] >= 0 && unitOf[k - 1] < 0 && delta[k - 2] > best) {
        best = delta[k - 2];
        how = 2;
      }
      next[k] = best === NEG ? NEG : best + head.values[row + labels[k]];
      back[t * S + k] = how;
    }
    const tmp = delta;
    delta = next;
    next = tmp;
  }
  let k = delta[S - 1] >= delta[S - 2] ? S - 1 : S - 2;
  const first = new Array<number>(P.length).fill(-1);
  const last = new Array<number>(P.length).fill(-1);
  for (let t = T - 1; t >= 0; t -= 1) {
    const u = unitOf[k];
    if (u >= 0) {
      if (last[u] < 0) last[u] = t;
      first[u] = t;
    }
    if (t > 0) {
      const how = back[t * S + k];
      k -= how === 0 ? 0 : how === 1 ? 1 : 2;
    }
  }
  return P.map((_, i) => [i, first[i], last[i] + 1]);
}

function median(values: number[]): number {
  const v = values.slice().sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 === 1 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

export function runEngine(input: EngineInput): EngineResult {
  const cal = input.calibration;
  const ctx = obj(obj(cal.contexts)[input.context]);
  const classes = (cal.classes as string[] | undefined) ?? [];
  const sets = Object.keys(obj(cal.presets));
  const optIn = new Set(input.optIn ?? []);
  const tokenName = (id: number) => input.tokenName?.(id) ?? String(id);

  // Step 1: the path, without the word bars, with each unit's word.
  const P: number[] = [];
  const pathWord: number[] = [];
  input.units.forEach((u, k) => {
    if (u === WORD_BAR) return;
    P.push(u);
    pathWord.push(input.words[k]);
  });

  const need = (name: string) => {
    const h = input.heads.get(name);
    if (!h) throw new Error(`The take has no ${name} head.`);
    return h;
  };
  // Steps 2 and 3.
  const A = new CtcHead(need("log_probs"), P, false);
  const B = new CtcHead(need("inter1_log_probs"), P, true);

  const fusion = obj(ctx.fusion);
  const aOf = (cls: string) => num(obj(fusion.a)[cls]) ?? num(obj(fusion.a).default) ?? 0.5;
  const clipRange = (fusion.clip as [number, number] | undefined) ?? [-30, 30];
  const evaluate = (s: number, e: number, alt: Alternative): AlternativeResult => {
    const la = A.llr(s, e, alt.window);
    const lb = B.llr(s, e, alt.window);
    return {
      alternative: alt.window,
      label: alt.label,
      llr_log_probs: clipEach(la),
      llr_inter1: clipEach(lb),
      fused: fuse(la, lb, aOf(alt.cls), clipRange),
    };
  };

  // Steps 4 to 9: the sites.
  const siteCal = obj(ctx.sites);
  const mustFlag: Record<string, Array<[number, string]>> = {};
  for (const set of sets) mustFlag[set] = [];
  const sites: SiteResult[] = [];
  for (let i = 0; i < P.length; i += 1) {
    if (!isConsonant(P[i])) continue;
    const e = i + 1 < P.length && isVowel(P[i + 1]) ? i + 2 : i + 1;
    const window = P.slice(i, e);
    const best: Record<string, AlternativeResult> = {};
    for (const alt of alternatives(window, tokenName)) {
      const r = evaluate(i, e, alt);
      const have = best[alt.cls];
      if (!have || r.fused > have.fused) best[alt.cls] = r;
    }
    const ordered: Record<string, AlternativeResult> = {};
    for (const cls of Object.keys(best)) ordered[cls] = best[cls];
    const flagged: Record<string, SiteFlag> = {};
    for (const set of sets) {
      const hit: string[] = [];
      for (const cls of classes) {
        const r = best[cls];
        if (!r) continue;
        const c = obj(siteCal[cls]);
        if (!shows(c.status, optIn.has(cls))) continue;
        const th = num(obj(c.thresholds)[set]);
        if (th !== null && r.fused > th) hit.push(cls);
      }
      let siteClass: string | null = null;
      for (const cls of hit) if (siteClass === null || best[cls].fused > best[siteClass].fused) siteClass = cls;
      flagged[set] = { classes: hit, site_class: siteClass };
      if (siteClass) mustFlag[set].push([i, siteClass]);
    }
    sites.push({ i, window, word: pathWord[i], classes: ordered, flagged });
  }

  // Step 10: the spans.
  const timing = need("timing_log_probs");
  const spans = spansOf(timing, P, pathWord);
  const spanLen = (i: number) => spans[i][2] - spans[i][1];

  // Step 11: lengthening.
  const madd = obj(ctx.madd);
  const shortLens: number[] = [];
  P.forEach((u, i) => {
    if (isShortVowel(u)) shortLens.push(spanLen(i));
  });
  const minShort = num(madd.min_short_vowels) ?? 3;
  const med = shortLens.length >= minShort && shortLens.length > 0 ? median(shortLens) : null;
  const entries = new Map<number, LengtheningEntry>();
  for (const en of input.lengthening ?? []) entries.set(en.unit, en);
  const stopVowel = P.length >= 2 && P[P.length - 2] >= 34 && P[P.length - 2] <= 36 && isConsonant(P[P.length - 1])
    && pathWord[P.length - 2] === pathWord[P.length - 1]
    ? P.length - 2
    : -1;
  const aaredAtStop = stopVowel >= 0 && (!entries.has(stopVowel) || entries.get(stopVowel)!.class === "fixed2");
  if (aaredAtStop) entries.set(stopVowel, { unit: stopVowel, class: "free", scoring: [2, 4, 6] });
  const maddShows = shows(madd.status, optIn.has("madd"));
  const lazimShows = shows(obj(obj(madd.cuts).lazim).status, optIn.has("lazim"));
  const items: MaddItem[] = [...entries.values()]
    .sort((x, y) => x.unit - y.unit)
    .map((en) => {
      const ratio = med !== null && med > 0 ? spanLen(en.unit) / med : null;
      const count: Record<string, number | null> = {};
      const flagged: Record<string, boolean> = {};
      for (const set of sets) {
        const presetCuts = obj(obj(madd.preset_cuts)[set]);
        const cuts = obj(presetCuts[en.class] ?? obj(madd.cuts)[en.class] ?? presetCuts.free ?? obj(madd.cuts).free);
        const c24 = num(cuts["2|4"]) ?? Number.POSITIVE_INFINITY;
        let c46 = num(cuts["4|6"]) ?? Number.POSITIVE_INFINITY;
        if (!(c46 > c24)) c46 = c24;
        if (ratio === null) {
          count[set] = null;
          flagged[set] = false;
          continue;
        }
        const k = ratio < c24 ? 2 : ratio < c46 ? 4 : 6;
        count[set] = k;
        const show = maddShows && (en.class !== "lazim" || lazimShows);
        flagged[set] = show && !en.scoring.includes(k);
      }
      return {
        i: en.unit,
        class: en.class,
        scoring: en.scoring,
        aared_at_stop: aaredAtStop && en.unit === stopVowel,
        ratio,
        count,
        flagged,
      };
    });

  // Step 12: qalqalah.
  const qal = obj(ctx.qalqalah);
  const qalHead = input.heads.get("attr_qalqalah");
  const qalShows = shows(qal.status, optIn.has("qalqalah"));
  const qalqalah: EngineResult["qalqalah"] = [];
  P.forEach((u, i) => {
    if (!QALQALAH_LETTERS.has(u)) return;
    if (i + 1 < P.length && isVowel(P[i + 1])) return;
    const e = spans[i][2];
    let p: number | null = null;
    if (qalHead && e + 2 < qalHead.frames) {
      const to = Math.min(e + 13, qalHead.frames - 1);
      let sum = 0;
      for (let f = e + 2; f <= to; f += 1) {
        sum += qalHead.values[f * qalHead.classes + 1] + qalHead.values[f * qalHead.classes + 2];
      }
      p = sum / (to - (e + 2) + 1);
    }
    const flagged: Record<string, boolean> = {};
    for (const set of sets) {
      const tau = num(obj(qal.preset_tau)[set]) ?? num(qal.tau);
      flagged[set] = qalShows && p !== null && tau !== null && p < tau;
    }
    qalqalah.push({ i, p_burst: p, flagged });
  });

  // Step 13: gemination.
  const gemCal = obj(ctx.gemination);
  const gemHead = input.heads.get("gem");
  const gemShows = shows(gemCal.status, optIn.has("gemination"));
  const gemination: EngineResult["gemination"] = (input.geminate ?? []).map((i) => {
    let p: number | null = null;
    if (gemHead && i < spans.length) {
      const a = spans[i][1];
      const b = Math.max(spans[i][2], a + 1);
      let sum = 0;
      let n = 0;
      for (let f = a; f < b && f < gemHead.frames; f += 1) {
        sum += gemHead.values[f * gemHead.classes + 1];
        n += 1;
      }
      p = n > 0 ? sum / n : null;
    }
    const flagged: Record<string, boolean> = {};
    for (const set of sets) {
      const tau = num(obj(gemCal.preset_tau)[set]) ?? num(gemCal.tau);
      flagged[set] = gemShows && p !== null && tau !== null && p < tau;
    }
    return { i, p_held: p, flagged };
  });

  // Step 14: the per-word readout.
  const words: WordResult[] = [];
  const wordCal = ctx.word ? obj(ctx.word) : null;
  if (wordCal) {
    const floor = num(wordCal.floor) ?? Number.NEGATIVE_INFINITY;
    const wordShows = shows(wordCal.status, optIn.has("word"));
    const wordSets = Object.keys(obj(wordCal.presets));
    let s = 0;
    while (s < P.length) {
      let e = s + 1;
      while (e < P.length && pathWord[e] === pathWord[s]) e += 1;
      const window = P.slice(s, e);
      let best: (AlternativeResult & { cls: string }) | null = null;
      for (const alt of alternatives(window, tokenName)) {
        if (alt.window.length === 0) continue;
        const r = evaluate(s, e, alt);
        if (!best || r.fused > best.fused) best = { ...r, cls: alt.cls };
      }
      if (best) {
        const flagged: Record<string, boolean> = {};
        for (const set of wordSets) {
          const tau = num(obj(obj(wordCal.presets)[set]).tau);
          flagged[set] = wordShows && tau !== null && best.fused >= Math.max(tau, floor);
        }
        words.push({ word: pathWord[s], fused: best.fused, label: best.label, class: best.cls, flagged });
      }
      s = e;
    }
  }

  return {
    path: P,
    path_word: pathWord,
    sites,
    words,
    spans,
    madd: { short_vowel_median_frames: med, items },
    qalqalah,
    gemination,
    must_flag: mustFlag,
  };
}
