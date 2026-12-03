import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  appReturnUrl,
  canSignInWithGoogle,
  completeGoogleSignIn,
  isAppHandoff,
  isGoogleCallback,
  startGoogleSignIn,
  takeAppAuthReturn,
} from "../src/services/google-auth";
import { parseSyncConfig } from "../src/services/sync-service";
import worker from "../sync-worker/src/index";

const PENDING_KEY = "kafi:google-auth:pending";
const pending = {
  state: "st4te",
  verifier: "v".repeat(64),
  redirectUri: "https://kafi.zudd.in/auth/callback",
  startedAt: 0,
};

describe("google sign-in", () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, String(v)),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
    });
  });

  it("recognises the callback path", () => {
    expect(isGoogleCallback(new URL("https://kafi.zudd.in/auth/callback?code=x"))).toBe(true);
    expect(isGoogleCallback(new URL("https://kafi.zudd.in/"))).toBe(false);
  });

  it("refuses a callback whose state does not match", async () => {
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    const fetcher = vi.fn();
    await expect(
      completeGoogleSignIn(new URL("https://kafi.zudd.in/auth/callback?code=c&state=other"), "https://w", null, fetcher),
    ).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("sends the code and verifier to the worker and returns the account's sync code", async () => {
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect(body).toMatchObject({ code: "c", codeVerifier: pending.verifier, currentCode: "KAFI-AAAA-BBBB" });
      return new Response(JSON.stringify({ syncCode: "KAFI-AAAA-BBBB", email: "a@b.c" }));
    });
    const result = await completeGoogleSignIn(
      new URL("https://kafi.zudd.in/auth/callback?code=c&state=st4te"),
      "https://w/",
      "KAFI-AAAA-BBBB",
      fetcher as unknown as typeof fetch,
    );
    expect(fetcher.mock.calls[0][0]).toBe("https://w/v1/auth/google");
    expect(result).toEqual({ syncCode: "KAFI-AAAA-BBBB", email: "a@b.c" });
  });

  it("keeps the Google account in the saved sync config", () => {
    const cfg = parseSyncConfig(JSON.stringify({ code: "KAFI-1", workerUrl: "w", googleEmail: "a@b.c" }));
    expect(cfg?.googleEmail).toBe("a@b.c");
  });
});

describe("sync worker /v1/auth/google", () => {
  function kv() {
    const map = new Map<string, string>();
    return {
      map,
      get: async (k: string) => map.get(k) ?? null,
      put: async (k: string, v: string) => void map.set(k, v),
    };
  }
  const idToken = (claims: Record<string, unknown>) =>
    `h.${btoa(JSON.stringify(claims)).replace(/=+$/, "")}.s`;

  it("adopts the device's code on first sign-in and returns the same code after", async () => {
    const store = kv();
    const env = { KAFI_SYNC_KV: store, GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "sec" } as never;
    const claims = { aud: "cid", iss: "https://accounts.google.com", sub: "123", email: "a@b.c", exp: Date.now() / 1000 + 600 };
    const realFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ id_token: idToken(claims) }))) as never;
    try {
      const call = (currentCode: string | null) =>
        worker.fetch(
          new Request("https://w/v1/auth/google", {
            method: "POST",
            body: JSON.stringify({ code: "c", codeVerifier: "v", redirectUri: pending.redirectUri, currentCode }),
          }),
          env,
        );
      const first = await (await call("KAFI-AAAA-BBBB-CCCC")).json();
      expect(first).toEqual({ syncCode: "KAFI-AAAA-BBBB-CCCC", email: "a@b.c" });
      const second = await (await call("KAFI-ZZZZ-ZZZZ-ZZZZ")).json();
      expect(second.syncCode).toBe("KAFI-AAAA-BBBB-CCCC");
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("refuses a redirect URI it does not know", async () => {
    const env = { KAFI_SYNC_KV: kv(), GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "sec" } as never;
    const res = await worker.fetch(
      new Request("https://w/v1/auth/google", {
        method: "POST",
        body: JSON.stringify({ code: "c", codeVerifier: "v", redirectUri: "https://evil.example/cb" }),
      }),
      env,
    );
    expect(res.status).toBe(400);
  });

  describe("from the Android app", () => {
    it("opens Google in the browser with Kafi's web callback and an app state", async () => {
      const opened: string[] = [];
      vi.stubGlobal("location", { origin: "http://tauri.localhost", assign: vi.fn() });
      vi.stubGlobal("window", { KafiAndroid: { openExternal: (u: string) => opened.push(u) } });
      expect(canSignInWithGoogle("http://tauri.localhost")).toBe(true);
      await startGoogleSignIn();
      const google = new URL(opened[0]);
      expect(google.origin).toBe("https://accounts.google.com");
      expect(google.searchParams.get("redirect_uri")).toBe("https://kafi.zudd.in/auth/callback");
      expect(google.searchParams.get("state")).toMatch(/^app\./);
      const saved = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "{}");
      expect(saved.state).toBe(google.searchParams.get("state"));
      expect(saved.redirectUri).toBe("https://kafi.zudd.in/auth/callback");
      vi.unstubAllGlobals();
    });

    it("hands an app sign-in from the browser back to the app, and finishes it there", async () => {
      vi.stubGlobal("window", {});
      const back = new URL("https://kafi.zudd.in/auth/callback?code=c&state=app.st4te");
      expect(isAppHandoff(back)).toBe(true);
      expect(isAppHandoff(new URL("https://kafi.zudd.in/auth/callback?code=c&state=st4te"))).toBe(false);
      expect(appReturnUrl(back)).toBe("kafi://auth/callback?code=c&state=app.st4te");

      let link = appReturnUrl(back);
      vi.stubGlobal("window", {
        KafiAndroid: {
          openExternal: () => {},
          takeAuthUrl: () => {
            const l = link;
            link = "";
            return l;
          },
        },
      });
      // Inside the app the same callback is not a hand-off.
      expect(isAppHandoff(back)).toBe(false);
      const url = takeAppAuthReturn();
      expect(url && isGoogleCallback(url)).toBe(true);
      expect(takeAppAuthReturn()).toBeNull();

      vi.stubGlobal("localStorage", {
        getItem: () => JSON.stringify({ ...pending, state: "app.st4te" }),
        setItem: () => {},
        removeItem: () => {},
      });
      const fetcher = vi.fn(async () => new Response(JSON.stringify({ syncCode: "KAFI-X", email: "" })));
      const result = await completeGoogleSignIn(url!, "https://w", null, fetcher as unknown as typeof fetch);
      expect(result.syncCode).toBe("KAFI-X");
      vi.unstubAllGlobals();
    });
  });
});
