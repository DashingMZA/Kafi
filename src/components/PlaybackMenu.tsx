import { useEffect, useState } from "react";
import { GlassSelect } from "./GlassSelect";
import type { AppLanguage, AyahKey, ReciterInfo, SurahInfo } from "../data/types";
import {
  REPEAT_OPTIONS,
  SPEED_OPTIONS,
  type PlaybackScope,
  type PlaybackScopeKind,
  type RepeatCount,
} from "../services/audio-controller";
import { customRange } from "../services/playback-ranges";
import { useI18n } from "../i18n";

export interface PlaybackMenuProps {
  scope: PlaybackScope;
  repeatCount: RepeatCount;
  speed: number;
  talaqqi: boolean;
  wordAudioHighlight?: boolean;
  surahs?: SurahInfo[];
  surahNumber: number;
  surahName: string;
  ayahCount: number;
  /** Ayah currently active, used as the default start of a custom range. */
  activeAyah: AyahKey;
  reciters?: ReciterInfo[];
  reciterId?: string;
  onChangeReciter?: (reciterId: string) => void;
  /** Minutes left on the sleep timer, or null when it is off. */
  sleepMinutes?: number | null;
  onChangeSleep?: (minutes: number | null) => void;
  onPrev?: () => void;
  onNext?: () => void;
  isSurahDownloaded?: boolean;
  downloadProgress?: { done: number; total: number } | null;
  onDownloadSurah?: () => void;
  onChange: (scope: PlaybackScope) => void;
  onSetRepeat: (count: RepeatCount) => void;
  onSetSpeed: (rate: number) => void;
  onToggleTalaqqi: (enabled: boolean) => void;
  /** Listen to the learner's turn after each ayah. Shown only while talaqqi is on. */
  talaqqiCheck?: boolean;
  onToggleTalaqqiCheck?: (enabled: boolean) => void;
  onToggleWordAudioHighlight?: (enabled: boolean) => void;
  onClose: () => void;
}

export const SLEEP_OPTIONS = [15, 30, 60] as const;

const SHORT_LABEL_ID: Record<PlaybackScopeKind, string> = {
  continue: "Lanjut",
  surah: "Surah",
  page: "Halaman",
  juz: "Juz",
  custom: "Rentang",
};

const SHORT_LABEL_EN: Record<PlaybackScopeKind, string> = {
  continue: "Continue",
  surah: "Surah",
  page: "Page",
  juz: "Juz",
  custom: "Range",
};

/** Short text for the dock button, e.g. "Surah ∞". */
export function scopeLabel(scope: PlaybackScope, lang: AppLanguage = "id"): string {
  const labels = lang === "en" ? SHORT_LABEL_EN : SHORT_LABEL_ID;
  return scope.loop ? `${labels[scope.kind]} ∞` : labels[scope.kind];
}

function formatRepeat(count: RepeatCount): string {
  return count === Infinity ? "∞" : `${count}×`;
}

function formatSpeed(rate: number): string {
  return `${String(rate).replace(/^0\./, ".")}×`;
}

/**
 * Every playback setting in one compact sheet: each setting is a labelled row of direct choices,
 * so nothing has to be cycled through and nothing needs a paragraph to explain it.
 */
export function PlaybackMenu({
  scope,
  repeatCount,
  speed,
  talaqqi,
  wordAudioHighlight = true,
  surahs,
  surahNumber,
  surahName,
  ayahCount,
  activeAyah,
  reciters,
  reciterId,
  onChangeReciter,
  sleepMinutes = null,
  onChangeSleep,
  onPrev,
  onNext,
  isSurahDownloaded = false,
  downloadProgress = null,
  onDownloadSurah,
  onChange,
  onSetRepeat,
  onSetSpeed,
  onToggleTalaqqi,
  talaqqiCheck = false,
  onToggleTalaqqiCheck,
  onToggleWordAudioHighlight,
  onClose,
}: PlaybackMenuProps) {
  const { tr } = useI18n();
  const activeNumber = Number(activeAyah.split(":")[1]) || 1;
  const scopeSurah = scope.from ? Number(scope.from.split(":")[0]) || surahNumber : surahNumber;
  const [rangeSurah, setRangeSurah] = useState(scopeSurah);
  const pickedSurahInfo = surahs?.find((s) => s.number === rangeSurah);
  const rangeAyahCount = pickedSurahInfo?.ayahs ?? ayahCount;
  const [from, setFrom] = useState(String(scope.from?.split(":")[1] ?? activeNumber));
  const [to, setTo] = useState(String(scope.to?.split(":")[1] ?? rangeAyahCount));

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const scopeOptions: { kind: PlaybackScopeKind; label: string }[] = [
    { kind: "continue", label: tr("Lanjut", "Continue") },
    { kind: "surah", label: "Surah" },
    { kind: "page", label: tr("Halaman", "Page") },
    { kind: "juz", label: "Juz" },
    { kind: "custom", label: tr("Rentang", "Range") },
  ];

  const choose = (kind: PlaybackScopeKind) => {
    if (kind === "custom") {
      const range = customRange(rangeSurah, Number(from), Number(to), rangeAyahCount);
      onChange({ kind, loop: true, ...range });
    } else {
      onChange({ kind, loop: kind === "continue" ? false : scope.kind === "continue" ? true : scope.loop });
    }
  };

  const updateRange = (nextSurah: number, nextFrom: string, nextTo: string) => {
    const max = surahs?.find((s) => s.number === nextSurah)?.ayahs ?? ayahCount;
    setRangeSurah(nextSurah);
    setFrom(nextFrom);
    setTo(nextTo);
    const range = customRange(nextSurah, Number(nextFrom), Number(nextTo), max);
    onChange({ kind: "custom", loop: scope.loop, ...range });
  };

  const chipGroup = <T,>(
    label: string,
    options: readonly { value: T; label: string; aria?: string }[],
    isActive: (value: T) => boolean,
    pick: (value: T) => void,
  ) => (
    <div className="pb-chips" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          role="radio"
          aria-checked={isActive(option.value)}
          aria-label={option.aria}
          className={`pb-chip ${isActive(option.value) ? "pb-chip--active" : ""}`}
          onClick={() => pick(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );

  const chips = <T,>(
    label: string,
    options: readonly { value: T; label: string; aria?: string }[],
    isActive: (value: T) => boolean,
    pick: (value: T) => void,
  ) => (
    <div className="pb-row">
      <span className="pb-row__label">{label}</span>
      {chipGroup(label, options, isActive, pick)}
    </div>
  );

  const isDownloading = downloadProgress !== null;

  return (
    <>
      <button
        type="button"
        className="playback-menu__backdrop"
        aria-label={tr("Tutup pengaturan putar", "Close playback settings")}
        onClick={onClose}
      />
      <div className="playback-menu" role="dialog" aria-label={tr("Pengaturan putar", "Playback settings")}>
        <div className="pb-head">
          <span className="pb-head__title">
            {tr("Pengaturan putar", "Playback settings")}
            <span className="pb-head__now">
              {surahName} · {tr("Ayat", "Ayah")} {activeNumber}
            </span>
          </span>
          {onPrev && (
            <button
              type="button"
              className="pb-icon-btn"
              onClick={onPrev}
              aria-label={tr("Ayat sebelumnya", "Previous ayah")}
              title={tr("Ayat sebelumnya", "Previous ayah")}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M6 5h2v14H6zM9.5 12 19 5.5v13z" />
              </svg>
            </button>
          )}
          {onNext && (
            <button
              type="button"
              className="pb-icon-btn"
              onClick={onNext}
              aria-label={tr("Ayat berikutnya", "Next ayah")}
              title={tr("Ayat berikutnya", "Next ayah")}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M16 5h2v14h-2zM14.5 12 5 18.5v-13z" />
              </svg>
            </button>
          )}
        </div>

        {/* Five places to play: they get the full width, and looping sits on the label's line. */}
        <div className="pb-block">
          <div className="pb-block__head">
            <span className="pb-row__label">{tr("Putar", "Play")}</span>
            {scope.kind !== "continue" && (
              <button
                type="button"
                role="switch"
                aria-checked={scope.loop}
                className="pb-switch pb-switch--inline"
                onClick={() => onChange({ ...scope, loop: !scope.loop })}
              >
                <span>{tr("Ulangi terus", "Loop")}</span>
                <span className={`app-menu__switch ${scope.loop ? "app-menu__switch--on" : ""}`} aria-hidden="true" />
              </button>
            )}
          </div>
          {chipGroup(
            tr("Putar", "Play"),
            scopeOptions.map((o) => ({ value: o.kind, label: o.label })),
            (kind) => scope.kind === kind,
            choose,
          )}
        </div>

        {scope.kind === "custom" && (
          <div className="pb-range">
            {surahs && surahs.length > 0 && (
              <GlassSelect
                ariaLabel={tr("Pilih Surah", "Choose Surah")}
                value={String(rangeSurah)}
                options={surahs.map((s) => ({ value: String(s.number), label: `${s.number}. ${s.name}` }))}
                onChange={(val) => {
                  const nextS = Number(val);
                  const max = surahs.find((s) => s.number === nextS)?.ayahs ?? 1;
                  updateRange(nextS, "1", String(max));
                }}
              />
            )}
            <input
              type="number"
              min={1}
              max={rangeAyahCount}
              value={from}
              onChange={(e) => updateRange(rangeSurah, e.target.value, to)}
              aria-label={tr(`Dari ayat (1 sampai ${rangeAyahCount})`, `From ayah (1 to ${rangeAyahCount})`)}
            />
            <span aria-hidden="true">–</span>
            <input
              type="number"
              min={1}
              max={rangeAyahCount}
              value={to}
              onChange={(e) => updateRange(rangeSurah, from, e.target.value)}
              aria-label={tr(`Sampai ayat (1 sampai ${rangeAyahCount})`, `To ayah (1 to ${rangeAyahCount})`)}
            />
          </div>
        )}

        {chips(
          tr("Ulang ayat", "Repeat"),
          REPEAT_OPTIONS.map((n) => ({
            value: n,
            label: formatRepeat(n),
            aria: n === Infinity ? tr("Ulang tanpa henti", "Repeat forever") : undefined,
          })),
          (n) => n === repeatCount,
          onSetRepeat,
        )}

        {chips(
          tr("Kecepatan", "Speed"),
          SPEED_OPTIONS.map((rate) => ({ value: rate, label: formatSpeed(rate), aria: `${rate}×` })),
          (rate) => rate === speed,
          onSetSpeed,
        )}

        {onChangeSleep &&
          chips(
            tr("Timer", "Timer"),
            [
              { value: null as number | null, label: tr("Mati", "Off") },
              ...SLEEP_OPTIONS.map((m) => ({
                value: m as number | null,
                label: `${m} ${tr("mnt", "min")}`,
                aria: tr(`Berhenti setelah ${m} menit`, `Stop after ${m} minutes`),
              })),
            ],
            (m) => m === sleepMinutes,
            onChangeSleep,
          )}

        {reciters && reciters.length > 0 && onChangeReciter && (
          <div className="pb-row">
            <span className="pb-row__label">{tr("Qari", "Reciter")}</span>
            <GlassSelect
              ariaLabel={tr("Pilih qari", "Choose reciter")}
              value={reciterId ?? reciters[0].id}
              options={reciters.map((r) => ({ value: r.id, label: r.name }))}
              onChange={onChangeReciter}
            />
          </div>
        )}

        <div className="pb-toggles">
          <button
            type="button"
            role="switch"
            aria-checked={talaqqi}
            className="pb-switch"
            onClick={() => onToggleTalaqqi(!talaqqi)}
            title={tr("Jeda setelah tiap ayat untuk menirukan", "Pause after each ayah so you can repeat")}
          >
            <span>
              {tr("Talaqqi", "Talaqqi")}
              <small>{tr("jeda tiap ayat", "pause each ayah")}</small>
            </span>
            <span className={`app-menu__switch ${talaqqi ? "app-menu__switch--on" : ""}`} aria-hidden="true" />
          </button>
          {talaqqi && onToggleTalaqqiCheck && (
            <button
              type="button"
              role="switch"
              aria-checked={talaqqiCheck}
              className="pb-switch pb-switch--child"
              onClick={() => onToggleTalaqqiCheck(!talaqqiCheck)}
            >
              <span>
                {tr("Dengarkan giliranku", "Listen to my turn")}
                <small>{tr("mikrofon menyimak tiap jeda", "the mic follows each pause")}</small>
              </span>
              <span
                className={`app-menu__switch ${talaqqiCheck ? "app-menu__switch--on" : ""}`}
                aria-hidden="true"
              />
            </button>
          )}
          {onToggleWordAudioHighlight && (
            <button
              type="button"
              role="switch"
              aria-checked={wordAudioHighlight}
              className="pb-switch"
              onClick={() => onToggleWordAudioHighlight(!wordAudioHighlight)}
            >
              <span>{tr("Sorot per kata", "Word highlight")}</span>
              <span
                className={`app-menu__switch ${wordAudioHighlight ? "app-menu__switch--on" : ""}`}
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        {onDownloadSurah && (
          <button
            type="button"
            className={`pb-download ${isSurahDownloaded ? "pb-download--done" : ""}`}
            onClick={onDownloadSurah}
            disabled={isDownloading}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {isSurahDownloaded ? <path d="M20 6 9 17l-5-5" /> : <path d="M12 4v11m-5-5 5 5 5-5M5 20h14" />}
            </svg>
            {isDownloading
              ? tr(
                  `Mengunduh ${downloadProgress.done} dari ${downloadProgress.total} ayat`,
                  `Downloading ${downloadProgress.done} of ${downloadProgress.total} ayahs`,
                )
              : isSurahDownloaded
                ? tr(`${surahName} tersimpan offline`, `${surahName} saved offline`)
                : tr(`Simpan ${surahName} untuk offline`, `Save ${surahName} for offline`)}
          </button>
        )}
      </div>
    </>
  );
}
