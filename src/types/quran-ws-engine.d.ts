declare module "@quran.ws/engine" {
  export interface QvpWord {
    index: number;
    surah: number;
    ayah: number;
    word: number;
    line: number;
    lineIndex: number;
    ayahIndex: number;
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    text: string;
    firstPath: number;
    nPaths: number;
  }

  export interface QvpSurahHeaderView {
    surah: number;
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    titleY0: number;
    titleY1: number;
  }

  export interface QvpLayoutResult {
    fitScale: number;
    fitX: number;
    fitY: number;
    contentW: number;
    contentH: number;
    reflowed?: boolean;
  }

  export interface QvpView {
    scale: number;
    offsetX: number;
    offsetY: number;
  }

  export interface QvpHit {
    word: number;
    path: number;
    decoration: number;
    line: number;
    distance: number;
    isExact: boolean;
    wordKey?: string;
    ayahKey?: string;
  }

  export interface QvpHighlightStyle {
    mode?: "ink" | "band" | "both";
    height?: "lineSpacing" | "ink";
    ink?: string | number;
    band?: string | number;
    padX?: number;
    padY?: number;
    radius?: number;
    seam?: number;
  }

  export class QvpPage {
    page: number;
    width: number;
    height: number;
    words: QvpWord[];
    defaultInk: number;
    free(): void;
    setDefaultColor(color: string | number): void;
    layout(spec?: Record<string, unknown>): QvpLayoutResult;
    layoutCurrent(): QvpLayoutResult;
    surahHeadersView(): QvpSurahHeaderView[];
    attachWords(json: Record<string, unknown>): number;
    hasForm(form: string): boolean;
    attachLetters(bytes: Uint8Array): boolean;
    hasLetters(): boolean;
    wordForm(wordIndex: number, form: string): string;
    findWord(surah: number, ayah: number, word: number): number;
    targetWords(target: unknown): number[];
    style(sel: unknown, color: string | number, opts?: { ms?: number; layer?: number }): number;
    styleTarget(target: unknown, color: string | number, opts?: { ms?: number; layer?: number }): number;
    clearStyles(): void;
    clearLayer(layer: number): void;
    highlight(target: unknown, style?: QvpHighlightStyle): number;
    clearHighlights(): void;
    mask(target: unknown, mode?: "hide" | "block" | "blur"): void;
    maskOptions(opts: Record<string, unknown>): void;
    maskBoxesView(): Array<{ id: number; x0: number; y0: number; x1: number; y1: number; radius: number; color: number }>;
    unmask(): void;
    hitTestView(viewX: number, viewY: number, opts?: Record<string, unknown>): QvpHit | null;
    buildPaths(): Path2D[];
    pathEvenOdd(index: number): boolean;
  }

  export class QvpAtlas {
    free(): void;
    pageOf(surah: number, ayah: number): number;
    surah(surah: number): { place?: string; ayahs?: number } | null;
  }

  export class QvpEngine {
    static init(wasmBytes: ArrayBuffer | Uint8Array): Promise<QvpEngine>;
    loadPage(bytes: Uint8Array): QvpPage;
    loadAtlas(bytes: Uint8Array): QvpAtlas;
    free(): void;
  }

  export class CanvasRenderer {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    base: HTMLCanvasElement;
    ornamentLayer: HTMLCanvasElement | null;
    baseKey: string;
    constructor(canvas: HTMLCanvasElement);
    draw(page: QvpPage, view: QvpView, dpr: number): void;
    pathGroup(page: QvpPage, pathIndex: number): number;
    setGroupTransform(
      ctx: CanvasRenderingContext2D,
      page: QvpPage,
      view: QvpView,
      group: number,
      dpr: number,
    ): void;
  }

  export const Sel: {
    page(): unknown;
    word(i: number): unknown;
    ayah(s: number, a: number): unknown;
    wordChars(i: number, first: number, last?: number): unknown;
  };

  export const T: {
    page(): unknown;
    word(i: number): unknown;
    words(indices: number[]): unknown;
    ayah(s: number, a: number): unknown;
    line(n: number): unknown;
  };

  export const LAYER: {
    BASE: number;
    [key: string]: number;
  };

  export const wasmUrl: URL;
  export function rgba(color: string | number): number;
}

declare module "@quran.ws/tajwid-annotations/uthmani-hafs?url" {
  const url: string;
  export default url;
}
