import { useEffect, useMemo, useRef } from "react";
import { useI18n } from "../i18n";
import type { AyahKey, SurahInfo } from "../data/types";
import {
  tallyTalaqqi,
  talaqqiAyahsToRepeat,
  type TalaqqiAyahResult,
  type TalaqqiStatus,
} from "../services/talaqqi-check";
import { formatErrorClass } from "../services/tasmi-logic";

const STATUS_LABEL: Record<TalaqqiStatus, [string, string]> = {
  complete: ["Lengkap", "Complete"],
  notes: ["Ada catatan", "Has notes"],
  partial: ["Belum lengkap", "Incomplete"],
  silent: ["Tidak terdengar", "Not heard"],
};

function ayahLabel(key: AyahKey, surahs: SurahInfo[], tr: (id: string, en: string) => string): string {
  const [s, a] = key.split(":").map(Number);
  const name = surahs.find((x) => x.number === s)?.name ?? `Surah ${s}`;
  return `${name} ${tr("ayat", "ayah")} ${a}`;
}

/** A small card above the dock: the last turn while talaqqi runs, then a way into the report. */
export function TalaqqiResultCard({
  results,
  running,
  listening = null,
  heardWords = 0,
  totalWords = 0,
  surahs,
  onOpen,
  onDismiss,
}: {
  results: TalaqqiAyahResult[];
  running: boolean;
  listening?: AyahKey | null;
  heardWords?: number;
  totalWords?: number;
  surahs: SurahInfo[];
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const { tr } = useI18n();
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const last = results.reduce<TalaqqiAyahResult | null>((a, r) => (!a || r.at > a.at ? r : a), null);
  if (!last && !listening) return null;
  const tally = tallyTalaqqi(results);
  const activeKey = listening ?? last!.ayah;
  const [, a] = activeKey.split(":");
  const canOpen = results.length > 0;
  const canDismiss = !listening;
  return (
    <div
      className="talaqqi-card"
      role="status"
      onPointerDown={(e) => {
        if (!canDismiss) return;
        swipeStartRef.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        const start = swipeStartRef.current;
        swipeStartRef.current = null;
        if (!start || !canDismiss) return;
        const dx = Math.abs(e.clientX - start.x);
        const dy = e.clientY - start.y;
        if (dx >= 36 || dy >= 28) onDismiss();
      }}
      onPointerCancel={() => {
        swipeStartRef.current = null;
      }}
    >
      <span
        className={`talaqqi-card__dot ${
          listening ? "talaqqi-card__dot--listening" : `talaqqi-card__dot--${last!.status}`
        }`}
        aria-hidden="true"
      />
      <button
        type="button"
        className="talaqqi-card__main"
        disabled={!canOpen}
        onClick={canOpen ? onOpen : undefined}
      >
        {listening ? (
          <>
            <span className="talaqqi-card__title">
              {tr(`Giliranmu · Ayat ${a}`, `Your turn · Ayah ${a}`)}
            </span>
            <span className="talaqqi-card__sub">
              {heardWords > 0 && totalWords > 0
                ? tr(`${heardWords} dari ${totalWords} kata terdengar`, `${heardWords} of ${totalWords} words heard`)
                : tr("Mendengarkan bacaanmu…", "Listening to your recitation…")}
            </span>
          </>
        ) : running && last ? (
          <>
            <span className="talaqqi-card__title">
              {tr(`Ayat ${a} · ${STATUS_LABEL[last.status][0].toLowerCase()}`, `Ayah ${a} · ${STATUS_LABEL[last.status][1].toLowerCase()}`)}
            </span>
            <span className="talaqqi-card__sub">
              {tr(`${tally.complete} dari ${tally.ayahs} ayat lengkap`, `${tally.complete} of ${tally.ayahs} ayahs complete`)}
            </span>
          </>
        ) : (
          <>
            <span className="talaqqi-card__title">
              {tr(`Hasil talaqqi · ${tally.ayahs} ayat`, `Talaqqi result · ${tally.ayahs} ayahs`)}
            </span>
            <span className="talaqqi-card__sub">{tr("Ketuk untuk melihat", "Tap to see it")}</span>
          </>
        )}
      </button>
      {canDismiss && (
        <button
          type="button"
          className="talaqqi-card__close"
          aria-label={tr("Tutup hasil talaqqi", "Close talaqqi result")}
          onClick={onDismiss}
        >
          ×
        </button>
      )}
      {/* Keeps the surah list in scope for screen readers that read the card's label. */}
      <span className="sr-only">{ayahLabel(activeKey, surahs, tr)}</span>
    </div>
  );
}

/** After talaqqi: how each turn went, with the ayahs worth another turn first. */
export function TalaqqiReportModal({
  results,
  surahs,
  getAyahWords,
  onClose,
  onDone,
  onRepeat,
  onListenAyah,
}: {
  results: TalaqqiAyahResult[];
  surahs: SurahInfo[];
  getAyahWords?: (surah: number, ayah: number) => string[];
  onClose: () => void;
  /** Clear the results and close. */
  onDone: () => void;
  /** Talaqqi again over this stretch of one surah. */
  onRepeat: (range: { surah: number; from: number; to: number }) => void;
  /** Hear the reciter read this ayah again. */
  onListenAyah: (ayah: AyahKey) => void;
}) {
  const { tr, lang } = useI18n();
  const tally = tallyTalaqqi(results);
  // The ayahs to go over again, as one stretch of the first surah they fall in.
  const repeatRange = useMemo(() => {
    const keys = talaqqiAyahsToRepeat(results);
    if (keys.length === 0) return null;
    const surah = Number(keys[0].split(":")[0]);
    const nums = keys.filter((k) => Number(k.split(":")[0]) === surah).map((k) => Number(k.split(":")[1]));
    return { surah, from: Math.min(...nums), to: Math.max(...nums) };
  }, [results]);
  const ordered = useMemo(
    () =>
      [...results].sort((x, y) => {
        const [sa, aa] = x.ayah.split(":").map(Number);
        const [sb, ab] = y.ayah.split(":").map(Number);
        return sa - sb || aa - ab;
      }),
    [results],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="palette-backdrop" role="presentation" onClick={onClose}>
      <div
        className="about talaqqi-report"
        role="dialog"
        aria-modal="true"
        aria-label={tr("Hasil talaqqi", "Talaqqi result")}
        onClick={(e) => e.stopPropagation()}
        lang={lang}
      >
        <div className="about__header">
          <h2 className="about__title">{tr("Hasil talaqqi", "Talaqqi result")}</h2>
          <button type="button" className="ayah-popover__close" aria-label={tr("Tutup", "Close")} onClick={onClose}>
            ×
          </button>
        </div>
        <div className="about__body">
          <dl className="talaqqi-report__tally">
            <div>
              <dt>{tr("Lengkap", "Complete")}</dt>
              <dd className="talaqqi-report__n--complete">{tally.complete}</dd>
            </div>
            <div>
              <dt>{tr("Ada catatan", "Has notes")}</dt>
              <dd className="talaqqi-report__n--notes">{tally.notes}</dd>
            </div>
            <div>
              <dt>{tr("Belum lengkap", "Incomplete")}</dt>
              <dd>{tally.partial + tally.silent}</dd>
            </div>
          </dl>

          <ul className="talaqqi-report__list">
            {ordered.map((r) => {
              const [surahNum, ayahNum] = r.ayah.split(":").map(Number);
              const words = r.mistakes.length > 0 && getAyahWords ? getAyahWords(surahNum, ayahNum) : [];
              const flaggedWords = new Set(r.mistakes.map((m) => m.word).filter((w): w is number => typeof w === "number" && w > 0));
              return (
                <li key={r.ayah} className="talaqqi-report__item">
                  <div className="talaqqi-report__row">
                    <span className={`talaqqi-card__dot talaqqi-card__dot--${r.status}`} aria-hidden="true" />
                    <div className="talaqqi-report__text">
                      <span className="talaqqi-report__ayah">{ayahLabel(r.ayah, surahs, tr)}</span>
                      <span className="talaqqi-report__meta">
                        {tr(STATUS_LABEL[r.status][0], STATUS_LABEL[r.status][1])}
                        {r.status === "partial" &&
                          tr(` · ${r.heardWords} dari ${r.words} kata terdengar`, ` · ${r.heardWords} of ${r.words} words heard`)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="talaqqi-report__listen"
                      aria-label={tr(`Dengar lagi ${ayahLabel(r.ayah, surahs, tr)}`, `Listen again to ${ayahLabel(r.ayah, surahs, tr)}`)}
                      onClick={() => onListenAyah(r.ayah)}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M8 5.14v14l11-7-11-7Z" />
                      </svg>
                      {tr("Dengar", "Play")}
                    </button>
                  </div>

                  {r.mistakes.length > 0 && (
                    <div className="talaqqi-report__mistakes">
                      {words.length > 0 && (() => {
                        const firstTarget = Math.min(...Array.from(flaggedWords)) - 1;
                        const maxSpan = 7;
                        let start = 0;
                        let end = words.length;
                        if (words.length > maxSpan && Number.isFinite(firstTarget) && firstTarget >= 0) {
                          start = Math.max(0, firstTarget - 3);
                          end = Math.min(words.length, start + maxSpan);
                          if (end - start < maxSpan) start = Math.max(0, end - maxSpan);
                        }
                        const slice = words.slice(start, end);
                        return (
                          <div className="tasmi-summary__arabic tasmi-summary__arabic--compact talaqqi-report__arabic" dir="rtl" lang="ar">
                            {start > 0 && <span className="mistakes-card__ellipsis">… </span>}
                            {slice.map((w, idx) => {
                              const absIdx = start + idx;
                              return (
                                <span
                                  key={absIdx}
                                  className={flaggedWords.has(absIdx + 1) ? "tasmi-summary__word--flagged-inline" : undefined}
                                >
                                  {w}{" "}
                                </span>
                              );
                            })}
                            {end < words.length && <span className="mistakes-card__ellipsis">…</span>}
                          </div>
                        );
                      })()}
                      <div className="talaqqi-report__badges">
                        {r.mistakes.map((m) => (
                          <span key={m.id} className="talaqqi-report__badge">
                            <span className="tasmi-summary__mistake-badge">
                              {formatErrorClass(m.errorClass, lang)}
                            </span>
                            {m.heardCount !== undefined && m.expectedCounts && m.expectedCounts.length > 0 && (
                              <span className="talaqqi-report__madd">
                                {tr(
                                  `${m.heardCount} → ${m.expectedCounts.join("–")} harakat`,
                                  `${m.heardCount} → ${m.expectedCounts.join("–")} counts`,
                                )}
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <p className="talaqqi-report__note">
            {tr(
              "Ini yang terdengar oleh mesin, bukan penilaian. Mesin bisa keliru, dan tidak menggantikan guru.",
              "This is what the engine heard, not a judgement. It can be wrong, and it doesn't replace a teacher.",
            )}
          </p>

          <div className="talaqqi-report__actions">
            {repeatRange && (
              <button type="button" className="tasmi-hint__primary" onClick={() => onRepeat(repeatRange)}>
                {repeatRange.from === repeatRange.to
                  ? tr(`Talaqqi lagi ayat ${repeatRange.from}`, `Talaqqi again: ayah ${repeatRange.from}`)
                  : tr(
                      `Talaqqi lagi ayat ${repeatRange.from}–${repeatRange.to}`,
                      `Talaqqi again: ayahs ${repeatRange.from}–${repeatRange.to}`,
                    )}
              </button>
            )}
            <button type="button" className="talaqqi-report__done" onClick={onDone}>
              {tr("Selesai", "Done")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
