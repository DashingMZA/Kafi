import type {
  CheckerEvent,
  EngineEvent,
  LoadProgress,
  Microphone,
  ReferenceAssetV3,
  Tilawa,
  ModelStorage,
  TilawaSession,
} from "@tilawa/core";
import type { PreparedMicrophone } from "@tilawa/core/web";
import type { PlatformAdapter } from "../platform/types";
import type { RecitationStrictness } from "../data/types";
import { claimMicSession } from "../platform/audio-session";
import type { DeclaredPassage } from "./tasmi-logic";
import { loadGzippedOrtWasm } from "./ort-wasm";

export interface TilawaController {
  /** Silently warms up the WASM engine if the model is already cached (never triggers a download). */
  warmupIfCached(): Promise<void>;
  /**
   * Silently downloads the Tilawa voice model into local cache in the background without booting
   * ORT WASM or loading the 8.5 MB reference, so Tilawah starts without waiting on first use.
   */
  prefetchModel?(): Promise<void>;
  /** `memorization`: get the engine a declared passage will use ready (it can differ from Tilawah's). */
  ensureReady(
    onProgress?: (p: LoadProgress) => void,
    signal?: AbortSignal,
    memorization?: boolean,
  ): Promise<void>;
  startFree(onEvent: (e: EngineEvent) => void): Promise<void>;
  startMemorization(passage: DeclaredPassage, onEvent: (e: EngineEvent) => void): Promise<void>;
  /**
   * Tilawah from a chosen ayah: follow the place onward; `judge` also reads the take once it ends. An
   * engine that can find its place anywhere (Tilawa) leaves this out and Tilawah uses startFree.
   */
  startFollow?(
    passage: DeclaredPassage,
    onEvent: (e: EngineEvent) => void,
    options?: { judge?: boolean },
  ): Promise<void>;
  /** Checks the learner chose beyond the validated ones (TajweedFormer only), such as `qalqalah`. */
  setTajweedChecks?(checks: string[]): void;
  /** Detail level for TajweedFormer feedback ("easy" | "normal" | "strict"). */
  setStrictness?(strictness: RecitationStrictness): void;
  /** Synchronously unlocks AudioContext & requests mic inside a tap gesture (required on iOS Safari / PWA). */
  prepareMic?(memorization?: boolean): void;
  /** Releases an unused prepared microphone if startup was cancelled before listen(). */
  releasePreparedMic?(): void;
  stop(): Promise<CheckerEvent[]>;
  dispose(): void;
}

const WEB_MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: {
    channelCount: 1,
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  },
};

function prepareWebMicrophone(): PreparedMicrophone | null {
  const nav = globalThis.navigator;
  if (!nav?.mediaDevices?.getUserMedia) return null;
  const AudioCtx =
    globalThis.AudioContext ??
    (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  // Lock iOS PWA audio session to play-and-record BEFORE creating AudioContext or requesting mic.
  claimMicSession();
  const context = new AudioCtx();
  // iOS Safari/PWA can leave AudioContext.resume() pending forever after a permission prompt or
  // keyboard blur, which stalls @tilawa/core's `await ctx.resume()`. Bound resume() so listen()
  // never deadlocks.
  const rawResume = context.resume.bind(context);
  context.resume = () =>
    Promise.race([
      rawResume().catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 1200)),
    ]);
  void context.resume();
  const stream = nav.mediaDevices.getUserMedia(WEB_MIC_CONSTRAINTS).then((s) => {
    claimMicSession();
    void context.resume();
    return s;
  });
  stream.catch(() => {});
  let released = false;
  return {
    context,
    stream,
    release() {
      if (released) return;
      released = true;
      void context.close().catch(() => {});
      void stream
        .then((s) => {
          for (const t of s.getTracks()) t.stop();
        })
        .catch(() => {});
    },
  };
}

function translateMicError(err: unknown): Error {
  if (err && typeof err === "object" && "reason" in err) {
    const reason = (err as { reason?: string }).reason;
    if (reason === "denied") {
      return new Error(
        "Izin mikrofon ditolak. Aktifkan akses mikrofon di pengaturan browser lalu coba lagi.",
      );
    }
    if (reason === "unavailable") {
      return new Error("Mikrofon tidak ditemukan di perangkat ini.");
    }
    if (reason === "insecure-context") {
      return new Error("Mikrofon hanya dapat digunakan melalui HTTPS atau localhost.");
    }
  }
  if (err instanceof Error) return err;
  return new Error("Gagal membuka mikrofon.");
}

export const DEFAULT_TILAWA_ASSET_BASE = "https://kafi.zudd.in/tilawa/v2/";

export function resolveTilawaAssetBase(
  override: string = import.meta.env?.VITE_TILAWA_ASSET_BASE ?? "",
): string {
  const trimmed = override.trim();
  const base = trimmed || DEFAULT_TILAWA_ASSET_BASE;
  return base.endsWith("/") ? base : `${base}/`;
}

export function resolveOrtWasmPaths(
  isDesktop: boolean,
  override: string = import.meta.env?.VITE_ORT_WASM_PATH ?? "",
): string | undefined {
  const trimmed = override.trim();
  if (trimmed) return trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
  // Web loads ORT WASM from tilawa.dev CDN to stay under Cloudflare Pages' 25 MiB file limit.
  return isDesktop ? "/ort/" : undefined;
}

/** Cache keys from the Tilawa 1.0 models (`spliced-clean*`), superseded by the v2 models in @tilawa/core 2.x. */
export function isStaleModelKey(key: string): boolean {
  return key.startsWith("spliced-clean");
}

async function purgeStaleModels(storage: ModelStorage): Promise<void> {
  const keys = await storage.keys();
  await Promise.all(keys.filter(isStaleModelKey).map((k) => storage.delete(k)));
}

export function shouldSkipBackgroundPrefetch(): boolean {
  const nav = globalThis.navigator as
    | (Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    | undefined;
  if (!nav) return false;
  if (nav.onLine === false) return true;
  const conn = nav.connection;
  if (conn?.saveData) return true;
  if (conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g") return true;
  return false;
}

export function createTilawaController(platform: PlatformAdapter): TilawaController {
  let tilawa: Tilawa | null = null;
  let initPromise: Promise<Tilawa> | null = null;
  let prefetchPromise: Promise<void> | null = null;
  let lastProgress: LoadProgress | null = null;
  const progressListeners = new Set<(p: LoadProgress) => void>();
  let activeSession: TilawaSession | null = null;
  let activeUnsub: (() => void) | null = null;
  let activeWebMic: Microphone | null = null;
  let activeNativeMicStop: (() => Promise<void>) | null = null;
  let pendingPreparedMic: PreparedMicrophone | null = null;
  let stopPromise: Promise<CheckerEvent[]> | null = null;

  function releasePendingMic(): void {
    const p = pendingPreparedMic;
    pendingPreparedMic = null;
    p?.release();
  }

  function emitProgress(p: LoadProgress): void {
    lastProgress = p;
    for (const fn of progressListeners) fn(p);
  }

  async function ensureTilawa(
    onProgress?: (p: LoadProgress) => void,
    signal?: AbortSignal,
  ): Promise<Tilawa> {
    if (tilawa) return tilawa;
    if (onProgress) {
      progressListeners.add(onProgress);
      if (lastProgress) onProgress(lastProgress);
    }

    const cleanupListener = () => {
      if (onProgress) progressListeners.delete(onProgress);
    };

    if (!initPromise) {
      lastProgress = null;
      initPromise = (async () => {
        // Reuse an in-flight background prefetch so we never download the 23.5 MiB model twice.
        if (prefetchPromise) {
          if (signal) {
            await Promise.race([
              prefetchPromise,
              new Promise<void>((_, reject) => {
                if (signal.aborted) reject(new DOMException("Aborted", "AbortError"));
                else signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
              }),
            ]);
          } else {
            await prefetchPromise;
          }
        }
        const [{ createTilawa }, refMod] = await Promise.all([
          import("@tilawa/core/web"),
          import("@tilawa/core/assets/ref-v3.json"),
        ]);
        const reference = (refMod.default ?? refMod) as unknown as ReferenceAssetV3;
        let wasmPaths = resolveOrtWasmPaths(platform.isDesktop);
        if (!platform.isDesktop && !wasmPaths) {
          // Web: use the gzipped same-origin WASM; falls back to the tilawa.dev CDN if unavailable.
          const wasm = await loadGzippedOrtWasm(undefined, { signal });
          if (wasm) {
            const ort = await import("onnxruntime-web/all");
            ort.env.wasm.wasmBinary = wasm;
            wasmPaths = "/ort/";
          }
        }
        const storage = platform.createTilawaStorage();
        const instance = await createTilawa({
          assetBase: resolveTilawaAssetBase(),
          // Use the 23.5 MiB lite model everywhere so every platform loads from Kafi's Cloudflare Pages host.
          tier: "lite",
          ...(wasmPaths ? { wasmPaths } : {}),
          providers: ["wasm"],
          storage,
          reference,
          onProgress: emitProgress,
          signal,
        });
        tilawa = instance;
        lastProgress = null;
        // Ask the browser not to evict the downloaded model when storage runs low.
        void navigator.storage?.persist?.().catch(() => undefined);
        void purgeStaleModels(storage).catch(() => undefined);
        return instance;
      })().catch((err) => {
        initPromise = null;
        lastProgress = null;
        throw err;
      });
    }

    try {
      return await initPromise;
    } finally {
      cleanupListener();
    }
  }

  async function stopActive(): Promise<CheckerEvent[]> {
    const session = activeSession;
    const unsub = activeUnsub;
    const webMic = activeWebMic;
    const nativeStop = activeNativeMicStop;

    activeSession = null;
    activeUnsub = null;
    activeWebMic = null;
    activeNativeMicStop = null;

    if (!session) return [];

    try {
      if (nativeStop) {
        await nativeStop();
        await session.end();
      } else if (webMic) {
        await webMic.stop();
      } else {
        await session.end();
      }
      return session.mistakes();
    } finally {
      unsub?.();
    }
  }

  function stop(): Promise<CheckerEvent[]> {
    if (stopPromise) return stopPromise;
    const currentStop = stopActive().finally(() => {
      if (stopPromise === currentStop) {
        stopPromise = null;
      }
    });
    stopPromise = currentStop;
    return currentStop;
  }

  async function startSession(
    createSession: (engine: Tilawa) => TilawaSession,
    onEvent: (e: EngineEvent) => void,
  ): Promise<void> {
    if (stopPromise) {
      await stopPromise.catch(() => {});
    }
    const engine = await ensureTilawa();
    if (stopPromise) {
      await stopPromise.catch(() => {});
    }
    if (activeSession) {
      await stop();
    }

    const session = createSession(engine);
    const unsub = session.subscribe(onEvent);

    activeSession = session;
    activeUnsub = unsub;

    try {
      if (platform.startNativeMic) {
        const stopNative = await platform.startNativeMic((pcm, sampleRate) => {
          void session.pushAudio(pcm, sampleRate).catch(() => {});
        });
        // If stopped/disposed while mic was initializing, release immediately
        if (activeSession !== session) {
          await stopNative();
          unsub();
          session.dispose();
          return;
        }
        activeNativeMicStop = stopNative;
      } else {
        const prepared = pendingPreparedMic;
        pendingPreparedMic = null;
        const mic = await engine.listen(session, prepared ? { prepared } : undefined);
        if (activeSession !== session) {
          await mic.stop().catch(() => {});
          unsub();
          return;
        }
        activeWebMic = mic;
      }
    } catch (err) {
      releasePendingMic();
      activeSession = null;
      activeUnsub = null;
      activeWebMic = null;
      activeNativeMicStop = null;
      unsub();
      session.dispose();
      throw translateMicError(err);
    }
  }

  return {
    async warmupIfCached() {
      if (tilawa || initPromise) return;
      try {
        const keys = await platform.createTilawaStorage().keys();
        // Only v2 models count: warming up with just a stale v1 cache would start a silent download.
        if (!keys.some((k) => !isStaleModelKey(k))) return;
        await ensureTilawa();
      } catch {
        // Background warmup is best-effort; errors surface if the user starts Tasmi'.
      }
    },

    async prefetchModel() {
      if (tilawa || initPromise) return;
      if (prefetchPromise) return prefetchPromise;
      if (shouldSkipBackgroundPrefetch()) return;
      const storage = platform.createTilawaStorage();
      try {
        const keys = await storage.keys();
        if (keys.some((k) => !isStaleModelKey(k))) return;
      } catch {
        return;
      }
      prefetchPromise = (async () => {
        try {
          const { fetchModel, MODEL_REGISTRY, withBase } = await import("@tilawa/core");
          await fetchModel({
            registry: withBase(MODEL_REGISTRY, resolveTilawaAssetBase()),
            tier: "lite",
            storage,
            onProgress(loaded, total) {
              emitProgress({
                stage: "model",
                loaded,
                total,
                fraction: total > 0 ? Math.min(1, loaded / total) : 0,
                fromCache: false,
              });
            },
          });
          lastProgress = null;
          void navigator.storage?.persist?.().catch(() => undefined);
          void purgeStaleModels(storage).catch(() => undefined);
        } catch {
          // Best-effort background download; user-initiated Tilawah will retry with visible progress.
          lastProgress = null;
        } finally {
          prefetchPromise = null;
        }
      })();
      return prefetchPromise;
    },

    async ensureReady(onProgress, signal) {
      await ensureTilawa(onProgress, signal);
    },

    async startFree(onEvent) {
      await startSession((engine) => engine.startFreeRecitation(), onEvent);
    },

    async startMemorization(passage, onEvent) {
      await startSession(
        (engine) => engine.startMemorization(passage, { countSelfCorrections: true }),
        onEvent,
      );
    },

    prepareMic() {
      if (platform.startNativeMic) return;
      releasePendingMic();
      try {
        pendingPreparedMic = prepareWebMicrophone();
      } catch {
        pendingPreparedMic = null;
      }
    },

    releasePreparedMic() {
      releasePendingMic();
    },

    stop() {
      releasePendingMic();
      return stop();
    },

    dispose() {
      // Safe for React StrictMode remounts: tears down resources and resets state cleanly
      releasePendingMic();
      const session = activeSession;
      const unsub = activeUnsub;
      const webMic = activeWebMic;
      const nativeStop = activeNativeMicStop;
      const engine = tilawa;

      activeSession = null;
      activeUnsub = null;
      activeWebMic = null;
      activeNativeMicStop = null;
      stopPromise = null;
      tilawa = null;
      initPromise = null;

      unsub?.();
      if (nativeStop) void nativeStop().catch(() => {});
      if (webMic) void webMic.stop().catch(() => {});
      session?.dispose();
      if (engine) void engine.dispose().catch(() => {});
    },
  };
}
