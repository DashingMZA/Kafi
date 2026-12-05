import { useEffect, useRef, useState } from "react";
import { CanvasRenderer, T, type QvpPage, type QvpView } from "@quran.ws/engine";
import catalogJson from "../data/catalog.json";
import {
  SURAH_FRAME_BOX,
  SURAH_FRAME_MEDALLIONS,
  SURAH_FRAME_PATH,
} from "../data/quran-assets-ornaments";
import type {
  AyahKey,
  Catalog,
  HifzBlurLevel,
  HighlightColor,
  MistakeBadge,
  ThemeMode,
} from "../data/types";
import type { QvpMushafLoader } from "../services/qvp-mushaf";
import type { SelectedWord } from "../services/word-translations";

const SURAH_BY_NUMBER = new Map(
  (catalogJson as unknown as Catalog).surahs.map((s) => [s.number, s]),
);
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
function toArabicDigits(n: number): string {
  return String(n).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)]);
}

let cachedSurahFramePath: Path2D | null = null;
function getSurahFramePath(): Path2D {
  if (!cachedSurahFramePath) {
    cachedSurahFramePath = new Path2D(SURAH_FRAME_PATH);
  }
  return cachedSurahFramePath;
}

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
  { tint: string; gold: string; text: string; frameOuter: string; frameInner: string }
> = {
  light: {
    tint: "rgba(15, 118, 110, 0.09)",
    gold: "#b8861e",
    text: "#0f5949",
    frameOuter: "rgba(184, 134, 30, 0.42)",
    frameInner: "rgba(15, 118, 110, 0.22)",
  },
  sepia: {
    tint: "rgba(15, 118, 110, 0.10)",
    gold: "#a67518",
    text: "#0f5949",
    frameOuter: "rgba(166, 117, 24, 0.45)",
    frameInner: "rgba(15, 118, 110, 0.24)",
  },
  dark: {
    tint: "rgba(15, 118, 110, 0.20)",
    gold: "#d9b052",
    text: "#e9d295",
    frameOuter: "rgba(217, 176, 82, 0.34)",
    frameInner: "rgba(45, 212, 191, 0.18)",
  },
  black: {
    tint: "rgba(15, 118, 110, 0.18)",
    gold: "#d9b052",
    text: "#e9d295",
    frameOuter: "rgba(217, 176, 82, 0.30)",
    frameInner: "rgba(45, 212, 191, 0.15)",
  },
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

/** Thin, lightweight double-hairline page frame for desktop web, zero overlap with Quran text. */
function paintWebPageFrame(
  ctx: CanvasRenderingContext2D,
  widthPx: number,
  heightPx: number,
  dpr: number,
  theme: ThemeMode,
): void {
  const palette = THEME_HEADER[theme];
  const outer = 6 * dpr;
  const inner = 9.5 * dpr;
  const rOuter = 10 * dpr;
  const rInner = 7 * dpr;
  if (widthPx <= inner * 2 || heightPx <= inner * 2) return;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.beginPath();
  ctx.roundRect(outer, outer, widthPx - outer * 2, heightPx - outer * 2, rOuter);
  ctx.lineWidth = Math.max(1, 1.1 * dpr);
  ctx.strokeStyle = palette.frameOuter;
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(inner, inner, widthPx - inner * 2, heightPx - inner * 2, rInner);
  ctx.lineWidth = Math.max(0.6, 0.65 * dpr);
  ctx.strokeStyle = palette.frameInner;
  ctx.stroke();
  ctx.restore();
}

/**
 * Paints the symmetrical 1441H filigree surah header aligned cleanly to QvpPage.surahHeadersView(),
 * with Surah number in the right medallion and Makkiyah/Madaniyah in the left medallion (regular weight).
 */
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
  const framePath = getSurahFramePath();

  ctx.save();
  for (const h of headers) {
    const w = h.x1 - h.x0;
    const ht = (h.y1 - h.y0) * 0.9;
    const y = (h.titleY0 + h.titleY1) / 2 - ht / 2;
    const sx = w / SURAH_FRAME_BOX.w;
    const sy = ht / SURAH_FRAME_BOX.h;
    if (w <= 0 || ht <= 0) continue;

    // 1. Subtle teal ribbon behind the header & title
    ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.offsetX, dpr * view.offsetY);
    ctx.globalCompositeOperation = "destination-over";
    ctx.beginPath();
    ctx.roundRect(h.x0, y, w, ht, Math.min(ht * 0.12, 4));
    ctx.fillStyle = palette.tint;
    ctx.fill();

    // 2. Symmetrical filigree ornament in gold
    ctx.globalCompositeOperation = "source-over";
    ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.offsetX, dpr * view.offsetY);
    ctx.translate(h.x0, y);
    ctx.scale(sx, sy);
    ctx.translate(-SURAH_FRAME_BOX.x, -SURAH_FRAME_BOX.y);
    ctx.fillStyle = palette.gold;
    ctx.fill(framePath);

    // 3. Regular-weight labels inside the built-in right (surah number) & left (Makkiyah/Madaniyah) medallions
    const info = SURAH_BY_NUMBER.get(h.surah);
    if (info) {
      ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.offsetX, dpr * view.offsetY);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = palette.text;

      const medSize = Math.min(SURAH_FRAME_MEDALLIONS.size * sx, SURAH_FRAME_MEDALLIONS.size * sy);
      const drawMedallionText = (text: string, medX: number, scaleFactor: number) => {
        const px = h.x0 + (medX - SURAH_FRAME_BOX.x) * sx;
        const py = y + (SURAH_FRAME_MEDALLIONS.y - SURAH_FRAME_BOX.y) * sy;
        let fontPx = medSize * scaleFactor;
        ctx.font = `400 ${fontPx}px "Amiri", "Scheherazade New", serif`;
        const maxW = medSize * 0.92;
        const measured = ctx.measureText(text).width;
        if (measured > maxW && measured > 0) {
          fontPx *= Math.max(maxW / measured, 0.55);
          ctx.font = `400 ${fontPx}px "Amiri", "Scheherazade New", serif`;
        }
        ctx.fillText(text, px, py);
      };

      const placeLabel = info.location === "medina" ? "مدنية" : "مكية";
      drawMedallionText(toArabicDigits(info.number), SURAH_FRAME_MEDALLIONS.rightX, 0.62);
      drawMedallionText(placeLabel, SURAH_FRAME_MEDALLIONS.leftX, 0.54);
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
      .catch((err) => {
        console.warn("[qvp] page load failed:", err);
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

      const showWebFrame = typeof window !== "undefined" && window.innerWidth >= 901;
      const layout = qvpPage.layout({
        viewportW: size.w,
        viewportH: size.h,
        padTop: showWebFrame ? 16 : 8,
        padBottom: showWebFrame ? 16 : 8,
        padLeft: showWebFrame ? 16 : 8,
        padRight: showWebFrame ? 16 : 8,
        surahFrames: false,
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
      if (showWebFrame) {
        paintWebPageFrame(renderer.ctx, canvas.width, canvas.height, dpr, theme);
      }
    } catch (err) {
      console.warn("[qvp] page render failed:", err);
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
