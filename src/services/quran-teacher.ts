import {
  createPhrasePicker,
  type TeacherPhrase,
  type TeacherPhraseCategory,
} from "../data/teacher-phrases-id";

export type TeacherOrbMood = "calm" | "positive" | "correct";

export type TeacherMistakeKind =
  | "word"
  | "haraka"
  | "pronoun"
  | "skipped"
  | "qalqalah"
  | "maddShort"
  | "maddDropped"
  | "idgham"
  | "verse";

export interface TeacherHoldRequest {
  surah: number;
  ayah: number;
  word: number;
  kind: TeacherMistakeKind;
  /** Optional 16 kHz PCM slice of what the learner just said, replayed before the correct word. */
  attemptPcm?: Float32Array | null;
}

export interface TeacherUiState {
  active: boolean;
  mood: TeacherOrbMood;
  caption: string;
  stage: "idle" | "greeting" | "playing" | "listening";
  /** 0..1 instantaneous audio energy for driving the floating Siri ring. */
  energy: number;
}

/** Builds the QuranCDN word-by-word pronunciation MP3 URL. */
export function wbwWordAudioUrl(surah: number, ayah: number, word: number): string {
  const pad = (n: number) => String(n).padStart(3, "0");
  return `https://audio.qurancdn.com/wbw/${pad(surah)}_${pad(ayah)}_${pad(word)}.mp3`;
}

/** Rolling 16 kHz PCM ring-buffer storing the last `maxSeconds` of microphone audio. */
export function createAttemptRingBuffer(sampleRate = 16000, maxSeconds = 6) {
  const capacity = Math.max(sampleRate, Math.round(sampleRate * maxSeconds));
  const buf = new Float32Array(capacity);
  let writePos = 0;
  let filled = 0;

  return {
    push(samples: Float32Array) {
      for (let i = 0; i < samples.length; i += 1) {
        buf[writePos] = samples[i];
        writePos = (writePos + 1) % capacity;
      }
      filled = Math.min(capacity, filled + samples.length);
    },
    /** Returns the last `seconds` of recorded PCM as a contiguous Float32Array. */
    snapshot(seconds = 2.5): Float32Array {
      const want = Math.min(filled, Math.round(sampleRate * seconds));
      const out = new Float32Array(want);
      const start = (writePos - want + capacity) % capacity;
      for (let i = 0; i < want; i += 1) {
        out[i] = buf[(start + i) % capacity];
      }
      return out;
    },
    clear() {
      writePos = 0;
      filled = 0;
    },
  };
}

/** Normalizes peak amplitude of a 16 kHz PCM attempt slice so playback is clear and gentle. */
export function normalizeAttemptPcm(samples: Float32Array, targetPeak = 0.72, maxGain = 6): Float32Array {
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  const gain = peak > 0.001 ? Math.min(targetPeak / peak, maxGain) : 1;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    out[i] = Math.max(-1, Math.min(1, samples[i] * gain));
  }
  return out;
}

export function mistakeCategoryFor(kind: TeacherMistakeKind): TeacherPhraseCategory {
  switch (kind) {
    case "haraka":
      return "whatHaraka";
    case "pronoun":
      return "whatPronoun";
    case "skipped":
      return "whatMissing";
    case "qalqalah":
      return "whatQalqalah";
    case "maddShort":
      return "whatMaddShort";
    case "maddDropped":
      return "whatMaddDropped";
    case "idgham":
      return "whatIdgham";
    case "verse":
      return "verseWhat";
    default:
      return "whatWord";
  }
}

export interface QuranTeacherDeps {
  /** Base path for pre-generated Indonesian MP3 clips (default `/teacher-id/`). */
  clipsBaseUrl?: string;
  pauseMic?: () => void;
  resumeMic?: () => void;
  onSkipWord?: () => void;
  fetcher?: typeof fetch;
}

export interface QuranTeacherController {
  subscribe(fn: (state: TeacherUiState) => void): () => void;
  getAnalyser(): AnalyserNode | null;
  greet(): Promise<void>;
  handleMistakeHold(req: TeacherHoldRequest): Promise<void>;
  praiseAndContinue(): Promise<void>;
  farewell(): Promise<void>;
  skipCorrection(): void;
  stop(): void;
}

export function createQuranTeacherController(deps: QuranTeacherDeps = {}): QuranTeacherController {
  const clipsBase = (deps.clipsBaseUrl ?? "/teacher-id/").replace(/\/+$/, "") + "/";
  const fetcher = deps.fetcher ?? globalThis.fetch.bind(globalThis);
  const pick = createPhrasePicker();
  const listeners = new Set<(s: TeacherUiState) => void>();
  const wordCache = new Map<string, AudioBuffer>();
  const clipCache = new Map<string, AudioBuffer | null>();

  let ctx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let activeSource: AudioBufferSourceNode | null = null;
  let seq = 0;
  let lastWordKey = "";
  let state: TeacherUiState = {
    active: false,
    mood: "calm",
    caption: "",
    stage: "idle",
    energy: 0,
  };

  function emit(patch?: Partial<TeacherUiState>) {
    if (patch) state = { ...state, ...patch };
    const snap = { ...state };
    for (const fn of listeners) fn(snap);
  }

  function ensureAudio(): { ctx: AudioContext; analyser: AnalyserNode } | null {
    if (typeof window === "undefined") return null;
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      ctx = new AudioCtx();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.6;
      analyser.connect(ctx.destination);
    }
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    return { ctx, analyser: analyser! };
  }

  function hush() {
    seq += 1;
    if (activeSource) {
      try {
        activeSource.stop();
        activeSource.disconnect();
      } catch {
        // ignore
      }
      activeSource = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  function playBuffer(buffer: AudioBuffer, token: number): Promise<void> {
    const audio = ensureAudio();
    if (!audio || token !== seq) return Promise.resolve();
    const src = audio.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(audio.analyser);
    activeSource = src;
    return new Promise((resolve) => {
      const done = () => {
        src.onended = null;
        try {
          src.disconnect();
        } catch {
          // ignore
        }
        if (activeSource === src) activeSource = null;
        resolve();
      };
      src.onended = done;
      src.start();
    });
  }

  function speakFallbackTts(text: string, token: number): Promise<void> {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || token !== seq) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "id-ID";
      u.rate = 1.02;
      u.onend = () => resolve();
      u.onerror = () => resolve();
      window.speechSynthesis.speak(u);
    });
  }

  async function speakPhrase(phrase: TeacherPhrase, token: number): Promise<void> {
    if (token !== seq) return;
    emit({ caption: phrase.text });
    const audio = ensureAudio();
    if (audio) {
      if (!clipCache.has(phrase.id)) {
        try {
          const res = await fetcher(`${clipsBase}${phrase.id}.mp3`);
          if (res.ok) {
            const ab = await res.arrayBuffer();
            const decoded = await audio.ctx.decodeAudioData(ab);
            clipCache.set(phrase.id, decoded);
          } else {
            clipCache.set(phrase.id, null);
          }
        } catch {
          clipCache.set(phrase.id, null);
        }
      }
      const buf = clipCache.get(phrase.id);
      if (buf && token === seq) {
        await playBuffer(buf, token);
        return;
      }
    }
    await speakFallbackTts(phrase.text, token);
  }

  async function playWordAudio(surah: number, ayah: number, word: number, token: number): Promise<void> {
    const audio = ensureAudio();
    if (!audio || token !== seq) return;
    const key = `${surah}:${ayah}:${word}`;
    let buf = wordCache.get(key);
    if (!buf) {
      try {
        const res = await fetcher(wbwWordAudioUrl(surah, ayah, word));
        if (!res.ok) return;
        const ab = await res.arrayBuffer();
        buf = await audio.ctx.decodeAudioData(ab);
        wordCache.set(key, buf);
        if (wordCache.size > 200) {
          const oldest = wordCache.keys().next().value;
          if (oldest !== undefined) wordCache.delete(oldest);
        }
      } catch {
        return;
      }
    }
    if (buf && token === seq) {
      await playBuffer(buf, token);
    }
  }

  async function playAttempt(samples: Float32Array, token: number): Promise<void> {
    const audio = ensureAudio();
    if (!audio || samples.length === 0 || token !== seq) return;
    const norm = normalizeAttemptPcm(samples);
    const buffer = audio.ctx.createBuffer(1, norm.length, 16000);
    buffer.copyToChannel(new Float32Array(norm), 0);
    await playBuffer(buffer, token);
  }

  return {
    subscribe(fn) {
      listeners.add(fn);
      fn({ ...state });
      return () => listeners.delete(fn);
    },
    getAnalyser: () => analyser,

    async greet() {
      hush();
      const token = seq;
      lastWordKey = "";
      emit({ active: true, mood: "calm", stage: "greeting" });
      await speakPhrase(pick("salam"), token);
      if (token !== seq) return;
      await speakPhrase(pick("invite"), token);
      if (token !== seq) return;
      emit({ stage: "listening", caption: "" });
    },

    async handleMistakeHold(req) {
      hush();
      const token = seq;
      deps.pauseMic?.();
      emit({ active: true, mood: "correct", stage: "playing" });

      const wordKey = `${req.surah}:${req.ayah}:${req.word}`;
      const repeatedSameWord = wordKey === lastWordKey;
      lastWordKey = wordKey;

      if (req.kind === "verse") {
        await speakPhrase(pick("verseWhat"), token);
        if (token !== seq) return;
        await speakPhrase(pick("verseAsk"), token);
      } else {
        if (repeatedSameWord) {
          await speakPhrase(pick("short"), token);
        } else {
          await speakPhrase(pick("stop"), token);
          if (token !== seq) return;
          await speakPhrase(pick(mistakeCategoryFor(req.kind)), token);
        }
        if (token !== seq) return;

        // 1. Replay what the learner said (if captured)
        if (req.attemptPcm && req.attemptPcm.length > 1600) {
          emit({ caption: "Bacaanmu tadi..." });
          await playAttempt(req.attemptPcm, token);
          if (token !== seq) return;
        }

        // 2. Play the correct word pronunciation
        if (req.kind !== "idgham") {
          if (!repeatedSameWord) {
            await speakPhrase(pick(req.kind === "skipped" ? "leadMissing" : "lead"), token);
            if (token !== seq) return;
          }
          emit({ caption: "Bacaan yang benar..." });
          await playWordAudio(req.surah, req.ayah, req.word, token);
          if (token !== seq) return;
        }

        // 3. Prompt learner to repeat
        const isTajweed =
          req.kind === "qalqalah" ||
          req.kind === "maddShort" ||
          req.kind === "maddDropped" ||
          req.kind === "idgham";
        if (req.kind === "idgham") {
          await speakPhrase(pick("closeIdgham"), token);
        } else if (!repeatedSameWord) {
          await speakPhrase(pick(isTajweed ? "repeatTajweed" : "repeat"), token);
        }
      }

      if (token !== seq) return;
      emit({ mood: "calm", stage: "listening", caption: "Silakan ulangi..." });
      deps.resumeMic?.();
    },

    async praiseAndContinue() {
      hush();
      const token = seq;
      lastWordKey = "";
      emit({ active: true, mood: "positive", stage: "playing" });
      await speakPhrase(pick("praise"), token);
      if (token !== seq) return;
      await speakPhrase(pick("goOn"), token);
      if (token !== seq) return;
      emit({ mood: "calm", stage: "listening", caption: "" });
    },

    async farewell() {
      hush();
      const token = seq;
      emit({ active: true, mood: "positive", stage: "playing" });
      await speakPhrase(pick("end"), token);
      if (token !== seq) return;
      emit({ active: false, mood: "calm", stage: "idle", caption: "" });
    },

    skipCorrection() {
      hush();
      emit({ mood: "calm", stage: "listening", caption: "" });
      deps.onSkipWord?.();
      deps.resumeMic?.();
    },

    stop() {
      hush();
      emit({ active: false, mood: "calm", stage: "idle", caption: "" });
    },
  };
}
