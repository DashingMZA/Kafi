import { describe, expect, it, vi } from "vitest";
import { createPhrasePicker, TEACHER_PHRASES_ID } from "../src/data/teacher-phrases-id";
import {
  createAttemptRingBuffer,
  createQuranTeacherController,
  mistakeCategoryFor,
  normalizeAttemptPcm,
  wbwWordAudioUrl,
} from "../src/services/quran-teacher";

describe("quran-teacher (Indonesian TTS templates, ring buffer, and correction loop)", () => {
  it("provides Indonesian phrases across all categories with anti-repeat picker", () => {
    expect(TEACHER_PHRASES_ID.length).toBeGreaterThanOrEqual(60);
    const pick = createPhrasePicker();
    const first = pick("stop");
    const second = pick("stop");
    expect(first.id).not.toBe(second.id);
    expect(mistakeCategoryFor("maddShort")).toBe("whatMaddShort");
    expect(mistakeCategoryFor("qalqalah")).toBe("whatQalqalah");
    expect(wbwWordAudioUrl(1, 2, 3)).toBe("https://audio.qurancdn.com/wbw/001_002_003.mp3");
  });

  it("records rolling PCM audio and normalizes attempt playback safely", () => {
    const ring = createAttemptRingBuffer(100, 1);
    ring.push(new Float32Array(60).fill(0.1));
    ring.push(new Float32Array(60).fill(0.2));
    const snap = ring.snapshot(0.5);
    expect(snap).toHaveLength(50);
    expect(snap[49]).toBeCloseTo(0.2, 4);

    const norm = normalizeAttemptPcm(new Float32Array([0.1, -0.2, 0.05]), 0.72, 6);
    expect(Math.max(...Array.from(norm).map(Math.abs))).toBeCloseTo(0.72, 2);
  });

  it("pauses mic on mistake hold, cycles through correction, and resumes mic", async () => {
    const pauseMic = vi.fn();
    const resumeMic = vi.fn();
    const controller = createQuranTeacherController({ pauseMic, resumeMic });

    const stages: string[] = [];
    controller.subscribe((s) => stages.push(s.stage));

    await controller.handleMistakeHold({
      surah: 1,
      ayah: 1,
      word: 2,
      kind: "maddShort",
    });

    expect(pauseMic).toHaveBeenCalledTimes(1);
    expect(resumeMic).toHaveBeenCalledTimes(1);
    expect(stages).toContain("playing");
    expect(stages[stages.length - 1]).toBe("listening");
    controller.stop();
  });
});
