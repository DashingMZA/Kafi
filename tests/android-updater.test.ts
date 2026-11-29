import { describe, expect, it, vi } from "vitest";
import {
  checkForAndroidUpdate,
  checkForAppUpdate,
  detectUpdaterPlatform,
} from "../src/services/android-updater";

describe("android-updater", () => {
  it("returns update info when the latest release APK is newer than the build time", async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      json: async () => [
        {
          tag_name: "v0.1.0-alpha.6",
          name: "Kafi 0.1.0 alpha 6",
          draft: false,
          assets: [
            {
              name: "kafi-0.1.0-alpha.6-android-arm64.apk",
              browser_download_url: "https://example.com/kafi.apk",
              updated_at: "2026-11-29T04:00:00.000Z",
              size: 13_000_000,
            },
          ],
        },
      ],
    })) as unknown as typeof fetch;

    const info = await checkForAndroidUpdate("2026-11-29T03:00:00.000Z", mockFetch);
    expect(info).toEqual({
      tag: "v0.1.0-alpha.6",
      name: "Kafi 0.1.0 alpha 6",
      apkUrl: "https://example.com/kafi.apk",
      assetName: "kafi-0.1.0-alpha.6-android-arm64.apk",
      updatedAt: "2026-11-29T04:00:00.000Z",
      sizeBytes: 13_000_000,
    });
  });

  it("returns null when the APK was uploaded within the 5-minute build grace window", async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      json: async () => [
        {
          tag_name: "v0.1.0-alpha.6",
          name: "Kafi 0.1.0 alpha 6",
          draft: false,
          assets: [
            {
              name: "kafi-0.1.0-alpha.6-android-arm64.apk",
              browser_download_url: "https://example.com/kafi.apk",
              updated_at: "2026-11-29T03:02:00.000Z",
              size: 13_000_000,
            },
          ],
        },
      ],
    })) as unknown as typeof fetch;

    const info = await checkForAndroidUpdate("2026-11-29T03:00:00.000Z", mockFetch);
    expect(info).toBeNull();
  });

  it("picks macOS DMG and Windows NSIS setup.exe over MSI for desktop updates", async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      json: async () => [
        {
          tag_name: "v0.1.0-alpha.7",
          name: "Kafi 0.1.0 alpha 7",
          draft: false,
          assets: [
            {
              name: "kafi-0.1.0-alpha.7-macos-arm64.dmg",
              browser_download_url: "https://github.com/jafoam/Kafi/releases/download/v0.1.0-alpha.7/kafi-0.1.0-alpha.7-macos-arm64.dmg",
              updated_at: "2026-11-29T04:00:00.000Z",
              size: 9_100_000,
            },
            {
              name: "kafi-0.1.0-alpha.7-windows-x64.msi",
              browser_download_url: "https://github.com/jafoam/Kafi/releases/download/v0.1.0-alpha.7/kafi-0.1.0-alpha.7-windows-x64.msi",
              updated_at: "2026-11-29T04:00:00.000Z",
              size: 8_900_000,
            },
            {
              name: "kafi-0.1.0-alpha.7-windows-x64-setup.exe",
              browser_download_url: "https://github.com/jafoam/Kafi/releases/download/v0.1.0-alpha.7/kafi-0.1.0-alpha.7-windows-x64-setup.exe",
              updated_at: "2026-11-29T04:00:00.000Z",
              size: 8_500_000,
            },
          ],
        },
      ],
    })) as unknown as typeof fetch;

    const mac = await checkForAppUpdate("2026-11-29T03:00:00.000Z", mockFetch, "macos");
    expect(mac?.assetName).toBe("kafi-0.1.0-alpha.7-macos-arm64.dmg");

    const win = await checkForAppUpdate("2026-11-29T03:00:00.000Z", mockFetch, "windows");
    expect(win?.assetName).toBe("kafi-0.1.0-alpha.7-windows-x64-setup.exe");
  });

  it("detects android, macos, windows, and ignores web/iOS", () => {
    expect(detectUpdaterPlatform({ KafiAndroid: { downloadAndInstallApk: () => {} } }, "Android")).toBe("android");
    expect(detectUpdaterPlatform({ __TAURI_INTERNALS__: {} }, "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("macos");
    expect(detectUpdaterPlatform({ __TAURI_INTERNALS__: {} }, "Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("windows");
    expect(detectUpdaterPlatform({ __TAURI_INTERNALS__: {} }, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBeNull();
    expect(detectUpdaterPlatform({}, "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBeNull();
  });
});
