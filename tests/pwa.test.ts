import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { classifyRequest } from "../src/platform/sw-routing";
import { registerServiceWorker } from "../src/platform/register-sw";
import { detectInstallPlatform, isStandaloneMode } from "../src/state/usePwaInstall";

const ORIGIN = "https://kafi.app";

describe("PWA manifest and SW routing", () => {
  it("routes same-origin mushaf pages, ORT wasm, static assets, and shell paths", () => {
    expect(classifyRequest("https://kafi.app/mushaf/pages/001.gif", ORIGIN)).toBe("cache-first-media");
    expect(classifyRequest("https://kafi.app/fonts/qcf-v1/p120.woff2", ORIGIN)).toBe("cache-first-media");
    expect(classifyRequest("https://kafi.app/ort/ort-wasm-simd-threaded.jsep.wasm", ORIGIN)).toBe("cache-first-static");
    expect(classifyRequest("https://kafi.app/assets/index-abc123.js", ORIGIN)).toBe("cache-first-static");
    expect(classifyRequest("https://kafi.app/icons/icon.svg", ORIGIN)).toBe("cache-first-static");
    expect(classifyRequest("https://kafi.app/manifest.webmanifest", ORIGIN)).toBe("network-first-shell");
    expect(classifyRequest("https://kafi.app/", ORIGIN)).toBe("network-first-shell");
    expect(classifyRequest("https://kafi.app/index.html", ORIGIN)).toBe("network-first-shell");
  });

  it("caches the ORT wasm runtime on tilawa.dev or a custom base, but never model downloads", () => {
    expect(classifyRequest("https://tilawa.dev/v1/runtime/ort/1.30.0/ort-wasm-simd-threaded.jsep.wasm", ORIGIN)).toBe("cache-first-static");
    expect(classifyRequest("https://tilawa.dev/v1/models/x/1/model.onnx", ORIGIN)).toBe("passthrough");
    expect(
      classifyRequest("https://r2.example.com/ort/a.wasm", ORIGIN, undefined, "https://r2.example.com/ort"),
    ).toBe("cache-first-static");
  });

  it("enforces same-origin on pathname rules so third-party origins pass through", () => {
    expect(classifyRequest("https://evil.com/mushaf/pages/001.gif", ORIGIN)).toBe("passthrough");
    expect(classifyRequest("https://evil.com/ort/ort-wasm-simd-threaded.jsep.wasm", ORIGIN)).toBe("passthrough");
    expect(classifyRequest("https://evil.com/assets/index.js", ORIGIN)).toBe("passthrough");
    expect(classifyRequest("https://evil.com/icons/icon.svg", ORIGIN)).toBe("passthrough");
    expect(classifyRequest("https://evil.com/manifest.webmanifest", ORIGIN)).toBe("passthrough");
    expect(classifyRequest("https://evil.com/", ORIGIN)).toBe("passthrough");
    expect(classifyRequest("https://evil.com/index.html", ORIGIN)).toBe("passthrough");
  });

  it("passes through Quran API, audio hosts, tilawa.dev models, and invalid URLs", () => {
    expect(classifyRequest("https://everyayah.com/data/Alafasy_128kbps/001001.mp3", ORIGIN)).toBe("passthrough");
    expect(classifyRequest("https://api.quran.com/api/v4/verses/by_key/1:1?translations=33", ORIGIN)).toBe("passthrough");
    expect(classifyRequest("https://equran.id/api/v2/tafsir/1", ORIGIN)).toBe("passthrough");
    expect(classifyRequest("https://tilawa.dev/v1/models/fastconformer-ar.onnx", ORIGIN)).toBe("passthrough");
    expect(classifyRequest("https://cdn.tilawa.dev/v1/models/vocab.json", ORIGIN)).toBe("passthrough");
    expect(classifyRequest("https://example.com/analytics", ORIGIN)).toBe("passthrough");
    expect(classifyRequest("not-a-valid-url", ORIGIN)).toBe("passthrough");
  });

  it("routes custom VITE_MUSHAF_BASE_URL prefix to cache-first-media while preserving tilawa.dev passthrough", () => {
    const cdnBase = "https://cdn.example.com/mushaf/pages";
    expect(classifyRequest("https://cdn.example.com/mushaf/pages/001.gif", ORIGIN, cdnBase)).toBe(
      "cache-first-media",
    );
    expect(
      classifyRequest("https://cdn.example.com/mushaf/pages/001.gif", ORIGIN, `${cdnBase}/`),
    ).toBe("cache-first-media");
    expect(
      classifyRequest("https://cdn.example.com/mushaf/pages-other/001.gif", ORIGIN, cdnBase),
    ).toBe("passthrough");
    expect(
      classifyRequest("https://tilawa.dev/v1/models/fastconformer-ar.onnx", ORIGIN, "https://tilawa.dev/v1"),
    ).toBe("passthrough");
  });

  it("ships a valid webmanifest with Kafi name, standalone display, and existing icon", () => {
    const manifest = JSON.parse(fs.readFileSync("public/manifest.webmanifest", "utf8"));
    expect(manifest.name).toContain("Kafi");
    expect(manifest.short_name).toBe("Kafi");
    expect(manifest.display).toBe("standalone");
    // Chrome paints an installed app's navigation bar in this colour and cannot change it per theme.
    expect(manifest.theme_color).toBe("#14181b");
    expect(manifest.icons.length).toBeGreaterThan(0);

    for (const icon of manifest.icons) {
      const iconPath = path.join("public", icon.src.replace(/^\//, ""));
      expect(fs.existsSync(iconPath)).toBe(true);
    }
  });

  it("ships public/sw.js aligned with routing rules and never intercepting tilawa.dev or API hosts", () => {
    const swSource = fs.readFileSync("public/sw.js", "utf8");
    expect(swSource).toContain("kafi-shell-v2");
    expect(swSource).toContain("kafi-media-v1");
    expect(swSource).toContain("tilawa.dev");
    expect(swSource).toContain("mushafBase");
    expect(swSource).toContain("parsed.origin !== origin");
    expect(swSource).toContain("/mushaf/");
    expect(swSource).toContain("/ort/");
    expect(swSource).not.toContain("everyayah.com");
    expect(swSource).not.toContain("api.quran.com");
    expect(swSource).not.toContain("equran.id");
    expect(swSource).toContain("navigate");
    expect(swSource).toContain('startsWith("kafi-")');
    expect(swSource).toContain("SHELL_NETWORK_TIMEOUT_MS");
  });
});

describe("registerServiceWorker", () => {
  const originalServiceWorker = navigator.serviceWorker;

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    Object.defineProperty(navigator, "serviceWorker", {
      value: originalServiceWorker,
      configurable: true,
    });
  });

  it("skips registration in non-production builds", async () => {
    const register = vi.fn();
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register },
      configurable: true,
    });

    const result = await registerServiceWorker(false);
    expect(result).toBeNull();
    expect(register).not.toHaveBeenCalled();
  });

  it("skips registration inside Tauri desktop webview", async () => {
    const register = vi.fn();
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register },
      configurable: true,
    });

    const result = await registerServiceWorker(true);
    expect(result).toBeNull();
    expect(register).not.toHaveBeenCalled();
  });

  it("registers /sw.js in web production builds and appends mushafBase when configured", async () => {
    const fakeReg = { scope: "/" } as ServiceWorkerRegistration;
    const register = vi.fn().mockResolvedValue(fakeReg);
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register },
      configurable: true,
    });

    const result = await registerServiceWorker(true, "");
    expect(register).toHaveBeenCalledWith("/sw.js");
    expect(result).toBe(fakeReg);

    await registerServiceWorker(true, "https://cdn.example.com/mushaf/pages/");
    expect(register).toHaveBeenCalledWith(
      "/sw.js?mushafBase=https%3A%2F%2Fcdn.example.com%2Fmushaf%2Fpages",
    );
  });
});

describe("PWA install detection", () => {
  it("detects standalone mode from display-mode media query or iOS navigator.standalone", () => {
    const mediaWindow = {
      matchMedia: (q: string) => ({ matches: q === "(display-mode: standalone)" }),
      navigator: {},
    } as unknown as Window;
    expect(isStandaloneMode(mediaWindow)).toBe(true);

    const iosStandaloneWindow = {
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: true },
    } as unknown as Window;
    expect(isStandaloneMode(iosStandaloneWindow)).toBe(true);

    const browserWindow = {
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: false },
    } as unknown as Window;
    expect(isStandaloneMode(browserWindow)).toBe(false);
  });

  it("detects iOS (including iPadOS desktop UA) vs other platforms", () => {
    expect(detectInstallPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe("ios");
    expect(detectInstallPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe("ios");
    expect(detectInstallPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe("other");
    expect(detectInstallPlatform("Mozilla/5.0 (Linux; Android 15; Pixel 9)")).toBe("other");
  });
});
