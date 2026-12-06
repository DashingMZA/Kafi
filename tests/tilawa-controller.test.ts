import { describe, it, expect, vi, beforeEach } from "vitest";
import type { PlatformAdapter } from "../src/platform/types";
import {
  createTilawaController,
  DEFAULT_TILAWA_ASSET_BASE,
  resolveOrtWasmPaths,
  resolveTilawaAssetBase,
} from "../src/services/tilawa-controller";

const mockEvents: string[] = [];
let releaseNativeStop: (() => void) | null = null;
let nativeStopCalls = 0;
let nativeStartCalls = 0;
let sessionCount = 0;

vi.mock("@tilawa/core", () => ({
  MODEL_REGISTRY: { schema: 1, tiers: [] },
  withBase: vi.fn((reg, base) => ({ ...reg, base })),
  fetchModel: vi.fn(async () => ({ tier: { tier: "lite" }, bytes: new Uint8Array(1), fromCache: false })),
}));

vi.mock("@tilawa/core/web", () => ({
  createTilawa: vi.fn(async () => ({
    startFreeRecitation: () => {
      const id = ++sessionCount;
      mockEvents.push(`create-session:${id}`);
      return {
        subscribe: () => () => {},
        pushAudio: async () => [],
        end: async () => [],
        mistakes: () => [],
        dispose: () => {},
      };
    },
    startMemorization: () => {
      const id = ++sessionCount;
      mockEvents.push(`create-session:${id}`);
      return {
        subscribe: () => () => {},
        pushAudio: async () => [],
        end: async () => [],
        mistakes: () => [],
        dispose: () => {},
      };
    },
    listen: vi.fn(),
    dispose: vi.fn(async () => {}),
  })),
}));

vi.mock("@tilawa/core/assets/ref-v3.json", () => ({
  default: { ayahs: [] },
}));

function createDesktopMockPlatform(): PlatformAdapter {
  return {
    isDesktop: true,
    getPageImageUrl: async () => "",
    cacheGet: async () => null,
    cachePut: async () => {},
    cacheHas: async () => false,
    cacheDelete: async () => {},
    kvGet: async () => null,
    kvSet: async () => {},
    createTilawaStorage: () => ({
      get: async () => null,
      put: async () => {},
      delete: async () => {},
      keys: async () => [],
    }),
    startNativeMic: async () => {
      nativeStartCalls += 1;
      mockEvents.push(`native-start:${nativeStartCalls}`);
      return async () => {
        nativeStopCalls += 1;
        mockEvents.push(`native-stop-begin:${nativeStopCalls}`);
        await new Promise<void>((resolve) => {
          releaseNativeStop = resolve;
        });
        mockEvents.push(`native-stop-end:${nativeStopCalls}`);
      };
    },
  };
}

describe("tilawa-controller concurrency", () => {
  beforeEach(() => {
    mockEvents.length = 0;
    releaseNativeStop = null;
    nativeStopCalls = 0;
    nativeStartCalls = 0;
    sessionCount = 0;
  });

  it("deduplicates concurrent stop() calls and serializes startSession() behind in-flight stop()", async () => {
    const controller = createTilawaController(createDesktopMockPlatform());
    await controller.startFree(() => {});

    const stop1 = controller.stop();
    const stop2 = controller.stop();
    expect(stop1).toBe(stop2);

    const restartPromise = controller.startFree(() => {});

    // Wait a microtask tick to verify restart has NOT started mic while stop is pending
    await Promise.resolve();
    await Promise.resolve();
    expect(nativeStartCalls).toBe(1);
    expect(nativeStopCalls).toBe(1);

    releaseNativeStop!();
    await Promise.all([stop1, stop2, restartPromise]);

    expect(nativeStartCalls).toBe(2);
    expect(mockEvents).toEqual([
      "create-session:1",
      "native-start:1",
      "native-stop-begin:1",
      "native-stop-end:1",
      "create-session:2",
      "native-start:2",
    ]);

    controller.dispose();
  });

  it("uses tilawa.dev CDN on web by default, /ort/ on desktop, and honors VITE_ORT_WASM_PATH override", () => {
    expect(resolveOrtWasmPaths(false, "")).toBeUndefined();
    expect(resolveOrtWasmPaths(true, "")).toBe("/ort/");
    expect(resolveOrtWasmPaths(false, "https://cdn.example.com/ort")).toBe(
      "https://cdn.example.com/ort/",
    );
  });

  it("defaults Tilawa assetBase to Kafi Cloudflare Pages and honors VITE_TILAWA_ASSET_BASE override", () => {
    expect(resolveTilawaAssetBase("")).toBe(DEFAULT_TILAWA_ASSET_BASE);
    expect(resolveTilawaAssetBase("https://cdn.example.com/tilawa/v2")).toBe(
      "https://cdn.example.com/tilawa/v2/",
    );
  });

  it("forces wasm execution provider, lite tier, and Cloudflare Pages assetBase", async () => {
    const { createTilawa } = await import("@tilawa/core/web");
    const mockCreate = vi.mocked(createTilawa);
    mockCreate.mockClear();

    const controller = createTilawaController(createDesktopMockPlatform());
    await controller.ensureReady();
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        assetBase: DEFAULT_TILAWA_ASSET_BASE,
        tier: "lite",
        providers: ["wasm"],
      }),
    );
    controller.dispose();
  });

  it("warmupIfCached skips when storage is empty and warms up when model is cached", async () => {
    const { createTilawa } = await import("@tilawa/core/web");
    const mockCreate = vi.mocked(createTilawa);
    mockCreate.mockClear();

    const emptyController = createTilawaController(createDesktopMockPlatform());
    await emptyController.warmupIfCached();
    expect(mockCreate).not.toHaveBeenCalled();
    emptyController.dispose();

    const staleOnly = createDesktopMockPlatform();
    staleOnly.createTilawaStorage = () => ({
      get: async () => null,
      put: async () => {},
      delete: async () => {},
      keys: async () => ["spliced-clean@1-int8/model.onnx"],
    });
    const staleController = createTilawaController(staleOnly);
    await staleController.warmupIfCached();
    expect(mockCreate).not.toHaveBeenCalled();
    staleController.dispose();

    const cachedPlatform = createDesktopMockPlatform();
    cachedPlatform.createTilawaStorage = () => ({
      get: async () => null,
      put: async () => {},
      delete: async () => {},
      keys: async () => ["tilawa-v2-lite-c16-l128-int8@1/model.onnx"],
    });
    const cachedController = createTilawaController(cachedPlatform);
    await cachedController.warmupIfCached();
    expect(mockCreate).toHaveBeenCalledTimes(1);
    cachedController.dispose();
  });

  it("prefetchModel downloads lite model without booting WASM and skips when already cached", async () => {
    const { fetchModel } = await import("@tilawa/core");
    const { createTilawa } = await import("@tilawa/core/web");
    const mockFetch = vi.mocked(fetchModel);
    const mockCreate = vi.mocked(createTilawa);
    mockFetch.mockClear();
    mockCreate.mockClear();

    const emptyController = createTilawaController(createDesktopMockPlatform());
    await emptyController.prefetchModel?.();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(expect.objectContaining({ tier: "lite" }));
    expect(mockCreate).not.toHaveBeenCalled();
    emptyController.dispose();

    mockFetch.mockClear();
    const cachedPlatform = createDesktopMockPlatform();
    cachedPlatform.createTilawaStorage = () => ({
      get: async () => null,
      put: async () => {},
      delete: async () => {},
      keys: async () => ["tilawa-v2-lite-c16-l128-int8@1/model.onnx"],
    });
    const cachedController = createTilawaController(cachedPlatform);
    await cachedController.prefetchModel?.();
    expect(mockFetch).not.toHaveBeenCalled();
    cachedController.dispose();
  });
});
