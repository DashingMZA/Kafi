const SHELL_CACHE = "kafi-shell-v4";
const MEDIA_CACHE = "kafi-media-v1";
const VALID_CACHES = new Set([SHELL_CACHE, MEDIA_CACHE]);

const SHELL_PRECACHE_URLS = ["/", "/manifest.webmanifest", "/icons/icon.svg"];

function normalizeMushafBasePrefix(mushafBaseUrl, origin) {
  const trimmed = (mushafBaseUrl || "").trim();
  if (!trimmed) return "";
  try {
    const resolved = new URL(trimmed, origin);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return "";
    return resolved.href.replace(/\/+$/, "") + "/";
  } catch {
    return "";
  }
}

const MUSHAF_BASE_PREFIX = normalizeMushafBasePrefix(
  new URL(self.location.href).searchParams.get("mushafBase"),
  self.location.origin,
);

const ORT_BASE_PREFIX = normalizeMushafBasePrefix(
  new URL(self.location.href).searchParams.get("ortBase"),
  self.location.origin,
);

function classifyRequest(
  url,
  mode,
  origin = self.location.origin,
  mushafBasePrefix = MUSHAF_BASE_PREFIX,
  ortBasePrefix = ORT_BASE_PREFIX,
) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return "passthrough";
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "passthrough";
  }

  const host = parsed.hostname.toLowerCase();

  if (ortBasePrefix && parsed.href.startsWith(ortBasePrefix)) {
    return "cache-first-static";
  }

  if (host === "tilawa.dev" || host.endsWith(".tilawa.dev")) {
    // ORT WASM runtime is cached once; model downloads stay with @tilawa/core's own Cache API storage.
    return parsed.pathname.includes("/runtime/ort/") ? "cache-first-static" : "passthrough";
  }

  if (
    (host === "web.quranlab.ai" ||
      host === "web2.quranlab.ai" ||
      host === "web-b.tajweedformer.com" ||
      host === "web-g.tajweedformer.com" ||
      host === "web-a.tajweedformer.com") &&
    parsed.pathname.startsWith("/4/")
  ) {
    // Cache Quran Lab's hosted SDK loader/chunks network-first so TajweedFormer still opens offline
    // while its local model and lease remain valid.
    return "network-first-static";
  }

  if (mushafBasePrefix && parsed.href.startsWith(mushafBasePrefix)) {
    return "cache-first-media";
  }

  if (parsed.origin !== origin) {
    return "passthrough";
  }

  const { pathname } = parsed;

  if (pathname.startsWith("/mushaf/") || pathname.startsWith("/fonts/")) {
    return "cache-first-media";
  }

  if (
    pathname.startsWith("/ort/") ||
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/icons/")
  ) {
    return "cache-first-static";
  }

  // The manifest goes to the network first: Chrome reads the installed app's colours from it, and a
  // cached copy would keep an old theme_color on the phone's navigation bar for good.
  if (
    mode === "navigate" ||
    pathname === "/" ||
    pathname === "/index.html" ||
    pathname === "/manifest.webmanifest"
  ) {
    return "network-first-shell";
  }

  return "passthrough";
}

function isCacheableResponse(response) {
  return (
    Boolean(response) &&
    response.status === 200 &&
    (response.type === "basic" || response.type === "cors")
  );
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (isCacheableResponse(response)) {
    await cache.put(request, response.clone());
  }
  return response;
}

/**
 * How long a launch waits for the network before showing the cached shell. Without a limit, an
 * installed iPhone web app on a weak signal sat on a blank screen until the request gave up.
 */
const SHELL_NETWORK_TIMEOUT_MS = 2500;

async function networkFirstShell(event) {
  const { request } = event;
  const cache = await caches.open(SHELL_CACHE);
  const network = fetch(request).then(async (response) => {
    if (isCacheableResponse(response)) {
      await cache.put(request, response.clone());
    }
    return response;
  });
  // Keep the worker alive so a late response still refreshes the cache for the next launch.
  event.waitUntil(network.catch(() => undefined));

  const cachedShell = async () => (await cache.match(request)) || (await cache.match("/"));
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, SHELL_NETWORK_TIMEOUT_MS, null);
  });
  try {
    const first = await Promise.race([network, timeout]);
    if (first) return first;
    return (await cachedShell()) || (await network);
  } catch (err) {
    const cached = await cachedShell();
    if (cached) return cached;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function networkFirstStatic(event) {
  const { request } = event;
  const cache = await caches.open(SHELL_CACHE);
  const network = fetch(request).then(async (response) => {
    if (isCacheableResponse(response)) {
      await cache.put(request, response.clone());
    }
    return response;
  });
  event.waitUntil(network.catch(() => undefined));

  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, SHELL_NETWORK_TIMEOUT_MS, null);
  });
  try {
    const first = await Promise.race([network, timeout]);
    if (first) return first;
    return (await cache.match(request)) || (await network);
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_PRECACHE_URLS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            // Only prune older Kafi caches so @tilawa/core's model cache stays intact.
            .filter((key) => key.startsWith("kafi-") && !VALID_CACHES.has(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const strategy = classifyRequest(event.request.url, event.request.mode);
  if (strategy === "passthrough") return;

  if (strategy === "cache-first-static") {
    event.respondWith(cacheFirst(event.request, SHELL_CACHE));
    return;
  }

  if (strategy === "cache-first-media") {
    event.respondWith(cacheFirst(event.request, MEDIA_CACHE));
    return;
  }

  if (strategy === "network-first-static") {
    event.respondWith(networkFirstStatic(event));
    return;
  }

  if (strategy === "network-first-shell") {
    event.respondWith(networkFirstShell(event));
  }
});
