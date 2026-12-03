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
import { buildExpected, createTajweedTracker, type AyahUnits, type TajweedTracker } from "./tajweed-tracker";
import { ENGINE_HEADS } from "./quranlab-engine";
import { feedbackForTake } from "./tajweed-feedback";

/**
 * Tasmi' with Quran Lab's TajweedFormer instead of Tilawa: the same calls as the Tilawa controller,
 * for memorization only (Tilawah keeps Tilawa, which can find its place anywhere in the Quran).
 *
 * The SDK runs the model inside Quran Lab's frame on the page: it hears and reports what it heard.
 * While the learner recites, tajweed-tracker.ts follows the place from that (no judgement). Once the
 * take has ended, Quran Lab's documented engine (quranlab-engine.ts, through tajweed-feedback.ts)
 * reads the whole take and marks what was heard differently from the ayah. Web only: a web key works
 * from the https origins it lists, which the Android and desktop apps do not have.
 */

/** The web key from sdk.quranlab.ai (QURANLAB_KEY, as the build variable VITE_QURANLAB_KEY in a
 * git-ignored .env file and the deploy's repository variable); empty means the option is not offered. */
export const QURANLAB_KEY: string = ((import.meta.env?.VITE_QURANLAB_KEY as string | undefined) ?? "").trim();

export function tajweedFormerAvailable(isNativeApp: boolean, key = QURANLAB_KEY): boolean {
  return !isNativeApp && key.startsWith("qlk_");
}

interface Sdk {
  TajweedClient: { create(options: TajweedClientOptions): Promise<TajweedClient> };
}

/**
 * The hosts that serve Quran Lab's API 4 loader (web.quranlab.ai/4/loader.js), in the order the SDK
 * tries them; the README's Content-Security-Policy lists the same. Kafi adds the hosted script to the
 * page at run time, as the README's page setup does, instead of bundling the npm wrapper: the SDK is
 * NPL-1.3, so none of its code becomes part of Kafi's GPL bundle.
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
  // The loader puts the SDK's names on globalThis.QuranLab (QuranLab.TajweedClient.create({ key })).
  const g = globalThis as { QuranLab?: { api?: number } & Partial<Sdk> };
  const ready = () => (g.QuranLab?.api === 4 && g.QuranLab.TajweedClient ? (g.QuranLab as Sdk) : null);
  const now = ready();
  if (now) return Promise.resolve(now);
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
      const sdk = loaded ? ready() : null;
      if (sdk) return sdk;
    }
    throw Object.assign(new Error("loader"), { code: "needs_connection" });
  })().catch((err) => {
    loaderPromise = null;
    throw err;
  });
  return loaderPromise;
}

const ERRORS_ID: Record<string, string> = {
  needs_connection: "TajweedFormer perlu tersambung ke internet. Sambungkan perangkat lalu coba lagi.",
  download_failed: "Unduhan model TajweedFormer gagal. Coba lagi nanti.",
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
  let tracker: TajweedTracker | null = null;
  let takeContext: string | null = null;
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
        if (!opened.reference) throw Object.assign(new Error("reference"), { code: "reference_missing" });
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

  function onChunk(chunk: TajweedChunk): void {
    if (!tracker) return;
    lastTokens = chunk.decoded.tokens.map((t) => ({ id: t.id, lastMs: t.lastMs }));
    const position = tracker.update(lastTokens, chunk.decoded.settled, chunk.endMs);
    if (position) emit?.(position);
  }

  async function stop(): Promise<CheckerEvent[]> {
    const sess = session;
    const t = tracker;
    const passage = passageOfSession;
    const m = model;
    const context = takeContext;
    session = null;
    if (!sess || !t) return [];
    try {
      const heads = await sess.finish().catch(() => null);
      await reading?.catch(() => {});
      const final = heads ? heads.decoded().tokens.map((x) => ({ id: x.id, lastMs: x.lastMs })) : lastTokens;
      const endMs = final.at(-1)?.lastMs ?? 0;
      const position = t.finish(final, endMs);
      if (position) emit?.(position);
      if (!heads || !passage || !m?.reference) return [];
      // The engine reads the whole take now that it has ended. Without a calibration nothing is judged.
      const fb = await feedbackForTake({
        heads,
        calibration: m.calibration ? (m.calibration.json as Record<string, unknown>) : null,
        context: context ?? m.defaultContext,
        reference: m.reference,
        wordBar: m.tokens.wordBar,
        passage,
        reached: t.reached(),
        timeMs: endMs,
      }).catch(() => ({ marks: [] as CheckerEvent[], rules: [] as string[], ayahs: 0 }));
      for (const mark of fb.marks) emit?.(mark);
      try {
        sess.reportRecited(passage.surah, passage.fromAyah, passage.toAyah, {
          outcome:
            fb.marks.length === 0 ? { correct: true } : { correct: false, mistakes: fb.marks.length, rules: fb.rules },
        });
      } catch {
        // Counting is Quran Lab's; a refusal changes nothing for the learner.
      }
      return fb.marks;
    } finally {
      tracker = null;
      emit = null;
      reading = null;
      passageOfSession = null;
      takeContext = null;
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
      tracker = createTajweedTracker(expected, `tajweedformer-${m.version}`);
      // The engine's thresholds are the take's context: read it right before the take, and name it.
      takeContext = (await client?.diagnose().catch(() => null))?.context ?? m.defaultContext;
      passageOfSession = passage;
      emit = onEvent;
      onEvent({
        type: "capabilities",
        v: 1,
        modelVersion: `tajweedformer-${m.version}`,
        referenceVersion: `tajweedformer-${m.version}`,
        supported: [],
        unsupported: ["wrong_word", "omitted_word", "added_word", "skipped_passage"],
      });
      try {
        session = await m.listen({ heads: ENGINE_HEADS, context: takeContext });
      } catch (err) {
        tracker = null;
        takeContext = null;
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
      tracker = null;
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
