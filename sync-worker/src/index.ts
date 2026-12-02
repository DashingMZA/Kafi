interface Env {
  KAFI_SYNC_KV: KVNamespace;
  /** The OAuth client the app signs in with (a plain var in wrangler.jsonc). */
  GOOGLE_CLIENT_ID?: string;
  /** Set with `wrangler secret put GOOGLE_CLIENT_SECRET`; never in the repository. */
  GOOGLE_CLIENT_SECRET?: string;
}

/** Where Google may send the sign-in back to; must match the OAuth client's redirect URIs. */
const GOOGLE_REDIRECT_URIS = new Set([
  "https://kafi.zudd.in/auth/callback",
  "https://kafi-1ia.pages.dev/auth/callback",
  "http://localhost:5173/auth/callback",
]);
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const SYNC_CODE_RE = /^KAFI(-[A-Z0-9]{1,4}){2,}$/;

const VAULT_ID_RE = /^[a-f0-9]{64}$/;
const MEMBER_ID_RE = /^[a-f0-9]{16,64}$/;
const MAX_BODY_BYTES = 512 * 1024;
const MAX_HALAQAH_MEMBERS = 60;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Halaqah-Secret",
  "Access-Control-Max-Age": "86400",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

function isEncryptedEnvelope(parsed: Record<string, unknown>): boolean {
  return parsed.v === 1 && typeof parsed.iv === "string" && typeof parsed.ct === "string";
}

function generateSyncCode(): string {
  const random = new Uint8Array(12);
  crypto.getRandomValues(random);
  const chars = Array.from(random, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  return `KAFI-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

function decodeJwtPayload(jwt: string): Record<string, unknown> | null {
  const part = jwt.split(".")[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    return JSON.parse(atob(b64)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * POST /v1/auth/google: finishes "Sign in with Google". Exchanges the authorization code (with the
 * app's PKCE verifier) for an ID token, then hands back the sync code tied to that Google account,
 * creating it on first sign-in. On first sign-in the device's current sync code, if it has one, is
 * adopted, so data already synced under it carries over.
 *
 * The ID token comes straight from Google's token endpoint over TLS, so its claims are trusted
 * without checking the signature (as Google's OpenID Connect guide allows for this flow).
 */
async function handleGoogleAuth(request: Request, env: Env): Promise<Response> {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return jsonResponse({ error: "Google sign-in is not configured" }, 503);
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const { code, codeVerifier, redirectUri, currentCode } = body;
  if (
    typeof code !== "string" ||
    typeof codeVerifier !== "string" ||
    typeof redirectUri !== "string" ||
    !GOOGLE_REDIRECT_URIS.has(redirectUri)
  ) {
    return jsonResponse({ error: "Invalid sign-in request" }, 400);
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      code_verifier: codeVerifier,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) {
    // Google's error code (invalid_grant, invalid_client, redirect_uri_mismatch) tells a stale or
    // reused code apart from a misconfigured client; it carries nothing secret.
    const detail = (await tokenRes.json().catch(() => null)) as { error?: string } | null;
    return jsonResponse({ error: "Google rejected the sign-in", google: detail?.error ?? null }, 401);
  }
  const tokens = (await tokenRes.json()) as { id_token?: string };
  const claims = tokens.id_token ? decodeJwtPayload(tokens.id_token) : null;
  const iss = claims?.iss;
  if (
    !claims ||
    claims.aud !== env.GOOGLE_CLIENT_ID ||
    (iss !== "https://accounts.google.com" && iss !== "accounts.google.com") ||
    typeof claims.sub !== "string" ||
    typeof claims.exp !== "number" ||
    claims.exp * 1000 < Date.now()
  ) {
    return jsonResponse({ error: "Invalid Google ID token" }, 401);
  }

  const accountKey = `google:${claims.sub}`;
  const stored = await env.KAFI_SYNC_KV.get(accountKey);
  let syncCode: string;
  if (stored) {
    syncCode = (JSON.parse(stored) as { code: string }).code;
  } else {
    syncCode =
      typeof currentCode === "string" && SYNC_CODE_RE.test(currentCode) ? currentCode : generateSyncCode();
    await env.KAFI_SYNC_KV.put(accountKey, JSON.stringify({ code: syncCode, createdAt: new Date().toISOString() }));
  }
  const email = typeof claims.email === "string" ? claims.email : "";
  return jsonResponse({ syncCode, email });
}

async function handleHalaqah(request: Request, env: Env, url: URL): Promise<Response | null> {
  // GET /v1/halaqah/:groupId
  const getMatch = url.pathname.match(/^\/v1\/halaqah\/([a-f0-9]{64})$/);
  if (getMatch && request.method === "GET") {
    const groupId = getMatch[1];
    const metaRaw = await env.KAFI_SYNC_KV.get(`halaqah:${groupId}:meta`);
    if (!metaRaw) {
      return jsonResponse({ error: "Halaqah not found" }, 404);
    }
    const prefix = `halaqah:${groupId}:m:`;
    const listed = await env.KAFI_SYNC_KV.list({ prefix, limit: MAX_HALAQAH_MEMBERS });
    const members = (
      await Promise.all(
        listed.keys.map(async (k) => {
          const raw = await env.KAFI_SYNC_KV.get(k.name);
          if (!raw) return null;
          try {
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            return {
              memberId: k.name.slice(prefix.length),
              v: parsed.v,
              iv: parsed.iv,
              ct: parsed.ct,
              updatedAt: parsed.updatedAt,
            };
          } catch {
            return null;
          }
        }),
      )
    ).filter(Boolean);

    const metaParsed = JSON.parse(metaRaw) as Record<string, unknown>;
    return jsonResponse({
      meta: {
        v: metaParsed.v,
        iv: metaParsed.iv,
        ct: metaParsed.ct,
        updatedAt: metaParsed.updatedAt,
        locked: Boolean(metaParsed.locked),
      },
      members,
    });
  }

  // PUT /v1/halaqah/:groupId/meta
  const metaMatch = url.pathname.match(/^\/v1\/halaqah\/([a-f0-9]{64})\/meta$/);
  if (metaMatch && request.method === "PUT") {
    const groupId = metaMatch[1];
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return jsonResponse({ error: "Payload too large" }, 413);
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: "Invalid JSON" }, 400);
    }
    if (!isEncryptedEnvelope(parsed) || typeof parsed.adminHash !== "string" || !VAULT_ID_RE.test(parsed.adminHash)) {
      return jsonResponse({ error: "Invalid halaqah meta envelope" }, 400);
    }
    const metaKey = `halaqah:${groupId}:meta`;
    const existingRaw = await env.KAFI_SYNC_KV.get(metaKey);
    if (existingRaw) {
      const existing = JSON.parse(existingRaw) as Record<string, unknown>;
      if (existing.adminHash !== parsed.adminHash) {
        return jsonResponse({ error: "Forbidden" }, 403);
      }
    }
    await env.KAFI_SYNC_KV.put(metaKey, text);
    return jsonResponse({ ok: true }, 200);
  }

  // PUT or DELETE /v1/halaqah/:groupId/member/:memberId
  const memberMatch = url.pathname.match(/^\/v1\/halaqah\/([a-f0-9]{64})\/member\/([a-f0-9]{16,64})$/);
  if (memberMatch) {
    const [, groupId, memberId] = memberMatch;
    if (!MEMBER_ID_RE.test(memberId)) return jsonResponse({ error: "Invalid member id" }, 400);
    const metaKey = `halaqah:${groupId}:meta`;
    const metaRaw = await env.KAFI_SYNC_KV.get(metaKey);
    if (!metaRaw) return jsonResponse({ error: "Halaqah not found" }, 404);
    const meta = JSON.parse(metaRaw) as Record<string, unknown>;
    const memberKey = `halaqah:${groupId}:m:${memberId}`;

    if (request.method === "PUT") {
      const text = await request.text();
      if (text.length > MAX_BODY_BYTES) return jsonResponse({ error: "Payload too large" }, 413);
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400);
      }
      if (!isEncryptedEnvelope(parsed) || typeof parsed.secretHash !== "string" || !VAULT_ID_RE.test(parsed.secretHash)) {
        return jsonResponse({ error: "Invalid member envelope" }, 400);
      }
      const existingRaw = await env.KAFI_SYNC_KV.get(memberKey);
      if (existingRaw) {
        const existing = JSON.parse(existingRaw) as Record<string, unknown>;
        if (existing.secretHash !== parsed.secretHash) {
          return jsonResponse({ error: "Forbidden" }, 403);
        }
      } else {
        if (meta.locked) {
          return jsonResponse({ error: "Halaqah locked" }, 403);
        }
        const listed = await env.KAFI_SYNC_KV.list({ prefix: `halaqah:${groupId}:m:`, limit: MAX_HALAQAH_MEMBERS });
        if (listed.keys.length >= MAX_HALAQAH_MEMBERS) {
          return jsonResponse({ error: "Halaqah full" }, 403);
        }
      }
      await env.KAFI_SYNC_KV.put(memberKey, text);
      return jsonResponse({ ok: true }, 200);
    }

    if (request.method === "DELETE") {
      const secretHash = request.headers.get("X-Halaqah-Secret") ?? "";
      const existingRaw = await env.KAFI_SYNC_KV.get(memberKey);
      if (!existingRaw) return jsonResponse({ ok: true }, 200);
      const existing = JSON.parse(existingRaw) as Record<string, unknown>;
      if (secretHash !== existing.secretHash && secretHash !== meta.adminHash) {
        return jsonResponse({ error: "Forbidden" }, 403);
      }
      await env.KAFI_SYNC_KV.delete(memberKey);
      return jsonResponse({ ok: true }, 200);
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === "/v1/auth/google" && request.method === "POST") {
      return handleGoogleAuth(request, env);
    }
    if (url.pathname.startsWith("/v1/halaqah/")) {
      const res = await handleHalaqah(request, env, url);
      if (res) return res;
      return jsonResponse({ error: "Not found" }, 404);
    }

    const match = url.pathname.match(/^\/v1\/vault\/([a-f0-9]{64})$/);
    if (!match) {
      return jsonResponse({ error: "Not found" }, 404);
    }

    const vaultId = match[1];
    if (!VAULT_ID_RE.test(vaultId)) {
      return jsonResponse({ error: "Invalid vault id" }, 400);
    }

    if (request.method === "GET") {
      const stored = await env.KAFI_SYNC_KV.get(vaultId);
      if (!stored) {
        return jsonResponse({ error: "Vault empty" }, 404);
      }
      return new Response(stored, {
        status: 200,
        headers: { "Content-Type": "application/json", ...CORS_HEADERS },
      });
    }

    if (request.method === "PUT") {
      const text = await request.text();
      if (text.length > MAX_BODY_BYTES) {
        return jsonResponse({ error: "Payload too large" }, 413);
      }
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400);
      }
      if (parsed.v !== 1 || typeof parsed.iv !== "string" || typeof parsed.ct !== "string") {
        return jsonResponse({ error: "Invalid encrypted envelope" }, 400);
      }
      await env.KAFI_SYNC_KV.put(vaultId, text);
      return jsonResponse({ ok: true }, 200);
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  },
};
