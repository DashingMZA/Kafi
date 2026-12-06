import type { AyahKey, SurahInfo } from "../data/types";
import type { SilenceBounds } from "./audio-trim";
import type { GaplessSurahPayload, GaplessSurahTimings } from "./mp3quran-gapless";
import { claimPlaybackSession } from "../platform/audio-session";

export type RepeatCount = 1 | 2 | 3 | 5 | number;

export const REPEAT_OPTIONS: readonly RepeatCount[] = [1, 2, 3, 5, Infinity];
export const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

/**
 * How far playback runs before it stops or loops. "continue" plays on to the end of the Quran;
 * the others stay inside the surah, page or juz of the ayah being played, or inside a custom range.
 */
export type PlaybackScopeKind = "continue" | "surah" | "page" | "juz" | "custom";

export interface PlaybackScope {
  kind: PlaybackScopeKind;
  /** At the end of the range, start again from its first ayah instead of stopping. */
  loop: boolean;
  /** Bounds of a "custom" scope. */
  from?: AyahKey;
  to?: AyahKey;
}

export interface AyahRange {
  from: AyahKey;
  to: AyahKey;
}

export const DEFAULT_SCOPE: PlaybackScope = { kind: "continue", loop: false };

export interface AudioState {
  currentAyah: AyahKey | null;
  isPlaying: boolean;
  isLoading: boolean;
  /** The bismillah that opens a surah is playing, before the surah's first ayah. */
  isBismillah: boolean;
  reciterId: string;
  repeatCount: RepeatCount;
  scope: PlaybackScope;
  speed: number;
  talaqqi: boolean;
  isTalaqqiPause: boolean;
  fromCache: boolean;
  error: string | null;
}

export interface AudioElementLike {
  src: string;
  playbackRate: number;
  paused: boolean;
  muted?: boolean;
  playsInline?: boolean;
  ended?: boolean;
  preload?: string;
  currentTime?: number;
  duration?: number;
  onended: ((...args: never[]) => unknown) | null;
  onerror?: ((...args: never[]) => unknown) | null;
  ontimeupdate?: ((...args: never[]) => unknown) | null;
  onplaying?: ((...args: never[]) => unknown) | null;
  onpause?: ((...args: never[]) => unknown) | null;
  onloadedmetadata?: ((...args: never[]) => unknown) | null;
  onplay?: ((...args: never[]) => unknown) | null;
  load?: () => void;
  play(): Promise<void>;
  pause(): void;
}

export interface AudioControllerDeps {
  surahs: SurahInfo[];
  reciterId: string;
  getAudioBlobUrl: (
    reciterFolder: string,
    surah: number,
    ayah: number,
    signal?: AbortSignal,
  ) => Promise<{ url: string; fromCache: boolean }>;
  /**
   * Optional truly gapless surah-level audio + ayah/word timings (cdn.mp3quran.net).
   * When this returns a payload, the entire surah streams from a single audio element with
   * zero inter-ayah gaps.
   */
  getGaplessSurah?: (
    reciterId: string,
    surah: number,
    signal?: AbortSignal,
  ) => Promise<GaplessSurahPayload | null>;
  /** Bounds of the page or juz that contains an ayah (the surah is worked out from `surahs`). */
  resolveRange?: (kind: "page" | "juz", ayah: AyahKey) => AyahRange | null;
  createElement?: () => AudioElementLike;
  /**
   * Where the recitation starts and ends inside an audio file. When given, playback skips the
   * file's lead-in silence and moves on as soon as the recitation ends instead of on `ended`.
   */
  analyzeSilence?: (url: string, signal?: AbortSignal) => Promise<SilenceBounds | null>;
  /**
   * Seconds before the end of the recitation to start the next ayah, covering the output
   * latency of starting a second audio element (large on phone WebViews). The outgoing deck
   * keeps playing its trailing silence meanwhile, so nothing is cut. Defaults to 0.12 on touch
   * devices and 0 elsewhere.
   */
  handoverLeadS?: number;
  /**
   * Short silent clip played synchronously inside the first tap so iOS standalone PWAs keep
   * autoplay unlocked across the async fetch of timings / audio URLs.
   */
  unlockSrc?: string;
}

/** 0.1 s of silence as a 16-bit 22.05 kHz mono WAV data URI, for `unlockSrc` (iOS CoreAudio safe). */
export function silentWavDataUri(): string {
  const sampleRate = 22050;
  const samples = Math.round(sampleRate * 0.1);
  const dataBytes = samples * 2;
  const bytes = new Uint8Array(44 + dataBytes);
  const view = new DataView(bytes.buffer);
  const ascii = (at: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) bytes[at + i] = text.charCodeAt(i);
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byteRate
  view.setUint16(32, 2, true); // blockAlign
  view.setUint16(34, 16, true); // 16-bit signed (zeros = digital silence)
  ascii(36, "data");
  view.setUint32(40, dataBytes, true);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function defaultHandoverLead(): number {
  try {
    return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? 0.12 : 0;
  } catch {
    return 0;
  }
}

export interface AudioController {
  /** `withBismillah` recites the bismillah first; `stopAfterAyah` stops after this single ayah ends. */
  playAyah(surah: number, ayah: number, withBismillah?: boolean, stopAfterAyah?: boolean): Promise<void>;
  togglePlay(): void;
  pause(): void;
  /**
   * Ends listening: stops both decks, forgets the loaded ayah and clears `currentAyah`, so the
   * system media controls go away and the next play starts the ayah from its beginning.
   */
  stop(): void;
  next(): Promise<void>;
  prev(): Promise<void>;
  setReciter(id: string): void;
  setRepeat(count: RepeatCount): void;
  setScope(scope: PlaybackScope): void;
  setSpeed(rate: number): void;
  /** Current playback position in milliseconds for word-level highlighting. */
  getCurrentTimeMs(): number;
  getDurationMs(): number;
  seekToMs(ms: number): void;
  /**
   * How far into the loaded ayah the playhead is, 0 to 1, measured over the recitation itself
   * (lead-in and trailing silence excluded). 0 while a new ayah is still loading.
   */
  getProgress(): number;
  setTalaqqi(enabled: boolean): void;
  /**
   * Who takes the learner's turn in a talaqqi pause. With a gate, the pause lasts until the gate's
   * promise settles (it listens to the learner and ends early once the ayah is heard); without one,
   * the pause is as long as the ayah. The signal aborts when playback is paused or stopped.
   */
  setTalaqqiGate(gate: TalaqqiGate | null): void;
  subscribe(fn: (s: AudioState) => void): () => void;
  dispose(): void;
}

export type TalaqqiGate = (ayah: AyahKey, ayahMs: number, signal: AbortSignal) => Promise<void>;

export function parseAyahKey(key: AyahKey): { surah: number; ayah: number } {
  const [s, a] = key.split(":").map(Number);
  return { surah: s, ayah: a };
}

/** Orders ayah keys in reading order: negative when `a` comes before `b`. */
export function compareAyahKeys(a: AyahKey, b: AyahKey): number {
  const left = parseAyahKey(a);
  const right = parseAyahKey(b);
  return left.surah - right.surah || left.ayah - right.ayah;
}

export function nextAyah(
  surah: number,
  ayah: number,
  surahs: SurahInfo[],
): { surah: number; ayah: number } | null {
  const idx = surahs.findIndex((s) => s.number === surah);
  if (idx === -1) return null;
  const current = surahs[idx];
  if (ayah < current.ayahs) {
    return { surah, ayah: ayah + 1 };
  }
  const nextSurah = surahs[idx + 1];
  if (!nextSurah) return null;
  return { surah: nextSurah.number, ayah: 1 };
}

export function prevAyah(
  surah: number,
  ayah: number,
  surahs: SurahInfo[],
): { surah: number; ayah: number } | null {
  const idx = surahs.findIndex((s) => s.number === surah);
  if (idx === -1) return null;
  if (ayah > 1) {
    return { surah, ayah: ayah - 1 };
  }
  const prevSurah = surahs[idx - 1];
  if (!prevSurah) return null;
  return { surah: prevSurah.number, ayah: prevSurah.ayahs };
}

export function createAudioController(deps: AudioControllerDeps): AudioController {
  const makeAudio = (): AudioElementLike => {
    if (deps.createElement) return deps.createElement();
    const el = new Audio();
    el.preload = "auto";
    (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
    el.setAttribute("playsinline", "");
    el.setAttribute("webkit-playsinline", "");
    return el;
  };
  let audio: AudioElementLike = makeAudio();
  const secondAudio = makeAudio();
  // Tests that pass a single shared mock instance via `createElement: () => fakeAudio` get single-deck mode.
  let standby: AudioElementLike | null = secondAudio !== audio ? secondAudio : null;
  const listeners = new Set<(s: AudioState) => void>();
  const unlocked = new WeakSet<AudioElementLike>();
  const unlocking = new WeakSet<AudioElementLike>();

  /**
   * Only the active deck may start playing. A deck that starts on its own (iOS resuming the
   * element it last saw playing from the lock screen or notification) is silenced at once, so two
   * ayahs never sound together.
   */
  const guardDeck = (deck: AudioElementLike): void => {
    deck.onplay = () => {
      if (unlocking.has(deck)) return;
      if (deck !== audio && !disposed) deck.pause();
    };
  };

  /**
   * Synchronously unlocks one audio deck inside the user tap before any async fetch,
   * so iOS standalone PWAs allow `play()` to succeed after timings / audio URLs resolve.
   *
   * Never calls `play()` on both `audio` and `standby` in the same tick: iOS WebKit only allows
   * one active HTMLMediaElement session at a time, so starting `standby` immediately interrupts
   * `audio` and invalidates its user-gesture unlock.
   */
  function unlockDecks(skipPrimary = false): void {
    const src = deps.unlockSrc;
    if (!src) return;
    const deck = skipPrimary ? standby : audio;
    if (!deck || unlocked.has(deck) || !deck.paused) return;
    if (deck === standby && standbyReady) return;
    unlocked.add(deck);
    unlocking.add(deck);
    // Do NOT set `deck.muted = true`: iOS Standalone PWA allows muted play() without a user
    // gesture, so a muted play() does NOT unlock subsequent unmuted audio playback.
    // `unlockSrc` is already digital silence (all 16-bit PCM samples = 0).
    deck.muted = false;
    deck.src = src;
    const p = deck.play();
    if (p && typeof p.then === "function") {
      void p.then(
        () => {
          unlocking.delete(deck);
          if (deck.src === src) {
            deck.pause();
          }
        },
        () => {
          unlocking.delete(deck);
          if (deck.src === src) {
            // Unlock itself failed or was aborted before real audio replaced it: retry on next tap.
            unlocked.delete(deck);
          }
        },
      );
    } else {
      unlocking.delete(deck);
    }
  }

  /** Plays a deck, retrying once if swapping `src` right after the silent unlock triggered AbortError. */
  async function playDeckSafely(deck: AudioElementLike): Promise<void> {
    try {
      await deck.play();
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        await deck.play();
        return;
      }
      throw err;
    }
  }

  function markLockedIfNotAllowed(deck: AudioElementLike, err: unknown): void {
    if (err instanceof Error && err.name === "NotAllowedError") {
      unlocked.delete(deck);
    }
  }

  let state: AudioState = {
    currentAyah: null,
    isPlaying: false,
    isLoading: false,
    isBismillah: false,
    reciterId: deps.reciterId,
    repeatCount: 1,
    scope: DEFAULT_SCOPE,
    speed: 1,
    talaqqi: false,
    isTalaqqiPause: false,
    fromCache: false,
    error: null,
  };

  let requestSeq = 0;
  let remainingRepeats = 0;
  let stopAfterCurrentAyah = false;
  let loadedKey: string | null = null;
  let standbyReady: {
    key: string;
    surah: number;
    ayah: number;
    withBismillah: boolean;
    fromCache: boolean;
  } | null = null;
  let currentAbort: AbortController | null = null;
  let prefetchAbort: AbortController | null = null;
  let talaqqiTimer: ReturnType<typeof setTimeout> | null = null;
  let talaqqiGate: TalaqqiGate | null = null;
  let talaqqiAbort: AbortController | null = null;
  let endTimer: ReturnType<typeof setTimeout> | null = null;
  let gaplessTimer: ReturnType<typeof setInterval> | null = null;
  let gapless: {
    reciterId: string;
    surah: number;
    timings: GaplessSurahTimings;
    fromCache: boolean;
    ayah: number;
    inBismillah: boolean;
    /** When a surah recording lacks an embedded ayah-0 bismillah, we play 1:1 from the same reciter first. */
    bismillahFor?: { surah: number; ayah: number; stopAfterAyah: boolean } | null;
    handlingBoundary: boolean;
    pendingSeekSec: number | null;
  } | null = null;
  let disposed = false;
  guardDeck(audio);
  if (standby) guardDeck(standby);
  const bounds = new Map<string, SilenceBounds>();
  const handoverLead = deps.handoverLeadS ?? defaultHandoverLead();

  function clearEndTimer(): void {
    if (endTimer !== null) {
      clearTimeout(endTimer);
      endTimer = null;
    }
  }

  function clearGaplessTimer(): void {
    if (gaplessTimer !== null) {
      clearInterval(gaplessTimer);
      gaplessTimer = null;
    }
  }

  function boundsOf(deck: AudioElementLike): SilenceBounds | undefined {
    return deck.src ? bounds.get(deck.src) : undefined;
  }

  async function learnBounds(url: string, signal?: AbortSignal): Promise<SilenceBounds | null> {
    if (!deps.analyzeSilence) return null;
    const known = bounds.get(url);
    if (known) return known;
    const found = await deps.analyzeSilence(url, signal).catch(() => null);
    if (found) {
      bounds.set(url, found);
      if (bounds.size > 64) {
        const oldest = bounds.keys().next().value;
        if (oldest !== undefined) bounds.delete(oldest);
      }
    }
    return found;
  }

  /** Moves a deck past its file's lead-in silence. */
  function skipLeadIn(deck: AudioElementLike): void {
    const b = boundsOf(deck);
    if (!b || b.start <= 0 || typeof deck.currentTime !== "number") return;
    if (deck.currentTime < b.start - 0.02) deck.currentTime = b.start;
  }

  /**
   * Runs `onEnd` once, when the recitation in `deck` finishes: at the end of the audible part
   * when its silence bounds are known (so the next ayah starts without the trailing gap), or on
   * `ended` otherwise.
   */
  function bindEnd(deck: AudioElementLike, onEnd: () => void): void {
    clearEndTimer();
    let fired = false;
    const fire = () => {
      if (fired || disposed) return;
      fired = true;
      clearEndTimer();
      deck.ontimeupdate = null;
      deck.onplaying = null;
      deck.onpause = null;
      onEnd();
    };
    // Re-armed from every timeupdate/playing so the timer tracks the real playhead even when a
    // phone WebView fires timeupdate late or irregularly.
    const arm = () => {
      if (fired || deck.paused || deck !== audio) return;
      const b = boundsOf(deck);
      if (!b || typeof deck.currentTime !== "number") return;
      // Only lead into the next ayah; a repeat or talaqqi pause replays from this same deck.
      const lead = remainingRepeats === 0 && !state.talaqqi ? handoverLead : 0;
      // Files recorded with room tone up to the last sample (Ash-Shatri, for one) have no tail
      // to skip, but still need the lead, or the next deck's start-up latency is heard as a gap.
      if (lead === 0 && b.end >= b.duration - 0.05) return;
      const remaining = (b.end - lead - deck.currentTime) / (state.speed || 1);
      if (remaining > 2) return;
      clearEndTimer();
      endTimer = setTimeout(
        () => {
          endTimer = null;
          if (!deck.paused && deck === audio) fire();
        },
        Math.max(0, remaining * 1000 - 10),
      );
    };
    deck.onended = fire;
    deck.onpause = () => {
      // The system paused the ayah that is playing (headphones unplugged, a call, another app
      // taking the audio): show it as paused instead of leaving the controls stuck on playing.
      if (fired || disposed || deck !== audio || !deck.paused || deck.ended || !state.isPlaying) return;
      clearEndTimer();
      state = { ...state, isPlaying: false };
      emit();
    };
    deck.ontimeupdate = arm;
    deck.onplaying = () => {
      skipLeadIn(deck);
      arm();
    };
  }

  function clearStandby(): void {
    standbyReady = null;
    if (standby) {
      standby.onended = null;
      standby.ontimeupdate = null;
      standby.onplaying = null;
      standby.onpause = null;
      standby.onloadedmetadata = null;
      standby.pause();
    }
  }

  function clearTalaqqiTimer(): void {
    if (talaqqiTimer !== null) {
      clearTimeout(talaqqiTimer);
      talaqqiTimer = null;
    }
    if (talaqqiAbort) {
      talaqqiAbort.abort();
      talaqqiAbort = null;
    }
  }

  function emit(): void {
    const snapshot: AudioState = { ...state };
    for (const fn of listeners) {
      fn(snapshot);
    }
  }

  function abortInFlight(): void {
    if (currentAbort) {
      currentAbort.abort();
      currentAbort = null;
    }
    if (prefetchAbort) {
      prefetchAbort.abort();
      prefetchAbort = null;
    }
  }

  function prefetchNextTwo(
    surah: number,
    ayah: number,
    reciterId: string,
    withBismillah = false,
  ): void {
    const controller = new AbortController();
    prefetchAbort = controller;
    clearStandby();

    const firstTarget = withBismillah
      ? { surah, ayah, bismillah: false }
      : followingAyah(surah, ayah);
    if (!firstTarget) return;

    const firstKey = `${reciterId}:${firstTarget.surah}:${firstTarget.ayah}:${firstTarget.bismillah ? 1 : 0}`;
    const audioSurah = firstTarget.bismillah ? 1 : firstTarget.surah;
    const audioAyah = firstTarget.bismillah ? 1 : firstTarget.ayah;

    void deps
      .getAudioBlobUrl(reciterId, audioSurah, audioAyah, controller.signal)
      .then(async ({ url, fromCache }) => {
        await learnBounds(url, controller.signal);
        if (disposed || controller.signal.aborted || !standby) return;
        const deck = standby;
        deck.preload = "auto";
        // Seeking before metadata is ignored on iOS, so skip the lead-in once it has loaded.
        deck.onloadedmetadata = () => skipLeadIn(deck);
        deck.src = url;
        deck.playbackRate = state.speed;
        deck.load?.();
        skipLeadIn(deck);
        standbyReady = {
          key: firstKey,
          surah: firstTarget.surah,
          ayah: firstTarget.ayah,
          withBismillah: firstTarget.bismillah,
          fromCache,
        };
      })
      .catch(() => {});

    const second = nextAyah(firstTarget.surah, firstTarget.ayah, deps.surahs);
    if (second) {
      void deps
        .getAudioBlobUrl(reciterId, second.surah, second.ayah, controller.signal)
        .catch(() => {});
    }
  }

  /** The range the current scope confines `ayah` to, or null when playback is not confined. */
  function rangeFor(ayah: AyahKey): AyahRange | null {
    const { scope } = state;
    switch (scope.kind) {
      case "continue":
        return null;
      case "surah": {
        const { surah } = parseAyahKey(ayah);
        const info = deps.surahs.find((s) => s.number === surah);
        return info ? { from: `${surah}:1`, to: `${surah}:${info.ayahs}` } : null;
      }
      case "custom":
        return scope.from && scope.to ? { from: scope.from, to: scope.to } : null;
      default:
        return deps.resolveRange?.(scope.kind, ayah) ?? null;
    }
  }

  /**
   * The ayah that follows `ayah` under the current scope, or null when playback should stop.
   * `bismillah` is set when it starts a new surah (other than Al-Fatihah, which includes it, and
   * At-Tawbah, which has none), so the bismillah is recited between surahs.
   */
  function followingAyah(
    surah: number,
    ayah: number,
  ): { surah: number; ayah: number; bismillah: boolean } | null {
    const range = rangeFor(`${surah}:${ayah}`);
    const next = nextAyah(surah, ayah, deps.surahs);
    let target: { surah: number; ayah: number } | null;
    let wrapped = false;
    if (!range) {
      target = next;
    } else if (next && compareAyahKeys(`${next.surah}:${next.ayah}`, range.to) <= 0) {
      target = next;
    } else if (state.scope.loop) {
      target = parseAyahKey(range.from);
      wrapped = true;
    } else {
      target = null;
    }
    if (!target) return null;
    const opensSurah = target.ayah === 1 && target.surah !== 1 && target.surah !== 9;
    // Looping a hand-picked range does not recite a bismillah at each wrap.
    const bismillah = opensSurah && !(wrapped && state.scope.kind === "custom");
    return { ...target, bismillah };
  }

  async function handleEnded(seq: number, surah: number, ayah: number): Promise<void> {
    if (disposed || seq !== requestSeq) return;

    if (state.talaqqi) {
      const rawDur =
        typeof audio.duration === "number" && Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration / state.speed
          : 3;
      const delayMs = Math.min(Math.max(Math.round(rawDur * 1000), 1500), 30000);
      state = { ...state, isTalaqqiPause: true };
      emit();
      clearTalaqqiTimer();
      const gate = talaqqiGate;
      if (gate) {
        const abort = new AbortController();
        talaqqiAbort = abort;
        try {
          await gate(`${surah}:${ayah}`, Math.round(rawDur * 1000), abort.signal);
        } catch {
          // A gate that fails still hands the turn back to the reciter.
        }
        if (talaqqiAbort === abort) talaqqiAbort = null;
        if (abort.signal.aborted) return;
      } else {
        await new Promise<void>((resolve) => {
          talaqqiTimer = setTimeout(() => {
            talaqqiTimer = null;
            resolve();
          }, delayMs);
        });
      }
      if (disposed || seq !== requestSeq) return;
      state = { ...state, isTalaqqiPause: false };
      emit();
    }

    if (remainingRepeats > 0) {
      if (remainingRepeats !== Infinity) {
        remainingRepeats -= 1;
      }
      if (typeof audio.currentTime === "number") {
        audio.currentTime = boundsOf(audio)?.start ?? 0;
      }
      bindEnd(audio, () => void handleEnded(seq, surah, ayah));
      audio.playbackRate = state.speed;
      try {
        await playDeckSafely(audio);
      } catch (err) {
        if (disposed || seq !== requestSeq) return;
        state = {
          ...state,
          isPlaying: false,
          error: err instanceof Error ? err.message : "Gagal memutar audio",
        };
        emit();
      }
      return;
    }

    if (stopAfterCurrentAyah) {
      stopAfterCurrentAyah = false;
      clearEndTimer();
      audio.pause();
      state = { ...state, isPlaying: false };
      emit();
      return;
    }

    const next = followingAyah(surah, ayah);
    if (next) {
      await advanceTo(next.surah, next.ayah, next.bismillah);
    } else {
      clearEndTimer();
      audio.pause();
      state = { ...state, isPlaying: false };
      emit();
    }
  }

  async function handleBismillahEnded(seq: number, surah: number, ayah: number): Promise<void> {
    if (disposed || seq !== requestSeq) return;
    await advanceTo(surah, ayah, false);
  }

  /**
   * Swaps to the preloaded standby deck synchronously when ready for gapless transitions,
   * falling back to `playAyah` if the standby deck is not yet buffered.
   */
  async function advanceTo(surah: number, ayah: number, withBismillah: boolean): Promise<void> {
    const expectedKey = `${state.reciterId}:${surah}:${ayah}:${withBismillah ? 1 : 0}`;
    if (standby && standbyReady && standbyReady.key === expectedKey) {
      const seq = ++requestSeq;
      const ready = standbyReady;
      standbyReady = null;

      // The outgoing deck is left running through its trailing silence until the next one is
      // audible (prefetchNextTwo pauses it), so the start-up latency of play() is not heard.
      const prev = audio;
      prev.onended = null;
      prev.ontimeupdate = null;
      prev.onplaying = null;
      prev.onpause = null;
      prev.onloadedmetadata = null;
      audio = standby;
      standby = prev;
      skipLeadIn(audio);

      remainingRepeats = withBismillah
        ? 0
        : state.repeatCount === Infinity
          ? Infinity
          : Math.max(0, state.repeatCount - 1);

      audio.playbackRate = state.speed;
      unlocking.delete(audio);
      audio.muted = false;
      bindEnd(audio, () => {
        if (withBismillah) void handleBismillahEnded(seq, surah, ayah);
        else void handleEnded(seq, surah, ayah);
      });

      const playPromise = audio.play();
      loadedKey = `${state.reciterId}:${surah}:${ayah}`;
      state = {
        ...state,
        currentAyah: `${surah}:${ayah}`,
        isLoading: false,
        isPlaying: true,
        isBismillah: withBismillah,
        isTalaqqiPause: false,
        fromCache: ready.fromCache,
        error: null,
      };
      emit();

      try {
        await playPromise;
        if (disposed || seq !== requestSeq) {
          audio.pause();
          return;
        }
        prefetchNextTwo(surah, ayah, state.reciterId, withBismillah);
      } catch (err) {
        markLockedIfNotAllowed(audio, err);
        if (disposed || seq !== requestSeq) return;
        state = {
          ...state,
          isLoading: false,
          isPlaying: false,
          error: err instanceof Error ? err.message : "Gagal memutar audio",
        };
        emit();
      }
      return;
    }

    await playAyah(surah, ayah, withBismillah);
  }

  async function handleGaplessAyahBoundary(seq: number, fromEnded = false): Promise<void> {
    if (disposed || seq !== requestSeq || !gapless || gapless.handlingBoundary) return;
    const g = gapless;
    const curTiming = g.timings.byAyah.get(g.ayah);
    if (!curTiming) return;

    // Separate same-reciter Bismillah (1:1) finished -> immediately start the target surah's ayah 1.
    if (g.bismillahFor) {
      const target = g.bismillahFor;
      g.bismillahFor = null;
      g.handlingBoundary = true;
      clearGaplessTimer();
      await playAyah(target.surah, target.ayah, false, target.stopAfterAyah);
      return;
    }

    // Fast path: seamless continuous advance within the same surah — never pause or seek.
    // Skip when `fromEnded` is true (MP3 already finished; Android background timer throttling
    // may have left `g.ayah` behind the last ayah, so we must advance to the next surah instead
    // of leaving an ended <audio> element silent).
    if (!fromEnded && !audio.ended && !state.talaqqi && remainingRepeats === 0 && !stopAfterCurrentAyah) {
      const tMs =
        typeof audio.currentTime === "number" && Number.isFinite(audio.currentTime)
          ? audio.currentTime * 1000
          : curTiming.endMs;
      let advanced = false;
      while (true) {
        const next = followingAyah(g.surah, g.ayah);
        if (
          !next ||
          next.surah !== g.surah ||
          next.ayah !== g.ayah + 1 ||
          !g.timings.byAyah.has(next.ayah)
        ) {
          break;
        }
        g.ayah = next.ayah;
        g.inBismillah = false;
        advanced = true;
        const nt = g.timings.byAyah.get(g.ayah)!;
        if (tMs < nt.endMs - 20) break;
      }
      if (advanced) {
        loadedKey = `${g.reciterId}:${g.surah}:${g.ayah}`;
        remainingRepeats =
          state.repeatCount === Infinity ? Infinity : Math.max(0, state.repeatCount - 1);
        state = {
          ...state,
          currentAyah: `${g.surah}:${g.ayah}`,
          isBismillah: false,
        };
        emit();
        return;
      }
    }

    // If the surah MP3 genuinely ended while background throttling lagged `g.ayah` behind the
    // final ayah of this surah, fast-forward `g.ayah` to the surah's last ayah so `followingAyah`
    // transitions cleanly to the next surah (or ends the scope).
    if (fromEnded && !state.talaqqi && remainingRepeats === 0 && !stopAfterCurrentAyah) {
      const lastOrdered = g.timings.ordered[g.timings.ordered.length - 1];
      if (lastOrdered && g.ayah < lastOrdered.ayah) {
        let cur = g.ayah;
        while (cur < lastOrdered.ayah) {
          const step = followingAyah(g.surah, cur);
          if (!step || step.surah !== g.surah) break;
          cur = step.ayah;
        }
        g.ayah = cur;
      }
    }

    g.handlingBoundary = true;
    clearGaplessTimer();

    try {
      if (state.talaqqi) {
        audio.pause();
        const ayahMs = Math.max(500, (curTiming.endMs - curTiming.startMs) / (state.speed || 1));
        const delayMs = Math.min(Math.max(Math.round(ayahMs), 1500), 30000);
        state = { ...state, isTalaqqiPause: true };
        emit();
        clearTalaqqiTimer();
        const gate = talaqqiGate;
        if (gate) {
          const abort = new AbortController();
          talaqqiAbort = abort;
          try {
            await gate(`${g.surah}:${g.ayah}`, Math.round(ayahMs), abort.signal);
          } catch {
            // A gate that fails still hands the turn back to the reciter.
          }
          if (talaqqiAbort === abort) talaqqiAbort = null;
          if (abort.signal.aborted) return;
        } else {
          await new Promise<void>((resolve) => {
            talaqqiTimer = setTimeout(() => {
              talaqqiTimer = null;
              resolve();
            }, delayMs);
          });
        }
        if (disposed || seq !== requestSeq || gapless !== g) return;
        state = { ...state, isTalaqqiPause: false };
        emit();
      }

      if (remainingRepeats > 0) {
        if (remainingRepeats !== Infinity) {
          remainingRepeats -= 1;
        }
        if (typeof audio.currentTime === "number") {
          audio.currentTime = curTiming.startMs / 1000;
        }
        g.handlingBoundary = false;
        bindGapless(seq);
        audio.playbackRate = state.speed;
        await playDeckSafely(audio);
        return;
      }

      if (stopAfterCurrentAyah) {
        stopAfterCurrentAyah = false;
        audio.pause();
        g.handlingBoundary = false;
        state = { ...state, isPlaying: false };
        emit();
        return;
      }

      const next = followingAyah(g.surah, g.ayah);
      if (next) {
        if (next.surah === g.surah && g.timings.byAyah.has(next.ayah)) {
          const nextTiming = g.timings.byAyah.get(next.ayah)!;
          g.ayah = next.ayah;
          g.inBismillah = false;
          loadedKey = `${g.reciterId}:${g.surah}:${next.ayah}`;
          remainingRepeats =
            state.repeatCount === Infinity ? Infinity : Math.max(0, state.repeatCount - 1);
          if (typeof audio.currentTime === "number") {
            const curMs = audio.currentTime * 1000;
            // Only seek if we wrapped/jumped or paused for talaqqi outside the next ayah's start.
            if (Math.abs(curMs - nextTiming.startMs) > 250) {
              audio.currentTime = nextTiming.startMs / 1000;
            }
          }
          g.handlingBoundary = false;
          state = {
            ...state,
            currentAyah: `${g.surah}:${next.ayah}`,
            isBismillah: false,
            isPlaying: true,
          };
          emit();
          bindGapless(seq);
          if (audio.paused) {
            audio.playbackRate = state.speed;
            await playDeckSafely(audio);
          }
        } else {
          g.handlingBoundary = false;
          await playAyah(next.surah, next.ayah, next.bismillah);
        }
      } else {
        audio.pause();
        g.handlingBoundary = false;
        state = { ...state, isPlaying: false };
        emit();
      }
    } catch (err) {
      if (disposed || seq !== requestSeq) return;
      g.handlingBoundary = false;
      state = {
        ...state,
        isPlaying: false,
        error: err instanceof Error ? err.message : "Gagal memutar audio",
      };
      emit();
    }
  }

  function bindGapless(seq: number): void {
    clearEndTimer();
    clearGaplessTimer();
    const deck = audio;

    const check = () => {
      if (disposed || seq !== requestSeq || !gapless || gapless.handlingBoundary || deck !== audio || deck.paused) {
        return;
      }
      const tMs = typeof deck.currentTime === "number" && Number.isFinite(deck.currentTime)
        ? deck.currentTime * 1000
        : 0;
      const curTiming = gapless.timings.byAyah.get(gapless.ayah);
      if (!curTiming) return;

      if (gapless.inBismillah) {
        if (tMs >= curTiming.startMs - 20) {
          gapless.inBismillah = false;
          state = { ...state, isBismillah: false };
          emit();
        }
        return;
      }

      if (tMs >= curTiming.endMs - 20) {
        void handleGaplessAyahBoundary(seq);
      }
    };

    deck.ontimeupdate = check;
    deck.onplaying = () => {
      if (gapless && gapless.pendingSeekSec !== null && typeof deck.currentTime === "number") {
        const targetSec = gapless.pendingSeekSec;
        gapless.pendingSeekSec = null;
        if (Math.abs(deck.currentTime - targetSec) > 0.35) {
          try {
            deck.currentTime = targetSec;
          } catch {
            // Not seekable yet.
          }
        }
      }
      check();
    };
    deck.onended = () => {
      if (disposed || seq !== requestSeq || !gapless || deck !== audio) return;
      void handleGaplessAyahBoundary(seq, true);
    };
    deck.onpause = () => {
      if (
        disposed ||
        seq !== requestSeq ||
        !gapless ||
        gapless.handlingBoundary ||
        deck !== audio ||
        !deck.paused ||
        deck.ended ||
        !state.isPlaying
      ) {
        return;
      }
      clearGaplessTimer();
      state = { ...state, isPlaying: false };
      emit();
    };
    gaplessTimer = setInterval(check, 60);
  }

  async function playAyah(
    surah: number,
    ayah: number,
    withBismillah = false,
    stopAfterAyah = false,
  ): Promise<void> {
    if (disposed) return;
    claimPlaybackSession();
    unlockDecks();

    const seq = ++requestSeq;
    stopAfterCurrentAyah = stopAfterAyah;
    clearTalaqqiTimer();
    clearEndTimer();
    clearGaplessTimer();
    abortInFlight();

    const abort = new AbortController();
    currentAbort = abort;

    const reciterId = state.reciterId;

    // Try truly gapless surah-level playback first when available for this reciter.
    if (deps.getGaplessSurah) {
      const reuseSameSurah =
        gapless !== null &&
        gapless.reciterId === reciterId &&
        gapless.surah === surah &&
        Boolean(audio.src) &&
        gapless.timings.byAyah.has(ayah);

      let payload: GaplessSurahPayload | null = null;
      if (!reuseSameSurah) {
        // Do not pause while the silent iOS unlock clip is in flight — pausing aborts the unlock.
        if (!unlocking.has(audio)) audio.pause();
        loadedKey = null;
        gapless = null;
        state = {
          ...state,
          currentAyah: `${surah}:${ayah}`,
          isLoading: true,
          isPlaying: false,
          isBismillah: withBismillah,
          isTalaqqiPause: false,
          error: null,
        };
        emit();
        try {
          payload = await deps.getGaplessSurah(reciterId, surah, abort.signal);
        } catch (err) {
          if (disposed || seq !== requestSeq || abort.signal.aborted) return;
          state = {
            ...state,
            isLoading: false,
            isPlaying: false,
            error: err instanceof Error ? err.message : "Gagal memuat audio murottal",
          };
          emit();
          return;
        }
        if (disposed || seq !== requestSeq || abort.signal.aborted) return;
      }

      const activeTimings = reuseSameSurah ? gapless!.timings : payload?.timings ?? null;
      const targetTiming = activeTimings?.byAyah.get(ayah) ?? null;
      if (activeTimings && targetTiming) {
        // When starting a surah (other than Al-Fatihah / At-Tawbah) and this surah's MP3 has no
        // embedded ayah-0 bismillah, play 1:1 (Al-Fatihah ayah 1) from the SAME reciter first.
        if (withBismillah && ayah === 1 && surah !== 1 && surah !== 9 && activeTimings.bismillahStartMs === null) {
          const fatihah = await deps.getGaplessSurah(reciterId, 1, abort.signal).catch(() => null);
          if (disposed || seq !== requestSeq || abort.signal.aborted) return;
          const bTiming = fatihah?.timings.byAyah.get(1) ?? null;
          if (fatihah && bTiming) {
            const bStartSec = bTiming.startMs / 1000;
            remainingRepeats = 0;
            standby?.pause();
            const deck = audio;
            unlocking.delete(deck);
            deck.muted = false;
            deck.onloadedmetadata = () => {
              try {
                if (typeof deck.currentTime === "number" && Math.abs(deck.currentTime - bStartSec) > 0.25) {
                  deck.currentTime = bStartSec;
                }
                if (gapless) gapless.pendingSeekSec = null;
              } catch {
                // Not seekable yet; onplaying will retry.
              }
            };
            deck.src = fatihah.url;
            gapless = {
              reciterId,
              surah: 1,
              timings: fatihah.timings,
              fromCache: fatihah.fromCache,
              ayah: 1,
              inBismillah: false,
              bismillahFor: { surah, ayah, stopAfterAyah },
              handlingBoundary: false,
              pendingSeekSec: bStartSec > 0.25 ? bStartSec : null,
            };
            deck.playbackRate = state.speed;
            bindGapless(seq);
            try {
              await playDeckSafely(deck);
              if (disposed || seq !== requestSeq || abort.signal.aborted) {
                deck.pause();
                clearGaplessTimer();
                return;
              }
              loadedKey = `${reciterId}:${surah}:${ayah}`;
              state = {
                ...state,
                currentAyah: `${surah}:${ayah}`,
                isLoading: false,
                isPlaying: true,
                isBismillah: true,
                isTalaqqiPause: false,
                fromCache: fatihah.fromCache,
                error: null,
              };
              emit();
            } catch (err) {
              markLockedIfNotAllowed(deck, err);
              if (disposed || seq !== requestSeq || abort.signal.aborted) return;
              clearGaplessTimer();
              state = {
                ...state,
                isLoading: false,
                isPlaying: false,
                error: err instanceof Error ? err.message : "Gagal memuat audio murottal",
              };
              emit();
            }
            return;
          }
        }

        const playBismillah =
          withBismillah && ayah === 1 && activeTimings.bismillahStartMs !== null;
        const startSec =
          (playBismillah ? activeTimings.bismillahStartMs! : targetTiming.startMs) / 1000;

        remainingRepeats = stopAfterAyah
          ? 0
          : state.repeatCount === Infinity
            ? Infinity
            : Math.max(0, state.repeatCount - 1);

        standby?.pause();
        const deck = audio;
        unlocking.delete(deck);
        deck.muted = false;
        const needSeek = startSec > 0.25;
        if (!reuseSameSurah && payload) {
          deck.onloadedmetadata = () => {
            try {
              if (typeof deck.currentTime === "number" && Math.abs(deck.currentTime - startSec) > 0.25) {
                deck.currentTime = startSec;
              }
              if (gapless) gapless.pendingSeekSec = null;
            } catch {
              // Not seekable yet; onplaying will retry.
            }
          };
          // Do not call `deck.load()` or seek before metadata (`readyState === 0`) on a freshly
          // assigned `src`: on iOS WebKit PWA, `load()` + premature seek can stall `play()`.
          deck.src = payload.url;
          const readyState = (deck as { readyState?: number }).readyState;
          if (typeof deck.currentTime === "number" && (readyState === undefined || readyState >= 1)) {
            try {
              deck.currentTime = startSec;
            } catch {
              // Will seek in onloadedmetadata / onplaying once metadata arrives.
            }
          }
        } else {
          deck.onloadedmetadata = null;
          try {
            if (typeof deck.currentTime === "number") {
              deck.currentTime = startSec;
            }
          } catch {
            // Will seek in onplaying.
          }
        }

        gapless = {
          reciterId,
          surah,
          timings: activeTimings,
          fromCache: reuseSameSurah ? gapless!.fromCache : payload!.fromCache,
          ayah,
          inBismillah: playBismillah,
          handlingBoundary: false,
          pendingSeekSec: !reuseSameSurah && needSeek ? startSec : null,
        };
        deck.playbackRate = state.speed;
        bindGapless(seq);

        try {
          await playDeckSafely(deck);
          if (disposed || seq !== requestSeq || abort.signal.aborted) {
            deck.pause();
            clearGaplessTimer();
            return;
          }
          loadedKey = `${reciterId}:${surah}:${ayah}`;
          state = {
            ...state,
            currentAyah: `${surah}:${ayah}`,
            isLoading: false,
            isPlaying: true,
            isBismillah: playBismillah,
            isTalaqqiPause: false,
            fromCache: gapless.fromCache,
            error: null,
          };
          emit();
        } catch (err) {
          markLockedIfNotAllowed(deck, err);
          if (disposed || seq !== requestSeq || abort.signal.aborted) return;
          clearGaplessTimer();
          state = {
            ...state,
            isLoading: false,
            isPlaying: false,
            error: err instanceof Error ? err.message : "Gagal memuat audio murottal",
          };
          emit();
        }
        return;
      }
      // Fall through to ayah-by-ayah if this reciter has no gapless payload.
      gapless = null;
    }

    if (!unlocking.has(audio)) audio.pause();
    loadedKey = null;
    // The bismillah plays once; single-ayah review plays once; normal playback uses repeatCount.
    remainingRepeats = withBismillah || stopAfterAyah
      ? 0
      : state.repeatCount === Infinity
        ? Infinity
        : Math.max(0, state.repeatCount - 1);

    state = {
      ...state,
      currentAyah: `${surah}:${ayah}`,
      isLoading: true,
      isPlaying: false,
      isBismillah: withBismillah,
      isTalaqqiPause: false,
      error: null,
    };
    emit();

    try {
      // Al-Fatihah's first ayah is the bismillah, so every reciter has it as 1:1.
      const { url, fromCache } = await deps.getAudioBlobUrl(
        reciterId,
        withBismillah ? 1 : surah,
        withBismillah ? 1 : ayah,
        abort.signal,
      );

      if (disposed || seq !== requestSeq || abort.signal.aborted) {
        return;
      }

      if (deps.analyzeSilence) {
        await learnBounds(url, abort.signal);
        if (disposed || seq !== requestSeq || abort.signal.aborted) {
          return;
        }
      }

      standby?.pause();
      const deck = audio;
      unlocking.delete(deck);
      deck.muted = false;
      deck.onloadedmetadata = () => skipLeadIn(deck);
      audio.src = url;
      audio.playbackRate = state.speed;
      skipLeadIn(audio);
      bindEnd(audio, () => {
        if (withBismillah) void handleBismillahEnded(seq, surah, ayah);
        else void handleEnded(seq, surah, ayah);
      });

      await playDeckSafely(audio);

      if (disposed || seq !== requestSeq || abort.signal.aborted) {
        audio.pause();
        return;
      }

      loadedKey = `${reciterId}:${surah}:${ayah}`;
      state = {
        ...state,
        isLoading: false,
        isPlaying: true,
        fromCache,
        error: null,
      };
      emit();

      prefetchNextTwo(surah, ayah, reciterId, withBismillah);
    } catch (err) {
      markLockedIfNotAllowed(audio, err);
      if (disposed || seq !== requestSeq || abort.signal.aborted) {
        return;
      }
      state = {
        ...state,
        isLoading: false,
        isPlaying: false,
        error: err instanceof Error ? err.message : "Gagal memuat audio murottal",
      };
      emit();
    }
  }

  function pause(): void {
    clearTalaqqiTimer();
    clearEndTimer();
    clearGaplessTimer();
    if (state.isLoading || state.isTalaqqiPause) {
      requestSeq += 1;
      abortInFlight();
    }
    audio.pause();
    if (!standbyReady) standby?.pause();
    if (state.isPlaying || state.isLoading || state.isTalaqqiPause) {
      state = { ...state, isPlaying: false, isLoading: false, isTalaqqiPause: false };
      emit();
    }
  }

  function stop(): void {
    if (disposed) return;
    requestSeq += 1;
    clearTalaqqiTimer();
    clearEndTimer();
    clearGaplessTimer();
    abortInFlight();
    clearStandby();
    audio.pause();
    loadedKey = null;
    gapless = null;
    remainingRepeats = 0;
    try {
      if (typeof audio.currentTime === "number") audio.currentTime = 0;
    } catch {
      // Not seekable yet.
    }
    state = {
      ...state,
      currentAyah: null,
      isPlaying: false,
      isLoading: false,
      isBismillah: false,
      isTalaqqiPause: false,
      error: null,
    };
    emit();
  }

  function togglePlay(): void {
    if (disposed) return;
    if (state.isPlaying || state.isLoading) {
      pause();
      return;
    }
    if (!state.currentAyah) return;
    const expectedKey = `${state.reciterId}:${state.currentAyah}`;
    if (audio.src && loadedKey === expectedKey) {
      claimPlaybackSession();
      // Only unlock standby when playing ayah-by-ayah; gapless mode never uses standby.
      if (!gapless) unlockDecks(true);
      const seq = requestSeq;
      if (standby && !standby.paused) standby.pause();
      if (gapless) bindGapless(seq);
      unlocking.delete(audio);
      audio.muted = false;
      audio.playbackRate = state.speed;
      const playPromise = audio.play();
      unlocked.add(audio);
      state = { ...state, isPlaying: true, error: null };
      emit();
      void playPromise.catch((err) => {
        markLockedIfNotAllowed(audio, err);
        if (disposed || seq !== requestSeq || !state.isPlaying) return;
        state = {
          ...state,
          isPlaying: false,
          error: err instanceof Error ? err.message : "Gagal memutar audio",
        };
        emit();
      });
    } else {
      const { surah, ayah } = parseAyahKey(state.currentAyah);
      void playAyah(surah, ayah, state.isBismillah);
    }
  }

  async function next(): Promise<void> {
    if (!state.currentAyah) return;
    const { surah, ayah } = parseAyahKey(state.currentAyah);
    const target = followingAyah(surah, ayah);
    if (target) {
      await playAyah(target.surah, target.ayah, target.bismillah);
    }
  }

  async function prev(): Promise<void> {
    if (!state.currentAyah) return;
    const { surah, ayah } = parseAyahKey(state.currentAyah);
    const range = rangeFor(state.currentAyah);
    // Going back from the first ayah of a looping range wraps to its last ayah.
    const target =
      range && state.scope.loop && compareAyahKeys(state.currentAyah, range.from) <= 0
        ? parseAyahKey(range.to)
        : prevAyah(surah, ayah, deps.surahs);
    if (target) {
      await playAyah(target.surah, target.ayah);
    }
  }

  function setReciter(id: string): void {
    if (disposed || id === state.reciterId) return;
    const wasActive = state.isPlaying || state.isLoading;
    loadedKey = null;
    gapless = null;
    clearGaplessTimer();
    clearStandby();
    state = { ...state, reciterId: id, error: null };
    emit();
    if (wasActive && state.currentAyah) {
      const { surah, ayah } = parseAyahKey(state.currentAyah);
      void playAyah(surah, ayah, state.isBismillah);
    }
  }

  function setRepeat(count: RepeatCount): void {
    state = { ...state, repeatCount: count };
    remainingRepeats = count === Infinity ? Infinity : Math.max(0, count - 1);
    emit();
  }

  function setScope(scope: PlaybackScope): void {
    if (disposed) return;
    clearStandby();
    state = { ...state, scope: { ...scope, loop: scope.kind === "continue" ? false : scope.loop } };
    emit();
  }

  function setSpeed(rate: number): void {
    clearEndTimer();
    state = { ...state, speed: rate };
    audio.playbackRate = rate;
    if (standby) standby.playbackRate = rate;
    emit();
  }

  function setTalaqqi(enabled: boolean): void {
    if (disposed) return;
    if (!enabled) clearTalaqqiTimer();
    state = { ...state, talaqqi: enabled, ...(enabled ? {} : { isTalaqqiPause: false }) };
    emit();
  }

  function subscribe(fn: (s: AudioState) => void): () => void {
    // Re-arm if remounted after React StrictMode cleanup
    disposed = false;
    listeners.add(fn);
    fn({ ...state });
    return () => {
      listeners.delete(fn);
    };
  }

  function dispose(): void {
    disposed = true;
    requestSeq += 1;
    loadedKey = null;
    gapless = null;
    clearTalaqqiTimer();
    clearEndTimer();
    clearGaplessTimer();
    clearStandby();
    abortInFlight();
    audio.onended = null;
    audio.ontimeupdate = null;
    audio.pause();
    audio.src = "";
    if (standby) standby.src = "";
    state = { ...state, isPlaying: false, isLoading: false, isTalaqqiPause: false };
    emit();
    listeners.clear();
  }

  return {
    playAyah,
    togglePlay,
    pause,
    stop,
    next,
    prev,
    setReciter,
    setRepeat,
    setScope,
    setSpeed,
    getCurrentTimeMs() {
      return typeof audio.currentTime === "number" && Number.isFinite(audio.currentTime)
        ? audio.currentTime * 1000
        : 0;
    },
    getDurationMs() {
      const d = audio.duration;
      return typeof d === "number" && Number.isFinite(d) && d > 0 ? d * 1000 : 0;
    },
    seekToMs(ms: number) {
      const d = audio.duration;
      if (typeof d !== "number" || !Number.isFinite(d) || d <= 0) return;
      const target = Math.min(d, Math.max(0, ms / 1000));
      try {
        audio.currentTime = target;
      } catch {
        // Not seekable yet.
      }
    },
    getProgress() {
      if (state.isLoading || !loadedKey || !audio.src) return 0;
      const t = audio.currentTime;
      const d = audio.duration;
      if (typeof t !== "number" || !Number.isFinite(t)) return 0;
      if (gapless) {
        const curTiming = gapless.timings.byAyah.get(gapless.ayah);
        if (!curTiming || curTiming.endMs <= curTiming.startMs) return 0;
        return Math.min(1, Math.max(0, (t * 1000 - curTiming.startMs) / (curTiming.endMs - curTiming.startMs)));
      }
      const b = boundsOf(audio);
      const start = b?.start ?? 0;
      const end = b?.end ?? (typeof d === "number" && Number.isFinite(d) ? d : 0);
      if (end <= start) return 0;
      return Math.min(1, Math.max(0, (t - start) / (end - start)));
    },
    setTalaqqi,
    setTalaqqiGate(gate: TalaqqiGate | null) {
      talaqqiGate = gate;
    },
    subscribe,
    dispose,
  };
}
