import { describe, expect, it, vi } from "vitest";
import {
  checkForAndroidUpdate,
  checkForAppUpdate,
  detectUpdaterPlatform,
  shouldNotifyUpdate,
} from "../src/services/android-updater";
import {
  patchAndroidManifest,
  patchAppBuildGradle,
  patchMainActivity,
  renderPlaybackService,
  patchProguardRules,
  renderUpdateCheckWorker,
} from "../scripts/patch-android-manifest.mjs";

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

  it("deduplicates update notifications per release updatedAt", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    };
    expect(shouldNotifyUpdate("2026-11-29T04:00:00.000Z", storage)).toBe(true);
    expect(shouldNotifyUpdate("2026-11-29T04:00:00.000Z", storage)).toBe(false);
    expect(shouldNotifyUpdate("2026-11-30T04:00:00.000Z", storage)).toBe(true);
  });

  it("patches Android manifest, build.gradle.kts, MainActivity, and WorkManager worker", () => {
    const xml = patchAndroidManifest("<manifest><application></application></manifest>");
    expect(xml).toContain("android.permission.POST_NOTIFICATIONS");
    expect(xml).toContain("android.permission.REQUEST_INSTALL_PACKAGES");
    expect(xml).toContain("androidx.core.content.FileProvider");

    const gradle = patchAppBuildGradle(
      "android {\n  defaultConfig {\n    minSdk = 24\n  }\n}\ndependencies {\n}\n",
      1700000000000,
    );
    expect(gradle).toContain('implementation("androidx.work:work-runtime:2.10.0")');
    expect(gradle).toContain('buildConfigField("long", "APP_BUILD_TIME_MS", "1700000000000L")');

    const activity = patchMainActivity("package com.zuddin.kafi\nclass MainActivity : TauriActivity() {}");
    expect(activity).toContain("scheduleUpdateWorker");
    expect(activity).toContain("PeriodicWorkRequestBuilder<UpdateCheckWorker>(12, TimeUnit.HOURS)");
    expect(activity).toContain("fun setPlaybackActive(on: Boolean, title: String)");
    expect(activity).toContain("if (playbackActive) webViewRef?.onResume()");
    expect(activity).toContain("fun setSystemBars(color: String, lightBackground: Boolean)");
    expect(activity).toContain("bars.hide(WindowInsetsCompat.Type.systemBars())");
    expect(patchMainActivity(activity)).toBe(activity);
    expect(xml).toContain("android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK");
    expect(xml).toContain('android:foregroundServiceType="mediaPlayback"');
    expect(patchAndroidManifest(xml)).toBe(xml);

    const service = renderPlaybackService("package com.zuddin.kafi");
    expect(service).toContain("class PlaybackService : Service()");
    expect(service).toContain("FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK");
    expect(service).toContain("MediaSession(this, \"KafiMurottal\")");
    expect(service).toContain("Notification.MediaStyle()");
    expect(service).toContain("R.drawable.ic_stat_kafi");
    expect(activity).toContain("fun setPlaybackState(");
    expect(activity).toContain("window.__kafiMediaAction?.('$action')");

    const worker = renderUpdateCheckWorker("package com.zuddin.kafi");
    expect(worker).toContain("class UpdateCheckWorker");
    expect(worker).toContain("last_notified_updated_at");
    expect(worker).toContain("BuildConfig.APP_BUILD_TIME_MS");

    const proguard = patchProguardRules("# base rules\n");
    expect(proguard).toContain("-keep class androidx.work.** { *; }");
    expect(proguard).toContain("-keep class androidx.room.** { *; }");
    expect(proguard).toContain("-keep class com.zuddin.kafi.UpdateCheckWorker { *; }");
    expect(patchProguardRules(proguard)).toBe(proguard);
  });
});

describe("Google sign-in on Android", () => {
  it("adds the kafi://auth link to MainActivity and the browser hand-off to the bridge", () => {
    const xml = patchAndroidManifest(
      '<manifest><application><activity android:name=".MainActivity"><intent-filter></intent-filter></activity></application></manifest>',
    );
    const filter = xml.slice(xml.indexOf('android:name=".MainActivity"'), xml.indexOf("</activity>"));
    expect(filter).toContain('<data android:scheme="kafi" android:host="auth" />');
    expect(filter).toContain("android.intent.category.BROWSABLE");
    expect(patchAndroidManifest(xml)).toBe(xml);

    const activity = patchMainActivity("package com.zuddin.kafi\nclass MainActivity : TauriActivity() {}");
    expect(activity).toContain("fun openExternal(url: String)");
    expect(activity).toContain('if (!url.startsWith("https://accounts.google.com/")) return');
    expect(activity).toContain("fun takeAuthUrl(): String");
    expect(activity).toContain("override fun onNewIntent(intent: Intent)");
    expect(activity).toContain("window.__kafiAuthReturn?.()");
  });
});

describe("tagged builds compare release tags, not upload times", () => {
  const releases = (tag: string, updatedAt: string) =>
    vi.fn(async () => ({
      ok: true,
      json: async () => [
        {
          tag_name: tag,
          name: tag,
          draft: false,
          assets: [
            {
              name: `kafi-${tag}-android-arm64.apk`,
              browser_download_url: "https://example.com/kafi.apk",
              updated_at: updatedAt,
              size: 14_000_000,
            },
          ],
        },
      ],
    })) as unknown as typeof fetch;

  it("stays quiet when its own release's APK was uploaded long after the build", async () => {
    const info = await checkForAndroidUpdate(
      "2026-12-02T05:58:00.000Z",
      releases("v0.1.0-alpha.8", "2026-12-02T06:06:28.000Z"),
      "v0.1.0-alpha.8",
    );
    expect(info).toBeNull();
  });

  it("offers a newer tag even if its APK predates this build", async () => {
    const info = await checkForAndroidUpdate(
      "2026-12-02T08:00:00.000Z",
      releases("v0.1.0-alpha.9", "2026-12-02T07:00:00.000Z"),
      "v0.1.0-alpha.8",
    );
    expect(info?.tag).toBe("v0.1.0-alpha.9");
  });
});
