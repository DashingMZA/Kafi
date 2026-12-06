import { useEffect, useMemo } from "react";
import type { AyahKey, SurahInfo, TasmiMistakeRecord } from "../data/types";
import { useI18n } from "../i18n";
import type { GlyphPageLoader } from "../services/glyph-pages";
import { formatErrorClass } from "../services/tasmi-logic";
import { useBackClose } from "../state/useBackClose";
import { useQcfAyahGlyphs } from "../state/useQcfAyahGlyphs";

export interface MistakesModalProps {
  open: boolean;
  firstAyah: AyahKey;
  lastAyah: AyahKey;
  mistakes: TasmiMistakeRecord[];
  surahs: SurahInfo[];
  getAyahWords: (surah: number, ayah: number) => string[];
  glyphLoader?: GlyphPageLoader | null;
  ayahToPage?: Record<string, number> | null;
  onClose: () => void;
  onJumpToAyah?: (ayah: AyahKey) => void;
}

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

function toArabicIndic(n: number): string {
  return String(n)
    .split("")
    .map((d) => ARABIC_DIGITS[Number(d)] ?? d)
    .join("");
}

function formatCounts(counts: number[], lang: "id" | "en"): string {
  const uniq = [...new Set(counts)].sort((a, b) => a - b);
  const unit = lang === "en" ? "counts" : "harakat";
  if (uniq.length === 1) return `${uniq[0]} ${unit}`;
  return `${uniq[0]}–${uniq[uniq.length - 1]} ${unit}`;
}

function splitKey(key: AyahKey): [number, number] {
  const [s, a] = key.split(":").map(Number);
  return [s, a];
}

/**
 * Al-Ketab-style Mistakes bottom sheet: shows every mistake from a Tilawah session (or from
 * Tilawah history) with the full Arabic ayah context and the mistaken word highlighted in red.
 */
export function MistakesModal({
  open,
  firstAyah,
  lastAyah,
  mistakes,
  surahs,
  getAyahWords,
  glyphLoader,
  ayahToPage,
  onClose,
  onJumpToAyah,
}: MistakesModalProps) {
  const { lang, tr } = useI18n();
  useBackClose(open, onClose);

  const mistakeAyahKeys = useMemo(
    () => Array.from(new Set(mistakes.map((m) => `${m.surah}:${m.ayah}` as AyahKey))),
    [mistakes],
  );
  const qcfByAyah = useQcfAyahGlyphs(mistakeAyahKeys, glyphLoader, ayahToPage, open && mistakes.length > 0);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const surahName = useMemo(() => {
    const map = new Map<number, string>();
    for (const s of surahs) map.set(s.number, s.name);
    return (n: number) => map.get(n) ?? `Surah ${n}`;
  }, [surahs]);

  if (!open) return null;

  const [s1, a1] = splitKey(firstAyah);
  const [s2, a2] = splitKey(lastAyah);
  const rangeText =
    s1 === s2 && a1 === a2
      ? `${surahName(s1)} ${a1}`
      : `${surahName(s1)} ${a1} → ${surahName(s2)} ${a2}`;

  return (
    <div
      className="palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={tr("Kesalahan Bacaan", "Mistakes")}
      onClick={onClose}
    >
      <div className="mistakes-sheet" onClick={(e) => e.stopPropagation()} lang={lang}>
        <div className="mistakes-sheet__header">
          <h2 className="mistakes-sheet__title">{tr("Kesalahan", "Mistakes")}</h2>
          <button
            type="button"
            className="ayah-popover__close"
            aria-label={tr("Tutup", "Close")}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="mistakes-sheet__meta">
          <span className="mistakes-sheet__range">{rangeText}</span>
          <span className="mistakes-sheet__count-pill">
            {tr(`Kesalahan ${mistakes.length}`, `Mistakes ${mistakes.length}`)}
          </span>
        </div>

        <div className="mistakes-sheet__list">
          {mistakes.map((m) => {
            const words = getAyahWords(m.surah, m.ayah);
            const targetIdx = typeof m.word === "number" && m.word > 0 ? m.word - 1 : -1;
            // Show up to 9 words centered around the mistaken word so the Arabic line reads cleanly.
            const maxSpan = 9;
            let start = 0;
            let end = words.length;
            if (words.length > maxSpan && targetIdx >= 0) {
              start = Math.max(0, targetIdx - 4);
              end = Math.min(words.length, start + maxSpan);
              if (end - start < maxSpan) start = Math.max(0, end - maxSpan);
            }
            const slice = words.slice(start, end);
            const showsEnd = end >= words.length;
            const label = formatErrorClass(m.errorClass, lang);
            const ayahKey: AyahKey = `${m.surah}:${m.ayah}`;
            const rawQcf = qcfByAyah[ayahKey];
            const qcf = rawQcf && rawQcf.length - 1 === words.length ? rawQcf.slice(0, -1) : null;
            const qcfEndMark = rawQcf && rawQcf.length - 1 === words.length ? rawQcf[rawQcf.length - 1] : null;
            const hasMaddCompare =
              m.errorClass === "heard_madd" && m.expectedCounts && m.expectedCounts.length > 0;

            return (
              <button
                key={m.id}
                type="button"
                className="mistakes-card"
                onClick={() => {
                  onJumpToAyah?.(ayahKey);
                  onClose();
                }}
              >
                <div className="mistakes-card__head">
                  <span className="mistakes-card__ayah">
                    {surahName(m.surah)} {m.ayah}
                  </span>
                  <span className="mistakes-card__reason">{label}</span>
                </div>

                {slice.length > 0 ? (
                  <div
                    className={`mistakes-card__arabic ${qcf ? "mistakes-card__arabic--qcf" : ""}`}
                    dir="rtl"
                    lang="ar"
                  >
                    {start > 0 && <span className="mistakes-card__ellipsis">… </span>}
                    {slice.map((w, idx) => {
                      const absIdx = start + idx;
                      const isTarget = absIdx === targetIdx;
                      return (
                        <span
                          key={absIdx}
                          className={isTarget ? "mistakes-card__word--err" : undefined}
                          style={qcf ? { fontFamily: `"${qcf[absIdx].fontFamily}"` } : undefined}
                        >
                          {qcf ? qcf[absIdx].code : w}{" "}
                        </span>
                      );
                    })}
                    {showsEnd ? (
                      <span
                        className="mistakes-card__end-mark"
                        aria-hidden="true"
                        style={qcfEndMark ? { fontFamily: `"${qcfEndMark.fontFamily}"` } : undefined}
                      >
                        {qcfEndMark ? qcfEndMark.code : `﴿${toArabicIndic(m.ayah)}﴾`}
                      </span>
                    ) : (
                      <span className="mistakes-card__ellipsis">…</span>
                    )}
                  </div>
                ) : m.wordText ? (
                  <div className="mistakes-card__arabic" dir="rtl" lang="ar">
                    <span className="mistakes-card__word--err">{m.wordText}</span>
                  </div>
                ) : null}

                {hasMaddCompare && (
                  <div className="mistakes-card__compare">
                    <div className="mistakes-card__compare-row">
                      <span className="mistakes-card__compare-label">
                        {tr("Seharusnya", "Expected")}
                      </span>
                      <span className="mistakes-card__compare-expected">
                        {formatCounts(m.expectedCounts!, lang)}
                      </span>
                    </div>
                    {typeof m.heardCount === "number" && (
                      <div className="mistakes-card__compare-row">
                        <span className="mistakes-card__compare-label">
                          {tr("Terbaca", "Recited")}
                        </span>
                        <span className="mistakes-card__compare-recited">
                          {formatCounts([m.heardCount], lang)}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <div className="mistakes-sheet__footer">
          <span className="mistakes-sheet__info-icon" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4" />
              <path d="M12 8h.01" />
            </svg>
          </span>
          <span>
            {tr(
              "Pengecekan tajwid otomatis bisa keliru dan tidak menggantikan guru.",
              "Automatic tajweed feedback can be wrong. It does not replace a qualified teacher.",
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
