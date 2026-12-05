import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CanvasRenderer, T, type QvpPage, type QvpView } from "@quran.ws/engine";
import {
  QALUN_HEADER_HEIGHT,
  QALUN_HEADER_LAYERS,
  QALUN_HEADER_SCALE,
  QALUN_HEADER_WIDTH,
} from "../data/quran-assets-ornaments";
import type {
  AyahKey,
  HifzBlurLevel,
  HighlightColor,
  MistakeBadge,
  ThemeMode,
} from "../data/types";
import type { QvpMushafLoader } from "../services/qvp-mushaf";
import type { SelectedWord } from "../services/word-translations";

let cachedQalunLayers: Array<{ cls: string; stroke: boolean; paths: Path2D[] }> | null = null;
function getQalunLayers() {
  if (!cachedQalunLayers) {
    cachedQalunLayers = QALUN_HEADER_LAYERS.map((l) => ({
      cls: l.cls,
      stroke: l.stroke,
      paths: l.paths.map((d) => new Path2D(d)),
    }));
  }
  return cachedQalunLayers;
}

/**
 * Small LRU cache of already-rasterized static page canvases (ink + Tajweed + Qalun header + frame).
 * When a swipe commits and React swaps a neighbor page into the active slot, blitting from this
 * cache takes ~0.1ms (zero blank frame, zero WASM/Path2D re-rasterization stutter).
 */
const MAX_CACHED_CANVASES = 8;
const STATIC_CANVAS_CACHE = new Map<string, HTMLCanvasElement>();

function getCachedStaticCanvas(key: string): HTMLCanvasElement | null {
  const hit = STATIC_CANVAS_CACHE.get(key);
  if (!hit) return null;
  STATIC_CANVAS_CACHE.delete(key);
  STATIC_CANVAS_CACHE.set(key, hit);
  return hit;
}

function storeStaticCanvas(key: string, source: HTMLCanvasElement): void {
  if (typeof document === "undefined" || source.width <= 0 || source.height <= 0) return;
  const copy = document.createElement("canvas");
  copy.width = source.width;
  copy.height = source.height;
  const ctx = copy.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(source, 0, 0);
  STATIC_CANVAS_CACHE.delete(key);
  STATIC_CANVAS_CACHE.set(key, copy);
  while (STATIC_CANVAS_CACHE.size > MAX_CACHED_CANVASES) {
    const oldest = STATIC_CANVAS_CACHE.keys().next().value;
    if (oldest === undefined) break;
    STATIC_CANVAS_CACHE.delete(oldest);
  }
}

/** @quran.ws/engine rgba() requires #RRGGBBAA hex strings (CSS rgba() parses as 0). */
const HIGHLIGHT_BANDS: Record<HighlightColor, { light: string; dark: string }> = {
  amber: { light: "#f59e0b38", dark: "#fbbf2438" },
  emerald: { light: "#10b98133", dark: "#34d39938" },
  sky: { light: "#0ea5e933", dark: "#38bdf838" },
  rose: { light: "#f43f5e33", dark: "#fb718538" },
};

const THEME_INK: Record<ThemeMode, string> = {
  light: "#1a1d1f",
  sepia: "#2c2218",
  dark: "#e8ecef",
  black: "#f2f5f7",
};

const QALUN_PALETTE: Record<
  ThemeMode,
  Record<string, string> & { frameTeal: string; frameGold: string }
> = {
  light: {
    c1: "#f5faf8",
    c2: "#d6eae4",
    c3: "#ede1be",
    c4: "#6ba69b",
    c5: "#c7a35a",
    c6: "#11665b",
    line: "#134740",
    frameTeal: "rgba(17, 102, 91, 0.42)",
    frameGold: "rgba(199, 163, 90, 0.55)",
  },
  sepia: {
    c1: "#f7f2e6",
    c2: "#dbe7df",
    c3: "#e8d9b0",
    c4: "#669c90",
    c5: "#ba9449",
    c6: "#125e54",
    line: "#1c4740",
    frameTeal: "rgba(18, 94, 84, 0.42)",
    frameGold: "rgba(186, 148, 73, 0.55)",
  },
  dark: {
    c1: "#0f2622",
    c2: "#163b34",
    c3: "#4d4124",
    c4: "#216156",
    c5: "#bfa05a",
    c6: "#197568",
    line: "#7fb3a8",
    frameTeal: "rgba(45, 168, 152, 0.34)",
    frameGold: "rgba(191, 160, 90, 0.38)",
  },
  black: {
    c1: "#0a1c19",
    c2: "#12312b",
    c3: "#453a20",
    c4: "#1c544a",
    c5: "#b59652",
    c6: "#16685d",
    line: "#72a69b",
    frameTeal: "rgba(45, 168, 152, 0.30)",
    frameGold: "rgba(181, 150, 82, 0.34)",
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

/** Thin, lightweight teal & soft-gold web page frame with delicate corner accents. */
function paintWebPageFrame(
  ctx: CanvasRenderingContext2D,
  widthPx: number,
  heightPx: number,
  dpr: number,
  theme: ThemeMode,
): void {
  const palette = QALUN_PALETTE[theme];
  const outer = 5.5 * dpr;
  const inner = 9 * dpr;
  const rOuter = 8 * dpr;
  const rInner = 5.5 * dpr;
  if (widthPx <= inner * 2 || heightPx <= inner * 2) return;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // Outer soft teal frame
  ctx.beginPath();
  ctx.roundRect(outer, outer, widthPx - outer * 2, heightPx - outer * 2, rOuter);
  ctx.lineWidth = Math.max(1, 1.2 * dpr);
  ctx.strokeStyle = palette.frameTeal;
  ctx.stroke();

  // Inner soft gold hairline
  ctx.beginPath();
  ctx.roundRect(inner, inner, widthPx - inner * 2, heightPx - inner * 2, rInner);
  ctx.lineWidth = Math.max(0.65, 0.75 * dpr);
  ctx.strokeStyle = palette.frameGold;
  ctx.stroke();

  // Delicate small gold corner diamonds
  const d = 3.2 * dpr;
  const corners = [
    [inner, inner],
    [widthPx - inner, inner],
    [inner, heightPx - inner],
    [widthPx - inner, heightPx - inner],
  ];
  ctx.fillStyle = palette.frameGold;
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - d);
    ctx.lineTo(cx + d, cy);
    ctx.lineTo(cx, cy + d);
    ctx.lineTo(cx - d, cy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Paints the 4-fold symmetrical Qalun 'an Nafi' surah header ornament from quran-assets
 * in soft teal & soft gold directly behind QvpPage's calligraphic surah title.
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

  const palette = QALUN_PALETTE[theme];
  const layers = getQalunLayers();
  const W = QALUN_HEADER_WIDTH;
  const H = QALUN_HEADER_HEIGHT;
  // 4-fold symmetry matching mushaf-qalon/color.svg (<use> transforms)
  const quads: Array<[number, number, number, number, number, number]> = [
    [1, 0, 0, 1, 0, 0],
    [-1, 0, 0, 1, W, 0],
    [1, 0, 0, -1, 0, H],
    [-1, 0, 0, -1, W, H],
  ];

  ctx.save();
  ctx.globalCompositeOperation = "destination-over";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const h of headers) {
    const w = h.x1 - h.x0;
    const ht = (h.y1 - h.y0) * 0.94;
    const y = (h.titleY0 + h.titleY1) / 2 - ht / 2;
    if (w <= 0 || ht <= 0) continue;

    const sx = w / W;
    const sy = ht / H;

    // Draw top layers first under destination-over so foreground lines stay crisp above fills
    for (let i = layers.length - 1; i >= 0; i -= 1) {
      const layer = layers[i];
      const color = palette[layer.cls];
      if (!color) continue;
      for (const [a, b, c, d, e, f] of quads) {
        ctx.setTransform(
          dpr * view.scale,
          0,
          0,
          dpr * view.scale,
          dpr * view.offsetX,
          dpr * view.offsetY,
        );
        ctx.translate(h.x0, y);
        ctx.scale(sx, sy);
        ctx.transform(a, b, c, d, e, f);
        ctx.scale(QALUN_HEADER_SCALE, QALUN_HEADER_SCALE);
        if (layer.stroke) {
          ctx.strokeStyle = color;
          ctx.lineWidth = 4.39;
          for (const p of layer.paths) ctx.stroke(p);
        } else {
          ctx.fillStyle = color;
          for (const p of layer.paths) ctx.fill(p);
        }
      }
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
  const downPosRef = useRef<{ x: number; y: number; id: number } | null>(null);
  const movedRef = useRef(false);

  const [readyPage, setReadyPage] = useState<QvpPage | null>(() => loader.peekPage(page));
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const lastBaseSigRef = useRef<string>("");

  const isDark = theme === "dark" || theme === "black";

  // Load QVP page (+ letter layer & Tajweed annotations when tajweed is enabled)
  useEffect(() => {
    let live = true;
    const peeked = loader.peekPage(page);
    if (peeked) {
      qvpPageRef.current = peeked;
      setReadyPage(peeked);
    }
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

  // Measure container synchronously before first paint so cached pages blit on frame 0 (no flash).
  useLayoutEffect(() => {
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

  // Paint synchronously in useLayoutEffect so swipe handoff never shows a blank canvas frame.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const qvpPage = readyPage;
    if (!canvas || !qvpPage || size.w <= 0 || size.h <= 0) return;

    // Cap at 2x DPR so iPhone 3x Retina renders 2.25x faster during swipes while staying crisp.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(size.w * dpr);
    const targetH = Math.round(size.h * dpr);
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;

    const showWebFrame = typeof window !== "undefined" && window.innerWidth >= 901;
    const staticKey = `${qvpPage.page}:${targetW}x${targetH}:${theme}:${tajweed ? 1 : 0}:${showWebFrame ? 1 : 0}`;
    const hasOverlays =
      Boolean(selectedAyah) ||
      Boolean(locatedAyah) ||
      Boolean(playingAyah) ||
      Object.keys(highlights).length > 0 ||
      Boolean(blurSet && blurSet.size > 0) ||
      Boolean(mistakeAyahs && mistakeAyahs.size > 0);

    // Fast path (~0.1ms GPU blit): reuse already-rasterized static page canvas when no overlays exist.
    if (!hasOverlays) {
      const cached = getCachedStaticCanvas(staticKey);
      if (cached) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(cached, 0, 0);
          // Ensure layout is current for hitTestView on tap.
          qvpPage.layout({
            viewportW: size.w,
            viewportH: size.h,
            padTop: showWebFrame ? 16 : 2,
            padBottom: showWebFrame ? 16 : 2,
            padLeft: showWebFrame ? 16 : 1,
            padRight: showWebFrame ? 16 : 1,
            surahFrames: false,
          });
          return;
        }
      }
    }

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
            band: isDark ? "#38bdf83d" : "#0ea5e92e",
            radius: 4,
          });
        }
      }
      if (selectedAyah) {
        const [s, a] = selectedAyah.split(":").map(Number);
        if (Number.isInteger(s) && Number.isInteger(a)) {
          qvpPage.highlight(T.ayah(s, a), {
            mode: "band",
            band: isDark ? "#34d39938" : "#15705d24",
            radius: 4,
          });
        }
      }

      // Playing ayah (green band) + active spoken word (yellow/gold highlight)
      if (playingAyah) {
        const [s, a] = playingAyah.split(":").map(Number);
        if (Number.isInteger(s) && Number.isInteger(a)) {
          qvpPage.highlight(T.ayah(s, a), {
            mode: "band",
            band: isDark ? "#10b9813d" : "#10b98129",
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
                band: isDark ? "#facc1547" : "#facc155c",
                ink: isDark ? "#facc15" : "#b45309",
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
              band: isDark ? "#f871713d" : "#dc262629",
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
                band: isDark ? "#f8717152" : "#dc262638",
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
        viewportW: size.w,
        viewportH: size.h,
        padTop: showWebFrame ? 16 : 2,
        padBottom: showWebFrame ? 16 : 2,
        padLeft: showWebFrame ? 16 : 1,
        padRight: showWebFrame ? 16 : 1,
        surahFrames: false,
      });
      const view: QvpView = {
        scale: layout.fitScale,
        offsetX: layout.fitX,
        offsetY: layout.fitY,
      };
      viewRef.current = view;
      // Only invalidate the cached base ink bitmap when geometry/theme/tajweed actually changes,
      // keeping word highlights and page turns instant (60fps).
      const baseSig = `${qvpPage.page}:${Math.round(size.w)}x${Math.round(size.h)}:${theme}:${tajweed ? 1 : 0}`;
      if (lastBaseSigRef.current !== baseSig) {
        renderer.baseKey = "";
        lastBaseSigRef.current = baseSig;
      }
      renderer.draw(qvpPage, view, dpr);
      paintSurahHeaderFrames(renderer.ctx, qvpPage, view, dpr, theme);
      if (showWebFrame) {
        paintWebPageFrame(renderer.ctx, canvas.width, canvas.height, dpr, theme);
      }
      if (!hasOverlays) {
        storeStaticCanvas(staticKey, canvas);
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
      onTouchStart={(e) => {
        if (e.touches.length > 1) {
          movedRef.current = true;
          cancelLongPress();
          return;
        }
        const t = e.touches[0];
        if (t) {
          movedRef.current = false;
          downPosRef.current = { x: t.clientX, y: t.clientY, id: -1 };
        }
      }}
      onTouchMove={(e) => {
        const start = downPosRef.current;
        const t = e.touches[0];
        if (!start || !t) return;
        if (Math.abs(t.clientX - start.x) > 6 || Math.abs(t.clientY - start.y) > 6) {
          movedRef.current = true;
          cancelLongPress();
        }
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary) {
          movedRef.current = true;
          cancelLongPress();
          return;
        }
        longPressedRef.current = false;
        movedRef.current = false;
        downPosRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        if (!onPeekAyah) return;
        const cx = e.clientX;
        const cy = e.clientY;
        cancelLongPress();
        longPressTimerRef.current = window.setTimeout(() => {
          longPressTimerRef.current = null;
          if (movedRef.current) return;
          const res = resolveHit(cx, cy);
          if (res) {
            longPressedRef.current = true;
            onPeekAyah(res.ayahKey);
          }
        }, 440);
      }}
      onPointerMove={(e) => {
        const start = downPosRef.current;
        if (!start) return;
        if (Math.abs(e.clientX - start.x) > 6 || Math.abs(e.clientY - start.y) > 6) {
          movedRef.current = true;
          cancelLongPress();
        }
      }}
      onPointerUp={() => {
        cancelLongPress();
      }}
      onClick={(e) => {
        cancelLongPress();
        if (longPressedRef.current) {
          longPressedRef.current = false;
          return;
        }
        if (movedRef.current) {
          movedRef.current = false;
          return;
        }
        const start = downPosRef.current;
        downPosRef.current = null;
        if (start && (Math.abs(e.clientX - start.x) > 6 || Math.abs(e.clientY - start.y) > 6)) {
          return;
        }
        const res = resolveHit(e.clientX, e.clientY);
        if (res) {
          e.stopPropagation();
          onSelectAyah(res.ayahKey, res.anchorRect, res.selectedWord);
        }
      }}
      onPointerCancel={() => {
        downPosRef.current = null;
        movedRef.current = true;
        cancelLongPress();
      }}
    >
      <canvas ref={canvasRef} className="qvp-page-canvas" />
    </div>
  );
}
