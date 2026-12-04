import type { AyahKey } from "../data/types";
import type { DeclaredPassage } from "./tasmi-logic";

export type KuttabPhase = "listen" | "repeat" | "chain" | "sabaq";

export type KuttabPresetId = "ringkas" | "standar" | "intensif";

export interface KuttabPreset {
  id: KuttabPresetId;
  tikrarCount: number;
  rabtCount: number;
  includeSabaq: boolean;
}

export const KUTTAB_PRESETS: Record<KuttabPresetId, KuttabPreset> = {
  ringkas: { id: "ringkas", tikrarCount: 1, rabtCount: 1, includeSabaq: true },
  standar: { id: "standar", tikrarCount: 5, rabtCount: 2, includeSabaq: true },
  intensif: { id: "intensif", tikrarCount: 20, rabtCount: 5, includeSabaq: true },
};

export interface KuttabBuildOptions {
  tikrarCount?: number;
  rabtCount?: number;
  includeSabaq?: boolean;
}

export interface KuttabStep {
  phase: KuttabPhase;
  /** The newest ayah being memorized in this cycle. */
  currentAyah: number;
  /** Passage checked by the mic during `repeat` (single ayah), `chain` (fromAyah..currentAyah), or `sabaq` (full range). */
  passage: DeclaredPassage;
  /** Ayah played by the reciter during `listen` (and highlighted as target). */
  ayahKey: AyahKey;
  /** Whether the mushaf should blur the passage during this step. */
  shouldBlur: boolean;
  /** Required repetitions for this step (e.g. 5 for Tikrar, 2 for Rabt, 1 for listen/sabaq). */
  repeatTarget: number;
  /** 1-based index of this step within the full Kuttab plan. */
  stepNumber: number;
  totalSteps: number;
}

export interface KuttabSession {
  passage: DeclaredPassage;
  /** When true, after repeating ayah N (> fromAyah), learner recites fromAyah..N from memory. */
  kuttabChain: boolean;
  /** User's preference to hide ayahs during chain and sabaq phases. */
  blurOnChain: boolean;
  /** 0-based index into the computed step sequence. */
  index: number;
  /** Completed repetitions on the current step (0 .. step.repeatTarget - 1). */
  repeatDone: number;
  steps: KuttabStep[];
}

/**
 * Builds the ordered sequence of steps for a Kuttab (or linear listen-and-repeat) session.
 *
 * Example for surah 112, ayahs 1..3 with `kuttabChain = true`:
 * 1. listen 1  -> 2. repeat 1 (×tikrarCount)
 * 3. listen 2  -> 4. repeat 2 (×tikrarCount)  -> 5. chain 1..2 (×rabtCount, blurred if enabled)
 * 6. listen 3  -> 7. repeat 3 (×tikrarCount)  -> 8. chain 1..3 (×rabtCount, blurred if enabled)
 * 9. sabaq 1..3 (final setoran from memory, when includeSabaq is true)
 */
export function buildKuttabSteps(
  passage: DeclaredPassage,
  kuttabChain: boolean,
  blurOnChain: boolean,
  options: KuttabBuildOptions = {},
): KuttabStep[] {
  const from = Math.max(1, Math.min(passage.fromAyah, passage.toAyah));
  const to = Math.max(from, passage.toAyah);
  const tikrarCount = Math.max(1, Math.round(options.tikrarCount ?? 1));
  const rabtCount = Math.max(1, Math.round(options.rabtCount ?? 1));
  const includeSabaq = options.includeSabaq ?? false;
  const raw: Omit<KuttabStep, "stepNumber" | "totalSteps">[] = [];

  for (let ayah = from; ayah <= to; ayah += 1) {
    const ayahKey: AyahKey = `${passage.surah}:${ayah}`;
    const single: DeclaredPassage = { surah: passage.surah, fromAyah: ayah, toAyah: ayah };
    raw.push({
      phase: "listen",
      currentAyah: ayah,
      passage: single,
      ayahKey,
      shouldBlur: false,
      repeatTarget: 1,
    });
    raw.push({
      phase: "repeat",
      currentAyah: ayah,
      passage: single,
      ayahKey,
      // Keep mushaf visible during multi-rep Tikrar so visual memory locks in; blur on single-rep quick mode if enabled.
      shouldBlur: tikrarCount > 1 ? false : blurOnChain,
      repeatTarget: tikrarCount,
    });
    if (kuttabChain && ayah > from) {
      raw.push({
        phase: "chain",
        currentAyah: ayah,
        passage: { surah: passage.surah, fromAyah: from, toAyah: ayah },
        ayahKey: `${passage.surah}:${from}`,
        shouldBlur: blurOnChain,
        repeatTarget: rabtCount,
      });
    }
  }

  if (includeSabaq) {
    raw.push({
      phase: "sabaq",
      currentAyah: to,
      passage: { surah: passage.surah, fromAyah: from, toAyah: to },
      ayahKey: `${passage.surah}:${from}`,
      shouldBlur: blurOnChain,
      repeatTarget: 1,
    });
  }

  const totalSteps = raw.length;
  return raw.map((step, i) => ({
    ...step,
    stepNumber: i + 1,
    totalSteps,
  }));
}

export function createKuttabSession(
  passage: DeclaredPassage,
  options: {
    kuttabChain?: boolean;
    blurOnChain?: boolean;
    tikrarCount?: number;
    rabtCount?: number;
    includeSabaq?: boolean;
  } = {},
): KuttabSession {
  const kuttabChain = options.kuttabChain ?? true;
  const blurOnChain = options.blurOnChain ?? true;
  const from = Math.max(1, Math.min(passage.fromAyah, passage.toAyah));
  const to = Math.max(from, passage.toAyah);
  const normalized: DeclaredPassage = { surah: passage.surah, fromAyah: from, toAyah: to };
  return {
    passage: normalized,
    kuttabChain,
    blurOnChain,
    index: 0,
    repeatDone: 0,
    steps: buildKuttabSteps(normalized, kuttabChain, blurOnChain, {
      tikrarCount: options.tikrarCount,
      rabtCount: options.rabtCount,
      includeSabaq: options.includeSabaq,
    }),
  };
}

export function currentKuttabStep(session: KuttabSession): KuttabStep | null {
  return session.steps[session.index] ?? null;
}

/**
 * Advances the Kuttab session after one completed recitation:
 * - If the current step has remaining repetitions (Tikrar/Rabt), increments `repeatDone`.
 * - Otherwise moves to the next step; returns null when the session is complete.
 */
export function advanceKuttabSession(session: KuttabSession): KuttabSession | null {
  const step = currentKuttabStep(session);
  if (!step) return null;
  if (session.repeatDone + 1 < step.repeatTarget) {
    return { ...session, repeatDone: session.repeatDone + 1 };
  }
  const nextIndex = session.index + 1;
  if (nextIndex >= session.steps.length) return null;
  return { ...session, index: nextIndex, repeatDone: 0 };
}

/** Skips any remaining repetitions on the current step and moves directly to the next step. */
export function skipKuttabStep(session: KuttabSession): KuttabSession | null {
  const nextIndex = session.index + 1;
  if (nextIndex >= session.steps.length) return null;
  return { ...session, index: nextIndex, repeatDone: 0 };
}

/**
 * Repeats the current step:
 * - On `repeat` (before any rep is completed): jumps back to the preceding `listen` step for the same ayah.
 * - Otherwise: stays on the same step index and repetition count to re-recite it.
 */
export function repeatKuttabStep(session: KuttabSession): KuttabSession {
  const step = currentKuttabStep(session);
  if (!step) return session;
  if (step.phase === "repeat" && session.repeatDone === 0 && session.index > 0) {
    const prev = session.steps[session.index - 1];
    if (prev && prev.phase === "listen" && prev.currentAyah === step.currentAyah) {
      return { ...session, index: session.index - 1, repeatDone: 0 };
    }
  }
  return { ...session };
}
