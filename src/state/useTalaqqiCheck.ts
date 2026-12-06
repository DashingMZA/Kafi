import { useCallback, useEffect, useRef, useState } from "react";
import type { AyahKey } from "../data/types";
import type { AudioController } from "../services/audio-controller";
import { claimMicSession } from "../platform/audio-session";
import {
  addTalaqqiResult,
  evaluateTalaqqiTurn,
  talaqqiListenMs,
  type TalaqqiAyahResult,
} from "../services/talaqqi-check";
import { createTasmiState, isPassageCompleted, reduceTilawaEvent } from "../services/tasmi-logic";
import type { EngineEvent, WordRef } from "@tilawa/core";
import type { TilawaController } from "../services/tilawa-controller";

const EMPTY_WORDS: ReadonlySet<string> = new Set();

type WordLookup = (surah: number, ayah: number) => string[];

export interface TalaqqiCheckDeps {
  audioController: AudioController;
  engine: TilawaController;
  /** On when talaqqi is on and the learner wants their turns checked. */
  enabled: boolean;
  /** True while Tasmi' or Tilawah holds the engine; talaqqi then waits its turn without listening. */
  engineBusy: () => boolean;
  /** Whether the engine Tasmi' uses is already on this device; talaqqi never starts a download. */
  engineSaved: () => Promise<boolean>;
  ensureWordLookup: () => Promise<WordLookup>;
  onNotice: (message: string, kind: "no-engine" | "mic") => void;
}

export interface TalaqqiCheck {
  /** The ayah whose turn is being listened to now. */
  listening: AyahKey | null;
  /** The word currently being heard during the learner's turn, for live mushaf highlight. */
  activeWord: WordRef | null;
  /** Words heard so far in the current turn (`surah:ayah:word`). */
  recitedWords: ReadonlySet<string>;
  /** Total words in the ayah currently being listened to. */
  wordCount: number;
  results: TalaqqiAyahResult[];
  clear: () => void;
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      resolve();
    });
  });
}

/**
 * Listens to the learner's turn in each talaqqi pause, for that one ayah, with the Tasmi' engine.
 * The turn ends early once the whole ayah is heard, or when the time runs out, and its result is
 * kept until the learner clears it.
 */
export function useTalaqqiCheck(deps: TalaqqiCheckDeps): TalaqqiCheck {
  const [listening, setListening] = useState<AyahKey | null>(null);
  const [activeWord, setActiveWord] = useState<WordRef | null>(null);
  const [recitedWords, setRecitedWords] = useState<ReadonlySet<string>>(EMPTY_WORDS);
  const [wordCount, setWordCount] = useState(0);
  const [results, setResults] = useState<TalaqqiAyahResult[]>([]);
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const noticedRef = useRef(false);

  const gate = useCallback(async (ayah: AyahKey, ayahMs: number, signal: AbortSignal) => {
    const d = depsRef.current;
    const limit = talaqqiListenMs(ayahMs);
    if (d.engineBusy()) return wait(Math.max(1500, ayahMs), signal);
    if (!(await d.engineSaved())) {
      if (!noticedRef.current) {
        noticedRef.current = true;
        d.onNotice("", "no-engine");
      }
      return wait(Math.max(1500, ayahMs), signal);
    }
    const [surah, num] = ayah.split(":").map(Number);
    const passage = { surah, fromAyah: num, toAyah: num };
    const lookup = await d.ensureWordLookup();
    const wordCount = lookup(surah, num).length;
    let state = createTasmiState("memorization", passage);
    let finish: () => void = () => {};
    const done = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const onEvent = (event: EngineEvent) => {
      state = reduceTilawaEvent(state, event, lookup);
      setActiveWord(state.activeWord);
      setRecitedWords(state.recitedWords);
      // A short grace after the last word lets a trailing note land before the turn ends.
      if (isPassageCompleted(state, lookup)) setTimeout(() => finish(), 700);
    };
    if (signal.aborted) return;
    setActiveWord(null);
    setRecitedWords(EMPTY_WORDS);
    setWordCount(wordCount);
    setListening(ayah);
    try {
      claimMicSession();
      await d.engine.ensureReady(undefined, signal, true);
      if (signal.aborted) return;
      await d.engine.startMemorization(passage, onEvent);
      const timer = setTimeout(() => finish(), limit);
      signal.addEventListener("abort", () => finish());
      await done;
      clearTimeout(timer);
    } catch {
      if (!noticedRef.current) {
        noticedRef.current = true;
        d.onNotice("", "mic");
      }
    } finally {
      try {
        // TajweedFormer hands over what it heard when the take ends; those events still reach onEvent.
        await d.engine.stop();
      } catch {
        // Nothing to drain.
      }
      setListening(null);
      setActiveWord(null);
      setRecitedWords(EMPTY_WORDS);
      setWordCount(0);
    }
    if (signal.aborted && state.recitedWords.size === 0) return;
    const result = evaluateTalaqqiTurn(state, ayah, wordCount);
    setResults((prev) => addTalaqqiResult(prev, result));
  }, []);

  useEffect(() => {
    if (!deps.enabled) {
      deps.audioController.setTalaqqiGate(null);
      return;
    }
    deps.audioController.setTalaqqiGate(gate);
    return () => deps.audioController.setTalaqqiGate(null);
  }, [deps.enabled, deps.audioController, gate]);

  const clear = useCallback(() => {
    setResults([]);
    noticedRef.current = false;
  }, []);

  return { listening, activeWord, recitedWords, wordCount, results, clear };
}
