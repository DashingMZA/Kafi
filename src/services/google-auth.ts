/**
 * "Sign in with Google" for sync. The app sends the browser to Google with a PKCE challenge; Google
 * sends it back to /auth/callback with a code, which the sync worker exchanges (it holds the client
 * secret) for the sync code tied to that Google account. Sync itself then runs as with a typed code.
 */

export const GOOGLE_CLIENT_ID: string =
  (import.meta.env?.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ||
  "653828749438-c3d6ljuntkkmd06bhaadpt8tuso6dua0.apps.googleusercontent.com";

export const GOOGLE_CALLBACK_PATH = "/auth/callback";
const PENDING_KEY = "kafi:google-auth:pending";
/** Origins registered as redirect URIs on the OAuth client. */
const REGISTERED_ORIGINS = new Set([
  "https://kafi.zudd.in",
  "https://kafi-1ia.pages.dev",
  "http://localhost:5173",
]);

/**
 * The Android app cannot be a redirect URI (Google refuses sign-in inside a WebView), so it opens
 * Google in the phone's browser with Kafi's own callback page. A state starting with this prefix
 * tells that page the sign-in belongs to the app, which it hands back through `kafi://auth/...`;
 * the code verifier never leaves the app, so the page cannot finish the sign-in by itself.
 */
export const APP_REDIRECT_URI = "https://kafi.zudd.in/auth/callback";
const APP_STATE_PREFIX = "app.";
export const APP_RETURN_URL = "kafi://auth/callback";

interface AndroidAuthBridge {
  openExternal?: (url: string) => void;
  takeAuthUrl?: () => string;
}

function androidAuthBridge(): AndroidAuthBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as unknown as { KafiAndroid?: AndroidAuthBridge }).KafiAndroid;
  return bridge && typeof bridge.openExternal === "function" ? bridge : null;
}

interface PendingSignIn {
  state: string;
  verifier: string;
  redirectUri: string;
  startedAt: number;
}

export interface GoogleSignInResult {
  syncCode: string;
  email: string;
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomToken(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return base64Url(buf);
}

/** Google sign-in works only where Google can send the browser back: Kafi's own web origins. */
export function canSignInWithGoogle(origin = typeof location !== "undefined" ? location.origin : ""): boolean {
  return REGISTERED_ORIGINS.has(origin) || androidAuthBridge() !== null;
}

/**
 * A Google return that the Android app started, landing on the web callback page in the phone's
 * browser. Inside the app itself it is not a hand-off.
 */
export function isAppHandoff(url: URL): boolean {
  return (
    isGoogleCallback(url) &&
    (url.searchParams.get("state") ?? "").startsWith(APP_STATE_PREFIX) &&
    androidAuthBridge() === null
  );
}

/** The `kafi://` link that carries Google's answer from the browser back into the Android app. */
export function appReturnUrl(url: URL): string {
  return `${APP_RETURN_URL}${url.search}`;
}

/** The Google answer the Android app was opened with, once; null when there is none. */
export function takeAppAuthReturn(): URL | null {
  const raw = androidAuthBridge()?.takeAuthUrl?.() ?? "";
  if (!raw) return null;
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

export function isGoogleCallback(url: URL): boolean {
  // `kafi://auth/callback` parses with host "auth" and path "/callback".
  if (url.protocol === "kafi:") return url.host === "auth" && url.pathname === "/callback";
  return url.pathname === GOOGLE_CALLBACK_PATH;
}

/** Leaves the page for Google's sign-in screen. */
export async function startGoogleSignIn(): Promise<void> {
  const android = REGISTERED_ORIGINS.has(location.origin) ? null : androidAuthBridge();
  const redirectUri = android ? APP_REDIRECT_URI : `${location.origin}${GOOGLE_CALLBACK_PATH}`;
  const verifier = randomToken(48);
  const state = (android ? APP_STATE_PREFIX : "") + randomToken(16);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const pending: PendingSignIn = { state, verifier, redirectUri, startedAt: Date.now() };
  // localStorage, not sessionStorage: an installed iPhone app can come back from Google in a new
  // page session.
  localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email",
    code_challenge: base64Url(digest),
    code_challenge_method: "S256",
    state,
    prompt: "select_account",
  });
  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
  if (android?.openExternal) android.openExternal(authUrl);
  else location.assign(authUrl);
}

/**
 * Finishes a sign-in Google sent back to `url`. Throws with a readable message when the user
 * cancelled, the request did not start on this device, or the worker refused it.
 */
export async function completeGoogleSignIn(
  url: URL,
  workerUrl: string,
  currentCode: string | null,
  fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<GoogleSignInResult> {
  const raw = localStorage.getItem(PENDING_KEY);
  localStorage.removeItem(PENDING_KEY);
  const error = url.searchParams.get("error");
  if (error) {
    throw new Error(error === "access_denied" ? "Masuk dengan Google dibatalkan." : `Google: ${error}`);
  }
  let pending: PendingSignIn | null = null;
  try {
    pending = raw ? (JSON.parse(raw) as PendingSignIn) : null;
  } catch {
    pending = null;
  }
  const code = url.searchParams.get("code");
  if (!pending || !code || url.searchParams.get("state") !== pending.state) {
    throw new Error("Proses masuk tidak cocok dengan perangkat ini. Coba masuk lagi.");
  }
  const res = await fetcher(`${workerUrl.replace(/\/+$/, "")}/v1/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code,
      codeVerifier: pending.verifier,
      redirectUri: pending.redirectUri,
      currentCode,
    }),
  });
  if (!res.ok) {
    throw new Error(
      res.status === 503
        ? "Masuk dengan Google belum aktif di server sync."
        : `Gagal masuk dengan Google (HTTP ${res.status}).`,
    );
  }
  const body = (await res.json()) as Partial<GoogleSignInResult>;
  if (typeof body.syncCode !== "string") throw new Error("Jawaban server sync tidak lengkap.");
  return { syncCode: body.syncCode, email: typeof body.email === "string" ? body.email : "" };
}
