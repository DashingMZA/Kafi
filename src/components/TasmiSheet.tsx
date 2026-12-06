import { useEffect, useMemo, useState } from "react";
import { GlassSelect } from "./GlassSelect";
import { NumberField } from "./NumberField";
import { useI18n } from "../i18n";
import type { LoadProgress } from "@tilawa/core";
import type {
  AyahKey,
  HifzBlurLevel,
  MurajaahCard,
  PageEntry,
  RecitationStrictness,
  ReciterInfo,
  SurahInfo,
  TasmiEngine,
  TasmiSessionKind,
} from "../data/types";
import {
  formatDueLabel,
  getDueMurajaahCards,
  getManzilDueCards,
  getNextMurajaahTarget,
  getSabqiCards,
} from "../services/murajaah-srs";
import { KUTTAB_PRESETS, type KuttabPresetId } from "../services/kuttab-logic";
import {
  buildPageTasmiCandidates,
  type DeclaredPassage,
  type RandomPool,
} from "../services/tasmi-logic";

export interface TasmiSheetProps {
  open: boolean;
  visiblePages: PageEntry[];
  glyphAyahs?: Record<number, AyahKey[]>;
  surahs: SurahInfo[];
  currentJuz?: number;
  initialAyah: AyahKey | null;
  historyCount: number;
  murajaahCards?: MurajaahCard[];
  loadingProgress: LoadProgress | null;
  isStarting: boolean;
  error: string | null;
  hifzBlurLevel?: HifzBlurLevel;
  onChangeHifzBlurLevel?: (level: HifzBlurLevel) => void;
  /** The engine that checks a declared passage; the choice shows only when both are offered. */
  engine?: TasmiEngine;
  onChangeEngine?: (engine: TasmiEngine) => void;
  strictness?: RecitationStrictness;
  onChangeStrictness?: (level: RecitationStrictness) => void;
  onClose: () => void;
  onCancelLoad: () => void;
  /** Close the sheet and start Tilawah, the follow-along reading mode. */
  onStartTilawah: () => void;
  onStartMemorization: (
    passage: DeclaredPassage,
    enableBlur: boolean,
    kind?: TasmiSessionKind,
  ) => void;
  onStartKuttab?: (
    passage: DeclaredPassage,
    options: {
      kuttabChain: boolean;
      blurOnChain: boolean;
      tikrarCount: number;
      rabtCount: number;
      includeSabaq: boolean;
    },
  ) => void;
  onStartRandom?: (pool: RandomPool, enableBlur: boolean) => void;
  reciters?: ReciterInfo[];
  reciterId?: string;
  onChangeReciter?: (reciterId: string) => void;
  playbackSpeed?: number;
  onChangePlaybackSpeed?: (speed: number) => void;
  onOpenHistory: () => void;
  onOpenGuide: () => void;
  streakSummary?: { currentStreak: number; todaySessions: number; todayMinutes: number };
}

const STAGE_LABELS_ID: Record<string, string> = {
  model: "Mengunduh model suara offline",
  reference: "Menyiapkan teks rujukan Al-Qur'an",
  warmup: "Menyiapkan mesin Hafalan",
};

const STAGE_LABELS_EN: Record<string, string> = {
  model: "Downloading offline speech model",
  reference: "Preparing Quran reference text",
  warmup: "Warming up Hifz engine",
};

const KUTTAB_SPEEDS = [0.75, 1, 1.25] as const;

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TasmiSheet({
  open,
  visiblePages,
  glyphAyahs,
  surahs,
  currentJuz = 1,
  initialAyah,
  historyCount,
  murajaahCards = [],
  loadingProgress,
  isStarting,
  error,
  hifzBlurLevel = "full",
  onChangeHifzBlurLevel,
  engine = "tilawa",
  onChangeEngine,
  strictness = "strict",
  onChangeStrictness,
  onClose,
  onCancelLoad,
  onStartTilawah,
  onStartMemorization,
  onStartKuttab,
  onStartRandom,
  reciters,
  reciterId,
  onChangeReciter,
  playbackSpeed = 1,
  onChangePlaybackSpeed,
  onOpenHistory,
  onOpenGuide,
  streakSummary,
}: TasmiSheetProps) {
  const { lang, isEn, tr } = useI18n();
  const stageLabels = isEn ? STAGE_LABELS_EN : STAGE_LABELS_ID;
  const candidates = useMemo(
    () => buildPageTasmiCandidates(visiblePages, surahs, glyphAyahs, lang),
    [visiblePages, surahs, glyphAyahs, lang],
  );

  const surahByNum = useMemo(() => {
    const map = new Map<number, SurahInfo>();
    for (const s of surahs) map.set(s.number, s);
    return map;
  }, [surahs]);

  const dueMurajaah = useMemo(() => getDueMurajaahCards(murajaahCards), [murajaahCards]);
  const nextMurajaah = useMemo(() => getNextMurajaahTarget(murajaahCards), [murajaahCards]);
  const manzilDue = useMemo(() => getManzilDueCards(murajaahCards), [murajaahCards]);
  const sabqiCards = useMemo(() => getSabqiCards(murajaahCards), [murajaahCards]);

  const [mode, setMode] = useState<"memorization" | "kuttab" | "random">("memorization");
  const [kuttabChain, setKuttabChain] = useState<boolean>(true);
  const [kuttabPreset, setKuttabPreset] = useState<KuttabPresetId>("standar");
  const [selectedSurah, setSelectedSurah] = useState<number>(1);
  const [fromAyah, setFromAyah] = useState<number>(1);
  const [toAyah, setToAyah] = useState<number>(7);
  const [enableBlur, setEnableBlur] = useState<boolean>(true);
  const [selectedOptionId, setSelectedOptionId] = useState<string>("");
  const [randomScopeKind, setRandomScopeKind] = useState<"juz" | "surah">("juz");
  const [randomFromJuz, setRandomFromJuz] = useState<number>(currentJuz);
  const [randomToJuz, setRandomToJuz] = useState<number>(currentJuz);
  const [randomFromSurah, setRandomFromSurah] = useState<number>(1);
  const [randomToSurah, setRandomToSurah] = useState<number>(1);
  const [randomFromAyah, setRandomFromAyah] = useState<number>(1);
  const [randomToAyah, setRandomToAyah] = useState<number>(7);

  // Sync defaults whenever the sheet opens
  useEffect(() => {
    if (!open) return;

    const clampedJuz = Math.max(1, Math.min(30, currentJuz));
    setRandomFromJuz(clampedJuz);
    setRandomToJuz(clampedJuz);

    if (initialAyah) {
      const [sStr, aStr] = initialAyah.split(":");
      const s = Number(sStr);
      const a = Number(aStr);
      const match = candidates.find((c) => c.surah === s && a >= c.fromAyah && a <= c.toAyah);
      const info = surahByNum.get(s);
      if (match) {
        setSelectedOptionId(a === match.fromAyah ? match.id : "custom");
        setSelectedSurah(match.surah);
        setFromAyah(a);
        setToAyah(match.toAyah);
        setRandomFromSurah(match.surah);
        setRandomToSurah(match.surah);
        setRandomFromAyah(1);
        setRandomToAyah(info?.ayahs ?? match.toAyah);
        return;
      }
      if (info) {
        const clampedA = Number.isFinite(a) ? Math.max(1, Math.min(a, info.ayahs)) : 1;
        setSelectedOptionId("custom");
        setSelectedSurah(info.number);
        setFromAyah(clampedA);
        setToAyah(info.ayahs);
        setRandomFromSurah(info.number);
        setRandomToSurah(info.number);
        setRandomFromAyah(1);
        setRandomToAyah(info.ayahs);
        return;
      }
    }

    if (candidates.length > 0) {
      const first = candidates[0];
      const info = surahByNum.get(first.surah);
      setSelectedOptionId(first.id);
      setSelectedSurah(first.surah);
      setFromAyah(first.fromAyah);
      setToAyah(first.toAyah);
      setRandomFromSurah(first.surah);
      setRandomToSurah(first.surah);
      setRandomFromAyah(1);
      setRandomToAyah(info?.ayahs ?? first.toAyah);
    }
  }, [open, initialAyah, currentJuz, candidates, surahByNum]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (loadingProgress) {
          onCancelLoad();
        } else if (!isStarting) {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, loadingProgress, isStarting, onCancelLoad, onClose]);

  if (!open) return null;

  const activeSurahInfo = surahByNum.get(selectedSurah);
  const maxAyah = activeSurahInfo?.ayahs ?? 286;
  const isBusy = loadingProgress !== null || isStarting;

  const clampedFrom = Math.max(1, Math.min(fromAyah, maxAyah));
  const clampedTo = Math.max(clampedFrom, Math.min(toAyah, maxAyah));

  const pct = loadingProgress ? Math.round(loadingProgress.fraction * 100) : 0;

  return (
    <div
      className="palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={tr("Mulai Hafalan", "Start Hifz")}
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div className="tasmi-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="tasmi-sheet__header tasmi-sheet__header--stacked">
          <div className="tasmi-sheet__header-top">
            <div>
              <h2 className="tasmi-sheet__title">{tr("Hafalan", "Hifz")}</h2>
              <p className="tasmi-sheet__subtitle">
                {tr("Suaramu diproses di perangkat", "Your voice is processed on-device")}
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
            <button
              type="button"
              className="tasmi-sheet__history-btn"
              onClick={onOpenHistory}
              disabled={isBusy}
              aria-label={tr("Evaluasi Hafalan", "Hifz Evaluation")}
            >
              {tr("Evaluasi Hafalan", "Hifz Evaluation")}{historyCount > 0 ? ` (${historyCount})` : ""}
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

        <div className="tasmi-sheet__modes" role="tablist" aria-label={tr("Mode Hafalan", "Hifz Mode")}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "memorization"}
            className={`tasmi-sheet__mode-btn ${
              mode === "memorization" ? "tasmi-sheet__mode-btn--active" : ""
            }`}
            disabled={isBusy}
            onClick={() => setMode("memorization")}
          >
            {tr("Setor", "Recite")}
          </button>
          {onStartKuttab && (
            <button
              type="button"
              role="tab"
              aria-selected={mode === "kuttab"}
              className={`tasmi-sheet__mode-btn ${
                mode === "kuttab" ? "tasmi-sheet__mode-btn--active" : ""
              }`}
              disabled={isBusy}
              onClick={() => setMode("kuttab")}
            >
              Kuttab
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={mode === "random"}
            className={`tasmi-sheet__mode-btn ${
              mode === "random" ? "tasmi-sheet__mode-btn--active" : ""
            }`}
            disabled={isBusy}
            onClick={() => setMode("random")}
          >
            {tr("Uji Acak", "Random")}
          </button>
        </div>

        <div className="tasmi-sheet__body">
          {streakSummary && (streakSummary.currentStreak > 0 || streakSummary.todaySessions > 0) && (
            <div className="tasmi-sheet__streak-pill">
              <span>
                {tr(
                  `Streak ${streakSummary.currentStreak} hari`,
                  `${streakSummary.currentStreak}-day streak`,
                )}
              </span>
              <span>
                {tr(
                  `Hari ini: ${streakSummary.todaySessions} sesi (${streakSummary.todayMinutes} mnt)`,
                  `Today: ${streakSummary.todaySessions} sessions (${streakSummary.todayMinutes} min)`,
                )}
              </span>
            </div>
          )}
          {mode === "memorization" || mode === "kuttab" ? (
            <>
              {mode === "kuttab" && manzilDue.length > 0 && (
                <button
                  type="button"
                  className="tasmi-sheet__murajaah-cta"
                  disabled={isBusy}
                  onClick={() =>
                    onStartMemorization(
                      {
                        surah: manzilDue[0].surah,
                        fromAyah: manzilDue[0].fromAyah,
                        toAyah: manzilDue[0].toAyah,
                      },
                      true,
                      "murajaah",
                    )
                  }
                >
                  <span>
                    <span className="tasmi-sheet__murajaah-title">
                      {tr(
                        `Muraja'ah dulu (${manzilDue.length} jatuh tempo)`,
                        `Review Manzil first (${manzilDue.length} due)`,
                      )}
                    </span>
                    <span className="tasmi-sheet__murajaah-sub">
                      {`${surahByNum.get(manzilDue[0].surah)?.name ?? `Surah ${manzilDue[0].surah}`} ${manzilDue[0].fromAyah}–${manzilDue[0].toAyah} · ${tr("opsional", "optional")}`}
                    </span>
                  </span>
                  <span className="tasmi-sheet__murajaah-pill">{tr("Mulai", "Start")}</span>
                </button>
              )}

              {mode === "kuttab" && manzilDue.length === 0 && sabqiCards.length > 0 && (
                <button
                  type="button"
                  className="tasmi-sheet__murajaah-cta"
                  disabled={isBusy}
                  onClick={() =>
                    onStartMemorization(
                      {
                        surah: sabqiCards[0].surah,
                        fromAyah: sabqiCards[0].fromAyah,
                        toAyah: sabqiCards[0].toAyah,
                      },
                      true,
                      "ziyadah",
                    )
                  }
                >
                  <span>
                    <span className="tasmi-sheet__murajaah-title">
                      {tr(
                        `Ulangi hafalan 7 hari terakhir (${sabqiCards.length})`,
                        `Reinforce last 7 days (${sabqiCards.length})`,
                      )}
                    </span>
                    <span className="tasmi-sheet__murajaah-sub">
                      {`${surahByNum.get(sabqiCards[0].surah)?.name ?? `Surah ${sabqiCards[0].surah}`} ${sabqiCards[0].fromAyah}–${sabqiCards[0].toAyah}`}
                    </span>
                  </span>
                  <span className="tasmi-sheet__murajaah-pill">{tr("Ulangi", "Review")}</span>
                </button>
              )}

              {mode === "memorization" && nextMurajaah && (
                <button
                  type="button"
                  className="tasmi-sheet__murajaah-cta"
                  disabled={isBusy}
                  onClick={() =>
                    onStartMemorization(
                      {
                        surah: nextMurajaah.surah,
                        fromAyah: nextMurajaah.fromAyah,
                        toAyah: nextMurajaah.toAyah,
                      },
                      true,
                      nextMurajaah.kind,
                    )
                  }
                >
                  <span>
                    <span className="tasmi-sheet__murajaah-title">
                      {tr("Muraja'ah Hari Ini", "Today's Muraja'ah")}
                      {dueMurajaah.length > 0 ? ` (${dueMurajaah.length})` : ""}
                    </span>
                    <span className="tasmi-sheet__murajaah-sub">
                      {surahByNum.get(nextMurajaah.surah)?.name ?? `Surah ${nextMurajaah.surah}`}{" "}
                      {nextMurajaah.fromAyah}–{nextMurajaah.toAyah} ·{" "}
                      {formatDueLabel(nextMurajaah.dueAt, undefined, lang)}
                    </span>
                  </span>
                  <span className="tasmi-sheet__murajaah-pill">{tr("Mulai", "Start")}</span>
                </button>
              )}

              <div className="tasmi-sheet__section">
                <span className="tasmi-sheet__label">{tr("Cakupan", "Passage")}</span>
                <div className="tasmi-sheet__options tasmi-sheet__options--compact">
                  {candidates.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isBusy}
                      className={`tasmi-sheet__option ${
                        selectedOptionId === opt.id ? "tasmi-sheet__option--active" : ""
                      }`}
                      onClick={() => {
                        setSelectedOptionId(opt.id);
                        setSelectedSurah(opt.surah);
                        setFromAyah(opt.fromAyah);
                        setToAyah(opt.toAyah);
                      }}
                    >
                      <span className="tasmi-sheet__option-name">
                        {opt.surah}. {opt.surahName}
                      </span>
                      <span className="tasmi-sheet__option-scope">{opt.scopeLabel}</span>
                    </button>
                  ))}

                  {activeSurahInfo && (
                    <button
                      type="button"
                      disabled={isBusy}
                      className={`tasmi-sheet__option ${
                        selectedOptionId === "full-surah" ? "tasmi-sheet__option--active" : ""
                      }`}
                      onClick={() => {
                        setSelectedOptionId("full-surah");
                        setFromAyah(1);
                        setToAyah(activeSurahInfo.ayahs);
                      }}
                    >
                      <span className="tasmi-sheet__option-name">{tr("Surah penuh", "Full surah")}</span>
                      <span className="tasmi-sheet__option-scope">
                        {tr("Ayat", "Ayah")} 1–{activeSurahInfo.ayahs}
                      </span>
                    </button>
                  )}
                </div>
                <div className="tasmi-sheet__range-row">
                  <div className="tasmi-sheet__field">
                    <span>Surah</span>
                    <GlassSelect
                      ariaLabel={tr("Pilih Surah", "Select Surah")}
                      value={String(selectedSurah)}
                      disabled={isBusy}
                      options={surahs.map((s) => ({ value: String(s.number), label: `${s.number}. ${s.name}` }))}
                      onChange={(val) => {
                        const s = Number(val);
                        const info = surahByNum.get(s);
                        setSelectedOptionId("custom");
                        setSelectedSurah(s);
                        setFromAyah(1);
                        setToAyah(info?.ayahs ?? 1);
                      }}
                    />
                  </div>

                  <label className="tasmi-sheet__field tasmi-sheet__field--num">
                    <span>{tr("Dari ayat", "From ayah")}</span>
                    <NumberField
                      min={1}
                      max={maxAyah}
                      value={fromAyah}
                      disabled={isBusy}
                      onChange={(n) => {
                        setSelectedOptionId("custom");
                        setFromAyah(n);
                      }}
                    />
                  </label>

                  <label className="tasmi-sheet__field tasmi-sheet__field--num">
                    <span>{tr("Sampai", "To")}</span>
                    <NumberField
                      min={1}
                      max={maxAyah}
                      value={toAyah}
                      disabled={isBusy}
                      onChange={(n) => {
                        setSelectedOptionId("custom");
                        setToAyah(n);
                      }}
                    />
                  </label>
                </div>
              </div>

              {mode === "kuttab" && (
                <div className="tasmi-sheet__section">
                  <span className="tasmi-sheet__label">{tr("Ritme hafalan", "Memorization pace")}</span>
                  <div className="kuttab-presets" role="radiogroup" aria-label={tr("Ritme hafalan", "Memorization pace")}>
                    {(
                      [
                        ["ringkas", tr("Ringkas", "Quick"), tr("1× ulang", "1× repeat")],
                        ["standar", tr("Standar", "Standard"), tr("5× ulang", "5× repeat")],
                        ["intensif", tr("Intensif", "Intensive"), tr("20× ulang", "20× repeat")],
                      ] as const
                    ).map(([id, label, sub]) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        disabled={isBusy}
                        aria-checked={kuttabPreset === id}
                        className={`kuttab-preset ${kuttabPreset === id ? "kuttab-preset--active" : ""}`}
                        onClick={() => setKuttabPreset(id)}
                      >
                        <strong>{label}</strong>
                        <span>{sub}</span>
                      </button>
                    ))}
                  </div>
                  <p className="tasmi-sheet__option-scope">
                    {kuttabChain
                      ? tr(
                          `Dengar qari → ulang ${KUTTAB_PRESETS[kuttabPreset].tikrarCount}× per ayat → sambung ${KUTTAB_PRESETS[kuttabPreset].rabtCount}× → setor akhir.`,
                          `Listen → repeat ${KUTTAB_PRESETS[kuttabPreset].tikrarCount}× per ayah → chain ${KUTTAB_PRESETS[kuttabPreset].rabtCount}× → final check.`,
                        )
                      : tr(
                          `Dengar qari → ulang ${KUTTAB_PRESETS[kuttabPreset].tikrarCount}× per ayat → setor akhir.`,
                          `Listen → repeat ${KUTTAB_PRESETS[kuttabPreset].tikrarCount}× per ayah → final check.`,
                        )}
                  </p>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={kuttabChain}
                    disabled={isBusy}
                    className="pb-switch"
                    onClick={() => setKuttabChain((v) => !v)}
                  >
                    <span>
                      {tr("Sambung berantai (Rabt)", "Cumulative chaining (Rabt)")}
                      <small>
                        {tr("Sambung dari ayat awal tiap selesai 1 ayat", "Chain from the first ayah after each new one")}
                      </small>
                    </span>
                    <span className={`app-menu__switch ${kuttabChain ? "app-menu__switch--on" : ""}`} aria-hidden="true" />
                  </button>
                  {reciters && reciters.length > 0 && onChangeReciter && (
                    <div className="tasmi-sheet__inline">
                      <span className="tasmi-sheet__label">{tr("Qari", "Reciter")}</span>
                      <GlassSelect
                        ariaLabel={tr("Pilih qari", "Choose reciter")}
                        value={reciterId ?? reciters[0].id}
                        disabled={isBusy}
                        options={reciters.map((r) => ({ value: r.id, label: r.name }))}
                        onChange={onChangeReciter}
                      />
                    </div>
                  )}
                  {onChangePlaybackSpeed && (
                    <div className="tasmi-sheet__inline">
                      <span className="tasmi-sheet__label">{tr("Kecepatan qari", "Reciter speed")}</span>
                      <div className="app-menu__segmented" role="radiogroup" aria-label={tr("Kecepatan qari", "Reciter speed")}>
                        {KUTTAB_SPEEDS.map((rate) => (
                          <button
                            key={rate}
                            type="button"
                            role="radio"
                            disabled={isBusy}
                            aria-checked={playbackSpeed === rate}
                            className={`app-menu__seg ${playbackSpeed === rate ? "app-menu__seg--active" : ""}`}
                            onClick={() => onChangePlaybackSpeed(rate)}
                          >
                            {rate}×
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="tasmi-sheet__inline">
                <span className="tasmi-sheet__label">{tr("Sembunyikan ayat", "Hide ayahs")}</span>
                <div
                  className="app-menu__segmented"
                  role="radiogroup"
                  aria-label={tr("Sembunyikan ayat", "Hide ayahs")}
                >
                  {(
                    [
                      ["off", tr("Tidak", "Off")],
                      ["full", tr("Penuh", "Full")],
                      ["first-word", tr("Kata awal", "First word")],
                    ] as const
                  ).map(([value, label]) => {
                    const active = value === "off" ? !enableBlur : enableBlur && hifzBlurLevel === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        disabled={isBusy}
                        aria-checked={active}
                        className={`app-menu__seg ${active ? "app-menu__seg--active" : ""}`}
                        onClick={() => {
                          if (value === "off") {
                            setEnableBlur(false);
                            return;
                          }
                          setEnableBlur(true);
                          onChangeHifzBlurLevel?.(value);
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="tasmi-sheet__free-box">
                <p>
                  {tr(
                    "Aplikasi memilih 1 ayat acak lalu membacakannya. Ayat setelahnya disamarkan; lanjutkan bacaannya untuk dicek.",
                    "The app picks and plays one random ayah. The following ayahs are hidden; continue reciting so Kafi can check you.",
                  )}
                </p>
              </div>

              <div className="tasmi-sheet__section">
                <span className="tasmi-sheet__label">{tr("Rentang uji acak", "Random test range")}</span>
                <div
                  className="tasmi-sheet__blur-level"
                  role="group"
                  aria-label={tr("Jenis rentang uji acak", "Random test range type")}
                >
                  <button
                    type="button"
                    disabled={isBusy}
                    className={`app-menu__choice ${randomScopeKind === "juz" ? "app-menu__choice--active" : ""}`}
                    aria-pressed={randomScopeKind === "juz"}
                    onClick={() => setRandomScopeKind("juz")}
                  >
                    {tr("Per Juz", "By Juz")}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    className={`app-menu__choice ${randomScopeKind === "surah" ? "app-menu__choice--active" : ""}`}
                    aria-pressed={randomScopeKind === "surah"}
                    onClick={() => setRandomScopeKind("surah")}
                  >
                    {tr("Per Surah", "By Surah")}
                  </button>
                </div>

                {randomScopeKind === "juz" ? (
                  <div className="tasmi-sheet__range-row tasmi-sheet__range-row--equal">
                    <div className="tasmi-sheet__field">
                      <span>{tr("Dari Juz", "From Juz")}</span>
                      <GlassSelect
                        ariaLabel={tr("Dari Juz", "From Juz")}
                        value={String(randomFromJuz)}
                        disabled={isBusy}
                        options={Array.from({ length: 30 }, (_, i) => ({
                          value: String(i + 1),
                          label: `Juz ${i + 1}`,
                        }))}
                        onChange={(val) => {
                          const j = Number(val);
                          setRandomFromJuz(j);
                          if (j > randomToJuz) setRandomToJuz(j);
                        }}
                      />
                    </div>
                    <div className="tasmi-sheet__field">
                      <span>{tr("Sampai Juz", "To Juz")}</span>
                      <GlassSelect
                        ariaLabel={tr("Sampai Juz", "To Juz")}
                        value={String(randomToJuz)}
                        disabled={isBusy}
                        options={Array.from({ length: 30 }, (_, i) => ({
                          value: String(i + 1),
                          label: `Juz ${i + 1}`,
                        }))}
                        onChange={(val) => {
                          const j = Number(val);
                          setRandomToJuz(j);
                          if (j < randomFromJuz) setRandomFromJuz(j);
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="tasmi-sheet__range-row tasmi-sheet__range-row--equal">
                      <div className="tasmi-sheet__field">
                        <span>{tr("Dari Surah", "From Surah")}</span>
                        <GlassSelect
                          ariaLabel={tr("Dari Surah", "From Surah")}
                          value={String(randomFromSurah)}
                          disabled={isBusy}
                          options={surahs.map((s) => ({ value: String(s.number), label: `${s.number}. ${s.name}` }))}
                          onChange={(val) => {
                            const s = Number(val);
                            setRandomFromSurah(s);
                            if (s > randomToSurah) setRandomToSurah(s);
                            const info = surahByNum.get(s);
                            setRandomFromAyah(1);
                            setRandomToAyah(info?.ayahs ?? 1);
                          }}
                        />
                      </div>
                      <div className="tasmi-sheet__field">
                        <span>{tr("Sampai Surah", "To Surah")}</span>
                        <GlassSelect
                          ariaLabel={tr("Sampai Surah", "To Surah")}
                          value={String(randomToSurah)}
                          disabled={isBusy}
                          options={surahs.map((s) => ({ value: String(s.number), label: `${s.number}. ${s.name}` }))}
                          onChange={(val) => {
                            const s = Number(val);
                            setRandomToSurah(s);
                            if (s < randomFromSurah) setRandomFromSurah(s);
                            const info = surahByNum.get(s);
                            setRandomFromAyah(1);
                            setRandomToAyah(info?.ayahs ?? 1);
                          }}
                        />
                      </div>
                    </div>

                    {randomFromSurah === randomToSurah && (
                      <div className="tasmi-sheet__range-row tasmi-sheet__range-row--equal">
                        <label className="tasmi-sheet__field tasmi-sheet__field--num">
                          <span>{tr("Dari ayat", "From ayah")}</span>
                          <NumberField
                            min={1}
                            max={surahByNum.get(randomFromSurah)?.ayahs ?? 286}
                            value={randomFromAyah}
                            disabled={isBusy}
                            onChange={setRandomFromAyah}
                          />
                        </label>
                        <label className="tasmi-sheet__field tasmi-sheet__field--num">
                          <span>{tr("Sampai", "To")}</span>
                          <NumberField
                            min={1}
                            max={surahByNum.get(randomFromSurah)?.ayahs ?? 286}
                            value={randomToAyah}
                            disabled={isBusy}
                            onChange={setRandomToAyah}
                          />
                        </label>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="tasmi-sheet__inline">
                <span className="tasmi-sheet__label">{tr("Sembunyikan ayat", "Hide ayahs")}</span>
                <div
                  className="app-menu__segmented"
                  role="radiogroup"
                  aria-label={tr("Sembunyikan ayat", "Hide ayahs")}
                >
                  {(
                    [
                      ["off", tr("Tidak", "Off")],
                      ["full", tr("Penuh", "Full")],
                      ["first-word", tr("Kata awal", "First word")],
                    ] as const
                  ).map(([value, label]) => {
                    const active = value === "off" ? !enableBlur : enableBlur && hifzBlurLevel === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        disabled={isBusy}
                        aria-checked={active}
                        className={`app-menu__seg ${active ? "app-menu__seg--active" : ""}`}
                        onClick={() => {
                          if (value === "off") {
                            setEnableBlur(false);
                            return;
                          }
                          setEnableBlur(true);
                          onChangeHifzBlurLevel?.(value);
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {onChangeEngine && (
            <div className="tasmi-sheet__inline">
              <span className="tasmi-sheet__label">{tr("Mesin", "Engine")}</span>
              <div className="app-menu__segmented" role="radiogroup" aria-label={tr("Mesin Hafalan", "Hifz engine")}>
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

          {engine === "tajweedformer" && onChangeStrictness && (
            <div className="tasmi-sheet__inline">
              <span className="tasmi-sheet__label">{tr("Ketelitian", "Strictness")}</span>
              <div className="app-menu__segmented" role="radiogroup" aria-label={tr("Ketelitian koreksi", "Correction strictness")}>
                {(
                  [
                    ["easy", tr("Ringan", "Easy")],
                    ["normal", tr("Normal", "Normal")],
                    ["strict", tr("Ketat", "Strict")],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    disabled={isBusy}
                    aria-checked={strictness === value}
                    className={`app-menu__seg ${strictness === value ? "app-menu__seg--active" : ""}`}
                    onClick={() => onChangeStrictness(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="tasmi-sheet__disclaimer">
            {engine === "tajweedformer"
              ? strictness === "easy"
                ? tr(
                    "Cek hafalan otomatis: fokus kata & huruf inti.",
                    "Auto Hifz check: core words & letters.",
                  )
                : strictness === "normal"
                  ? tr(
                      "Cek hafalan otomatis: kata, huruf, harakat, & panjang-pendek.",
                      "Auto Hifz check: words, letters, vowels, & vowel length.",
                    )
                  : tr(
                      "Cek hafalan otomatis: lengkap + mad, qalqalah, & tasydid.",
                      "Auto Hifz check: full + madd, qalqalah, & shadda.",
                    )
              : tr("Mengecek ketepatan kata/hafalan.", "Checks word and memorization accuracy.")}
          </p>

          {loadingProgress && (
            <div className="tasmi-sheet__progress" role="status" aria-live="polite">
              <div className="tasmi-sheet__progress-head">
                <span>
                  {stageLabels[loadingProgress.stage] ?? tr("Memuat model...", "Loading model...")}
                  {loadingProgress.fromCache ? tr(" (dari cache)", " (cached)") : ""}
                </span>
                <span>
                  {loadingProgress.total > 0
                    ? `${pct}% · ${formatMb(loadingProgress.loaded)} / ${formatMb(loadingProgress.total)}`
                    : `${pct}%`}
                </span>
              </div>
              <div className="tasmi-sheet__progress-track">
                <div
                  className="tasmi-sheet__progress-fill"
                  style={{ width: `${Math.max(4, pct)}%` }}
                />
              </div>
              <button
                type="button"
                className="tasmi-sheet__cancel-btn"
                onClick={onCancelLoad}
              >
                {tr("Batalkan", "Cancel")}
              </button>
            </div>
          )}

          {error && (
            <div className="tasmi-sheet__error" role="alert">
              {error}
            </div>
          )}

          <button
            type="button"
            className="tasmi-sheet__tilawah-link"
            disabled={isBusy}
            onClick={onStartTilawah}
          >
            <span>
              {tr("Hanya ingin membaca, tanpa setor?", "Just reading, not reciting from memory?")}
            </span>
            <strong>{tr("Mulai Tilawah", "Start Tilawah")}</strong>
          </button>
        </div>

        <div className="tasmi-sheet__footer">
          <button
            type="button"
            className="tasmi-sheet__start-btn"
            disabled={isBusy}
            onClick={() => {
              if (mode === "kuttab" && onStartKuttab) {
                const preset = KUTTAB_PRESETS[kuttabPreset];
                onStartKuttab(
                  { surah: selectedSurah, fromAyah: clampedFrom, toAyah: clampedTo },
                  {
                    kuttabChain,
                    blurOnChain: enableBlur,
                    tikrarCount: preset.tikrarCount,
                    rabtCount: preset.rabtCount,
                    includeSabaq: preset.includeSabaq,
                  },
                );
              } else if (mode === "random" && onStartRandom) {
                const pool: RandomPool =
                  randomScopeKind === "juz"
                    ? { kind: "juz", fromJuz: randomFromJuz, toJuz: randomToJuz }
                    : randomFromSurah === randomToSurah
                      ? {
                          kind: "surah",
                          fromSurah: randomFromSurah,
                          toSurah: randomToSurah,
                          fromAyah: randomFromAyah,
                          toAyah: randomToAyah,
                        }
                      : { kind: "surah", fromSurah: randomFromSurah, toSurah: randomToSurah };
                onStartRandom(pool, enableBlur);
              } else {
                onStartMemorization(
                  { surah: selectedSurah, fromAyah: clampedFrom, toAyah: clampedTo },
                  enableBlur,
                  "murajaah",
                );
              }
            }}
          >
            {isBusy
              ? tr("Menyiapkan...", "Preparing...")
              : mode === "kuttab"
                ? tr("Mulai Kuttab", "Start Kuttab")
                : mode === "random"
                  ? tr("Mulai Uji Acak", "Start Random Test")
                  : tr("Mulai Hafalan", "Start Hifz")}
          </button>
        </div>
      </div>
    </div>
  );
}
