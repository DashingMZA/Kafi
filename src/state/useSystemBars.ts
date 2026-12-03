import { useEffect } from "react";
import type { ThemeMode } from "../data/types";

interface SystemBarsBridge {
  setSystemBars?: (color: string, lightBackground: boolean) => void;
  setImmersive?: (on: boolean) => void;
  getSafeArea?: () => string;
}

type SafeAreaWindow = Window & { __kafiSafeArea?: (top: number, bottom: number) => void };

function applySafeArea(top: number, bottom: number): void {
  if (!Number.isFinite(top) || !Number.isFinite(bottom)) return;
  const style = document.documentElement.style;
  style.setProperty("--safe-top", `${Math.max(0, top)}px`);
  style.setProperty("--safe-bottom", `${Math.max(0, bottom)}px`);
}

function bridge(): SystemBarsBridge | undefined {
  return (window as unknown as { KafiAndroid?: SystemBarsBridge }).KafiAndroid;
}

/** "#abc", "#aabbcc" or "rgb(r, g, b)" as "#aabbcc"; null for anything else. */
export function toHexColor(value: string): string | null {
  const v = value.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(v);
  if (rgb) {
    return `#${rgb
      .slice(1, 4)
      .map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0"))
      .join("")}`;
  }
  return null;
}

/**
 * Puts one `theme-color` meta with the app's own colour in place of the per-system-theme pair from
 * index.html (a theme picked in Kafi can differ from the phone's). The tag is replaced rather than
 * edited because Safari on iOS 26 kept tinting its toolbar with the colour it read at load.
 */
export function applyThemeColorMeta(color: string, doc: Document = document): void {
  for (const old of doc.querySelectorAll('meta[name="theme-color"]')) old.remove();
  const meta = doc.createElement("meta");
  meta.name = "theme-color";
  meta.content = color;
  doc.head.appendChild(meta);
}

/**
 * The phone's status and navigation bars take the page's own background, so the app reads as one
 * surface up to the screen edge: natively in the Android app, through `theme-color` in browsers
 * and the installed web app. In focus mode the Android app hides the bars altogether.
 *
 * Call after the theme attribute is on <html>, so the page colour it reads is the new one.
 */
export function useSystemBars(theme: ThemeMode, focusMode: boolean): void {
  // The Android app draws the page behind its bars and reports how much they cover: read it once
  // (the page may load after the last report), then take every later change (focus mode, rotation).
  useEffect(() => {
    const android = bridge();
    if (!android?.getSafeArea) return;
    const [top, bottom] = android.getSafeArea().split(",").map(Number);
    applySafeArea(top, bottom);
    const win = window as SafeAreaWindow;
    win.__kafiSafeArea = applySafeArea;
    return () => {
      delete win.__kafiSafeArea;
    };
  }, []);

  useEffect(() => {
    const raw = getComputedStyle(document.documentElement).getPropertyValue("--bg-canvas");
    const color = toHexColor(raw);
    if (!color) return;
    applyThemeColorMeta(color);
    bridge()?.setSystemBars?.(color, theme === "light" || theme === "sepia");
  }, [theme]);

  useEffect(() => {
    const android = bridge();
    if (!android?.setImmersive) return;
    android.setImmersive(focusMode);
  }, [focusMode]);

  // Leaving the reader (or a reload) never strands the phone without its bars.
  useEffect(() => () => bridge()?.setImmersive?.(false), []);
}
