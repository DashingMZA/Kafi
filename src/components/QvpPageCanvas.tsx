import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
import { useI18n } from "../i18n";
import type { QvpMushafLoader, QvpTajweedState } from "../services/qvp-mushaf";
import {
  createWordTranslationLoader,
  type PageWords,
  type SelectedWord,
} from "../services/word-translations";

const wordLoader = createWordTranslationLoader();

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

/** Detects iOS / iPadOS (WebKit enforces a strict ~224-384 MB per-process canvas GPU limit). */
function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iP(hone|ad|od)/i.test(ua)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

/** Explicitly drops a canvas's GPU backing store (critical on iOS WebKit to prevent Jetsam OOM). */
function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  if (canvas.width !== 0) canvas.width = 0;
  if (canvas.height !== 0) canvas.height = 0;
}

/**
 * Small LRU cache of already-rasterized static page canvases (ink + Tajweed + Qalun header + frame).
 * When a swipe commits and React swaps a neighbor page into the active slot, blitting from this
 * cache takes ~0.1ms (zero blank frame, zero WASM/Path2D re-rasterization stutter).
 */
const STATIC_CANVAS_CACHE = new Map<string, HTMLCanvasElement>();

function maxCachedCanvases(): number {
  return isIOSDevice() ? 3 : 6;
}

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
  if (!ctx) {
    releaseCanvas(copy);
    return;
  }
  ctx.drawImage(source, 0, 0);
  const existing = STATIC_CANVAS_CACHE.get(key);
  if (existing && existing !== copy) releaseCanvas(existing);
  STATIC_CANVAS_CACHE.delete(key);
  STATIC_CANVAS_CACHE.set(key, copy);
  const limit = maxCachedCanvases();
  while (STATIC_CANVAS_CACHE.size > limit) {
    const oldest = STATIC_CANVAS_CACHE.keys().next().value;
    if (oldest === undefined) break;
    const evicted = STATIC_CANVAS_CACHE.get(oldest);
    STATIC_CANVAS_CACHE.delete(oldest);
    releaseCanvas(evicted);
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

/** Canvas surface colors matching each Kafi theme (used to cleanly blur hidden Hifz regions). */
const THEME_SURFACE: Record<ThemeMode, string> = {
  light: "#fbfaf7",
  sepia: "#f7f0e2",
  dark: "#14181b",
  black: "#000000",
};

const QALUN_PALETTE: Record<ThemeMode, Record<string, string>> = {
  light: {
    c1: "#f5faf8",
    c2: "#d6eae4",
    c3: "#ede1be",
    c4: "#6ba69b",
    c5: "#c7a35a",
    c6: "#11665b",
    line: "#134740",
  },
  sepia: {
    c1: "#f7f2e6",
    c2: "#dbe7df",
    c3: "#e8d9b0",
    c4: "#669c90",
    c5: "#ba9449",
    c6: "#125e54",
    line: "#1c4740",
  },
  dark: {
    c1: "#0f2622",
    c2: "#163b34",
    c3: "#4d4124",
    c4: "#216156",
    c5: "#bfa05a",
    c6: "#197568",
    line: "#7fb3a8",
  },
  black: {
    c1: "#0a1c19",
    c2: "#12312b",
    c3: "#453a20",
    c4: "#1c544a",
    c5: "#b59652",
    c6: "#16685d",
    line: "#72a69b",
  },
};

const BOOKMARK_STYLE: Record<ThemeMode, { fill: string; ring: string }> = {
  light: { fill: "#136f5a", ring: "#fbfaf7" },
  sepia: { fill: "#136f5a", ring: "#f7f0e2" },
  dark: { fill: "#2ba88a", ring: "#0f1514" },
  black: { fill: "#2ba88a", ring: "#000000" },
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
  bookmarks?: Set<AyahKey>;
  blurSet?: Set<AyahKey>;
  blurLevel?: HifzBlurLevel;
  revealedSet?: Set<AyahKey>;
  mistakeAyahs?: Map<AyahKey, MistakeBadge>;
  /** Show the per-word translation tooltip on tap/hover (default on). */
  wordTranslation?: boolean;
  onSelectAyah: (ayah: AyahKey, anchorRect: DOMRect, word?: SelectedWord) => void;
  onPeekAyah?: (ayah: AyahKey) => void;
  onError?: () => void;
}

/** Paints uniform 8px bookmark dots at the start (top-right) of bookmarked ayahs on the page. */
function paintBookmarkDots(
  ctx: CanvasRenderingContext2D,
  page: QvpPage,
  bookmarks: Set<AyahKey>,
  view: QvpView,
  dpr: number,
  theme: ThemeMode,
): void {
  if (bookmarks.size === 0) return;
  const style = BOOKMARK_STYLE[theme];
  const r = 4 * dpr;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = style.fill;
  ctx.strokeStyle = style.ring;
  ctx.lineWidth = 1.5 * dpr;
  for (const key of bookmarks) {
    const [s, a] = key.split(":").map(Number);
    if (!Number.isInteger(s) || !Number.isInteger(a)) continue;
    const indices = page.targetWords(T.ayah(s, a));
    if (indices.length === 0) continue;
    const firstWord = page.words[indices[0]];
    if (!firstWord || firstWord.word !== 1) continue;
    const cx = (view.offsetX + firstWord.x1 * view.scale) * dpr;
    const cy = (view.offsetY + firstWord.y0 * view.scale) * dpr + r * 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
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

/**
 * Paints the active spoken word's yellow/amber ink directly onto the target canvas without
 * calling `qvpPage.highlight(..., { mode: "ink" })`.
 *
 * Using `mode: "ink"` mutates `styledPaths()`, which invalidates `CanvasRenderer.baseKey` and
 * forces `this.base.width = W; this.base.height = baseH;` on every single spoken word (~2-4x/sec).
 * On iOS WebKit, that rapid IOSurface reallocation (~10 MB/word at 3x DPR) triggers Jetsam OOM.
 */
function paintSpokenWordInk(
  renderer: CanvasRenderer,
  qvpPage: QvpPage,
  activeIndices: number[],
  view: QvpView,
  dpr: number,
  isDark: boolean,
): void {
  if (activeIndices.length === 0) return;
  if (
    typeof qvpPage.buildPaths !== "function" ||
    typeof renderer.setGroupTransform !== "function" ||
    typeof renderer.pathGroup !== "function"
  ) {
    return;
  }
  const paths = qvpPage.buildPaths();
  const ctx = renderer.ctx;
  ctx.save();
  ctx.fillStyle = isDark ? "#facc15" : "#b45309";
  let curGroup = -1;
  for (const wi of activeIndices) {
    const w = qvpPage.words[wi];
    if (!w) continue;
    const endPath = w.firstPath + w.nPaths;
    for (let p = w.firstPath; p < endPath; p += 1) {
      const path2d = paths[p];
      if (!path2d) continue;
      const group = renderer.pathGroup(qvpPage, p);
      if (group !== curGroup) {
        renderer.setGroupTransform(ctx, qvpPage, view, group, dpr);
        curGroup = group;
      }
      ctx.fill(path2d, qvpPage.pathEvenOdd(p) ? "evenodd" : "nonzero");
    }
  }
  ctx.restore();
}

/**
 * Softly blurs hidden (Hifz) words directly on the canvas using a true smooth Gaussian blur
 * (`ctx.filter = "blur(7px)"`) with uniform line height across the page and zero horizontal bleed
 * into adjacent ayah medallions.
 */
function paintHifzBlurRegions(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  boxes: Array<{ x0: number; y0: number; x1: number; y1: number }>,
  view: QvpView,
  dpr: number,
  theme: ThemeMode,
): void {
  if (boxes.length === 0) return;
  const blurred = document.createElement("canvas");
  blurred.width = canvas.width;
  blurred.height = canvas.height;
  try {
    const bctx = blurred.getContext("2d");
    if (!bctx) return;

    const surface = THEME_SURFACE[theme];
    const blurPx = Math.max(5, Math.round(7 * dpr));

    // Single GPU-accelerated Gaussian blur pass of the page so adjacent words blend smoothly.
    bctx.fillStyle = surface;
    bctx.fillRect(0, 0, blurred.width, blurred.height);
    if (typeof bctx.filter === "string") {
      bctx.filter = `blur(${blurPx}px)`;
      bctx.drawImage(canvas, 0, 0);
      bctx.filter = "none";
    } else {
      const fallbackCtx = bctx as CanvasRenderingContext2D;
      const tmp = document.createElement("canvas");
      tmp.width = Math.max(16, Math.round(canvas.width / (4 * dpr)));
      tmp.height = Math.max(16, Math.round(canvas.height / (4 * dpr)));
      try {
        const tctx = tmp.getContext("2d");
        if (tctx) {
          tctx.imageSmoothingEnabled = true;
          tctx.imageSmoothingQuality = "high";
          tctx.drawImage(canvas, 0, 0, tmp.width, tmp.height);
          fallbackCtx.imageSmoothingEnabled = true;
          fallbackCtx.imageSmoothingQuality = "high";
          fallbackCtx.drawImage(tmp, 0, 0, blurred.width, blurred.height);
        }
      } finally {
        releaseCanvas(tmp);
      }
    }

    // Group word boxes into printed lines and give every line the exact same uniform height.
    const lines: Array<{
      midY: number;
      avgH: number;
      boxes: Array<{ x0: number; y0: number; x1: number; y1: number }>;
    }> = [];
    for (const b of boxes) {
      const h = b.y1 - b.y0;
      if (h <= 0 || b.x1 <= b.x0) continue;
      const midY = (b.y0 + b.y1) / 2;
      let line = lines.find((l) => Math.abs(l.midY - midY) <= Math.max(h, l.avgH) * 0.5);
      if (!line) {
        line = { midY, avgH: h, boxes: [] };
        lines.push(line);
      }
      line.boxes.push(b);
      const n = line.boxes.length;
      line.midY += (midY - line.midY) / n;
      line.avgH += (h - line.avgH) / n;
    }

    const lineHeights = lines
      .map((l) => {
        let top = Infinity;
        let bottom = -Infinity;
        for (const b of l.boxes) {
          if (b.y0 < top) top = b.y0;
          if (b.y1 > bottom) bottom = b.y1;
        }
        return bottom - top;
      })
      .filter((h) => h > 0)
      .sort((a, b) => a - b);
    const uniformLineH =
      lineHeights.length > 0 ? lineHeights[Math.floor(lineHeights.length / 2)] : 0;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Slight vertical expansion matches @quran.ws/engine highlight band height across lines.
    const halfH = (uniformLineH * 1.08) / 2;
    const mergeGap = uniformLineH * 0.42;
    for (const line of lines) {
      const py = Math.max(0, Math.floor((view.offsetY + (line.midY - halfH) * view.scale) * dpr));
      const py1 = Math.min(
        canvas.height,
        Math.ceil((view.offsetY + (line.midY + halfH) * view.scale) * dpr),
      );
      const ph = py1 - py;
      if (ph <= 0) continue;

      // Sort left-to-right and merge contiguous blurred words on the same line so there are no
      // vertical dark seams between words, while still stopping cleanly around ayah medallions.
      const sorted = [...line.boxes].sort((a, b) => a.x0 - b.x0);
      const spans: Array<{ x0: number; x1: number }> = [];
      for (const b of sorted) {
        const prev = spans[spans.length - 1];
        if (prev && b.x0 - prev.x1 <= mergeGap) {
          prev.x1 = Math.max(prev.x1, b.x1);
        } else {
          spans.push({ x0: b.x0, x1: b.x1 });
        }
      }

      for (const span of spans) {
        const px = Math.max(0, Math.floor((view.offsetX + span.x0 * view.scale) * dpr));
        const px1 = Math.min(canvas.width, Math.ceil((view.offsetX + span.x1 * view.scale) * dpr));
        const pw = px1 - px;
        if (pw <= 0) continue;

        ctx.fillStyle = surface;
        ctx.fillRect(px, py, pw, ph);
        ctx.drawImage(blurred, px, py, pw, ph, px, py, pw, ph);
      }
    }
    ctx.restore();
  } finally {
    releaseCanvas(blurred);
  }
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
  bookmarks,
  blurSet,
  blurLevel = "full",
  revealedSet,
  mistakeAyahs,
  wordTranslation = true,
  onSelectAyah,
  onPeekAyah,
  onError,
}: QvpPageCanvasProps) {
  const { tr, lang } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const qvpPageRef = useRef<QvpPage | null>(null);
  const viewRef = useRef<QvpView | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const longPressTimerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);
  const downPosRef = useRef<{ x: number; y: number; id: number } | null>(null);
  const movedRef = useRef(false);
  const pointerTypeRef = useRef<string>("mouse");

  const [readyPage, setReadyPage] = useState<QvpPage | null>(() => loader.peekPage(page));
  const [renderRev, setRenderRev] = useState(0);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const lastBaseSigRef = useRef<string>("");
  const [ayahWords, setAyahWords] = useState<PageWords | null>(null);
  const [tip, setTip] = useState<{
    key: string;
    wordIdx: number;
    rect: DOMRect;
    touch: boolean;
  } | null>(null);

  const isDark = theme === "dark" || theme === "black";

  // Load word-by-word translations keyed by `${surah}:${ayah}:${word}` when word mode is enabled.
  useEffect(() => {
    let live = true;
    setAyahWords(null);
    setTip(null);
    if (!wordTranslation) return;
    wordLoader.loadByAyahWord(page, lang).then(
      (w) => {
        if (live) setAyahWords(w);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [page, wordTranslation, lang]);

  // Dismiss word tooltip when word mode turns off or an ayah popover opens.
  useEffect(() => {
    if (!wordTranslation || selectedAyah) setTip(null);
  }, [wordTranslation, selectedAyah]);

  // A tapped tooltip is placed from a fixed rect, so dismiss it on scroll, outside tap, or timeout.
  const touchTip = Boolean(tip?.touch);
  useEffect(() => {
    if (!touchTip) return;
    const close = () => setTip(null);
    const onDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && containerRef.current?.contains(target)) return;
      close();
      // A tap outside the page that dismisses the tooltip must not also toggle focus mode.
      const swallow = (click: MouseEvent) => {
        const el = click.target instanceof Element ? click.target : null;
        if (!el?.closest(".reader-stage") || el.closest("button")) return;
        click.stopPropagation();
      };
      document.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => document.removeEventListener("click", swallow, { capture: true }), 600);
    };
    const timer = window.setTimeout(close, 6000);
    window.addEventListener("scroll", close, true);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", close, true);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [touchTip, tip]);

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
        // Bump rev so in-place Tajweed layer mutations on an already-peeked QvpPage repaint immediately.
        setRenderRev((v) => v + 1);
        loader.prefetch(page + 1, tajweed, isDark);
        loader.prefetch(page + 2, tajweed, isDark);
        loader.prefetch(page - 1, tajweed, isDark);
      })
      .catch((err) => {
        console.warn("[qvp] page load failed:", err);
        if (live) onErrorRef.current?.();
      });
    return () => {
      live = false;
    };
  }, [loader, page, tajweed, isDark]);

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

  // Release GPU backing stores immediately on unmount so iOS WebKit never accumulates dead IOSurfaces.
  useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      const renderer = rendererRef.current;
      if (renderer) {
        releaseCanvas(renderer.base);
        releaseCanvas(renderer.ornamentLayer);
        renderer.baseKey = "";
        rendererRef.current = null;
      }
      releaseCanvas(canvas);
    };
  }, []);

  // Paint synchronously in useLayoutEffect so swipe handoff never shows a blank canvas frame.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const qvpPage = readyPage;
    if (!canvas || !qvpPage || size.w <= 0 || size.h <= 0) return;

    // Cap iOS canvas DPR at 2x to stay well below WebKit's ~224-384 MB GPU canvas limit (>55% savings).
    const maxDpr = isIOSDevice() ? 2 : 3;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const targetW = Math.round(size.w * dpr);
    const targetH = Math.round(size.h * dpr);
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;

    const desiredTajweed: QvpTajweedState = tajweed ? (isDark ? "dark" : "light") : "off";
    const actualTajweed: QvpTajweedState =
      typeof loader.getTajweedState === "function"
        ? loader.getTajweedState(qvpPage)
        : desiredTajweed;
    const desiredStaticKey = `${qvpPage.page}:${targetW}x${targetH}:${theme}:${desiredTajweed}`;
    const actualStaticKey = `${qvpPage.page}:${targetW}x${targetH}:${theme}:${actualTajweed}`;
    const tipWordIdx = tip && tip.wordIdx >= 0 ? tip.wordIdx : null;
    const hasOverlays =
      Boolean(selectedAyah) ||
      Boolean(locatedAyah) ||
      Boolean(playingAyah) ||
      tipWordIdx !== null ||
      Object.keys(highlights).length > 0 ||
      Boolean(bookmarks && bookmarks.size > 0) ||
      Boolean(blurSet && blurSet.size > 0) ||
      Boolean(mistakeAyahs && mistakeAyahs.size > 0);

    // Fast path (~0.1ms GPU blit): reuse already-rasterized static page canvas matching the
    // *desired* Tajweed state when no overlays exist. Never hits a mismatched Tajweed bitmap.
    if (!hasOverlays) {
      const cached = getCachedStaticCanvas(desiredStaticKey);
      if (cached) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          // Reset transform to identity! CanvasRenderer.draw leaves a scaled/offset transform on ctx,
          // which would double-zoom and shift the cached bitmap if not reset before drawImage.
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(cached, 0, 0);
          // Ensure layout & viewRef are current for hitTestView and word tooltip placement.
          const layout = qvpPage.layout({
            viewportW: size.w,
            viewportH: size.h,
            padTop: 2,
            padBottom: 2,
            padLeft: 1,
            padRight: 1,
            fillHeight: size.h / size.w > 1.5,
            surahFrames: false,
          });
          viewRef.current = {
            scale: layout.fitScale,
            offsetX: layout.fitX,
            offsetY: layout.fitY,
          };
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

      // Deduplicate full-ayah bands so semi-transparent layers never stack on the same ayah.
      // Priority (lowest -> highest): user highlight < whole-ayah mistake < located < selected < playing.
      const ayahBands = new Map<AyahKey, string>();

      for (const [key, color] of Object.entries(highlights)) {
        const palette = HIGHLIGHT_BANDS[color];
        if (palette) ayahBands.set(key as AyahKey, isDark ? palette.dark : palette.light);
      }

      if (mistakeAyahs && mistakeAyahs.size > 0) {
        for (const [key, badge] of mistakeAyahs) {
          if (badge.wholeAyah || badge.words.length === 0) {
            ayahBands.set(key, isDark ? "#f871713d" : "#dc262629");
          }
        }
      }

      if (locatedAyah) {
        ayahBands.set(locatedAyah, isDark ? "#38bdf83d" : "#0ea5e92e");
      }
      if (selectedAyah) {
        ayahBands.set(selectedAyah, isDark ? "#34d39938" : "#15705d24");
      }
      if (playingAyah) {
        ayahBands.set(playingAyah, isDark ? "#10b9813d" : "#10b98129");
      }

      for (const [key, band] of ayahBands) {
        const [s, a] = key.split(":").map(Number);
        if (!Number.isInteger(s) || !Number.isInteger(a)) continue;
        qvpPage.highlight(T.ayah(s, a), {
          mode: "band",
          band,
          radius: 0,
        });
      }

      // Active spoken word indices — painted as a lightweight overlay after renderer.draw()
      // so CanvasRenderer.base is NEVER reallocated on word changes.
      let activeSpokenIndices: number[] = [];
      if (playingAyah && playingWordRange) {
        const [s, a] = playingAyah.split(":").map(Number);
        if (Number.isInteger(s) && Number.isInteger(a)) {
          const [startW, endW] = playingWordRange;
          const ayahWordIndices = qvpPage.targetWords(T.ayah(s, a));
          activeSpokenIndices = ayahWordIndices.filter((wi) => {
            const wordPos = (qvpPage.words[wi]?.word ?? 1) - 1;
            return wordPos >= startW && wordPos < endW;
          });
        }
      }

      // Word-by-word tooltip highlight band
      if (tipWordIdx !== null) {
        qvpPage.highlight(T.word(tipWordIdx), {
          mode: "band",
          band: isDark ? "#2ba88a3d" : "#15705d26",
          radius: 4,
        });
      }

      // Word-specific mistake markers
      if (mistakeAyahs && mistakeAyahs.size > 0) {
        for (const [key, badge] of mistakeAyahs) {
          if (badge.wholeAyah || badge.words.length === 0) continue;
          const [s, a] = key.split(":").map(Number);
          if (!Number.isInteger(s) || !Number.isInteger(a)) continue;
          const wordSet = new Set(badge.words);
          const indices = qvpPage
            .targetWords(T.ayah(s, a))
            .filter((wi) => wordSet.has(qvpPage.words[wi]?.word ?? -1));
          if (indices.length > 0) {
            qvpPage.highlight(T.words(indices), {
              mode: "band",
              band: isDark ? "#f8717152" : "#dc262638",
              radius: 0,
            });
          }
        }
      }

      // Hifz blur: collect exact bounding boxes of hidden words, then draw crisp ink and apply a
      // soft blur over those regions (matching Alpha 11's `filter: blur(7px)` aesthetic).
      const maskedIndices: number[] = [];
      if (blurSet && blurSet.size > 0) {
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
          qvpPage.mask(T.words(maskedIndices), "block");
        }
      }

      const layout = qvpPage.layout({
        viewportW: size.w,
        viewportH: size.h,
        padTop: 2,
        padBottom: 2,
        padLeft: 1,
        padRight: 1,
        fillHeight: size.h / size.w > 1.5,
        surahFrames: false,
      });

      let blurBoxes: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
      if (maskedIndices.length > 0) {
        blurBoxes = qvpPage.maskBoxesView();
        qvpPage.unmask();
      }

      const view: QvpView = {
        scale: layout.fitScale,
        offsetX: layout.fitX,
        offsetY: layout.fitY,
      };
      viewRef.current = view;
      // Only invalidate the cached base ink bitmap when geometry/theme/actual Tajweed state changes,
      // keeping word highlights and page turns instant (60fps).
      const baseSig = `${qvpPage.page}:${Math.round(size.w)}x${Math.round(size.h)}:${theme}:${actualTajweed}:${renderRev}`;
      if (lastBaseSigRef.current !== baseSig) {
        renderer.baseKey = "";
        lastBaseSigRef.current = baseSig;
      }
      renderer.draw(qvpPage, view, dpr);
      if (activeSpokenIndices.length > 0) {
        paintSpokenWordInk(renderer, qvpPage, activeSpokenIndices, view, dpr, isDark);
      }
      if (blurBoxes.length > 0) {
        paintHifzBlurRegions(canvas, renderer.ctx, blurBoxes, view, dpr, theme);
      }
      paintSurahHeaderFrames(renderer.ctx, qvpPage, view, dpr, theme);
      if (bookmarks && bookmarks.size > 0) {
        paintBookmarkDots(renderer.ctx, qvpPage, bookmarks, view, dpr, theme);
      }
      renderer.ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (!hasOverlays) {
        // Store strictly under the *actual* Tajweed state currently applied to qvpPage so a plain
        // frame can never poison a Tajweed cache entry (or vice versa).
        storeStaticCanvas(actualStaticKey, canvas);
      }
    } catch (err) {
      console.warn("[qvp] page render failed:", err);
      onErrorRef.current?.();
    }
  }, [
    loader,
    readyPage,
    renderRev,
    size,
    theme,
    isDark,
    tajweed,
    selectedAyah,
    locatedAyah,
    playingAyah,
    playingWordRange,
    tip,
    highlights,
    bookmarks,
    blurSet,
    blurLevel,
    revealedSet,
    mistakeAyahs,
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
    const ayahKey = hit.ayahKey as AyahKey;
    const qvpWord = typeof hit.word === "number" ? qvpPage.words[hit.word] : undefined;
    const view = viewRef.current;
    const anchorRect = new DOMRect(clientX - 12, clientY - 12, 24, 24);
    // Use word horizontal bounds from the engine, and anchor vertically to clientY so
    // `fillHeight: true` per-line vertical reflow on tall phones never shifts the tooltip away.
    const wordH =
      qvpWord && view ? Math.max(24, (qvpWord.y1 - qvpWord.y0) * view.scale) : 28;
    const wordRect =
      qvpWord && view
        ? new DOMRect(
            rect.left + view.offsetX + qvpWord.x0 * view.scale,
            clientY - wordH / 2,
            Math.max(16, (qvpWord.x1 - qvpWord.x0) * view.scale),
            wordH,
          )
        : anchorRect;
    const ayahBlurred = Boolean(blurSet?.has(ayahKey) && !revealedSet?.has(ayahKey));
    const wordBlurred =
      ayahBlurred && !(blurLevel === "first-word" && qvpWord && qvpWord.word === 1);
    const wordLookupKey = qvpWord ? `${qvpWord.surah}:${qvpWord.ayah}:${qvpWord.word}` : null;
    const wordInfo =
      wordTranslation && !wordBlurred && wordLookupKey ? ayahWords?.get(wordLookupKey) : undefined;
    const selectedWord: SelectedWord | undefined =
      wordInfo && wordLookupKey && wordInfo.translation
        ? {
            key: `${page}:${wordLookupKey}`,
            translation: wordInfo.translation,
            transliteration: wordInfo.transliteration,
          }
        : undefined;
    return {
      ayahKey,
      anchorRect,
      wordRect,
      wordIdx: typeof hit.word === "number" ? hit.word : -1,
      wordLookupKey,
      wordInfo,
      ayahBlurred,
      wordBlurred,
      selectedWord,
    };
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const tipInfo = tip ? ayahWords?.get(tip.key) : undefined;

  return (
    <div
      ref={containerRef}
      className="qvp-page-canvas-wrap"
      onTouchStart={(e) => {
        pointerTypeRef.current = "touch";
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
        pointerTypeRef.current = e.pointerType || "mouse";
        if (!e.isPrimary || e.button > 0) {
          movedRef.current = true;
          cancelLongPress();
          return;
        }
        longPressedRef.current = false;
        movedRef.current = false;
        downPosRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        const cx = e.clientX;
        const cy = e.clientY;
        cancelLongPress();
        // Ayah popover opens ONLY on hold (long press), never on single tap.
        longPressTimerRef.current = window.setTimeout(() => {
          longPressTimerRef.current = null;
          if (movedRef.current) return;
          const res = resolveHit(cx, cy);
          if (res) {
            longPressedRef.current = true;
            setTip(null);
            onSelectAyah(res.ayahKey, res.anchorRect, res.selectedWord);
          }
        }, 450);
      }}
      onPointerMove={(e) => {
        if (e.pointerType === "mouse" && e.buttons === 0 && downPosRef.current) {
          downPosRef.current = null;
        }
        const start = downPosRef.current;
        if (start) {
          if (Math.abs(e.clientX - start.x) > 6 || Math.abs(e.clientY - start.y) > 6) {
            movedRef.current = true;
            cancelLongPress();
          }
          return;
        }
        // Desktop hover: show word meaning when hovering over a word in word-translation mode.
        if (e.pointerType === "mouse" && wordTranslation && !selectedAyah) {
          const res = resolveHit(e.clientX, e.clientY);
          if (res?.wordInfo && res.wordLookupKey && !res.wordBlurred) {
            setTip((prev) =>
              prev && !prev.touch && prev.key === res.wordLookupKey
                ? prev
                : { key: res.wordLookupKey!, wordIdx: res.wordIdx, rect: res.wordRect, touch: false },
            );
          } else {
            setTip((prev) => (prev && !prev.touch ? null : prev));
          }
        }
      }}
      onPointerUp={() => {
        cancelLongPress();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") {
          setTip((prev) => (prev && !prev.touch ? null : prev));
        }
      }}
      onContextMenu={(e) => {
        // Prevent browser context menu on touch hold so the ayah popover stays unobstructed.
        e.preventDefault();
      }}
      onClick={(e) => {
        cancelLongPress();
        if (longPressedRef.current) {
          longPressedRef.current = false;
          e.stopPropagation();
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
        // Single tap on a hidden (Hifz blurred) ayah peeks it first (never reveals word gloss).
        if (onPeekAyah && res?.ayahBlurred) {
          e.stopPropagation();
          setTip(null);
          onPeekAyah(res.ayahKey);
          return;
        }
        // Word-by-word translation: single tap on a word shows/toggles its meaning tooltip.
        if (tip?.touch) {
          e.stopPropagation();
          setTip(null);
          if (tip.key === res?.wordLookupKey) return;
        }
        if (wordTranslation && res?.wordInfo && res.wordLookupKey && !res.wordBlurred) {
          e.stopPropagation();
          setTip({
            key: res.wordLookupKey,
            wordIdx: res.wordIdx,
            rect: res.wordRect,
            touch: pointerTypeRef.current !== "mouse",
          });
          return;
        }
      }}
      onPointerCancel={() => {
        downPosRef.current = null;
        movedRef.current = true;
        cancelLongPress();
      }}
    >
      <canvas ref={canvasRef} className="qvp-page-canvas" />
      {tip &&
        tipInfo &&
        createPortal(
          <div
            className="word-tip"
            role="tooltip"
            style={{
              left: Math.max(
                112,
                Math.min(window.innerWidth - 112, tip.rect.left + tip.rect.width / 2),
              ),
              top: tip.rect.top > 90 ? tip.rect.top - 8 : tip.rect.bottom + 8,
              transform: tip.rect.top > 90 ? "translate(-50%, -100%)" : "translateX(-50%)",
            }}
          >
            <span className="word-tip__tr">{tipInfo.transliteration}</span>
            <span className="word-tip__id">{tipInfo.translation}</span>
            {tip.touch && (
              <span className="word-tip__hint">
                {tr("Tahan kata untuk menu ayat", "Hold word for ayah menu")}
              </span>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
