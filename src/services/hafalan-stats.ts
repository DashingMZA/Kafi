import type {
  AyahKey,
  Catalog,
  MurajaahCard,
  MushafMap,
  TasmiMistakeRecord,
  TasmiSessionRecord,
  TilawahSessionRecord,
} from "../data/types";

export type HafalanStatus = "none" | "in_progress" | "smooth" | "needs_review";

export interface PageProgress {
  page: number;
  status: HafalanStatus;
  coveredAyahs: number;
  totalAyahs: number;
  needsReviewAyahs: AyahKey[];
}

export interface SurahProgress {
  surah: number;
  name: string;
  page: number;
  status: HafalanStatus;
  coveredAyahs: number;
  totalAyahs: number;
  needsReviewAyahs: AyahKey[];
}

export interface JuzProgress {
  juz: number;
  page: number;
  status: HafalanStatus;
  coveredAyahs: number;
  totalAyahs: number;
  needsReviewAyahs: AyahKey[];
}

export interface HafalanProgressSummary {
  totalAyahs: number;
  memorizedAyahs: number;
  smoothAyahs: number;
  needsReviewAyahs: number;
  memorizedPages: number;
}

export interface HafalanProgressMap {
  pages: PageProgress[];
  surahs: SurahProgress[];
  juzs: JuzProgress[];
  summary: HafalanProgressSummary;
  /** Error classes or "murajaah_lapse" for each ayah marked as needs_review. */
  reviewReasons: Record<AyahKey, string[]>;
}

export interface StreakDay {
  dateKey: string;
  label: string;
  active: boolean;
  /** Marked as excused (haid, sakit, safar): it neither adds to the streak nor breaks it. */
  excused: boolean;
  sessions: number;
}

export interface HafalanStreak {
  currentStreak: number;
  longestStreak: number;
  todaySessions: number;
  todayMinutes: number;
  todayAyahs: number;
  totalSessions: number;
  weekDays: StreakDay[];
}

function summarizeGroupStatus(
  smoothCount: number,
  needsReviewCount: number,
  totalCount: number,
): HafalanStatus {
  if (needsReviewCount > 0) return "needs_review";
  if (totalCount > 0 && smoothCount >= totalCount) return "smooth";
  if (smoothCount > 0) return "in_progress";
  return "none";
}

export function computeHafalanProgress(
  murajaahCards: readonly MurajaahCard[],
  tasmiHistory: readonly TasmiSessionRecord[],
  catalog: Pick<Catalog, "surahs" | "juzs">,
  mushafMap: Pick<MushafMap, "pages" | "ayahToPage">,
): HafalanProgressMap {
  const ayahState = new Map<AyahKey, { status: HafalanStatus; ts: number }>();
  const reviewReasonsMap = new Map<AyahKey, Set<string>>();

  const setAyahStatus = (key: AyahKey, status: HafalanStatus, ts: number, reasons?: Iterable<string>) => {
    ayahState.set(key, { status, ts });
    if (status === "needs_review") {
      const set = new Set<string>(reasons ?? []);
      reviewReasonsMap.set(key, set);
    } else {
      reviewReasonsMap.delete(key);
    }
  };

  // Process Tasmi' sessions chronologically so newer smooth sessions clear older mistakes.
  const chronological = [...tasmiHistory].sort(
    (a, b) => (Date.parse(a.startedAt) || 0) - (Date.parse(b.startedAt) || 0),
  );

  for (const rec of chronological) {
    const hasExplicitCounts = typeof rec.recitedWords === "number" || typeof rec.recitedAyahs === "number";
    const words = rec.recitedWords ?? 0;
    const ayahs = rec.recitedAyahs ?? 0;
    const peeked = rec.peekedAyahs ?? [];
    if (hasExplicitCounts && words === 0 && ayahs === 0 && rec.mistakes.length === 0 && peeked.length === 0) {
      continue;
    }

    const ts = Date.parse(rec.startedAt) || 0;
    const totalAyahs = Math.max(1, rec.toAyah - rec.fromAyah + 1);
    const coveredCount =
      typeof rec.recitedAyahs === "number" ? Math.min(totalAyahs, Math.max(0, rec.recitedAyahs)) : totalAyahs;
    const coveredEnd = coveredCount > 0 ? Math.min(rec.toAyah, rec.fromAyah + coveredCount - 1) : rec.fromAyah - 1;

    const mistakeReasons = new Map<AyahKey, Set<string>>();
    for (const m of rec.mistakes) {
      const key: AyahKey = `${m.surah}:${m.ayah}`;
      let set = mistakeReasons.get(key);
      if (!set) {
        set = new Set<string>();
        mistakeReasons.set(key, set);
      }
      set.add(m.errorClass);
    }
    for (const key of peeked) {
      let set = mistakeReasons.get(key);
      if (!set) {
        set = new Set<string>();
        mistakeReasons.set(key, set);
      }
      set.add("peeked");
    }

    for (let a = rec.fromAyah; a <= coveredEnd; a += 1) {
      const key: AyahKey = `${rec.surah}:${a}`;
      if (!mistakeReasons.has(key)) {
        setAyahStatus(key, "smooth", ts);
      }
    }
    for (const [key, reasons] of mistakeReasons.entries()) {
      setAyahStatus(key, "needs_review", ts, reasons);
    }
  }

  // Also include reviewed schedule cards (reps > 0 or lapses > 0) when they are at least as recent.
  for (const card of murajaahCards) {
    // Unreviewed manual schedules (0 reps, 0 lapses) are pending targets, not completed memorization.
    if (card.reps === 0 && card.lapses === 0) continue;
    const ts = Date.parse(card.lastReviewedAt) || 0;
    const status: HafalanStatus = card.lapses > 0 && card.reps === 0 ? "needs_review" : "smooth";
    for (let a = card.fromAyah; a <= card.toAyah; a += 1) {
      const key: AyahKey = `${card.surah}:${a}`;
      const prev = ayahState.get(key);
      if (!prev || ts >= prev.ts) {
        setAyahStatus(key, status, ts, status === "needs_review" ? ["murajaah_lapse"] : undefined);
      }
    }
  }

  let totalAyahs = 0;
  let smoothAyahs = 0;
  let needsReviewAyahs = 0;

  const surahs: SurahProgress[] = catalog.surahs.map((s) => {
    totalAyahs += s.ayahs;
    let surahSmooth = 0;
    let surahReview = 0;
    const surahReviewAyahs: AyahKey[] = [];
    for (let a = 1; a <= s.ayahs; a += 1) {
      const key: AyahKey = `${s.number}:${a}`;
      const st = ayahState.get(key)?.status ?? "none";
      if (st === "smooth") surahSmooth += 1;
      else if (st === "needs_review") {
        surahReview += 1;
        surahReviewAyahs.push(key);
      }
    }
    smoothAyahs += surahSmooth;
    needsReviewAyahs += surahReview;
    const coveredAyahs = surahSmooth + surahReview;
    return {
      surah: s.number,
      name: s.name,
      page: s.page,
      status: summarizeGroupStatus(surahSmooth, surahReview, s.ayahs),
      coveredAyahs,
      totalAyahs: s.ayahs,
      needsReviewAyahs: surahReviewAyahs,
    };
  });

  let memorizedPages = 0;
  const pageSmoothCounts: number[] = [];
  const pages: PageProgress[] = mushafMap.pages.map((entry) => {
    let pageSmooth = 0;
    let pageReview = 0;
    const seen = new Set<AyahKey>();
    const pageReviewAyahs: AyahKey[] = [];
    for (const seg of entry.ayahs) {
      const key: AyahKey = `${seg.surah}:${seg.ayah}`;
      if (entry.leadingSplitAyah === key || seen.has(key)) continue;
      seen.add(key);
      const st = ayahState.get(key)?.status ?? "none";
      if (st === "smooth") pageSmooth += 1;
      else if (st === "needs_review") {
        pageReview += 1;
        pageReviewAyahs.push(key);
      }
    }
    const pageTotal = seen.size;
    const coveredAyahs = pageSmooth + pageReview;
    if (coveredAyahs > 0) memorizedPages += 1;
    pageSmoothCounts.push(pageSmooth);
    return {
      page: entry.page,
      status: summarizeGroupStatus(pageSmooth, pageReview, pageTotal),
      coveredAyahs,
      totalAyahs: pageTotal,
      needsReviewAyahs: pageReviewAyahs,
    };
  });

  const sortedJuzs = [...catalog.juzs].sort((a, b) => a.number - b.number);
  const juzs: JuzProgress[] = sortedJuzs.map((juz, idx) => {
    const nextJuz = sortedJuzs[idx + 1];
    const startPage = juz.page;
    const endPage = nextJuz ? Math.max(startPage, nextJuz.page - 1) : mushafMap.pages.length;
    let coveredAyahs = 0;
    let juzTotalAyahs = 0;
    let juzSmoothAyahs = 0;
    const juzReviewSet = new Set<AyahKey>();
    for (let p = startPage; p <= endPage; p += 1) {
      const pageProg = pages[p - 1];
      if (!pageProg) continue;
      juzTotalAyahs += pageProg.totalAyahs;
      coveredAyahs += pageProg.coveredAyahs;
      juzSmoothAyahs += pageSmoothCounts[p - 1] ?? 0;
      for (const key of pageProg.needsReviewAyahs) juzReviewSet.add(key);
    }
    return {
      juz: juz.number,
      page: juz.page,
      status: summarizeGroupStatus(juzSmoothAyahs, juzReviewSet.size, juzTotalAyahs),
      coveredAyahs,
      totalAyahs: juzTotalAyahs,
      needsReviewAyahs: Array.from(juzReviewSet),
    };
  });

  const reviewReasons: Record<AyahKey, string[]> = {};
  for (const [k, set] of reviewReasonsMap.entries()) {
    reviewReasons[k] = Array.from(set);
  }

  return {
    pages,
    surahs,
    juzs,
    summary: {
      totalAyahs,
      memorizedAyahs: smoothAyahs + needsReviewAyahs,
      smoothAyahs,
      needsReviewAyahs,
      memorizedPages,
    },
    reviewReasons,
  };
}

const DAY_LABELS_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"] as const;
const DAY_LABELS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function toLocalDateKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** The days currently marked excused, as local date keys. */
export function activeExcusedDays(log: Record<string, { on: boolean }> | undefined): Set<string> {
  const out = new Set<string>();
  for (const [key, event] of Object.entries(log ?? {})) if (event.on) out.add(key);
  return out;
}

export function computeHafalanStreak(
  tasmiHistory: readonly TasmiSessionRecord[],
  nowMs: number = Date.now(),
  lang: "id" | "en" = "id",
  excusedDays: ReadonlySet<string> = new Set(),
): HafalanStreak {
  const byDay = new Map<string, { sessions: number; durationSec: number; ayahs: number }>();
  let validSessions = 0;

  for (const rec of tasmiHistory) {
    if (
      typeof rec.recitedWords === "number" &&
      rec.recitedWords === 0 &&
      (rec.recitedAyahs ?? 0) === 0
    ) {
      continue;
    }
    const ts = Date.parse(rec.startedAt);
    if (!Number.isFinite(ts)) continue;
    validSessions += 1;
    const key = toLocalDateKey(ts);
    const prev = byDay.get(key) ?? { sessions: 0, durationSec: 0, ayahs: 0 };
    const ayahs = rec.recitedAyahs ?? Math.max(1, rec.toAyah - rec.fromAyah + 1);
    byDay.set(key, {
      sessions: prev.sessions + 1,
      durationSec: prev.durationSec + Math.max(0, rec.durationSec || 0),
      ayahs: prev.ayahs + ayahs,
    });
  }

  const todayDate = new Date(nowMs);
  todayDate.setHours(12, 0, 0, 0);
  const todayKey = toLocalDateKey(todayDate.getTime());
  const todayStats = byDay.get(todayKey);

  // Current streak: count backwards from today, or from yesterday if today has no session yet.
  // An excused day is stepped over: it keeps the days on either side joined without counting.
  let currentStreak = 0;
  const cursor = new Date(todayDate.getTime());
  if (!byDay.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  for (let guard = 0; guard < 3660; guard += 1) {
    const key = toLocalDateKey(cursor.getTime());
    if (byDay.has(key)) currentStreak += 1;
    else if (!excusedDays.has(key)) break;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Longest streak across all recorded days, stepping over excused days the same way.
  const sortedDays = Array.from(byDay.keys()).sort();
  let longestStreak = 0;
  let run = 0;
  let prevDateMs: number | null = null;
  for (const key of sortedDays) {
    const [y, m, d] = key.split("-").map(Number);
    const curMs = Date.UTC(y, m - 1, d);
    let joined = prevDateMs !== null && curMs > prevDateMs;
    if (joined && prevDateMs !== null) {
      for (let gap = prevDateMs + 86_400_000; gap < curMs; gap += 86_400_000) {
        if (!excusedDays.has(new Date(gap).toISOString().slice(0, 10))) {
          joined = false;
          break;
        }
      }
    }
    run = joined ? run + 1 : 1;
    if (run > longestStreak) longestStreak = run;
    prevDateMs = curMs;
  }

  // Last 7 days (oldest -> today)
  const weekDays: StreakDay[] = [];
  const dayLabels = lang === "en" ? DAY_LABELS_EN : DAY_LABELS_ID;
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(todayDate.getTime());
    d.setDate(d.getDate() - offset);
    const key = toLocalDateKey(d.getTime());
    const stats = byDay.get(key);
    weekDays.push({
      dateKey: key,
      label: dayLabels[d.getDay()],
      active: Boolean(stats),
      excused: !stats && excusedDays.has(key),
      sessions: stats?.sessions ?? 0,
    });
  }

  return {
    currentStreak,
    longestStreak,
    todaySessions: todayStats?.sessions ?? 0,
    todayMinutes: Math.round((todayStats?.durationSec ?? 0) / 60),
    todayAyahs: todayStats?.ayahs ?? 0,
    totalSessions: validSessions,
    weekDays,
  };
}

export type TajweedCategoryKey = "madd" | "qalqalah" | "shadda" | "harakat" | "huruf";

export interface TajweedCategoryStat {
  key: TajweedCategoryKey;
  count: number;
  /** Fraction of total marks (0..1). */
  share: number;
}

export interface TajweedPatternStats {
  totalMarks: number;
  sessionCount: number;
  categories: TajweedCategoryStat[];
  topAyahs: { ayah: AyahKey; count: number }[];
}

const TAJWEED_CLASS_TO_CATEGORY: Record<string, TajweedCategoryKey> = {
  heard_madd: "madd",
  heard_length: "madd",
  heard_qalqalah: "qalqalah",
  heard_shadda: "shadda",
  heard_vowel: "harakat",
  heard_letter: "huruf",
  heard_word: "huruf",
};

/**
 * Aggregates TajweedFormer notes across recent Tasmi' and Tilawah sessions so learners can spot
 * recurring patterns (madd, qalqalah, shadda, harakat, letters/makhraj) over a rolling window.
 */
export function computeTajweedPatternStats(
  tasmiHistory: readonly TasmiSessionRecord[],
  tilawahHistory: readonly TilawahSessionRecord[] = [],
  nowMs: number = Date.now(),
  windowDays: number = 30,
): TajweedPatternStats {
  const cutoff = nowMs - windowDays * 86_400_000;
  const categoryCounts = new Map<TajweedCategoryKey, number>();
  const ayahCounts = new Map<AyahKey, number>();
  let totalMarks = 0;
  let sessionCount = 0;

  const ingest = (startedAt: string, mistakes: readonly TasmiMistakeRecord[] | undefined) => {
    if (!mistakes || mistakes.length === 0) return;
    const ts = Date.parse(startedAt);
    if (!Number.isFinite(ts) || ts < cutoff) return;
    let matchedInSession = 0;
    for (const m of mistakes) {
      const cat = TAJWEED_CLASS_TO_CATEGORY[m.errorClass];
      if (!cat) continue;
      matchedInSession += 1;
      totalMarks += 1;
      categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
      const ayahKey: AyahKey = `${m.surah}:${m.ayah}`;
      ayahCounts.set(ayahKey, (ayahCounts.get(ayahKey) ?? 0) + 1);
    }
    if (matchedInSession > 0) sessionCount += 1;
  };

  for (const s of tasmiHistory) ingest(s.startedAt, s.mistakes);
  for (const s of tilawahHistory) ingest(s.startedAt, s.mistakes);

  const categories: TajweedCategoryStat[] = Array.from(categoryCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({
      key,
      count,
      share: totalMarks > 0 ? count / totalMarks : 0,
    }));

  const topAyahs = Array.from(ayahCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([ayah, count]) => ({ ayah, count }));

  return { totalMarks, sessionCount, categories, topAyahs };
}
