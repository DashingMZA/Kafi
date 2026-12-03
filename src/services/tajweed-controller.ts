import type { CheckerEvent, EngineEvent, LoadProgress } from "@tilawa/core";
// Types only: the SDK itself is Quran Lab's hosted loader, fetched at run time (see loadHostedSdk).
import type {
  TajweedChunk,
  TajweedClient,
  TajweedClientOptions,
  TajweedModel,
  TajweedSession,
} from "@quran-lab/tajweedformer";
import type { DeclaredPassage } from "./tasmi-logic";
import type { TilawaController } from "./tilawa-controller";
import { buildExpected, createTajweedJudge, type AyahUnits, type TajweedJudge } from "./tajweed-judge";

/**
 * Tasmi' with Quran Lab's TajweedFormer instead of Tilawa: the same calls as the Tilawa controller,
 * for memorization only (Tilawah keeps Tilawa, which can find its place anywhere in the Quran).
 *
 * The SDK runs the model inside Quran Lab's frame on the page and reports what it heard; the judge
 * in tajweed-judge.ts turns that into Tasmi' positions and mistakes. Web only: a web key works from
 * the https origins it lists, which the Android and desktop apps do not have.
 */

/** The web key from sdk.quranlab.ai, set at build time; empty means the option is not offered. */
export const QURANLAB_KEY: string = ((import.meta.env?.VITE_QURANLAB_KEY as string | undefined) ?? "").trim();

export function tajweedFormerAvailable(isNativeApp: boolean, key = QURANLAB_KEY): boolean {
  return !isNativeApp && key.startsWith("qlk_");
}

interface Sdk {
  TajweedClient: { create(options: TajweedClientOptions): Promise<TajweedClient> };
}

/**
 * The hosts that serve Quran Lab's API 4 loader, in the order the SDK tries them. Kafi loads the
 * loader from Quran Lab at run time instead of bundling the npm wrapper: the SDK is NPL-1.3, so none
 * of its code becomes part of Kafi's GPL bundle, and Quran Lab keeps it current.
 */
const LOADER_HOSTS = [
  "web.quranlab.ai",
  "web2.quranlab.ai",
  "web-b.tajweedformer.com",
  "web-g.tajweedformer.com",
  "web-a.tajweedformer.com",
];
const LOADER_TIMEOUT_MS = 8000;

let loaderPromise: Promise<Sdk> | null = null;

function loadHostedSdk(): Promise<Sdk> {
  const g = globalThis as { QuranLab?: { api?: number; v4?: Sdk } };
  if (g.QuranLab?.api === 4 && g.QuranLab.v4) return Promise.resolve(g.QuranLab.v4);
  if (loaderPromise) return loaderPromise;
  loaderPromise = (async () => {
    for (const host of LOADER_HOSTS) {
      const loaded = await new Promise<boolean>((resolve) => {
        const script = document.createElement("script");
        const timer = window.setTimeout(() => resolve(false), LOADER_TIMEOUT_MS);
        script.src = `https://${host}/4/loader.js`;
        script.async = true;
        script.crossOrigin = "anonymous";
        script.onload = () => {
          window.clearTimeout(timer);
          resolve(true);
        };
        script.onerror = () => {
          window.clearTimeout(timer);
          script.remove();
          resolve(false);
        };
        document.head.appendChild(script);
      });
      if (loaded && g.QuranLab?.api === 4 && g.QuranLab.v4) return g.QuranLab.v4;
    }
    throw Object.assign(new Error("loader"), { code: "needs_connection" });
  })().catch((err) => {
    loaderPromise = null;
    throw err;
  });
  return loaderPromise;
}

const ERRORS_ID: Record<string, string> = {
  needs_connection: "TajweedFormer perlu internet untuk pemakaian pertama. Sambungkan perangkat lalu coba lagi.",
  microphone_denied: "Izin mikrofon ditolak. Aktifkan akses mikrofon di pengaturan browser lalu coba lagi.",
  microphone_unavailable: "Mikrofon tidak ditemukan di perangkat ini.",
  storage_full: "Penyimpanan perangkat penuh. Kosongkan sekitar 70 MB lalu coba lagi.",
  invalid_key: "Quran Lab menolak kunci TajweedFormer Kafi. Pakai mesin Tilawa untuk sementara.",
  server_rejected: "Quran Lab menolak akses dari situs ini. Pakai mesin Tilawa untuk sementara.",
  runtime_unsupported: "Browser ini belum bisa menjalankan TajweedFormer. Pakai mesin Tilawa.",
};

function translateError(err: unknown): Error {
  const code = err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
  const message = ERRORS_ID[code];
  if (message) return new Error(message);
  if (err instanceof Error) return new Error(`TajweedFormer: ${err.message}`);
  return new Error("TajweedFormer gagal dimulai. Coba lagi, atau pakai mesin Tilawa.");
}

export interface TajweedControllerOptions {
  key?: string;
  loadSdk?: () => Promise<Sdk>;
}

export function createTajweedController(options: TajweedControllerOptions = {}): TilawaController {
  const key = options.key ?? QURANLAB_KEY;
  const loadSdk = options.loadSdk ?? loadHostedSdk;

  let client: TajweedClient | null = null;
  let model: TajweedModel | null = null;
  let readyPromise: Promise<TajweedModel> | null = null;
  let session: TajweedSession | null = null;
  let judge: TajweedJudge | null = null;
  let passageOfSession: DeclaredPassage | null = null;
  let lastTokens: Array<{ id: number; lastMs: number }> = [];
  let reading: Promise<void> | null = null;
  let emit: ((e: EngineEvent) => void) | null = null;

  async function ready(onProgress?: (p: LoadProgress) => void, signal?: AbortSignal): Promise<TajweedModel> {
    if (model) return model;
    if (!readyPromise) {
      readyPromise = (async () => {
        const sdk = await loadSdk();
        client = client ?? (await sdk.TajweedClient.create({ key, appVersion: "0.1.0" }));
        await client.prefetch({
          onProgress: ({ bytesDone, bytesTotal }) => {
            if (signal?.aborted) return;
            onProgress?.({
              stage: "model",
              loaded: bytesDone,
              total: bytesTotal,
              fraction: bytesTotal > 0 ? bytesDone / bytesTotal : 0,
              fromCache: false,
            });
          },
        });
        const opened = await client.model();
        if (!opened.reference) throw new Error("Model TajweedFormer ini tidak membawa data rujukan ayat.");
        await opened.reference.fetch();
        model = opened;
        return opened;
      })().catch((err) => {
        readyPromise = null;
        throw translateError(err);
      });
    }
    return readyPromise;
  }

  async function expectedFor(m: TajweedModel, passage: DeclaredPassage) {
    const reference = m.reference!;
    const ayahs: AyahUnits[] = [];
    for (let a = passage.fromAyah; a <= passage.toAyah; a += 1) {
      const { units, words } = await reference.units(passage.surah, a);
      ayahs.push({ surah: passage.surah, ayah: a, units, words });
    }
    // A surah recited from its start may open with the basmalah (Al-Fatihah has it as 1:1).
    const opensSurah = passage.fromAyah === 1 && passage.surah !== 1 && passage.surah !== 9;
    const basmalah = opensSurah
      ? (await reference.units(1, 1)).units.filter((id) => id !== m.tokens.wordBar)
      : null;
    return buildExpected(ayahs, m.tokens.wordBar, basmalah);
  }

  function deliver(update: ReturnType<TajweedJudge["update"]>): void {
    if (!emit) return;
    if (update.position) emit(update.position);
    for (const c of update.checker) emit(c);
  }

  function onChunk(chunk: TajweedChunk): void {
    if (!judge) return;
    lastTokens = chunk.decoded.tokens.map((t) => ({ id: t.id, lastMs: t.lastMs }));
    deliver(judge.update(lastTokens, chunk.decoded.settled, chunk.endMs));
  }

  async function stop(): Promise<CheckerEvent[]> {
    const s = session;
    const j = judge;
    const passage = passageOfSession;
    session = null;
    if (!s || !j) return [];
    try {
      const heads = await s.finish().catch(() => null);
      await reading?.catch(() => {});
      const final = heads ? heads.decoded().tokens.map((t) => ({ id: t.id, lastMs: t.lastMs })) : lastTokens;
      deliver(j.finish(final, final.at(-1)?.lastMs ?? 0));
      const mistakes = j.mistakes();
      if (passage) {
        try {
          s.reportRecited(passage.surah, passage.fromAyah, passage.toAyah, {
            outcome: mistakes.length === 0 ? { correct: true } : { correct: false, mistakes: mistakes.length },
          });
        } catch {
          // Counting is Quran Lab's; a refusal changes nothing for the learner.
        }
      }
      return mistakes;
    } finally {
      judge = null;
      emit = null;
      reading = null;
      passageOfSession = null;
      lastTokens = [];
    }
  }

  return {
    async warmupIfCached() {
      // The model lives in Quran Lab's frame; opening it early would start the SDK for every visitor.
    },

    async ensureReady(onProgress, signal) {
      await ready(onProgress, signal);
    },

    async startFree() {
      throw new Error("Tilawah memakai mesin Tilawa.");
    },

    async startMemorization(passage, onEvent) {
      if (session) await stop();
      const m = await ready();
      const expected = await expectedFor(m, passage);
      judge = createTajweedJudge(expected, `tajweedformer-${m.version}`);
      passageOfSession = passage;
      emit = onEvent;
      onEvent({
        type: "capabilities",
        v: 1,
        modelVersion: `tajweedformer-${m.version}`,
        referenceVersion: `tajweedformer-${m.version}`,
        supported: ["wrong_word", "omitted_word"],
        unsupported: ["added_word", "skipped_passage"],
      });
      try {
        session = await m.listen();
      } catch (err) {
        judge = null;
        emit = null;
        passageOfSession = null;
        throw translateError(err);
      }
      const current = session;
      reading = (async () => {
        for await (const chunk of current.chunks) {
          if (session !== current) break;
          onChunk(chunk);
        }
      })().catch(() => {});
    },

    stop,

    dispose() {
      const s = session;
      session = null;
      judge = null;
      emit = null;
      if (s) void s.cancel().catch(() => {});
      const c = client;
      client = null;
      model = null;
      readyPromise = null;
      if (c) void c.close().catch(() => {});
    },
  };
}

/**
 * One controller for the app: Tilawah always uses Tilawa; a declared passage uses TajweedFormer
 * when the learner picked it and it is available here. `stop` ends whichever engine is listening.
 */
export function createEngineSwitch(
  tilawa: TilawaController,
  tajweed: TilawaController | null,
  wantsTajweed: () => boolean,
): TilawaController {
  let active: TilawaController | null = null;
  const forPassage = () => (tajweed && wantsTajweed() ? tajweed : tilawa);
  return {
    warmupIfCached: () => (forPassage() === tilawa ? tilawa.warmupIfCached() : Promise.resolve()),
    ensureReady: (onProgress, signal, memorization) =>
      (memorization ? forPassage() : tilawa).ensureReady(onProgress, signal, memorization),
    async startFree(onEvent) {
      active = tilawa;
      await tilawa.startFree(onEvent);
    },
    async startMemorization(passage, onEvent) {
      const engine = forPassage();
      if (active && active !== engine) await active.stop().catch(() => []);
      active = engine;
      await engine.startMemorization(passage, onEvent);
    },
    stop() {
      const engine = active;
      return engine ? engine.stop() : Promise.resolve([]);
    },
    dispose() {
      active = null;
      tilawa.dispose();
      tajweed?.dispose();
    },
  };
}
