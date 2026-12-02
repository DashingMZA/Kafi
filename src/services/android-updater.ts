import { Channel, invoke } from "@tauri-apps/api/core";

export type UpdatePlatform = "android" | "macos" | "windows";

export interface AndroidUpdateInfo {
  tag: string;
  name: string;
  apkUrl: string;
  assetName?: string;
  updatedAt: string;
  sizeBytes: number;
}

export type AndroidUpdateStatus = "installing" | "permission_required" | "error";

interface AndroidUpdaterBridge {
  downloadAndInstallApk?: (url: string) => void;
  installCachedApk?: () => void;
}

type KafiUpdaterWindow = Window & {
  KafiAndroid?: AndroidUpdaterBridge;
  __TAURI_INTERNALS__?: unknown;
  __kafiUpdateProgress?: (percent: number) => void;
  __kafiUpdateStatus?: (status: string) => void;
};

declare const __APP_BUILD_TIME__: string | undefined;
declare const __APP_RELEASE_TAG__: string | undefined;

const RELEASES_API_URL = "https://api.github.com/repos/jafoam/Kafi/releases?per_page=1";
/** Ignore assets uploaded within 5 minutes of this build's own timestamp. */
const BUILD_GRACE_MS = 5 * 60 * 1000;

export function getAppBuildTime(): string {
  return typeof __APP_BUILD_TIME__ === "string" ? __APP_BUILD_TIME__ : new Date().toISOString();
}

/** GitHub release tag this build was made for (KAFI_RELEASE_TAG at build time), or "" for dev/unknown builds. */
export function getAppReleaseTag(): string {
  return typeof __APP_RELEASE_TAG__ === "string" ? __APP_RELEASE_TAG__.trim() : "";
}

export function isAndroidUpdaterAvailable(): boolean {
  if (typeof window === "undefined") return false;
  return typeof (window as KafiUpdaterWindow).KafiAndroid?.downloadAndInstallApk === "function";
}

export function detectUpdaterPlatform(
  win: Pick<KafiUpdaterWindow, "KafiAndroid" | "__TAURI_INTERNALS__"> | undefined =
    typeof window !== "undefined" ? (window as KafiUpdaterWindow) : undefined,
  userAgent: string = typeof navigator !== "undefined" ? navigator.userAgent : "",
): UpdatePlatform | null {
  if (!win) return null;
  if (typeof win.KafiAndroid?.downloadAndInstallApk === "function") return "android";
  if (!win.__TAURI_INTERNALS__) return null;
  if (/Mac/i.test(userAgent) && !/iPhone|iPad|iPod/i.test(userAgent)) return "macos";
  if (/Win/i.test(userAgent)) return "windows";
  return null;
}

export function isAppUpdaterAvailable(): boolean {
  return detectUpdaterPlatform() !== null;
}

interface GithubAsset {
  name?: string;
  browser_download_url?: string;
  updated_at?: string;
  size?: number;
}

interface GithubRelease {
  tag_name?: string;
  name?: string;
  draft?: boolean;
  assets?: GithubAsset[];
}

function pickAssetForPlatform(assets: GithubAsset[] | undefined, platform: UpdatePlatform): GithubAsset | undefined {
  if (!Array.isArray(assets)) return undefined;
  const withUrl = assets.filter(
    (a): a is GithubAsset & { name: string; browser_download_url: string } =>
      typeof a.name === "string" && typeof a.browser_download_url === "string",
  );
  if (platform === "android") {
    return withUrl.find((a) => a.name.toLowerCase().endsWith(".apk"));
  }
  if (platform === "macos") {
    return withUrl.find((a) => a.name.toLowerCase().endsWith(".dmg"));
  }
  return (
    withUrl.find((a) => a.name.toLowerCase().endsWith("-setup.exe")) ??
    withUrl.find((a) => a.name.toLowerCase().endsWith(".exe")) ??
    withUrl.find((a) => a.name.toLowerCase().endsWith(".msi"))
  );
}

export async function checkForAppUpdate(
  buildTimeIso: string = getAppBuildTime(),
  fetchImpl: typeof fetch = fetch,
  platform: UpdatePlatform | null = detectUpdaterPlatform(),
  releaseTag: string = getAppReleaseTag(),
): Promise<AndroidUpdateInfo | null> {
  if (!platform) return null;
  const res = await fetchImpl(RELEASES_API_URL, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!res.ok) return null;
  const list = (await res.json()) as GithubRelease[];
  if (!Array.isArray(list) || list.length === 0) return null;

  const latest = list.find((r) => !r.draft) ?? list[0];
  const asset = pickAssetForPlatform(latest?.assets, platform);
  if (!latest || !asset || !asset.browser_download_url || !asset.updated_at) return null;

  if (releaseTag) {
    // A tagged build is current exactly when the newest release is its own tag; upload times don't matter.
    if ((latest.tag_name ?? "").trim() === releaseTag) return null;
  } else {
    const assetMs = Date.parse(asset.updated_at);
    const buildMs = Date.parse(buildTimeIso);
    if (!Number.isFinite(assetMs) || !Number.isFinite(buildMs)) return null;
    if (assetMs <= buildMs + BUILD_GRACE_MS) return null;
  }

  return {
    tag: latest.tag_name ?? "",
    name: latest.name || latest.tag_name || "Update",
    apkUrl: asset.browser_download_url,
    assetName: asset.name,
    updatedAt: asset.updated_at,
    sizeBytes: asset.size ?? 0,
  };
}

export async function checkForAndroidUpdate(
  buildTimeIso: string = getAppBuildTime(),
  fetchImpl: typeof fetch = fetch,
  releaseTag: string = getAppReleaseTag(),
): Promise<AndroidUpdateInfo | null> {
  return checkForAppUpdate(buildTimeIso, fetchImpl, "android", releaseTag);
}

export function startAndroidUpdate(
  apkUrl: string,
  callbacks: {
    onProgress: (percent: number) => void;
    onStatus: (status: AndroidUpdateStatus) => void;
  },
  useCached = false,
): boolean {
  if (typeof window === "undefined") return false;
  const win = window as KafiUpdaterWindow;
  const bridge = win.KafiAndroid;
  if (!bridge?.downloadAndInstallApk) return false;

  win.__kafiUpdateProgress = (pct) => {
    const safe = Number.isFinite(pct) ? Math.max(0, Math.min(100, Math.round(pct))) : 0;
    callbacks.onProgress(safe);
  };
  win.__kafiUpdateStatus = (raw) => {
    if (raw === "installing" || raw === "permission_required") {
      callbacks.onStatus(raw);
    } else {
      callbacks.onStatus("error");
    }
  };

  if (useCached && bridge.installCachedApk) {
    bridge.installCachedApk();
  } else {
    bridge.downloadAndInstallApk(apkUrl);
  }
  return true;
}

export function startAppUpdate(
  info: AndroidUpdateInfo,
  callbacks: {
    onProgress: (percent: number) => void;
    onStatus: (status: AndroidUpdateStatus) => void;
  },
  useCached = false,
): boolean {
  const platform = detectUpdaterPlatform();
  if (platform === "android") {
    return startAndroidUpdate(info.apkUrl, callbacks, useCached);
  }
  if (platform !== "macos" && platform !== "windows") return false;

  const fallbackName = platform === "macos" ? "kafi-update.dmg" : "kafi-update-setup.exe";
  const filename = info.assetName || info.apkUrl.split("/").pop() || fallbackName;
  const onProgress = new Channel<number>();
  onProgress.onmessage = (pct) => {
    const safe = Number.isFinite(pct) ? Math.max(0, Math.min(100, Math.round(pct))) : 0;
    callbacks.onProgress(safe);
  };

  void invoke("download_and_open_update", {
    url: info.apkUrl,
    filename,
    expectedSize: info.sizeBytes,
    onProgress,
  })
    .then(() => {
      callbacks.onStatus("installing");
    })
    .catch(() => {
      callbacks.onStatus("error");
    });

  return true;
}

const LAST_NOTIFIED_UPDATE_KEY = "kafi:last-notified-update";

export function shouldNotifyUpdate(
  updatedAt: string,
  storage: Pick<Storage, "getItem" | "setItem"> | null =
    typeof window !== "undefined" ? window.localStorage : null,
): boolean {
  if (!updatedAt) return false;
  try {
    if (storage?.getItem(LAST_NOTIFIED_UPDATE_KEY) === updatedAt) return false;
    storage?.setItem(LAST_NOTIFIED_UPDATE_KEY, updatedAt);
    return true;
  } catch {
    return true;
  }
}

export function notifyDesktopUpdate(info: AndroidUpdateInfo, title: string, body: string): void {
  const platform = detectUpdaterPlatform();
  if (platform !== "macos" && platform !== "windows") return;
  if (!shouldNotifyUpdate(info.updatedAt)) return;
  void invoke("notify_update_available", { title, body }).catch(() => {});
}
