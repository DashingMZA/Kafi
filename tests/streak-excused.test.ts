import { describe, it, expect } from "vitest";
import { computeHafalanStreak } from "../src/services/hafalan-stats";
import type { TasmiSessionRecord } from "../src/data/types";

function session(day: string): TasmiSessionRecord {
  return {
    id: day,
    startedAt: `${day}T08:00:00`,
    durationSec: 300,
    surah: 112,
    fromAyah: 1,
    toAyah: 4,
    mistakes: [],
    recitedAyahs: 4,
    recitedWords: 15,
  };
}

describe("streak with excused days", () => {
  const now = Date.parse("2026-12-05T10:00:00");
  const history = ["2026-12-01", "2026-12-02", "2026-12-04", "2026-12-05"].map(session);

  it("breaks on a missed day", () => {
    expect(computeHafalanStreak(history, now).currentStreak).toBe(2);
  });

  it("waits over an excused day without counting it", () => {
    const s = computeHafalanStreak(history, now, "id", new Set(["2026-12-03"]));
    expect(s.currentStreak).toBe(4);
    expect(s.longestStreak).toBe(4);
    expect(s.weekDays.find((d) => d.dateKey === "2026-12-03")?.excused).toBe(true);
  });

  it("keeps yesterday's streak when today is excused and empty", () => {
    const upToYesterday = ["2026-12-03", "2026-12-04"].map(session);
    const s = computeHafalanStreak(upToYesterday, Date.parse("2026-12-06T10:00:00"), "id", new Set(["2026-12-05", "2026-12-06"]));
    expect(s.currentStreak).toBe(2);
  });
});
