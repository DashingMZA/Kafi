import { useEffect, useRef, useState } from "react";
import { CanvasRenderer, T, type QvpPage, type QvpView } from "@quran.ws/engine";
import type {
  AyahKey,
  HifzBlurLevel,
  HighlightColor,
  MistakeBadge,
  ThemeMode,
} from "../data/types";
import type { QvpMushafLoader } from "../services/qvp-mushaf";
import type { SelectedWord } from "../services/word-translations";

const HIGHLIGHT_BANDS: Record<HighlightColor, { light: string; dark: string }> = {
  amber: { light: "rgba(245, 158, 11, 0.22)", dark: "rgba(251, 191, 36, 0.22)" },
  emerald: { light: "rgba(16, 185, 129, 0.20)", dark: "rgba(52, 211, 153, 0.22)" },
  sky: { light: "rgba(14, 165, 233, 0.20)", dark: "rgba(56, 189, 248, 0.22)" },
  rose: { light: "rgba(244, 63, 94, 0.20)", dark: "rgba(251, 113, 133, 0.22)" },
};

const THEME_INK: Record<ThemeMode, string> = {
  light: "#1a1d1f",
  sepia: "#2c2218",
  dark: "#e8ecef",
  black: "#f2f5f7",
};

const THEME_HEADER: Record<
  ThemeMode,
  { fill: string; stroke: string; accent: string }
> = {
  light: { fill: "rgba(21, 112, 93, 0.08)", stroke: "rgba(184, 146, 72, 0.65)", accent: "#15705d" },
  sepia: { fill: "rgba(140, 102, 46, 0.11)", stroke: "rgba(166, 124, 58, 0.7)", accent: "#7c5626" },
  dark: { fill: "rgba(52, 211, 153, 0.10)", stroke: "rgba(214, 173, 100, 0.55)", accent: "#6ee7b7" },
  black: { fill: "rgba(52, 211, 153, 0.10)", stroke: "rgba(214, 173, 100, 0.50)", accent: "#6ee7b7" },
};

export interface QvpPageCanvasProps {
  page: number;
  loader: QvpMushafLoader;
  theme: ThemeMode;
  tajweed: boolean;
  selectedAyah: AyahKey | null;
  locatedAyah?: AyahKey | null;
  playingAyah: AyahKey | null;
  playingWordRange?: [number, number] | null;
  highlights: Record<AyahKey, HighlightColor>;
  blurSet?: Set<AyahKey>;
  blurLevel?: HifzBlurLevel;
  revealedSet?: Set<AyahKey>;
  mistakeAyahs?: Map<AyahKey, MistakeBadge>;
  onSelectAyah: (ayah: AyahKey, anchorRect: DOMRect, word?: SelectedWord) => void;
  onPeekAyah?: (ayah: AyahKey) => void;
  onError?: () => void;
}

function paintSurahHeaderFrames(
  ctx: CanvasRenderingContext2D,
  page: QvpPage,
  view: QvpView,
  dpr: number,
  theme: ThemeMode,
): void {
  const headers = page.surahHeadersView();
  if (!headers || headers.length === 0) return;

  const palette = THEME_HEADER[theme];
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "destination-over";

  for (const h of headers) {
    const x = (h.x0 * view.scale + view.offsetX) * dpr;
    const y = (h.y0 * view.scale + view.offsetY) * dpr;
    const w = (h.x1 - h.x0) * view.scale * dpr;
    const ht = (h.y1 - h.y0) * view.scale * dpr;
    const r = Math.min(ht * 0.28, 12 * dpr);

    // Soft illuminated cartouche behind the calligraphic surah title
    ctx.beginPath();
    ctx.roundRect(x, y, w, ht, r);
    ctx.fillStyle = palette.fill;
    ctx.fill();
    ctx.lineWidth = Math.max(1, 1.25 * dpr);
    ctx.strokeStyle = palette.stroke;
    ctx.stroke();

    // Inner double-line frame
    const inset = 3 * dpr;
    if (w > inset * 4 && ht > inset * 4) {
      ctx.beginPath();
      ctx.roundRect(x + inset, y + inset, w - inset * 2, ht - inset * 2, Math.max(2, r - inset * 0.5));
      ctx.lineWidth = Math.max(0.75, 0.75 * dpr);
      ctx.strokeStyle = palette.stroke;
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function QvpPageCanvas({
  page,
  loader,
  theme,
  tajweed,
  selectedAyah,
  locatedAyah = null,
  playingAyah,
  playingWordRange,
  highlights,
  blurSet,
  blurLevel = "full",
  revealedSet,
  mistakeAyahs,
  onSelectAyah,
  onPeekAyah,
  onError,
}: QvpPageCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const qvpPageRef = useRef<QvpPage | null>(null);
  const viewRef = useRef<QvpView | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);

  const [readyPage, setReadyPage] = useState<QvpPage | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const isDark = theme === "dark" || theme === "black";

  // Load QVP page (+ letter layer & Tajweed annotations when tajweed is enabled)
  useEffect(() => {
    let live = true;
    loader
      .loadPage(page, tajweed, isDark)
      .then((loaded) => {
        if (!live) return;
        qvpPageRef.current = loaded;
        setReadyPage(loaded);
        loader.prefetch(page + 1);
        loader.prefetch(page - 1);
      })
      .catch(() => {
        if (live) onError?.();
      });
    return () => {
      live = false;
    };
  }, [loader, page, tajweed, isDark, onError]);

  // Observe container dimensions
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize((prev) =>
          Math.abs(prev.w - rect.width) < 1 && Math.abs(prev.h - rect.height) < 1
            ? prev
            : { w: rect.width, h: rect.height },
        );
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Paint page whenever page data, size, theme, highlights, playback, or blur state changes
  useEffect(() => {
    const canvas = canvasRef.current;
    const qvpPage = readyPage;
    if (!canvas || !qvpPage || size.w <= 0 || size.h <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);

    if (!rendererRef.current || rendererRef.current.canvas !== canvas) {
      rendererRef.current = new CanvasRenderer(canvas);
    }
    const renderer = rendererRef.current;

    try {
      qvpPage.setDefaultColor(THEME_INK[theme]);
      qvpPage.clearHighlights();
      qvpPage.unmask();

      // User color highlights
      for (const [key, color] of Object.entries(highlights)) {
        const [s, a] = key.split(":").map(Number);
        if (!Number.isInteger(s) || !Number.isInteger(a)) continue;
        const palette = HIGHLIGHT_BANDS[color];
        if (!palette) continue;
        qvpPage.highlight(T.ayah(s, a), {
          mode: "band",
          band: isDark ? palette.dark : palette.light,
          radius: 4,
        });
      }

      // Located / selected ayah
      if (locatedAyah) {
        const [s, a] = locatedAyah.split(":").map(Number);
        if (Number.isInteger(s) && Number.isInteger(a)) {
          qvpPage.highlight(T.ayah(s, a), {
            mode: "band",
            band: isDark ? "rgba(56, 189, 248, 0.24)" : "rgba(14, 165, 233, 0.18)",
            radius: 4,
          });
        }
      }
      if (selectedAyah) {
        const [s, a] = selectedAyah.split(":").map(Number);
        if (Number.isInteger(s) && Number.isInteger(a)) {
          qvpPage.highlight(T.ayah(s, a), {
            mode: "band",
            band: isDark ? "rgba(52, 211, 153, 0.22)" : "rgba(21, 112, 93, 0.14)",
            radius: 4,
          });
        }
      }

      // Playing ayah + active word
      if (playingAyah) {
        const [s, a] = playingAyah.split(":").map(Number);
        if (Number.isInteger(s) && Number.isInteger(a)) {
          qvpPage.highlight(T.ayah(s, a), {
            mode: "band",
            band: isDark ? "rgba(52, 211, 153, 0.16)" : "rgba(21, 112, 93, 0.11)",
            radius: 4,
          });
          if (playingWordRange) {
            const [startW, endW] = playingWordRange;
            const ayahWordIndices = qvpPage.targetWords(T.ayah(s, a));
            const activeIndices = ayahWordIndices.filter((wi) => {
              const wordPos = (qvpPage.words[wi]?.word ?? 1) - 1;
              return wordPos >= startW && wordPos < endW;
            });
            if (activeIndices.length > 0) {
              qvpPage.highlight(T.words(activeIndices), {
                mode: "both",
                band: isDark ? "rgba(52, 211, 153, 0.34)" : "rgba(21, 112, 93, 0.24)",
                ink: isDark ? "#6ee7b7" : "#0f5949",
                radius: 4,
              });
            }
          }
        }
      }

      // Mistake markers
      if (mistakeAyahs && mistakeAyahs.size > 0) {
        for (const [key, badge] of mistakeAyahs) {
          const [s, a] = key.split(":").map(Number);
          if (!Number.isInteger(s) || !Number.isInteger(a)) continue;
          if (badge.wholeAyah || badge.words.length === 0) {
            qvpPage.highlight(T.ayah(s, a), {
              mode: "band",
              band: isDark ? "rgba(248, 113, 113, 0.24)" : "rgba(220, 38, 38, 0.16)",
              radius: 4,
            });
          } else {
            const wordSet = new Set(badge.words);
            const indices = qvpPage
              .targetWords(T.ayah(s, a))
              .filter((wi) => wordSet.has(qvpPage.words[wi]?.word ?? -1));
            if (indices.length > 0) {
              qvpPage.highlight(T.words(indices), {
                mode: "band",
                band: isDark ? "rgba(248, 113, 113, 0.32)" : "rgba(220, 38, 38, 0.22)",
                radius: 4,
              });
            }
          }
        }
      }

      // Hifz blur/mask
      if (blurSet && blurSet.size > 0) {
        const maskedIndices: number[] = [];
        for (const key of blurSet) {
          if (revealedSet?.has(key)) continue;
          const [s, a] = key.split(":").map(Number);
          if (!Number.isInteger(s) || !Number.isInteger(a)) continue;
          const indices = qvpPage.targetWords(T.ayah(s, a));
          for (const wi of indices) {
            if (blurLevel === "first-word" && qvpPage.words[wi]?.word === 1) continue;
            maskedIndices.push(wi);
          }
        }
        if (maskedIndices.length > 0) {
          qvpPage.mask(T.words(maskedIndices), "blur");
        }
      }

      const layout = qvpPage.layout({
        width: size.w,
        height: size.h,
        padTop: 8,
        padBottom: 8,
        padLeft: 8,
        padRight: 8,
      });
      const view: QvpView = {
        scale: layout.fitScale,
        offsetX: layout.fitX,
        offsetY: layout.fitY,
      };
      viewRef.current = view;
      renderer.baseKey = "";
      renderer.draw(qvpPage, view, dpr);
      paintSurahHeaderFrames(renderer.ctx, qvpPage, view, dpr, theme);
    } catch {
      onError?.();
    }
  }, [
    readyPage,
    size,
    theme,
    isDark,
    tajweed,
    selectedAyah,
    locatedAyah,
    playingAyah,
    playingWordRange,
    highlights,
    blurSet,
    blurLevel,
    revealedSet,
    mistakeAyahs,
    onError,
  ]);

  const resolveHit = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const qvpPage = qvpPageRef.current;
    if (!canvas || !qvpPage) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const hit = qvpPage.hitTestView(x, y);
    if (!hit || !hit.ayahKey) return null;
    const anchorRect = new DOMRect(clientX - 12, clientY - 12, 24, 24);
    const selectedWord: SelectedWord | undefined = undefined;
    return { ayahKey: hit.ayahKey as AyahKey, anchorRect, selectedWord };
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  return (
    <div
      ref={containerRef}
      className="qvp-page-canvas-wrap"
      onPointerDown={(e) => {
        longPressedRef.current = false;
        if (!onPeekAyah) return;
        const cx = e.clientX;
        const cy = e.clientY;
        cancelLongPress();
        longPressTimerRef.current = window.setTimeout(() => {
          longPressTimerRef.current = null;
          const res = resolveHit(cx, cy);
          if (res) {
            longPressedRef.current = true;
            onPeekAyah(res.ayahKey);
          }
        }, 420);
      }}
      onPointerUp={(e) => {
        cancelLongPress();
        if (longPressedRef.current) {
          longPressedRef.current = false;
          return;
        }
        const res = resolveHit(e.clientX, e.clientY);
        if (res) {
          onSelectAyah(res.ayahKey, res.anchorRect, res.selectedWord);
        }
      }}
      onPointerCancel={cancelLongPress}
      onPointerMove={cancelLongPress}
    >
      <canvas ref={canvasRef} className="qvp-page-canvas" />
    </div>
  );
}
