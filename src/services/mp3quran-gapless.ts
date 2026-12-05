import type { AyahKey, ReciterInfo } from "../data/types";
import type { PlatformAdapter } from "../platform/types";
import type { WordSegment } from "./word-segments";

export const MP3QURAN_TIMINGS_RELEASE = "2026.10.3";
export const MP3QURAN_TIMINGS_URL = `https://cdn.mp3quran.net/timings/${MP3QURAN_TIMINGS_RELEASE}/recitations/{recitation_id}.json`;

const TIMINGS_BUCKET = "segments";
const AUDIO_BUCKET = "audio";
const LAST_AYAH_TAIL_MS = 1000;
const AYAH_START_SLACK_MS = 10;
const MAX_MEM_RECITERS = 3;
const MAX_BLOB_URLS = 16;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface GaplessAyahTiming {
  ayah: number;
  startMs: number;
  endMs: number;
}

export interface GaplessSurahTimings {
  surah: number;
  durationMs: number;
  /** Keyed by 1-based ayah number. */
  byAyah: Map<number, GaplessAyahTiming>;
  /** 1-based ayahs sorted by startMs. */
  ordered: GaplessAyahTiming[];
  /** Optional 0-based prologue/basmalah start when present in the surah recording. */
  bismillahStartMs: number | null;
  /** Word-level segments (absolute ms inside the surah MP3), keyed by `${surah}:${ayah}`. */
  wordSegments: Map<AyahKey, WordSegment[]>;
}

export interface GaplessSurahPayload {
  url: string;
  fromCache: boolean;
  timings: GaplessSurahTimings;
}

export function isGaplessReciter(reciter: ReciterInfo | undefined): reciter is ReciterInfo & {
  mp3quranId: number;
  surahAudioUrl: string;
} {
  return Boolean(reciter && typeof reciter.mp3quranId === "number" && reciter.surahAudioUrl);
}

export function buildSurahAudioUrl(template: string, surah: number): string {
  const padded = String(surah).padStart(3, "0");
  return template.replace("{surah:03d}", padded).replace("{surah}", String(surah));
}

export function buildTimingsUrl(mp3quranId: number): string {
  return MP3QURAN_TIMINGS_URL.replace("{recitation_id}", String(mp3quranId));
}

export function gaplessTimingsCacheKey(mp3quranId: number): string {
  return `mp3q_${mp3quranId}`;
}

export function gaplessSurahAudioCacheKey(reciterId: string, surah: number): string {
  const safe = reciterId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${safe}_s${String(surah).padStart(3, "0")}`;
}

interface RawSurahEntry {
  ayah_timings?: { ayahs?: unknown[] };
  word_timings?: {
    duration_ms?: number;
    ayahs?: Record<string, Record<string, unknown[]>>;
  };
}

/** Parses a single surah entry from cdn.mp3quran.net recitation timings JSON. */
export function parseGaplessSurahTimings(surah: number, raw: RawSurahEntry): GaplessSurahTimings | null {
  const rawAyahs = raw.ayah_timings?.ayahs;
  if (!Array.isArray(rawAyahs) || rawAyahs.length === 0) return null;

  let bismillahStartMs: number | null = null;
  const merged = new Map<number, { startMs: number; endMs: number }>();

  for (const row of rawAyahs) {
    if (!Array.isArray(row) || row.length < 3) continue;
    const ayah = Number(row[0]);
    const startMs = Number(row[1]);
    const endMs = Number(row[2]);
    if (!Number.isInteger(ayah) || !Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;
    if (ayah === 0) {
      bismillahStartMs = bismillahStartMs === null ? startMs : Math.min(bismillahStartMs, startMs);
      continue;
    }
    if (ayah < 1) continue;
    const prev = merged.get(ayah);
    merged.set(
      ayah,
      prev
        ? { startMs: Math.min(prev.startMs, startMs), endMs: Math.max(prev.endMs, endMs) }
        : { startMs, endMs },
    );
  }

  const sorted = [...merged.entries()]
    .map(([ayah, span]) => ({ ayah, startMs: span.startMs, endMs: span.endMs }))
    .sort((a, b) => a.startMs - b.startMs);

  if (sorted.length === 0) return null;

  const durationMs =
    typeof raw.word_timings?.duration_ms === "number" && Number.isFinite(raw.word_timings.duration_ms)
      ? raw.word_timings.duration_ms
      : sorted[sorted.length - 1].endMs;

  // Close tiny inter-ayah gaps by extending each ayah to the next ayah's startMs.
  const ordered: GaplessAyahTiming[] = sorted.map((entry, idx) => {
    if (idx + 1 < sorted.length) {
      return { ayah: entry.ayah, startMs: entry.startMs, endMs: Math.max(entry.endMs, sorted[idx + 1].startMs) };
    }
    const tailEnd = Math.min(entry.endMs + LAST_AYAH_TAIL_MS, Math.max(entry.endMs, durationMs));
    return { ayah: entry.ayah, startMs: entry.startMs, endMs: Math.max(entry.endMs, tailEnd) };
  });

  const byAyah = new Map<number, GaplessAyahTiming>();
  for (const entry of ordered) byAyah.set(entry.ayah, entry);

  const wordSegments = new Map<AyahKey, WordSegment[]>();
  const rawWords = raw.word_timings?.ayahs;
  if (rawWords && typeof rawWords === "object") {
    for (const [ayahStr, wordsObj] of Object.entries(rawWords)) {
      const ayahNum = Number(ayahStr);
      if (!Number.isInteger(ayahNum) || ayahNum < 1 || !wordsObj || typeof wordsObj !== "object") continue;
      const segs: WordSegment[] = [];
      for (const [wordStr, spans] of Object.entries(wordsObj)) {
        const wordNum = Number(wordStr);
        if (!Number.isInteger(wordNum) || wordNum < 1 || !Array.isArray(spans)) continue;
        for (const span of spans) {
          if (!Array.isArray(span) || span.length < 2) continue;
          const s = Number(span[0]);
          const e = Number(span[1]);
          if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
            segs.push([wordNum - 1, wordNum, s, e]);
          }
        }
      }
      if (segs.length > 0) {
        segs.sort((a, b) => a[2] - b[2]);
        wordSegments.set(`${surah}:${ayahNum}`, segs);
      }
    }
  }

  return {
    surah,
    durationMs,
    byAyah,
    ordered,
    bismillahStartMs,
    wordSegments,
  };
}

/** Parses a full recitation timings JSON (all 114 surahs). */
export function parseGaplessRecitationTimings(raw: unknown): Map<number, GaplessSurahTimings> {
  const map = new Map<number, GaplessSurahTimings>();
  if (!raw || typeof raw !== "object") return map;
  const surahs = (raw as { surahs?: Record<string, RawSurahEntry> }).surahs;
  if (!surahs || typeof surahs !== "object") return map;

  for (const [surahStr, entry] of Object.entries(surahs)) {
    const surah = Number(surahStr);
    if (!Number.isInteger(surah) || surah < 1 || !entry || typeof entry !== "object") continue;
    const parsed = parseGaplessSurahTimings(surah, entry);
    if (parsed) map.set(surah, parsed);
  }
  return map;
}

/** Finds which ayah is active at `timeMs` inside a surah MP3. */
export function findGaplessAyahAtMs(
  timings: GaplessSurahTimings,
  timeMs: number,
): GaplessAyahTiming | null {
  const { ordered } = timings;
  if (ordered.length === 0) return null;
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const entry = ordered[i];
    if (timeMs >= Math.max(0, entry.startMs - AYAH_START_SLACK_MS) && timeMs <= entry.endMs) {
      return entry;
    }
  }
  const last = ordered[ordered.length - 1];
  if (timeMs > last.endMs) return last;
  return null;
}

export interface GaplessAudioService {
  loadRecitationTimings(
    mp3quranId: number,
    signal?: AbortSignal,
  ): Promise<Map<number, GaplessSurahTimings>>;
  getSurah(
    reciter: ReciterInfo,
    surah: number,
    signal?: AbortSignal,
  ): Promise<GaplessSurahPayload | null>;
  downloadSurah(
    reciter: ReciterInfo,
    surah: number,
    signal?: AbortSignal,
    onProgress?: (loadedBytes: number, totalBytes: number) => void,
  ): Promise<void>;
  dispose(): void;
}

export function createGaplessAudioService(
  platform: Pick<PlatformAdapter, "cacheGet" | "cachePut" | "cacheHas">,
  fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
): GaplessAudioService {
  const memTimings = new Map<number, Promise<Map<number, GaplessSurahTimings>>>();
  const blobUrls = new Map<string, string>();

  function rememberBlobUrl(key: string, url: string): void {
    blobUrls.delete(key);
    blobUrls.set(key, url);
    while (blobUrls.size > MAX_BLOB_URLS) {
      const oldestKey = blobUrls.keys().next().value;
      if (oldestKey === undefined) break;
      const oldestUrl = blobUrls.get(oldestKey);
      blobUrls.delete(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
    }
  }

  function loadRecitationTimings(
    mp3quranId: number,
    signal?: AbortSignal,
  ): Promise<Map<number, GaplessSurahTimings>> {
    const existing = memTimings.get(mp3quranId);
    if (existing) {
      memTimings.delete(mp3quranId);
      memTimings.set(mp3quranId, existing);
      return existing;
    }

    const promise = (async () => {
      const cacheKey = gaplessTimingsCacheKey(mp3quranId);
      const cached = await platform.cacheGet(TIMINGS_BUCKET, cacheKey);
      if (cached) {
        try {
          const parsed = parseGaplessRecitationTimings(JSON.parse(decoder.decode(cached)));
          if (parsed.size > 0) return parsed;
        } catch {
          // Corrupt cache; refetch below.
        }
      }

      const url = buildTimingsUrl(mp3quranId);
      const res = await fetcher(url, { signal });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} fetching timings for recitation ${mp3quranId}`);
      }
      const text = await res.text();
      const parsed = parseGaplessRecitationTimings(JSON.parse(text));
      if (parsed.size === 0) {
        throw new Error(`Empty timings for recitation ${mp3quranId}`);
      }
      await platform.cachePut(TIMINGS_BUCKET, cacheKey, encoder.encode(text)).catch(() => undefined);
      return parsed;
    })();

    promise.catch(() => {
      if (memTimings.get(mp3quranId) === promise) memTimings.delete(mp3quranId);
    });
    memTimings.set(mp3quranId, promise);
    while (memTimings.size > MAX_MEM_RECITERS) {
      const oldest = memTimings.keys().next().value;
      if (oldest !== undefined) memTimings.delete(oldest);
    }
    return promise;
  }

  async function getSurah(
    reciter: ReciterInfo,
    surah: number,
    signal?: AbortSignal,
  ): Promise<GaplessSurahPayload | null> {
    if (!isGaplessReciter(reciter)) return null;
    const allTimings = await loadRecitationTimings(reciter.mp3quranId, signal);
    const timings = allTimings.get(surah);
    if (!timings) return null;

    const audioKey = gaplessSurahAudioCacheKey(reciter.id, surah);
    const existingBlob = blobUrls.get(audioKey);
    if (existingBlob) {
      rememberBlobUrl(audioKey, existingBlob);
      return { url: existingBlob, fromCache: true, timings };
    }

    const cachedBytes = await platform.cacheGet(AUDIO_BUCKET, audioKey);
    if (cachedBytes) {
      const url = URL.createObjectURL(new Blob([new Uint8Array(cachedBytes)], { type: "audio/mpeg" }));
      rememberBlobUrl(audioKey, url);
      return { url, fromCache: true, timings };
    }

    // Stream directly over HTTPS range requests so playback begins immediately.
    return {
      url: buildSurahAudioUrl(reciter.surahAudioUrl, surah),
      fromCache: false,
      timings,
    };
  }

  async function downloadSurah(
    reciter: ReciterInfo,
    surah: number,
    signal?: AbortSignal,
    onProgress?: (loadedBytes: number, totalBytes: number) => void,
  ): Promise<void> {
    if (!isGaplessReciter(reciter)) return;
    await loadRecitationTimings(reciter.mp3quranId, signal);
    const audioKey = gaplessSurahAudioCacheKey(reciter.id, surah);
    if (await platform.cacheHas(AUDIO_BUCKET, audioKey)) {
      onProgress?.(1, 1);
      return;
    }
    const url = buildSurahAudioUrl(reciter.surahAudioUrl, surah);
    const res = await fetcher(url, { signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${url}`);
    }
    const totalBytes = Number(res.headers?.get("content-length") ?? 0);
    let bytes: Uint8Array;
    if (onProgress && res.body && totalBytes > 0) {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          onProgress(loaded, totalBytes);
        }
      }
      bytes = new Uint8Array(loaded);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
    } else {
      bytes = new Uint8Array(await res.arrayBuffer());
      onProgress?.(bytes.byteLength, bytes.byteLength);
    }
    await platform.cachePut(AUDIO_BUCKET, audioKey, bytes);
  }

  function dispose(): void {
    for (const url of blobUrls.values()) {
      URL.revokeObjectURL(url);
    }
    blobUrls.clear();
    memTimings.clear();
  }

  return {
    loadRecitationTimings,
    getSurah,
    downloadSurah,
    dispose,
  };
}
