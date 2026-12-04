import { useEffect, useMemo, useState } from "react";
import type { LoadProgress } from "@tilawa/core";
import { GlassSelect } from "./GlassSelect";
import { NumberField } from "./NumberField";
import { useI18n } from "../i18n";
import { QalqalahChoice } from "./QalqalahChoice";
import type { AyahKey, PageEntry, SurahInfo, TasmiEngine, TilawahSessionRecord } from "../data/types";
import { buildPageTasmiCandidates, type DeclaredPassage } from "../services/tasmi-logic";

export interface TilawahSheetProps {
  open: boolean;
  visiblePages: PageEntry[];
  glyphAyahs?: Record<number, AyahKey[]>;
  surahs: SurahInfo[];
  /** Newest Tilawah session, for "continue where you stopped". */
  lastSession: TilawahSessionRecord | null;
  historyCount: number;
  loadingProgress: LoadProgress | null;
  isStarting: boolean;
  error: string | null;
  /** The engine that follows Tilawah; the choice shows only when both are offered. */
  engine?: TasmiEngine;
  onChangeEngine?: (engine: TasmiEngine) => void;
  /** With TajweedFormer: read the take once it ends and mark what was heard differently. */
  checkTajweed?: boolean;
  onChangeCheckTajweed?: (check: boolean) => void;
  qalqalahCheck?: boolean;
  onChangeQalqalahCheck?: (on: boolean) => void;
  /** This is a native app, where TajweedFormer is not offered: say the check is on the web version. */
  tajweedWebOnly?: boolean;
  onClose: () => void;
  onCancelLoad: () => void;
  /** Start reading from this ayah onward, to the end of its surah. */
  onStart: (passage: DeclaredPassage) => void;
  onOpenHistory: () => void;
  onOpenGuide: () => void;
}

type StartFrom = "page" | "custom";

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The ayah after `key`, moving into the next surah after a surah's last ayah. */
function nextAyah(key: AyahKey, surahs: Map<number, SurahInfo>): { surah: number; ayah: number } {
  const [s, a] = key.split(":").map(Number);
  const info = surahs.get(s);
  if (info && a < info.ayahs) return { surah: s, ayah: a + 1 };
  if (s < 114) return { surah: s + 1, ayah: 1 };
  return { surah: s, ayah: a };
}

/** Tilawah's start sheet: continue from the last session, start on this page or at any ayah, pick the engine. */
export function TilawahSheet({
  open,
  visiblePages,
  glyphAyahs,
  surahs,
  lastSession,
  historyCount,
  loadingProgress,
  isStarting,
  error,
  engine = "tilawa",
  onChangeEngine,
  checkTajweed = false,
  onChangeCheckTajweed,
  qalqalahCheck = false,
  onChangeQalqalahCheck,
  tajweedWebOnly = false,
  onClose,
  onCancelLoad,
  onStart,
  onOpenHistory,
  onOpenGuide,
}: TilawahSheetProps) {
  const { lang, isEn, tr } = useI18n();
  const surahByNum = useMemo(() => new Map(surahs.map((s) => [s.number, s])), [surahs]);
  const pageStart = useMemo(
    () => buildPageTasmiCandidates(visiblePages, surahs, glyphAyahs, lang)[0] ?? null,
    [visiblePages, surahs, glyphAyahs, lang],
  );
  const [startFrom, setStartFrom] = useState<StartFrom>("page");
  const [surah, setSurah] = useState(1);
  const [ayah, setAyah] = useState(1);

  useEffect(() => {
    if (!open) return;
    setStartFrom(pageStart ? "page" : "custom");
    if (pageStart) {
      setSurah(pageStart.surah);
      setAyah(pageStart.fromAyah);
    }
  }, [open, pageStart]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (loadingProgress) onCancelLoad();
      else if (!isStarting) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, loadingProgress, isStarting, onCancelLoad, onClose]);

  if (!open) return null;

  const isBusy = loadingProgress !== null || isStarting;
  const pct = loadingProgress ? Math.round(loadingProgress.fraction * 100) : 0;
  const surahName = (n: number) => surahByNum.get(n)?.name ?? `Surah ${n}`;
  const passageFrom = (s: number, a: number): DeclaredPassage => {
    const last = surahByNum.get(s)?.ayahs ?? a;
    const from = Math.max(1, Math.min(a, last));
    return { surah: s, fromAyah: from, toAyah: last };
  };
  const resume = lastSession ? nextAyah(lastSession.lastAyah, surahByNum) : null;
  const maxAyah = surahByNum.get(surah)?.ayahs ?? 286;
  const chosen =
    startFrom === "page" && pageStart ? passageFrom(pageStart.surah, pageStart.fromAyah) : passageFrom(surah, ayah);
  const daysAgo = lastSession
    ? Math.floor((Date.now() - new Date(lastSession.startedAt).getTime()) / (24 * 60 * 60 * 1000))
    : 0;
  const whenLabel =
    daysAgo <= 0 ? tr("hari ini", "today") : daysAgo === 1 ? tr("kemarin", "yesterday") : tr(`${daysAgo} hari lalu`, `${daysAgo} days ago`);

  return (
    <div
      className="palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={tr("Mulai Tilawah", "Start Tilawah")}
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div className="tasmi-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="tasmi-sheet__header tasmi-sheet__header--stacked">
          <div className="tasmi-sheet__header-top">
            <div>
              <h2 className="tasmi-sheet__title">Tilawah</h2>
              <p className="tasmi-sheet__subtitle">
                {tr("Baca dengan suara, halaman ikut berpindah", "Read aloud and the page follows")}
              </p>
            </div>
            <button
              type="button"
              className="ayah-popover__close"
              aria-label={tr("Tutup", "Close")}
              disabled={isBusy}
              onClick={onClose}
            >
              ×
            </button>
          </div>
          <div className="tasmi-sheet__header-actions">
            <button type="button" className="tasmi-sheet__history-btn" onClick={onOpenHistory} disabled={isBusy}>
              {tr("Riwayat Tilawah", "Tilawah history")}
              {historyCount > 0 ? ` (${historyCount})` : ""}
            </button>
            <button
              type="button"
              className="tasmi-sheet__history-btn tasmi-sheet__guide-btn"
              onClick={onOpenGuide}
              disabled={isBusy}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                <path d="M12 17h.01" />
              </svg>
              <span>{tr("Panduan", "Guide")}</span>
            </button>
          </div>
        </div>

        <div className="tasmi-sheet__body">
          {lastSession && resume && (
            <button
              type="button"
              className="tasmi-sheet__murajaah-cta"
              disabled={isBusy}
              onClick={() => onStart(passageFrom(resume.surah, resume.ayah))}
            >
              <span>
                <span className="tasmi-sheet__murajaah-title">{tr("Lanjutkan bacaan", "Continue reading")}</span>
                <span className="tasmi-sheet__murajaah-sub">
                  {tr(
                    `Dari ${surahName(resume.surah)} ayat ${resume.ayah} · terakhir ${whenLabel}`,
                    `From ${surahName(resume.surah)} ayah ${resume.ayah} · last read ${whenLabel}`,
                  )}
                </span>
              </span>
              <span className="tasmi-sheet__murajaah-pill">{tr("Lanjutkan", "Continue")}</span>
            </button>
          )}

          <div className="tasmi-sheet__section">
            <span className="tasmi-sheet__label">{tr("Mulai dari", "Start from")}</span>
            <div className="tasmi-sheet__options tasmi-sheet__options--compact">
              {pageStart && (
                <button
                  type="button"
                  disabled={isBusy}
                  className={`tasmi-sheet__option ${startFrom === "page" ? "tasmi-sheet__option--active" : ""}`}
                  onClick={() => setStartFrom("page")}
                >
                  <span className="tasmi-sheet__option-name">{tr("Halaman ini", "This page")}</span>
                  <span className="tasmi-sheet__option-scope">
                    {surahName(pageStart.surah)} {pageStart.fromAyah}
                  </span>
                </button>
              )}
              <button
                type="button"
                disabled={isBusy}
                className={`tasmi-sheet__option ${startFrom === "custom" ? "tasmi-sheet__option--active" : ""}`}
                onClick={() => setStartFrom("custom")}
              >
                <span className="tasmi-sheet__option-name">{tr("Pilih ayat", "Pick an ayah")}</span>
                <span className="tasmi-sheet__option-scope">{tr("Surah dan ayat lain", "Any surah and ayah")}</span>
              </button>
            </div>
            {startFrom === "custom" && (
              <div className="tasmi-sheet__range-row tasmi-sheet__range-row--equal">
                <div className="tasmi-sheet__field">
                  <span>Surah</span>
                  <GlassSelect
                    ariaLabel={tr("Pilih surah", "Select surah")}
                    value={String(surah)}
                    disabled={isBusy}
                    options={surahs.map((s) => ({ value: String(s.number), label: `${s.number}. ${s.name}` }))}
                    onChange={(val) => {
                      setSurah(Number(val));
                      setAyah(1);
                    }}
                  />
                </div>
                <label className="tasmi-sheet__field tasmi-sheet__field--num">
                  <span>{tr("Ayat", "Ayah")}</span>
                  <NumberField min={1} max={maxAyah} value={ayah} disabled={isBusy} onChange={setAyah} />
                </label>
              </div>
            )}
          </div>

          {onChangeEngine && (
            <div className="tasmi-sheet__inline">
              <span className="tasmi-sheet__label">{tr("Mesin", "Engine")}</span>
              <div className="app-menu__segmented" role="radiogroup" aria-label={tr("Mesin Tilawah", "Tilawah engine")}>
                {(
                  [
                    ["tilawa", "Tilawa"],
                    ["tajweedformer", "TajweedFormer"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    disabled={isBusy}
                    aria-checked={engine === value}
                    className={`app-menu__seg ${engine === value ? "app-menu__seg--active" : ""}`}
                    onClick={() => onChangeEngine(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="tasmi-sheet__option-scope">
            {engine === "tajweedformer"
              ? tr(
                  "TajweedFormer dari Quran Lab mengikuti bacaanmu dari ayat yang kamu pilih sampai akhir surah. Pemakaian pertama mengunduh model sekitar 57 MB. Quran Lab menerima hitungan pemakaian tanpa nama.",
                  "TajweedFormer by Quran Lab follows your reading from the ayah you pick to the end of the surah. The first use downloads a model of about 57 MB. Quran Lab receives anonymous usage counts.",
                )
              : tr(
                  "Tilawa mengenali ayat di mana pun kamu mulai membaca, jadi kamu juga boleh pindah ke surah lain.",
                  "Tilawa recognizes the ayah wherever you start reading, so you can also move to another surah.",
                )}
          </p>

          {engine === "tajweedformer" && onChangeCheckTajweed && (
            <>
              <div className="tasmi-sheet__inline">
                <span className="tasmi-sheet__label">{tr("Tajwid", "Tajweed")}</span>
                <div className="app-menu__segmented" role="radiogroup" aria-label={tr("Cek tajwid", "Tajweed check")}>
                  {(
                    [
                      [false, tr("Tidak dicek", "Not checked")],
                      [true, tr("Dicek", "Checked")],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={String(value)}
                      type="button"
                      role="radio"
                      disabled={isBusy}
                      aria-checked={checkTajweed === value}
                      className={`app-menu__seg ${checkTajweed === value ? "app-menu__seg--active" : ""}`}
                      onClick={() => onChangeCheckTajweed(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <p className="tasmi-sheet__option-scope">
                {checkTajweed
                  ? tr(
                      "Setelah kamu berhenti, TajweedFormer membaca ulang bacaanmu dan menandai kata yang terdengar berbeda dari teks ayat. Cek tajwid hanya ada di Kafi versi web, belum di aplikasi Android dan desktop.",
                      "When you stop, TajweedFormer reads your recitation again and marks words that sounded different from the ayah's text. The tajweed check is only on Kafi's web version, not yet in the Android and desktop apps.",
                    )
                  : tr(
                      "Cek tajwid hanya ada di Kafi versi web, belum di aplikasi Android dan desktop.",
                      "The tajweed check is only on Kafi's web version, not yet in the Android and desktop apps.",
                    )}
              </p>
              {checkTajweed && onChangeQalqalahCheck && (
                <QalqalahChoice on={qalqalahCheck} disabled={isBusy} onChange={onChangeQalqalahCheck} />
              )}
            </>
          )}

          {tajweedWebOnly && (
            <p className="tasmi-sheet__option-scope">
              {tr(
                "Ingin bacaanmu dicek tajwidnya? Fitur ini hanya ada di Kafi versi web. Buka Kafi di browser HP atau komputer, lalu pilih mesin TajweedFormer.",
                "Want your tajweed checked? This is only on Kafi's web version. Open Kafi in a phone or computer browser, then pick the TajweedFormer engine.",
              )}
            </p>
          )}

          {loadingProgress && (
            <div className="tasmi-sheet__progress" role="status" aria-live="polite">
              <div className="tasmi-sheet__progress-head">
                <span>
                  {loadingProgress.stage === "model"
                    ? tr("Mengunduh model suara offline", "Downloading offline speech model")
                    : tr("Menyiapkan mesin…", "Preparing the engine…")}
                </span>
                <span>
                  {loadingProgress.total > 0
                    ? `${pct}% · ${formatMb(loadingProgress.loaded)} / ${formatMb(loadingProgress.total)}`
                    : `${pct}%`}
                </span>
              </div>
              <div className="tasmi-sheet__progress-track">
                <div className="tasmi-sheet__progress-fill" style={{ width: `${Math.max(4, pct)}%` }} />
              </div>
              <button type="button" className="tasmi-sheet__cancel-btn" onClick={onCancelLoad}>
                {tr("Batalkan", "Cancel")}
              </button>
            </div>
          )}

          {error && (
            <div className="tasmi-sheet__error" role="alert">
              {error}
            </div>
          )}

          <p className="tasmi-sheet__disclaimer">
            {engine === "tajweedformer" && checkTajweed && onChangeCheckTajweed
              ? tr("Untuk setor hafalan, pakai Hafalan.", "To recite from memory, use Hifz.")
              : tr(
                  "Tilawah hanya mengikuti bacaan dan tidak menilai. Untuk setor hafalan, pakai Hafalan.",
                  "Tilawah only follows your reading and does not check it. To recite from memory, use Hifz.",
                )}
          </p>
        </div>

        <div className="tasmi-sheet__footer">
          <button type="button" className="tasmi-sheet__start-btn" disabled={isBusy} onClick={() => onStart(chosen)}>
            {isBusy
              ? tr("Menyiapkan...", "Preparing...")
              : isEn
                ? `Start at ${surahName(chosen.surah)} ${chosen.fromAyah}`
                : `Mulai dari ${surahName(chosen.surah)} ${chosen.fromAyah}`}
          </button>
        </div>
      </div>
    </div>
  );
}
