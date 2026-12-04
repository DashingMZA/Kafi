import { describe, expect, it } from "vitest";
import {
  advanceKuttabSession,
  buildKuttabSteps,
  createKuttabSession,
  currentKuttabStep,
  KUTTAB_PRESETS,
  repeatKuttabStep,
  skipKuttabStep,
} from "../src/services/kuttab-logic";

describe("kuttab-logic", () => {
  it("builds cumulative Kuttab steps for a 3-ayah range", () => {
    const steps = buildKuttabSteps({ surah: 112, fromAyah: 1, toAyah: 3 }, true, true);
    expect(steps.map((s) => `${s.phase}:${s.passage.fromAyah}-${s.passage.toAyah}`)).toEqual([
      "listen:1-1",
      "repeat:1-1",
      "listen:2-2",
      "repeat:2-2",
      "chain:1-2",
      "listen:3-3",
      "repeat:3-3",
      "chain:1-3",
    ]);
    expect(steps[0].shouldBlur).toBe(false);
    expect(steps[1].shouldBlur).toBe(true);
    expect(steps[4].shouldBlur).toBe(true);
    expect(steps[4].ayahKey).toBe("112:1");
    expect(steps[7].stepNumber).toBe(8);
    expect(steps[7].totalSteps).toBe(8);
  });

  it("omits chain steps when kuttabChain is disabled (linear listen & repeat)", () => {
    const steps = buildKuttabSteps({ surah: 65, fromAyah: 10, toAyah: 12 }, false, true);
    expect(steps.map((s) => `${s.phase}:${s.passage.fromAyah}-${s.passage.toAyah}`)).toEqual([
      "listen:10-10",
      "repeat:10-10",
      "listen:11-11",
      "repeat:11-11",
      "listen:12-12",
      "repeat:12-12",
    ]);
    expect(steps.filter((s) => s.phase === "listen").every((s) => !s.shouldBlur)).toBe(true);
    expect(steps.filter((s) => s.phase === "repeat").every((s) => s.shouldBlur)).toBe(true);
  });

  it("handles a single-ayah range without an empty chain step", () => {
    const steps = buildKuttabSteps({ surah: 1, fromAyah: 1, toAyah: 1 }, true, true);
    expect(steps.map((s) => s.phase)).toEqual(["listen", "repeat"]);
  });

  it("respects blurOnChain=false even on chain steps", () => {
    const steps = buildKuttabSteps({ surah: 112, fromAyah: 1, toAyah: 2 }, true, false);
    const chain = steps.find((s) => s.phase === "chain");
    expect(chain?.shouldBlur).toBe(false);
  });

  it("advances through all steps and returns null after the last step", () => {
    let session: ReturnType<typeof createKuttabSession> | null = createKuttabSession(
      { surah: 112, fromAyah: 1, toAyah: 2 },
      { kuttabChain: true, blurOnChain: true },
    );
    const seen: string[] = [];
    while (session) {
      const step = currentKuttabStep(session);
      if (step) seen.push(`${step.phase}:${step.passage.fromAyah}-${step.passage.toAyah}`);
      session = advanceKuttabSession(session);
    }
    expect(seen).toEqual(["listen:1-1", "repeat:1-1", "listen:2-2", "repeat:2-2", "chain:1-2"]);
  });

  it("repeatKuttabStep goes back to listen when on repeat, and stays on chain when on chain", () => {
    const s0 = createKuttabSession({ surah: 112, fromAyah: 1, toAyah: 2 });
    const sRepeat1 = advanceKuttabSession(s0)!; // index 1 (repeat:1)
    expect(currentKuttabStep(sRepeat1)?.phase).toBe("repeat");
    const backToListen = repeatKuttabStep(sRepeat1);
    expect(currentKuttabStep(backToListen)?.phase).toBe("listen");
    expect(backToListen.index).toBe(0);

    const sChain = { ...s0, index: 4 }; // chain:1-2
    expect(currentKuttabStep(sChain)?.phase).toBe("chain");
    const stayChain = repeatKuttabStep(sChain);
    expect(stayChain.index).toBe(4);
  });

  it("supports Tikrar/Rabt repetition counts, keeps Tikrar unblurred, and appends Sabaq", () => {
    const session = createKuttabSession(
      { surah: 112, fromAyah: 1, toAyah: 2 },
      { kuttabChain: true, blurOnChain: true, tikrarCount: 3, rabtCount: 2, includeSabaq: true },
    );
    expect(session.steps.map((s) => `${s.phase}:${s.repeatTarget}`)).toEqual([
      "listen:1",
      "repeat:3",
      "listen:1",
      "repeat:3",
      "chain:2",
      "sabaq:1",
    ]);
    // Multi-rep Tikrar stays visible; Rabt and Sabaq blur
    expect(session.steps[1].shouldBlur).toBe(false);
    expect(session.steps[4].shouldBlur).toBe(true);
    expect(session.steps[5].shouldBlur).toBe(true);

    // Advance listen -> repeat (rep 0/3 -> 1/3 -> 2/3 -> next step)
    let cur = advanceKuttabSession(session)!;
    expect(cur.index).toBe(1);
    expect(cur.repeatDone).toBe(0);
    cur = advanceKuttabSession(cur)!;
    expect(cur.index).toBe(1);
    expect(cur.repeatDone).toBe(1);
    // Mid-Tikrar repeat stays on repeat instead of jumping back to listen
    expect(repeatKuttabStep(cur).index).toBe(1);
    cur = advanceKuttabSession(cur)!;
    expect(cur.index).toBe(1);
    expect(cur.repeatDone).toBe(2);
    cur = advanceKuttabSession(cur)!;
    expect(cur.index).toBe(2);
    expect(cur.repeatDone).toBe(0);

    // skipKuttabStep jumps straight past remaining repetitions
    const onRepeat2 = advanceKuttabSession(cur)!;
    expect(onRepeat2.index).toBe(3);
    const skipped = skipKuttabStep(onRepeat2)!;
    expect(skipped.index).toBe(4);
    expect(skipped.repeatDone).toBe(0);
  });

  it("exposes ringkas, standar, and intensif presets", () => {
    expect(KUTTAB_PRESETS.ringkas.tikrarCount).toBe(1);
    expect(KUTTAB_PRESETS.standar.tikrarCount).toBe(5);
    expect(KUTTAB_PRESETS.intensif.tikrarCount).toBe(20);
    expect(KUTTAB_PRESETS.intensif.rabtCount).toBe(5);
  });
});
