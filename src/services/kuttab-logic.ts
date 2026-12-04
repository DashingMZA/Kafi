import type { AyahKey } from "../data/types";
import type { DeclaredPassage } from "./tasmi-logic";

export type KuttabPhase = "listen" | "repeat" | "chain";

export interface KuttabStep {
  phase: KuttabPhase;
  /** The newest ayah being memorized in this cycle. */
  currentAyah: number;
  /** Passage checked by the mic during `repeat` (single ayah) or `chain` (fromAyah..currentAyah). */
  passage: DeclaredPassage;
  /** Ayah played by the reciter during `listen` (and highlighted as target). */
  ayahKey: AyahKey;
  /** Whether the mushaf should blur the passage during this step (only on `chain`, when user enabled blur). */
  shouldBlur: boolean;
  /** 1-based index of this step within the full Kuttab plan. */
  stepNumber: number;
  totalSteps: number;
}

export interface KuttabSession {
  passage: DeclaredPassage;
  /** When true, after repeating ayah N (> fromAyah), learner recites fromAyah..N from memory. */
  kuttabChain: boolean;
  /** User's preference to hide ayahs during the chain-recite phase. */
  blurOnChain: boolean;
  /** 0-based index into the computed step sequence. */
  index: number;
  steps: KuttabStep[];
}

/**
 * Builds the ordered sequence of steps for a Kuttab (or linear listen-and-repeat) session.
 *
 * Example for surah 112, ayahs 1..3 with `kuttabChain = true`:
 * 1. listen 1  -> 2. repeat 1
 * 3. listen 2  -> 4. repeat 2  -> 5. chain 1..2 (blurred if enabled)
 * 6. listen 3  -> 7. repeat 3  -> 8. chain 1..3 (blurred if enabled)
 */
export function buildKuttabSteps(
  passage: DeclaredPassage,
  kuttabChain: boolean,
  blurOnChain: boolean,
): KuttabStep[] {
  const from = Math.max(1, Math.min(passage.fromAyah, passage.toAyah));
  const to = Math.max(from, passage.toAyah);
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
    });
    raw.push({
      phase: "repeat",
      currentAyah: ayah,
      passage: single,
      ayahKey,
      shouldBlur: blurOnChain,
    });
    if (kuttabChain && ayah > from) {
      raw.push({
        phase: "chain",
        currentAyah: ayah,
        passage: { surah: passage.surah, fromAyah: from, toAyah: ayah },
        ayahKey: `${passage.surah}:${from}`,
        shouldBlur: blurOnChain,
      });
    }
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
  options: { kuttabChain?: boolean; blurOnChain?: boolean } = {},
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
    steps: buildKuttabSteps(normalized, kuttabChain, blurOnChain),
  };
}

export function currentKuttabStep(session: KuttabSession): KuttabStep | null {
  return session.steps[session.index] ?? null;
}

/** Advances to the next step; returns null when the session is complete. */
export function advanceKuttabSession(session: KuttabSession): KuttabSession | null {
  const nextIndex = session.index + 1;
  if (nextIndex >= session.steps.length) return null;
  return { ...session, index: nextIndex };
}

/**
 * Repeats the current step:
 * - On `repeat`: jumps back to the preceding `listen` step for the same ayah so the learner hears the reciter again.
 * - On `listen` or `chain`: stays on the same step index to replay/re-recite it.
 */
export function repeatKuttabStep(session: KuttabSession): KuttabSession {
  const step = currentKuttabStep(session);
  if (!step) return session;
  if (step.phase === "repeat" && session.index > 0) {
    const prev = session.steps[session.index - 1];
    if (prev && prev.phase === "listen" && prev.currentAyah === step.currentAyah) {
      return { ...session, index: session.index - 1 };
    }
  }
  return { ...session };
}
