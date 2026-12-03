import { useI18n } from "../i18n";
import type { MurajaahCard, SurahInfo } from "../data/types";

const DISMISS_KEY = "kafi:today-strip:dismissed";

/** The strip stays closed for the rest of the day once the learner closes it. */
export function todayStripDismissed(todayKey: string): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === todayKey;
  } catch {
    return false;
  }
}

export function dismissTodayStrip(todayKey: string): void {
  try {
    localStorage.setItem(DISMISS_KEY, todayKey);
  } catch {
    // Without storage it closes for this visit only.
  }
}

/**
 * One line above the mushaf: what is due today and a way to start it. The mushaf stays the home;
 * the strip shows only when there is something to do, and closes for the day.
 */
export function TodayStrip({
  due,
  streak,
  surahs,
  onStart,
  onOpenSchedule,
  onDismiss,
}: {
  due: MurajaahCard[];
  streak: number;
  surahs: SurahInfo[];
  onStart: (card: MurajaahCard) => void;
  onOpenSchedule: () => void;
  onDismiss: () => void;
}) {
  const { tr } = useI18n();
  const first = due[0];
  if (!first) return null;
  const name = surahs.find((s) => s.number === first.surah)?.name ?? `Surah ${first.surah}`;
  const range = first.fromAyah === first.toAyah ? `${first.fromAyah}` : `${first.fromAyah}–${first.toAyah}`;
  const more = due.length - 1;
  const kind = first.kind === "ziyadah" ? tr("Hafalan baru", "New memorization") : tr("Muraja'ah", "Review");
  return (
    <div className="today-strip" role="region" aria-label={tr("Hari ini", "Today")}>
      <button type="button" className="today-strip__main" onClick={onOpenSchedule}>
        <span className="today-strip__title">
          {tr("Hari ini", "Today")}
          {streak > 0 && <span className="today-strip__streak">{tr(`· streak ${streak} hari`, `· ${streak}-day streak`)}</span>}
        </span>
        <span className="today-strip__sub">
          {kind}: {name} {range}
          {more > 0 && tr(` · ${more} lagi`, ` · ${more} more`)}
        </span>
      </button>
      <button type="button" className="today-strip__start" onClick={() => onStart(first)}>
        {tr("Mulai", "Start")}
      </button>
      <button
        type="button"
        className="today-strip__close"
        aria-label={tr("Tutup sampai besok", "Close until tomorrow")}
        onClick={onDismiss}
      >
        ×
      </button>
    </div>
  );
}
