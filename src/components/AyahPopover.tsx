import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AyahKey, HighlightColor, TasmiMistakeRecord } from "../data/types";
import type { QuranApi } from "../services/quran-api";
import { formatErrorClass, formatMistakeAdvice } from "../services/tasmi-logic";
import { tajweedRule, type CitationStatus } from "../services/quranlab-tajweed-table";
import { useI18n } from "../i18n";

export interface AyahPopoverProps {
  ayah: AyahKey;
  surahName: string;
  anchorRect: DOMRect;
  quranApi: QuranApi;
  translationId: number;
  /** Uthmani text of the ayah, for Salin and Bagikan. */
  getArabicText: (ayah: AyahKey) => Promise<string>;
  isBookmarked: boolean;
  highlightColor: HighlightColor | null;
  /** Tasmi' mistakes recorded on this ayah (active or most recent session). */
  tasmiMistakes?: TasmiMistakeRecord[];
  onClose: () => void;
  onPlayAyah?: (ayah: AyahKey) => void;
  onOpenStudy?: (ayah: AyahKey) => void;
  onStartTasmi?: (ayah: AyahKey) => void;
  onCompareAudio?: (ayah: AyahKey) => void;
  onToggleBookmark: (ayah: AyahKey) => void;
  onSetHighlight: (ayah: AyahKey, color: HighlightColor | null) => void;
  /** Whether this ayah is hidden on the page now. */
  isHidden?: boolean;
  onToggleHidden?: (ayah: AyahKey) => void;
}

function htmlToPlainText(html: string): string {
  const el = document.createElement("div");
  el.innerHTML = html;
  el.querySelectorAll("sup").forEach((sup) => sup.remove());
  return (el.textContent ?? "").replace(/\s+/g, " ").trim();
}

const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

const HIGHLIGHT_COLORS: { color: HighlightColor; id: string; en: string }[] = [
  { color: "amber", id: "Kuning", en: "Yellow" },
  { color: "emerald", id: "Hijau", en: "Green" },
  { color: "sky", id: "Biru", en: "Blue" },
  { color: "rose", id: "Merah Muda", en: "Rose" },
];

export function AyahPopover({
  ayah,
  surahName,
  anchorRect,
  quranApi,
  translationId,
  getArabicText,
  isBookmarked,
  highlightColor,
  tasmiMistakes,
  onClose,
  onPlayAyah,
  onOpenStudy,
  onStartTasmi,
  onCompareAudio,
  onToggleBookmark,
  onSetHighlight,
  isHidden = false,
  onToggleHidden,
}: AyahPopoverProps) {
  const { lang, tr } = useI18n();
  const ayahNum = ayah.split(":")[1] ?? "";
  const popoverRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>(() => ({
    w: 310,
    h: 220,
  }));
  const [translation, setTranslation] = useState<
    { status: "loading" } | { status: "ready"; html: string } | { status: "error" }
  >({ status: "loading" });

  useEffect(() => {
    const [surah, num] = ayah.split(":").map(Number);
    const controller = new AbortController();
    setTranslation({ status: "loading" });
    quranApi
      .getTranslation(translationId, surah, num, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setTranslation({ status: "ready", html: res.html });
      })
      .catch(() => {
        if (!controller.signal.aborted) setTranslation({ status: "error" });
      });
    return () => controller.abort();
  }, [ayah, translationId, quranApi]);

  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const buildShareText = async (): Promise<string> => {
    const arabic = await getArabicText(ayah).catch(() => "");
    const meaning = translation.status === "ready" ? htmlToPlainText(translation.html) : "";
    return [arabic, meaning, `QS. ${surahName}: ${ayahNum}`].filter(Boolean).join("\n\n");
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(await buildShareText());
      setCopied(true);
    } catch {
      // Clipboard can be blocked (insecure context, denied permission); nothing to undo.
    }
  };

  const handleShare = async () => {
    try {
      await navigator.share({ text: await buildShareText() });
    } catch {
      // The user closed the share sheet.
    }
  };

  useLayoutEffect(() => {
    const el = popoverRef.current;
    if (!el) return;
    const measure = () => {
      if (el.offsetWidth === 0 || el.offsetHeight === 0) return;
      setSize((prev) =>
        prev.w === el.offsetWidth && prev.h === el.offsetHeight ? prev : { w: el.offsetWidth, h: el.offsetHeight },
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ayah, translation, highlightColor, isHidden, onToggleHidden, tasmiMistakes]);

  const vw =
    typeof window !== "undefined"
      ? Math.min(window.innerWidth, window.visualViewport?.width ?? window.innerWidth)
      : 1024;
  const vh =
    typeof window !== "undefined"
      ? Math.min(window.innerHeight, window.visualViewport?.height ?? window.innerHeight)
      : 768;

  const edgePad = 12;
  const gap = 10;
  const maxHeight = Math.max(180, vh - edgePad * 2);
  const effectiveH = Math.min(size.h, maxHeight);
  const preferredLeft = anchorRect.left + anchorRect.width / 2 - size.w / 2;
  const left = Math.max(edgePad, Math.min(vw - size.w - edgePad, preferredLeft));
  const spaceAbove = anchorRect.top - edgePad - gap;
  const spaceBelow = vh - anchorRect.bottom - edgePad - gap;
  const placeAbove = effectiveH <= spaceAbove || (effectiveH > spaceBelow && spaceAbove >= spaceBelow);
  const rawTop = placeAbove ? anchorRect.top - effectiveH - gap : anchorRect.bottom + gap;
  const top = Math.max(edgePad, Math.min(vh - effectiveH - edgePad, rawTop));

  return (
    <>
      <div className="ayah-popover__backdrop" aria-hidden="true" onClick={onClose} />
      <div
        ref={popoverRef}
        className="ayah-popover"
        role="dialog"
        aria-label={tr(`Aksi untuk ${surahName} ayat ${ayahNum}`, `Actions for ${surahName} ayah ${ayahNum}`)}
        style={{ left, top, maxHeight }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ayah-popover__header">
          <span className="ayah-popover__title">
            {surahName}
            <span className="ayah-popover__title-ayah">{tr(`Ayat ${ayahNum}`, `Ayah ${ayahNum}`)}</span>
          </span>
          <button type="button" className="ayah-popover__more" onClick={() => onOpenStudy?.(ayah)}>
            {tr("Tafsir & catatan", "Tafsir & notes")}
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
          <button type="button" className="ayah-popover__close" aria-label={tr("Tutup", "Close")} onClick={onClose}>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        {tasmiMistakes && tasmiMistakes.length > 0 && (
          <div className="ayah-popover__mistakes" aria-label={tr("Catatan kesalahan Hafalan", "Hifz mistake notes")}>
            <div className="ayah-popover__mistakes-title">
              {tr("Catatan Bacaan", "Recitation Notes")} ({tasmiMistakes.length})
            </div>
            <ul className="ayah-popover__mistakes-list">
              {tasmiMistakes.map((m) => {
                const specificDetail =
                  m.errorClass === "heard_madd" && m.expectedCounts && m.expectedCounts.length > 0
                    ? formatMistakeAdvice(m, lang)
                    : m.unverified
                      ? tr("Belum tervalidasi", "Not validated yet")
                      : null;
                return (
                  <li key={m.id} className="ayah-popover__mistake-row">
                    <div className="ayah-popover__mistake-head">
                      <span className="ayah-popover__mistake-badge">{formatErrorClass(m.errorClass, lang)}</span>
                      {typeof m.word === "number" && m.word > 0 && (
                        <span className="ayah-popover__mistake-pos">
                          {tr("kata", "word")} {m.word}
                        </span>
                      )}
                    </div>
                    {m.wordText && (
                      <div className="ayah-popover__mistake-word ayah-popover__mistake-word--highlight" dir="rtl" lang="ar">
                        {m.wordText}
                      </div>
                    )}
                    {specificDetail && (
                      <p className="ayah-popover__mistake-advice">{specificDetail}</p>
                    )}
                    <RuleCitation id={m.rule} />
                  </li>
                );
              })}
            </ul>
            {tasmiMistakes.some((m) => m.errorClass.startsWith("heard_")) && (
              <p className="ayah-popover__mistake-note">
                {tr(
                  "Pengecekan tajwid otomatis bisa keliru dan tidak menggantikan guru.",
                  "Automatic tajweed feedback can be wrong. It does not replace a qualified teacher.",
                )}
              </p>
            )}
          </div>
        )}

        {/* Most long presses ask "what does this ayah say?": the meaning comes first, with the way
          into the full tafsir right under it. */}
        <div className="ayah-popover__translation" aria-live="polite">
          {translation.status === "loading" && (
            <span className="ayah-popover__translation-muted">{tr("Memuat terjemahan…", "Loading translation…")}</span>
          )}
          {translation.status === "error" && (
            <span className="ayah-popover__translation-muted">
              {tr("Terjemahan belum tersedia offline.", "Translation not available offline.")}
            </span>
          )}
          {translation.status === "ready" && (
            <p
              className="ayah-popover__translation-text"
              // Sanitized by quran-api before it is cached or returned.
              dangerouslySetInnerHTML={{ __html: translation.html }}
            />
          )}
        </div>

        {/* The everyday actions, one tap each, the same size and place every time. */}
        <div className="ayah-popover__quick">
          <button
            type="button"
            className="ayah-popover__tile ayah-popover__tile--primary"
            onClick={() => onPlayAyah?.(ayah)}
            aria-label={tr("Putar murottal dari ayat ini", "Play recitation from this ayah")}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8 5.6v12.8a1 1 0 0 0 1.53.85l10.2-6.4a1 1 0 0 0 0-1.7L9.53 4.75A1 1 0 0 0 8 5.6z" />
            </svg>
            <span>{tr("Putar", "Play")}</span>
          </button>
          <button
            type="button"
            className={`ayah-popover__tile ${isBookmarked ? "ayah-popover__tile--on" : ""}`}
            aria-pressed={isBookmarked}
            onClick={() => onToggleBookmark(ayah)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill={isBookmarked ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 4h12v16l-6-4-6 4z" />
            </svg>
            <span>{isBookmarked ? tr("Tersimpan", "Saved") : tr("Simpan", "Save")}</span>
          </button>
          <button type="button" className="ayah-popover__tile" onClick={() => void handleCopy()} aria-live="polite">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {copied ? (
                <path d="M20 6 9 17l-5-5" />
              ) : (
                <>
                  <rect x="9" y="9" width="11" height="11" rx="2" />
                  <path d="M5 15V6a2 2 0 0 1 2-2h9" />
                </>
              )}
            </svg>
            <span>{copied ? tr("Tersalin", "Copied") : tr("Salin", "Copy")}</span>
          </button>
          {canShare && (
            <button type="button" className="ayah-popover__tile" onClick={() => void handleShare()}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 3v12M7 8l5-5 5 5" />
                <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
              </svg>
              <span>{tr("Bagikan", "Share")}</span>
            </button>
          )}
        </div>

        <div className="ayah-popover__row">
          <span className="sr-only" id={`hl-label-${ayah}`}>
            {tr("Warna sorotan", "Highlight")}
          </span>
          <div className="hl-swatches" role="group" aria-labelledby={`hl-label-${ayah}`}>
            {HIGHLIGHT_COLORS.map((item) => {
              const label = tr(item.id, item.en);
              const active = highlightColor === item.color;
              return (
                <button
                  key={item.color}
                  type="button"
                  className={`hl-swatch hl-swatch--${item.color} ${active ? "hl-swatch--active" : ""}`}
                  aria-label={
                    active
                      ? `${tr("Hapus sorotan", "Remove highlight")} ${label}`
                      : `${tr("Sorot", "Highlight")} ${label}`
                  }
                  aria-pressed={active}
                  onClick={() => onSetHighlight(ayah, active ? null : item.color)}
                >
                  {active && (
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
          {onToggleHidden && (
            <button
              type="button"
              role="switch"
              aria-checked={isHidden}
              className={`ayah-popover__hide${isHidden ? " ayah-popover__hide--on" : ""}`}
              onClick={() => onToggleHidden(ayah)}
              title={tr("Sembunyikan ayat ini untuk menguji hafalan", "Hide this ayah to test your memory")}
            >
              <svg
                className="ayah-popover__hide-icon"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {isHidden ? (
                  <>
                    <path d="M3 3l18 18" />
                    <path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6A17.4 17.4 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
                    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                  </>
                ) : (
                  <>
                    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                    <circle cx="12" cy="12" r="3" />
                  </>
                )}
              </svg>
              <span className="ayah-popover__hide-label">{tr("Sembunyikan", "Hide")}</span>
            </button>
          )}
        </div>

        {/* Memorization tools, together and below the everyday ones. */}
        <div className="ayah-popover__hifz" role="group" aria-label={tr("Hafalan", "Memorization")}>
          <div className="ayah-popover__hifz-actions">
            <button type="button" className="ayah-popover__action" onClick={() => onStartTasmi?.(ayah)}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z" />
              </svg>
              {tr("Hafalan dari sini", "Hifz from here")}
            </button>
            {onCompareAudio && (
              <button
                type="button"
                className="ayah-popover__action"
                onClick={() => onCompareAudio(ayah)}
                title={tr(
                  "Rekam suaramu lalu bandingkan dengan qari",
                  "Record your recitation and compare with the reciter",
                )}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" />
                </svg>
                {tr("Bandingkan suara", "Compare audio")}
              </button>
            )}
          </div>

        </div>
      </div>
    </>
  );
}

const CITATION_STATUS: Record<CitationStatus, { id: string; en: string }> = {
  quoted: { id: "Kutipannya ada di halaman ini", en: "The quoted words are on this page" },
  bayt: { id: "Bait yang dikutip ada di halaman ini", en: "The cited bayt is on this page" },
  on_cited_page: { id: "Halaman ini memuat istilah hukumnya", en: "This page holds the rule's terms" },
  located: { id: "Ditemukan di kitab ini lewat istilah hukumnya", en: "Found in this work by the rule's terms" },
};

/**
 * Where the classical books state the rule at this place (engine.md, "Where the books state the
 * rule"): the rule's name and the work as the dataset gives them, never translated. It explains the
 * rule; it never says that the learner erred.
 */
function RuleCitation({ id }: { id?: string }) {
  const { tr, isEn } = useI18n();
  const rule = tajweedRule(id);
  if (!rule || (!rule.name_ar && !rule.citation)) return null;
  const c = rule.citation;
  const where = c
    ? [c.volume ? `${tr("jilid", "vol.")} ${c.volume}` : null, c.page ? `${tr("hlm.", "p.")} ${c.page}` : null, c.bayt ? `${tr("bait", "bayt")} ${c.bayt}` : null]
        .filter(Boolean)
        .join(", ")
    : "";
  return (
    <details className="ayah-popover__citation">
      <summary>{tr("Rujukan hukum ini di kitab", "Where the books state this rule")}</summary>
      {rule.name_ar && (
        <p className="ayah-popover__citation-name" dir="rtl" lang="ar">
          {rule.name_ar}
        </p>
      )}
      {c && (
        <p className="ayah-popover__citation-work">
          <span dir="rtl" lang="ar">{c.work_ar}</span>
          {where && <> · {where}</>}
          <br />
          <span className="ayah-popover__citation-status">{isEn ? CITATION_STATUS[c.status].en : CITATION_STATUS[c.status].id}</span>
          {c.url && (
            <>
              {" · "}
              <a href={c.url} target="_blank" rel="noopener noreferrer">
                {tr("Buka halamannya di Shamela", "Open the page on Shamela")}
              </a>
            </>
          )}
        </p>
      )}
    </details>
  );
}
