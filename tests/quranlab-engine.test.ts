import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, it, expect } from "vitest";
import { runEngine, type EngineHead } from "../src/services/quranlab-engine";

/**
 * The gate of Quran Lab's feedback engine (https://sdk.quranlab.ai/docs/engine, "Prove it: the vectors"):
 * every case with heads, run on the file's calibration, must give the file's numbers within its
 * tolerance and every flag exactly. A failure is a fault in the engine, never in the vectors.
 *
 * The file is the one for TajweedFormer V4 4.0.0 (calibration 747b7b4c…), from
 * https://sdk.quranlab.ai/engine-vectors/index.json.
 */

const FILE = "tests/fixtures/quranlab/engine-vectors-v4.0.json";
const FILE_SHA256 = "b4a4f6b9b78cfd11d91009ef5f953de97adba03f8f4eae6c1860ba2d337199a2";

const raw = readFileSync(FILE);
const vectors = JSON.parse(raw.toString("utf8"));
const tol = vectors.tolerance as { llr: number; probability: number; ratio: number; spans: number };

type Json = Record<string, any>;

function decodeHeads(heads: Json): Map<string, EngineHead> {
  const out = new Map<string, EngineHead>();
  for (const [name, h] of Object.entries(heads)) {
    const buf = Buffer.from(h.float32le_base64, "base64");
    const values = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    out.set(name, { frames: h.frames, classes: h.classes, values });
  }
  return out;
}

function setPath(target: Json, path: string, value: unknown): void {
  const keys = path.split(".");
  let o = target;
  for (const k of keys.slice(0, -1)) o = o[k];
  o[keys[keys.length - 1]] = value;
}

const byId = new Map<string, Json>(vectors.cases.map((c: Json) => [c.id, c]));
const withHeads = (vectors.cases as Json[]).filter((c) => c.heads || c.heads_from);

function close(actual: number | null, expected: number | null, eps: number, where: string): void {
  if (expected === null || actual === null) {
    expect(actual, where).toBe(expected);
    return;
  }
  expect(Math.abs(actual - expected), `${where}: ${actual} vs ${expected}`).toBeLessThanOrEqual(eps);
}

describe("Quran Lab feedback engine vectors", () => {
  it("is the published file", () => {
    expect(createHash("sha256").update(raw).digest("hex")).toBe(FILE_SHA256);
    // Every case in the model's default context has heads, its own or through heads_from.
    const inDefault = vectors.cases.filter((c: Json) => c.context === vectors.model.default_context);
    expect(withHeads.map((c) => c.id)).toEqual(inDefault.map((c: Json) => c.id));
  });

  for (const c of withHeads) {
    it(`gives the vectors' numbers for ${c.id}`, () => {
      const source = c.heads ? c : byId.get(c.heads_from)!;
      const heads = decodeHeads(source.heads);
      const calibration = JSON.parse(vectors.calibration);
      for (const [path, value] of Object.entries(c.calibration_changes ?? {})) setPath(calibration, path, value);
      const r = runEngine({
        heads: { get: (n) => heads.get(n) ?? null },
        calibration,
        context: c.context,
        units: c.input.units,
        words: c.input.words,
        lengthening: c.input.lengthening,
        geminate: c.input.geminate,
        optIn: c.opt_in,
      });

      expect(r.path).toEqual(c.path);
      expect(r.path_word).toEqual(c.path_word);
      expect(r.spans).toEqual(c.spans);

      expect(r.sites.map((s) => s.i)).toEqual(c.sites.map((s: Json) => s.i));
      c.sites.forEach((es: Json, k: number) => {
        const s = r.sites[k];
        expect(s.window).toEqual(es.window);
        expect(Object.keys(s.classes).sort()).toEqual(Object.keys(es.classes).sort());
        for (const [cls, ec] of Object.entries<Json>(es.classes)) {
          const a = s.classes[cls];
          const where = `site ${es.i} ${cls}`;
          expect(a.alternative, where).toEqual(ec.alternative);
          close(a.llr_log_probs, ec.llr_log_probs, tol.llr, `${where} llr_log_probs`);
          close(a.llr_inter1, ec.llr_inter1, tol.llr, `${where} llr_inter1`);
          close(a.fused, ec.fused, tol.llr, `${where} fused`);
        }
        for (const [set, ef] of Object.entries<Json>(es.flagged)) {
          expect(s.flagged[set], `site ${es.i} ${set}`).toEqual(ef);
        }
      });

      expect(r.words.map((w) => w.word)).toEqual(c.words.map((w: Json) => w.word));
      c.words.forEach((ew: Json, k: number) => {
        const w = r.words[k];
        close(w.fused, ew.fused, tol.llr, `word ${ew.word} fused`);
        expect(w.class, `word ${ew.word} class`).toBe(ew.class);
        for (const [set, f] of Object.entries(ew.flagged)) expect(w.flagged[set], `word ${ew.word} ${set}`).toBe(f);
      });

      close(r.madd.short_vowel_median_frames, c.madd.short_vowel_median_frames, tol.ratio, "short vowel median");
      expect(r.madd.items.map((m) => m.i)).toEqual(c.madd.items.map((m: Json) => m.i));
      c.madd.items.forEach((em: Json, k: number) => {
        const m = r.madd.items[k];
        const where = `madd ${em.i}`;
        expect(m.class, where).toBe(em.class);
        expect(m.scoring, where).toEqual(em.scoring);
        expect(m.aared_at_stop, where).toBe(em.aared_at_stop);
        close(m.ratio, em.ratio, tol.ratio, `${where} ratio`);
        for (const [set, n] of Object.entries(em.count)) expect(m.count[set], `${where} count ${set}`).toBe(n);
        for (const [set, f] of Object.entries(em.flagged)) expect(m.flagged[set], `${where} ${set}`).toBe(f);
      });

      expect(r.qalqalah.map((q) => q.i)).toEqual(c.qalqalah.map((q: Json) => q.i));
      c.qalqalah.forEach((eq: Json, k: number) => {
        close(r.qalqalah[k].p_burst, eq.p_burst, tol.probability, `qalqalah ${eq.i}`);
        for (const [set, f] of Object.entries(eq.flagged)) expect(r.qalqalah[k].flagged[set], `qalqalah ${eq.i} ${set}`).toBe(f);
      });

      expect(r.gemination.map((g) => g.i)).toEqual(c.gemination.map((g: Json) => g.i));
      c.gemination.forEach((eg: Json, k: number) => {
        close(r.gemination[k].p_held, eg.p_held, tol.probability, `gemination ${eg.i}`);
        for (const [set, f] of Object.entries(eg.flagged)) expect(r.gemination[k].flagged[set], `gemination ${eg.i} ${set}`).toBe(f);
      });

      for (const [set, flags] of Object.entries(c.must_flag)) expect(r.must_flag[set], `must_flag ${set}`).toEqual(flags);
    });
  }
});
