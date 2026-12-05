import { describe, expect, it, vi } from "vitest";
import catalog from "../src/data/catalog.json";
import { createAudioController, type AudioElementLike } from "../src/services/audio-controller";
import {
  buildSurahAudioUrl,
  buildTimingsUrl,
  createGaplessAudioService,
  findGaplessAyahAtMs,
  gaplessSurahAudioCacheKey,
  parseGaplessSurahTimings,
} from "../src/services/mp3quran-gapless";
import { deleteSurahAudio, readAudioStatus } from "../src/services/audio-downloads";
import type { SurahInfo } from "../src/data/types";

const SURAHS: SurahInfo[] = [
  { number: 1, name: "Al-Fatihah", arabicName: "الفاتحة", ayahs: 2, page: 1, location: "mecca" },
  { number: 2, name: "Al-Baqarah", arabicName: "البقرة", ayahs: 2, page: 2, location: "medina" },
];

function createFakeDeck(): AudioElementLike & { playCalls: number; pauseCalls: number } {
  const deck = {
    src: "",
    playbackRate: 1,
    paused: true,
    ended: false,
    currentTime: 0,
    duration: 20,
    onended: null as AudioElementLike["onended"],
    onerror: null as AudioElementLike["onerror"],
    ontimeupdate: null as AudioElementLike["ontimeupdate"],
    onplaying: null as AudioElementLike["onplaying"],
    onpause: null as AudioElementLike["onpause"],
    onloadedmetadata: null as AudioElementLike["onloadedmetadata"],
    onplay: null as AudioElementLike["onplay"],
    playCalls: 0,
    pauseCalls: 0,
    async play() {
      deck.paused = false;
      deck.playCalls += 1;
    },
    pause() {
      deck.paused = true;
      deck.pauseCalls += 1;
    },
  };
  return deck;
}

describe("mp3quran gapless reciters & timings", () => {
  it("bundles all 156 gapless reciters including Abu Bakr Al-Shatri with unique IDs", () => {
    expect(catalog.reciters).toHaveLength(156);
    const ids = new Set(catalog.reciters.map((r) => r.id));
    expect(ids.size).toBe(156);

    const shatri = catalog.reciters.find((r) => r.id === "Abu_Bakr_Ash-Shaatree_128kbps");
    expect(shatri).toBeDefined();
    expect(shatri?.mp3quranId).toBe(4);
    expect(buildSurahAudioUrl(shatri!.surahAudioUrl!, 1)).toBe(
      "https://cdn.mp3quran.net/audio/abubakr-shatri/r1/001.mp3",
    );
    expect(buildTimingsUrl(shatri!.mp3quranId!)).toBe(
      "https://cdn.mp3quran.net/timings/2026.10.3/recitations/4.json",
    );
  });

  it("parses ayah_timings and word_timings and closes inter-ayah gaps", () => {
    const parsed = parseGaplessSurahTimings(1, {
      ayah_timings: {
        ayahs: [
          [0, 1000, 3000],
          [1, 3200, 6000],
          [2, 6500, 9500],
        ],
      },
      word_timings: {
        duration_ms: 10200,
        ayahs: {
          "1": { "1": [[3200, 4200, 1]], "2": [[4200, 6000, 1]] },
          "2": { "1": [[6500, 8000, 1]] },
        },
      },
    });
    expect(parsed).not.toBeNull();
    expect(parsed!.bismillahStartMs).toBe(1000);
    // Ayah 1 extends seamlessly to ayah 2's startMs (6500)
    expect(parsed!.byAyah.get(1)).toEqual({ ayah: 1, startMs: 3200, endMs: 6500 });
    expect(parsed!.byAyah.get(2)).toEqual({ ayah: 2, startMs: 6500, endMs: 10200 });
    expect(parsed!.wordSegments.get("1:1")).toEqual([
      [0, 1, 3200, 4200],
      [1, 2, 4200, 6000],
    ]);
    expect(findGaplessAyahAtMs(parsed!, 6600)?.ayah).toBe(2);
  });

  it("advances between consecutive ayahs inside one surah without pausing or reloading", async () => {
    const deck = createFakeDeck();
    const surah1 = parseGaplessSurahTimings(1, {
      ayah_timings: {
        ayahs: [
          [1, 1000, 5000],
          [2, 5000, 10000],
        ],
      },
      word_timings: { duration_ms: 10500 },
    })!;
    const surah2 = parseGaplessSurahTimings(2, {
      ayah_timings: {
        ayahs: [
          [1, 0, 4000],
          [2, 4000, 8000],
        ],
      },
      word_timings: { duration_ms: 8500 },
    })!;

    const getGaplessSurah = vi.fn(async (_reciterId: string, surah: number) => ({
      url: `https://cdn.mp3quran.net/audio/abubakr-shatri/r1/00${surah}.mp3`,
      fromCache: false,
      timings: surah === 1 ? surah1 : surah2,
    }));

    const controller = createAudioController({
      surahs: SURAHS,
      reciterId: "Abu_Bakr_Ash-Shaatree_128kbps",
      getAudioBlobUrl: vi.fn(),
      getGaplessSurah,
      createElement: () => deck,
    });

    const states: string[] = [];
    controller.subscribe((s) => {
      if (s.currentAyah) states.push(s.currentAyah);
    });

    await controller.playAyah(1, 1);
    expect(deck.src).toContain("/001.mp3");
    expect(deck.currentTime).toBe(1);
    expect(getGaplessSurah).toHaveBeenCalledTimes(1);

    // Mid-ayah progress is measured within ayah 1 (1000..5000 ms)
    deck.currentTime = 3;
    expect(controller.getProgress()).toBeCloseTo(0.5, 2);

    const playsBefore = deck.playCalls;
    const pausesBefore = deck.pauseCalls;

    // Cross into ayah 2 — must NOT pause, seek, or refetch
    deck.currentTime = 5.05;
    deck.ontimeupdate?.();
    await Promise.resolve();

    expect(states[states.length - 1]).toBe("1:2");
    expect(deck.playCalls).toBe(playsBefore);
    expect(deck.pauseCalls).toBe(pausesBefore);
    expect(getGaplessSurah).toHaveBeenCalledTimes(1);

    // Cross end of surah 1 -> plays same-reciter Bismillah (1:1) first when surah 2 has no ayah-0 timing, then surah 2
    deck.currentTime = 10.6;
    deck.ontimeupdate?.();
    await vi.waitFor(() => {
      expect(getGaplessSurah).toHaveBeenCalledTimes(3);
    });
    expect(deck.src).toContain("/001.mp3");

    // Finish Bismillah (1:1 ends at 5000ms) -> transitions to surah 2 MP3
    deck.currentTime = 5.05;
    deck.ontimeupdate?.();
    await vi.waitFor(() => {
      expect(deck.src).toContain("/002.mp3");
    });

    controller.dispose();
  });

  it("repeats an ayah in-place by seeking back to its startMs", async () => {
    const deck = createFakeDeck();
    const surah1 = parseGaplessSurahTimings(1, {
      ayah_timings: {
        ayahs: [
          [1, 2000, 6000],
          [2, 6000, 10000],
        ],
      },
      word_timings: { duration_ms: 10500 },
    })!;

    const controller = createAudioController({
      surahs: SURAHS,
      reciterId: "Abu_Bakr_Ash-Shaatree_128kbps",
      getAudioBlobUrl: vi.fn(),
      getGaplessSurah: async () => ({
        url: "https://cdn.mp3quran.net/audio/abubakr-shatri/r1/001.mp3",
        fromCache: false,
        timings: surah1,
      }),
      createElement: () => deck,
    });

    controller.setRepeat(2);
    await controller.playAyah(1, 1);

    deck.currentTime = 6.02;
    deck.ontimeupdate?.();
    await Promise.resolve();
    await Promise.resolve();

    // Seeked back to ayah 1 start (2.0s) instead of advancing to ayah 2
    expect(deck.currentTime).toBe(2);
    controller.dispose();
  });

  it("downloads gapless surah MP3 + timings offline, reports status, and deletes cleanly", async () => {
    const store = new Map<string, Uint8Array>();
    const platform = {
      cacheGet: async (bucket: string, key: string) => store.get(`${bucket}:${key}`) ?? null,
      cachePut: async (bucket: string, key: string, bytes: Uint8Array) => {
        store.set(`${bucket}:${key}`, bytes);
      },
      cacheHas: async (bucket: string, key: string) => store.has(`${bucket}:${key}`),
      cacheDelete: async (bucket: string, key: string) => {
        store.delete(`${bucket}:${key}`);
      },
      cacheList: async (bucket: string) =>
        [...store.entries()]
          .filter(([k]) => k.startsWith(`${bucket}:`))
          .map(([k, v]) => ({ key: k.slice(bucket.length + 1), size: v.byteLength })),
    };

    const timingsJson = JSON.stringify({
      surahs: {
        "1": {
          ayah_timings: { ayahs: [[1, 0, 3000], [2, 3000, 6000]] },
          word_timings: { duration_ms: 6000 },
        },
      },
    });
    const fakeMp3 = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      const s = String(url);
      if (s.includes("/timings/")) {
        return new Response(timingsJson, { status: 200 });
      }
      return new Response(fakeMp3, {
        status: 200,
        headers: { "content-length": String(fakeMp3.byteLength) },
      });
    }) as unknown as typeof fetch;

    const service = createGaplessAudioService(platform, fetcher);
    const shatri = catalog.reciters.find((r) => r.id === "Abu_Bakr_Ash-Shaatree_128kbps")!;
    const progress: Array<[number, number]> = [];

    await service.downloadSurah(shatri, 1, undefined, (loaded, total) => progress.push([loaded, total]));
    expect(progress.length).toBeGreaterThan(0);
    expect(store.has(`audio:${gaplessSurahAudioCacheKey(shatri.id, 1)}`)).toBe(true);

    const status = await readAudioStatus(platform, shatri.subfolder, SURAHS);
    expect(status.bySurah.get(1)?.cached).toBe(2);
    expect(status.bySurah.get(1)?.bytes).toBe(fakeMp3.byteLength);
    expect(status.bySurah.get(2)?.cached).toBe(0);

    await deleteSurahAudio(platform, shatri.subfolder, SURAHS[0]);
    const afterDelete = await readAudioStatus(platform, shatri.subfolder, SURAHS);
    expect(afterDelete.bySurah.get(1)?.cached).toBe(0);
    expect(afterDelete.bytes).toBe(0);

    service.dispose();
  });
});
