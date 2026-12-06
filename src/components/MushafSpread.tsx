import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  AyahKey,
  HifzBlurLevel,
  HighlightColor,
  MistakeBadge,
  PageEntry,
  ThemeMode,
} from "../data/types";
import { useI18n } from "../i18n";
import { getAdjacentPages, mapKeyToDirection } from "../state/reader-logic";
import type { GlyphPageLoader } from "../services/glyph-pages";
import type { QvpMushafLoader } from "../services/qvp-mushaf";
import type { SelectedWord } from "../services/word-translations";
import { isCrossOriginHttpUrl, MushafPage } from "./MushafPage";

export interface MushafSpreadProps {
  rightPageEntry: PageEntry;
  leftPageEntry: PageEntry | null;
  /** Full page table used to build the native horizontal scroll-snap strip. */
  allPages?: PageEntry[];
  pageUrls: Record<number, string>;
  selectedAyah: AyahKey | null;
  locatedAyah?: AyahKey | null;
  playingAyah: AyahKey | null;
  playingWordRange?: [number, number] | null;
  highlights: Record<AyahKey, HighlightColor>;
  bookmarks: Set<AyahKey>;
  blurSet?: Set<AyahKey>;
  blurLevel?: HifzBlurLevel;
  revealedSet?: Set<AyahKey>;
  mistakeAyahs?: Map<AyahKey, MistakeBadge>;
  wordTranslation?: boolean;
  canGoPrev: boolean;
  canGoNext: boolean;
  isModalOpen: boolean;
  getPageImageUrl: (page: number) => Promise<string>;
  glyphLoader?: GlyphPageLoader;
  qvpLoader?: QvpMushafLoader;
  theme?: ThemeMode;
  tajweed?: boolean;
  onRetryPage?: (page: number) => void;
  onTurnPage: (direction: "next" | "prev") => void;
  onPageChange?: (page: number) => void;
  onSelectAyah: (ayah: AyahKey, anchorRect: DOMRect, word?: SelectedWord) => void;
  onPeekAyah?: (ayah: AyahKey) => void;
  onClearSelection: () => void;
  /** A click or tap on the page that no ayah or word handled. */
  onTapPage?: () => void;
  onToggleFocus: () => void;
  onTogglePalette: () => void;
}

interface SpreadSlot {
  right: PageEntry;
  left: PageEntry | null;
}

/** Mounted slots on each side of the visible spread (prev/current/next); the rest are snap placeholders. */
const WINDOW = 1;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function MushafSpread({
  rightPageEntry,
  leftPageEntry,
  allPages,
  pageUrls,
  selectedAyah,
  locatedAyah = null,
  playingAyah,
  playingWordRange,
  highlights,
  bookmarks,
  blurSet,
  blurLevel,
  revealedSet,
  mistakeAyahs,
  wordTranslation,
  canGoPrev,
  canGoNext,
  isModalOpen,
  getPageImageUrl,
  glyphLoader,
  qvpLoader,
  theme,
  tajweed,
  onRetryPage,
  onTurnPage,
  onPageChange,
  onSelectAyah,
  onPeekAyah,
  onClearSelection,
  onTapPage,
  onToggleFocus,
  onTogglePalette,
}: MushafSpreadProps) {
  const { tr } = useI18n();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const isDouble = leftPageEntry !== null;

  // Build ordered list of spreads (page 1 first -> page 604 last, rendered in RTL flex row)
  const spreads = useMemo<SpreadSlot[]>(() => {
    if (!allPages || allPages.length === 0) {
      return [{ right: rightPageEntry, left: leftPageEntry }];
    }
    if (!isDouble) {
      return allPages.map((p) => ({ right: p, left: null }));
    }
    const out: SpreadSlot[] = [];
    for (let i = 0; i < allPages.length; i += 2) {
      out.push({ right: allPages[i], left: allPages[i + 1] ?? null });
    }
    return out;
  }, [allPages, isDouble, rightPageEntry, leftPageEntry]);

  const activeIdx = useMemo(() => {
    const idx = spreads.findIndex(
      (s) => s.right.page === rightPageEntry.page || s.left?.page === rightPageEntry.page,
    );
    return idx >= 0 ? idx : 0;
  }, [spreads, rightPageEntry.page]);

  const [visibleIdx, setVisibleIdx] = useState(activeIdx);
  const lastCommittedIdxRef = useRef(activeIdx);
  const programmaticScrollRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);
  const prevSpreadModeRef = useRef(isDouble);

  // Prefetch adjacent pages for instant turns (including Tajweed letter layers when active)
  useEffect(() => {
    const isDark = theme === "dark" || theme === "black";
    const adjacent = getAdjacentPages(rightPageEntry.page, leftPageEntry?.page ?? null);
    for (const p of adjacent) {
      qvpLoader?.prefetch(p, tajweed, isDark);
      glyphLoader?.prefetch(p);
      if (!qvpLoader && !glyphLoader) {
        void getPageImageUrl(p)
          .then((url) => {
            const img = new Image();
            if (isCrossOriginHttpUrl(url)) img.crossOrigin = "anonymous";
            img.src = url;
          })
          .catch(() => undefined);
      }
    }
  }, [rightPageEntry.page, leftPageEntry?.page, getPageImageUrl, glyphLoader, qvpLoader, tajweed, theme]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isModalOpen) return;
      if (isEditableTarget(event.target)) return;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onTogglePalette();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        onToggleFocus();
        return;
      }
      if (event.key === "Escape") {
        onClearSelection();
        return;
      }

      const direction = mapKeyToDirection(event.key);
      if (direction) {
        event.preventDefault();
        onTurnPage(direction);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isModalOpen, onClearSelection, onToggleFocus, onTogglePalette, onTurnPage]);

  // Sync horizontal scroll position when `activeIdx` changes externally (buttons, keyboard, jump, audio)
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const modeChanged = prevSpreadModeRef.current !== isDouble;
    prevSpreadModeRef.current = isDouble;

    setVisibleIdx(activeIdx);

    if (!scroller) {
      lastCommittedIdxRef.current = activeIdx;
      return;
    }

    const slotW = scroller.clientWidth || 1;
    const currentScrollIdx = Math.round(Math.abs(scroller.scrollLeft) / slotW);
    if (!modeChanged && currentScrollIdx === activeIdx) {
      lastCommittedIdxRef.current = activeIdx;
      return;
    }

    const prevIdx = lastCommittedIdxRef.current;
    lastCommittedIdxRef.current = activeIdx;
    const isNeighbor = !modeChanged && Math.abs(activeIdx - prevIdx) === 1;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

    const targetLeft = -activeIdx * slotW;
    programmaticScrollRef.current = true;
    if (typeof scroller.scrollTo === "function") {
      scroller.scrollTo({
        left: targetLeft,
        behavior: isNeighbor && !reduced ? "smooth" : "instant",
      });
    } else {
      scroller.scrollLeft = targetLeft;
    }

    window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, isNeighbor && !reduced ? 380 : 60);
  }, [activeIdx, isDouble]);

  const handleScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const slotW = scroller.clientWidth;
    if (slotW <= 0) return;

    const rawIdx = Math.round(Math.abs(scroller.scrollLeft) / slotW);
    const clampedIdx = Math.max(0, Math.min(spreads.length - 1, rawIdx));
    if (clampedIdx !== visibleIdx) {
      setVisibleIdx(clampedIdx);
    }

    if (programmaticScrollRef.current) return;

    if (scrollTimerRef.current !== null) {
      window.clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = window.setTimeout(() => {
      scrollTimerRef.current = null;
      if (programmaticScrollRef.current) return;
      const el = scrollerRef.current;
      if (!el || el.clientWidth <= 0) return;
      const settledIdx = Math.max(
        0,
        Math.min(spreads.length - 1, Math.round(Math.abs(el.scrollLeft) / el.clientWidth)),
      );
      if (settledIdx === lastCommittedIdxRef.current) return;
      const prev = lastCommittedIdxRef.current;
      lastCommittedIdxRef.current = settledIdx;
      const slot = spreads[settledIdx];
      if (!slot) return;
      if (onPageChange) {
        onPageChange(slot.right.page);
      } else {
        onTurnPage(settledIdx > prev ? "next" : "prev");
      }
    }, 90);
  };

  useEffect(
    () => () => {
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    },
    [],
  );

  const fromIdx = Math.max(0, visibleIdx - WINDOW);
  const toIdx = Math.min(spreads.length - 1, visibleIdx + WINDOW);

  return (
    <main className="reader-stage reader-stage--hscroll" onClick={onTapPage ?? onClearSelection}>
      <button
        type="button"
        className="turn-btn turn-btn--left"
        aria-label={tr("Halaman berikutnya", "Next page")}
        title={tr("Halaman berikutnya (←)", "Next page (←)")}
        disabled={!canGoNext}
        onClick={(e) => {
          e.stopPropagation();
          onTurnPage("next");
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </button>

      <div
        ref={scrollerRef}
        className="mushaf-hscroll"
        dir="rtl"
        onScroll={handleScroll}
      >
        {spreads.map((slot, idx) => {
          const mounted = idx >= fromIdx && idx <= toIdx;
          const isCurrent = idx === activeIdx;
          return (
            <div
              key={slot.right.page}
              ref={(node) => {
                if (node) slotRefs.current.set(idx, node);
                else slotRefs.current.delete(idx);
              }}
              className="mushaf-hscroll__slot"
              data-spread-index={idx}
            >
              {mounted && (
                <div
                  className={`mushaf-spread ${isDouble ? "mushaf-spread--double" : "mushaf-spread--single"}`}
                >
                  {slot.left && (
                    <MushafPage
                      key={slot.left.page}
                      pageEntry={slot.left}
                      imageUrl={pageUrls[slot.left.page] ?? null}
                      glyphLoader={glyphLoader}
                      qvpLoader={qvpLoader}
                      theme={theme}
                      tajweed={tajweed}
                      side="left"
                      selectedAyah={isCurrent ? selectedAyah : null}
                      locatedAyah={isCurrent ? locatedAyah : null}
                      playingAyah={isCurrent ? playingAyah : null}
                      playingWordRange={isCurrent ? playingWordRange : null}
                      highlights={highlights}
                      bookmarks={bookmarks}
                      blurSet={blurSet}
                      blurLevel={blurLevel}
                      revealedSet={revealedSet}
                      mistakeAyahs={mistakeAyahs}
                      wordTranslation={isCurrent ? wordTranslation : false}
                      onSelectAyah={onSelectAyah}
                      onPeekAyah={onPeekAyah}
                      onRetryPage={onRetryPage}
                    />
                  )}
                  <MushafPage
                    key={slot.right.page}
                    pageEntry={slot.right}
                    imageUrl={pageUrls[slot.right.page] ?? null}
                    glyphLoader={glyphLoader}
                    qvpLoader={qvpLoader}
                    theme={theme}
                    tajweed={tajweed}
                    side={isDouble ? "right" : "single"}
                    selectedAyah={isCurrent ? selectedAyah : null}
                    locatedAyah={isCurrent ? locatedAyah : null}
                    playingAyah={isCurrent ? playingAyah : null}
                    playingWordRange={isCurrent ? playingWordRange : null}
                    highlights={highlights}
                    bookmarks={bookmarks}
                    blurSet={blurSet}
                    blurLevel={blurLevel}
                    revealedSet={revealedSet}
                    mistakeAyahs={mistakeAyahs}
                    wordTranslation={isCurrent ? wordTranslation : false}
                    onSelectAyah={onSelectAyah}
                    onPeekAyah={onPeekAyah}
                    onRetryPage={onRetryPage}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        className="turn-btn turn-btn--right"
        aria-label={tr("Halaman sebelumnya", "Previous page")}
        title={tr("Halaman sebelumnya (→)", "Previous page (→)")}
        disabled={!canGoPrev}
        onClick={(e) => {
          e.stopPropagation();
          onTurnPage("prev");
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18l6-6-6-6" />
        </svg>
      </button>
    </main>
  );
}
