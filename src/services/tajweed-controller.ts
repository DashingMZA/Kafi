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
import type { RecitationStrictness } from "../data/types";
import { claimMicSession } from "../platform/audio-session";
import { shouldSkipBackgroundPrefetch, type TilawaController } from "./tilawa-controller";
import { buildExpected, createTajweedTracker, type AyahUnits, type TajweedTracker } from "./tajweed-tracker";
import { ENGINE_HEADS, type EngineHead, type EngineHeads } from "./quranlab-engine";
import { feedbackForTake } from "./tajweed-feedback";
import { ayahTajweed } from "./quranlab-tajweed-table";

/**
 * Accumulates per-chunk head tensors while a TajweedSession is live so completed ayahs can be
 * evaluated immediately with the calibrated Quran Lab engine (`feedbackForTake`) without waiting
 * for the learner to stop the entire Tilawah / Tasmi' session.
 */
class ChunkHeadAccumulator {
  private readonly chunks = new Map<string, Array<{ frames: number; classes: number; values: Float32Array }>>();

  append(heads: EngineHeads | null | undefined): void {
    if (!heads) return;
    for (const name of ENGINE_HEADS) {
      const h = heads.get(name);
      if (!h || h.frames <= 0 || h.classes <= 0) continue;
      let list = this.chunks.get(name);
      if (!list) {
        list = [];
        this.chunks.set(name, list);
      }
      list.push({
        frames: h.frames,
        classes: h.classes,
        values: Float32Array.from(h.values),
      });
    }
  }

  hasFrames(): boolean {
    const lp = this.chunks.get("log_probs");
    return Boolean(lp && lp.length > 0);
  }

  snapshot(): EngineHeads {
    const merged = new Map<string, EngineHead>();
    for (const [name, list] of this.chunks) {
      if (list.length === 0) continue;
      const classes = list[0].classes;
      let totalFrames = 0;
      for (const item of list) totalFrames += item.frames;
      const values = new Float32Array(totalFrames * classes);
      let offset = 0;
      for (const item of list) {
        values.set(item.values, offset);
        offset += item.values.length;
      }
      merged.set(name, { frames: totalFrames, classes, values });
    }
    return {
      get: (name: string) => merged.get(name) ?? null,
    };
  }

  clear(): void {
    this.chunks.clear();
  }
}

/**
 * Tasmi' and Tilawah with Quran Lab's TajweedFormer instead of Tilawa: the same calls as the Tilawa
 * controller. TajweedFormer cannot find its place anywhere in the Quran, so its Tilawah starts from an
 * ayah the learner picks (startFollow). It only follows the place unless the learner asked for the
 * tajweed check; then the take is read like a Tasmi' take once it ends.
 *
 * The SDK runs the model inside Quran Lab's frame on the page: it hears and reports what it heard.
 * While the learner recites, tajweed-tracker.ts follows the place from that (no judgement). Once the
 * take has ended, Quran Lab's documented engine (quranlab-engine.ts, through tajweed-feedback.ts)
 * reads the whole take and marks what was heard differently from the ayah. A web key works only from
 * the https origins it lists: the site, and https://tauri.localhost, where the Android and Windows apps
 * run their page (useHttpsScheme in tauri.conf.json). macOS and Linux run it at tauri://localhost, which
 * a web key cannot list, so those apps keep Tilawa.
 */

/** The web key from sdk.quranlab.ai (QURANLAB_KEY, as the build variable VITE_QURANLAB_KEY in a
 * git-ignored .env file and the deploy's repository variable); empty means the option is not offered. */
export const QURANLAB_KEY: string = ((import.meta.env?.VITE_QURANLAB_KEY as string | undefined) ?? "").trim();

/** The app's own page origins that Kafi's web key lists (Android and Windows, with useHttpsScheme). */
export const NATIVE_APP_ORIGINS: readonly string[] = ["https://tauri.localhost"];

function pageOrigin(): string {
  return typeof location === "undefined" ? "" : location.origin;
}

export function tajweedFormerAvailable(
  isNativeApp: boolean,
  key = QURANLAB_KEY,
  origin = pageOrigin(),
): boolean {
  if (!key.startsWith("qlk_")) return false;
  return !isNativeApp || NATIVE_APP_ORIGINS.includes(origin);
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
  /** Where the "model saved" mark is kept, so the downloads list can show it without starting the SDK. */
  savedMark?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
}

/** The TajweedFormer model as the offline downloads list sees it. */
export interface TajweedModelStore {
  /** Whether this device finished downloading the model (a mark Kafi keeps; the SDK is not started). */
  isSaved(): boolean;
  download(onProgress: (p: LoadProgress) => void, signal: AbortSignal): Promise<void>;
  remove(): Promise<void>;
}

export type TajweedController = TilawaController & { model: TajweedModelStore };

const SAVED_MARK_KEY = "kafi:tajweedformer:model-saved";

function defaultSavedMark(): TajweedControllerOptions["savedMark"] {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function createTajweedController(options: TajweedControllerOptions = {}): TajweedController {
  const key = options.key ?? QURANLAB_KEY;
  const loadSdk = options.loadSdk ?? loadHostedSdk;
  const savedMark = options.savedMark === undefined ? defaultSavedMark() : options.savedMark;
  const markSaved = (saved: boolean) => {
    try {
      if (saved) savedMark?.setItem(SAVED_MARK_KEY, "1");
      else savedMark?.removeItem(SAVED_MARK_KEY);
    } catch {
      // A blocked storage only hides the "saved" badge.
    }
  };

  let client: TajweedClient | null = null;
  let model: TajweedModel | null = null;
  let readyPromise: Promise<TajweedModel> | null = null;
  let prefetchPromise: Promise<void> | null = null;
  let session: TajweedSession | null = null;
  let tracker: TajweedTracker | null = null;
  let takeContext: string | null = null;
  let passageOfSession: DeclaredPassage | null = null;
  let lastTokens: Array<{ id: number; lastMs: number }> = [];
  let reading: Promise<void> | null = null;
  let emit: ((e: EngineEvent) => void) | null = null;
  /** False for Tilawah without the tajweed check: the place is followed and nothing is judged or reported. */
  let judging = true;
  /** Checks the learner chose beyond `validated`. */
  let chosenChecks: string[] = [];
  /** Detail level for TajweedFormer feedback ("easy" | "normal" | "strict"). */
  let strictness: RecitationStrictness = "strict";
  /** Rolling per-chunk head tensors for automatic per-ayah evaluation during live recitation. */
  const headBuffer = new ChunkHeadAccumulator();
  let lastSeenAyah: number | null = null;
  let lastEvaluatedAyah: number | null = null;
  const emittedMarkIds = new Set<string>();
  let liveEvalRunning = false;
  let pendingLiveEval: { activeSession: TajweedSession; completedAyah: number; timeMs: number } | null = null;
  let liveEvalTimer: ReturnType<typeof setTimeout> | null = null;
  let pauseEvalTimer: ReturnType<typeof setTimeout> | null = null;
  let lastLiveEvalAt = 0;
  let lastLiveEvalDurationMs = 0;
  let lastLiveWordSig = "";

  function clearLiveEvalTimers(): void {
    if (liveEvalTimer !== null) {
      clearTimeout(liveEvalTimer);
      liveEvalTimer = null;
    }
    if (pauseEvalTimer !== null) {
      clearTimeout(pauseEvalTimer);
      pauseEvalTimer = null;
    }
  }

  async function ready(onProgress?: (p: LoadProgress) => void, signal?: AbortSignal): Promise<TajweedModel> {
    if (model) return model;
    if (!readyPromise) {
      readyPromise = (async () => {
        if (prefetchPromise) await prefetchPromise.catch(() => {});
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
        markSaved(true);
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

  function flushLiveEvaluation(): void {
    if (liveEvalRunning) return;
    const job = pendingLiveEval;
    if (!job || !judging || !headBuffer.hasFrames() || session !== job.activeSession) {
      pendingLiveEval = null;
      return;
    }
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    // Adaptive gap: fast (~400ms) on short takes, capped at 2s on long surahs so no ayah is ever dropped.
    const minGapMs = Math.min(2000, Math.max(400, lastLiveEvalDurationMs * 2));
    const waitMs = lastLiveEvalAt > 0 ? Math.max(0, minGapMs - (now - lastLiveEvalAt)) : 16;
    if (waitMs > 16) {
      if (liveEvalTimer !== null) clearTimeout(liveEvalTimer);
      liveEvalTimer = setTimeout(() => {
        liveEvalTimer = null;
        flushLiveEvaluation();
      }, waitMs);
      return;
    }

    pendingLiveEval = null;
    const { activeSession, completedAyah, timeMs } = job;
    lastEvaluatedAyah = Math.max(lastEvaluatedAyah ?? 0, completedAyah);
    lastLiveEvalAt = now;
    liveEvalRunning = true;

    const snapshot = headBuffer.snapshot();
    const passage = passageOfSession;
    const m = model;
    const t = tracker;
    const context = takeContext;
    if (!passage || !m?.reference || !t) {
      liveEvalRunning = false;
      return;
    }
    const reachedSnapshot = t.reached();
    const currentStrictness = strictness;
    const currentOptIn = [...chosenChecks];

    const startedAt = now;
    void feedbackForTake({
      heads: snapshot,
      calibration: m.calibration ? (m.calibration.json as Record<string, unknown>) : null,
      context: context ?? m.defaultContext,
      reference: m.reference,
      wordBar: m.tokens.wordBar,
      passage,
      reached: reachedSnapshot,
      timeMs,
      table: ayahTajweed,
      optIn: currentOptIn,
      strictness: currentStrictness,
    })
      .catch(() => ({ marks: [] as CheckerEvent[], rules: [] as string[], ayahs: 0 }))
      .then((fb) => {
        const endedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
        lastLiveEvalDurationMs = Math.max(0, endedAt - startedAt);
        if (session !== activeSession) return;
        for (const mark of fb.marks) {
          if (mark.location && mark.location.ayah > completedAyah) continue;
          if (emittedMarkIds.has(mark.id)) continue;
          emittedMarkIds.add(mark.id);
          emit?.(mark);
        }
      })
      .finally(() => {
        liveEvalRunning = false;
        if (pendingLiveEval && session === pendingLiveEval.activeSession) {
          flushLiveEvaluation();
        }
      });
  }

  function queuePerAyahEvaluation(activeSession: TajweedSession, completedAyah: number, timeMs: number): void {
    if (!judging || !headBuffer.hasFrames()) return;
    pendingLiveEval = { activeSession, completedAyah, timeMs };
    if (liveEvalRunning) return;
    // Yield 16ms so onChunk/UI paint completes before running forced alignment.
    if (liveEvalTimer === null) {
      liveEvalTimer = setTimeout(() => {
        liveEvalTimer = null;
        flushLiveEvaluation();
      }, 16);
    }
  }

  function onChunk(activeSession: TajweedSession, chunk: TajweedChunk): void {
    if (!tracker) return;
    if (judging && chunk.heads) {
      headBuffer.append(chunk.heads);
    }
    lastTokens = chunk.decoded.tokens.map((t) => ({ id: t.id, lastMs: t.lastMs }));
    const position = tracker.update(lastTokens, chunk.decoded.settled, chunk.endMs);
    if (position) emit?.(position);

    const frontier = tracker.reached().frontier;
    const curAyah = frontier?.ayah ?? null;
    if (judging && curAyah !== null && lastSeenAyah !== null && curAyah > lastSeenAyah) {
      queuePerAyahEvaluation(activeSession, curAyah - 1, chunk.endMs);
    }
    if (judging && frontier) {
      const sig = `${frontier.ayah}:${frontier.word}`;
      if (sig !== lastLiveWordSig) {
        lastLiveWordSig = sig;
        // Also evaluate the current ayah shortly after a pause (~1s) so mistakes on long ayahs or
        // the final ayah appear live without waiting for `Selesai`.
        if (pauseEvalTimer !== null) clearTimeout(pauseEvalTimer);
        pauseEvalTimer = setTimeout(() => {
          pauseEvalTimer = null;
          if (session === activeSession && judging) {
            queuePerAyahEvaluation(activeSession, frontier.ayah, chunk.endMs);
          }
        }, 1050);
      }
    }
    if (curAyah !== null) lastSeenAyah = curAyah;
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
      if (!judging || !heads || !passage || !m?.reference) return [];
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
        table: ayahTajweed,
        optIn: chosenChecks,
        strictness,
      }).catch(() => ({ marks: [] as CheckerEvent[], rules: [] as string[], ayahs: 0 }));
      for (const mark of fb.marks) {
        if (emittedMarkIds.has(mark.id)) continue;
        emittedMarkIds.add(mark.id);
        emit?.(mark);
      }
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
      headBuffer.clear();
      lastSeenAyah = null;
      lastEvaluatedAyah = null;
      emittedMarkIds.clear();
      clearLiveEvalTimers();
      liveEvalRunning = false;
      pendingLiveEval = null;
      lastLiveEvalAt = 0;
      lastLiveEvalDurationMs = 0;
      lastLiveWordSig = "";
    }
  }

  return {
    async warmupIfCached() {
      // Only warm up if this device already downloaded the model earlier, so 1-tap Tilawah starts instantly.
      if (!savedMark) return;
      try {
        if (savedMark.getItem(SAVED_MARK_KEY) !== "1") return;
      } catch {
        return;
      }
      await ready().catch(() => {});
    },

    async prefetchModel() {
      if (model || readyPromise) return;
      if (prefetchPromise) return prefetchPromise;
      if (shouldSkipBackgroundPrefetch()) return;
      try {
        if (savedMark?.getItem(SAVED_MARK_KEY) === "1") return;
      } catch {
        // Proceed if storage read fails.
      }
      prefetchPromise = (async () => {
        try {
          const sdk = await loadSdk();
          client = client ?? (await sdk.TajweedClient.create({ key, appVersion: "0.1.0" }));
          await client.prefetch();
          markSaved(true);
        } catch {
          // Best-effort background download; user-initiated Tilawah will retry with visible progress.
        } finally {
          prefetchPromise = null;
        }
      })();
      return prefetchPromise;
    },

    async ensureReady(onProgress, signal) {
      await ready(onProgress, signal);
    },

    async startFree() {
      throw new Error("TajweedFormer perlu ayat awal. Pilih ayat lalu mulai Tilawah lagi.");
    },

    startMemorization: (passage, onEvent) => start(passage, onEvent, true),

    startFollow: (passage, onEvent, options) => start(passage, onEvent, options?.judge === true),

    stop,

    setTajweedChecks(checks) {
      chosenChecks = [...checks];
    },

    setStrictness(level) {
      strictness = level;
    },

    model: {
      isSaved() {
        try {
          return savedMark?.getItem(SAVED_MARK_KEY) === "1";
        } catch {
          return false;
        }
      },
      async download(onProgress, signal) {
        await ready(onProgress, signal);
      },
      async remove() {
        const s = session;
        session = null;
        if (s) await s.cancel().catch(() => {});
        model = null;
        readyPromise = null;
        const sdk = await loadSdk().catch((err) => {
          throw translateError(err);
        });
        client = client ?? (await sdk.TajweedClient.create({ key, appVersion: "0.1.0" }));
        await client.removeModels();
        markSaved(false);
      },
    },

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

  async function start(passage: DeclaredPassage, onEvent: (e: EngineEvent) => void, judge: boolean) {
    if (session) await stop();
    const m = await ready();
    // Run expected-unit prep and context diagnosis in parallel for faster mic startup.
    const [expected, diagnosed] = await Promise.all([
      expectedFor(m, passage),
      client?.diagnose().catch(() => null) ?? Promise.resolve(null),
    ]);
    tracker = createTajweedTracker(expected, `tajweedformer-${m.version}`);
    takeContext = diagnosed?.context ?? m.defaultContext;
    passageOfSession = passage;
    judging = judge;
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
      claimMicSession();
      session = await m.listen({ heads: ENGINE_HEADS, context: takeContext });
      claimMicSession();
    } catch (err) {
      tracker = null;
      takeContext = null;
      emit = null;
      passageOfSession = null;
      throw translateError(err);
    }
    headBuffer.clear();
    lastSeenAyah = null;
    lastEvaluatedAyah = null;
    emittedMarkIds.clear();
    clearLiveEvalTimers();
    liveEvalRunning = false;
    pendingLiveEval = null;
    lastLiveEvalAt = 0;
    lastLiveEvalDurationMs = 0;
    lastLiveWordSig = "";
    const current = session;
    reading = (async () => {
      for await (const chunk of current.chunks) {
        if (session !== current) break;
        onChunk(current, chunk);
      }
    })().catch(() => {});
  }
}

/** Which flow is asking for an engine: Tasmi' of a declared passage, or Tilawah. */
export type EngineUse = "tasmi" | "tilawah";

/**
 * One controller for the app. Each flow (Tasmi', Tilawah) uses TajweedFormer when the learner picked it
 * for that flow and it is available here, else Tilawa. `stop` ends whichever engine is listening.
 */
export function createEngineSwitch(
  tilawa: TilawaController,
  tajweed: TilawaController | null,
  wantsTajweed: (use: EngineUse) => boolean,
): TilawaController {
  let active: TilawaController | null = null;
  const pick = (use: EngineUse) => (tajweed && wantsTajweed(use) ? tajweed : tilawa);
  const switchTo = async (engine: TilawaController) => {
    if (active && active !== engine) await active.stop().catch(() => []);
    active = engine;
  };
  return {
    warmupIfCached: () => pick("tilawah").warmupIfCached(),
    prefetchModel: () => pick("tilawah").prefetchModel?.() ?? Promise.resolve(),
    ensureReady: (onProgress, signal, memorization) =>
      memorization === undefined
        ? tilawa.ensureReady(onProgress, signal)
        : pick(memorization ? "tasmi" : "tilawah").ensureReady(onProgress, signal, memorization),
    async startFree(onEvent) {
      await switchTo(tilawa);
      await tilawa.startFree(onEvent);
    },
    async startMemorization(passage, onEvent) {
      const engine = pick("tasmi");
      await switchTo(engine);
      await engine.startMemorization(passage, onEvent);
    },
    async startFollow(passage, onEvent, options) {
      const engine = pick("tilawah");
      await switchTo(engine);
      // Tilawa finds its own place, so the chosen ayah only decides where the page opens.
      if (engine.startFollow) await engine.startFollow(passage, onEvent, options);
      else await engine.startFree(onEvent);
    },
    setTajweedChecks(checks) {
      tajweed?.setTajweedChecks?.(checks);
    },
    setStrictness(level) {
      tajweed?.setStrictness?.(level);
    },
    prepareMic(memorization) {
      if (memorization === undefined) {
        tilawa.prepareMic?.();
      } else {
        pick(memorization ? "tasmi" : "tilawah").prepareMic?.(memorization);
      }
    },
    releasePreparedMic() {
      tilawa.releasePreparedMic?.();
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
