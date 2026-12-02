import { useEffect, useRef } from "react";
import { isTauriDesktop } from "../platform";

/**
 * Focus mode also takes the whole screen on computers: browser fullscreen on the web (no URL bar or
 * tabs), native fullscreen in the desktop app (no menu bar or Dock). Leaving fullscreen from outside
 * (Esc, the green button) turns focus mode off, so the two never disagree.
 *
 * Android in the browser or as an installed web app goes fullscreen too, hiding the status and
 * gesture bars; the Android app hides its bars natively instead (useSystemBars). iPhones and iPads
 * are left alone: Safari only lets video go fullscreen.
 */
export function useFocusFullscreen(focusMode: boolean, setFocusMode: (on: boolean) => void): void {
  const enabled = useRef(isComputer() || isAndroidWeb());
  const focusRef = useRef(focusMode);
  focusRef.current = focusMode;
  // True while fullscreen was entered by focus mode, so leaving it is ours to undo.
  const ownsFullscreen = useRef(false);
  // macOS animates into fullscreen; resizes during that animation are not the user leaving.
  const enteredAt = useRef(0);

  useEffect(() => {
    if (!enabled.current) return;
    if (focusMode && !ownsFullscreen.current) {
      ownsFullscreen.current = true;
      enteredAt.current = Date.now();
      void setFullscreen(true).then((ok) => {
        if (!ok) ownsFullscreen.current = false;
      });
    } else if (!focusMode && ownsFullscreen.current) {
      ownsFullscreen.current = false;
      void setFullscreen(false);
    }
  }, [focusMode]);

  useEffect(() => {
    if (!enabled.current) return;
    const onLeft = () => {
      if (!ownsFullscreen.current) return;
      ownsFullscreen.current = false;
      if (focusRef.current) setFocusMode(false);
    };

    if (isTauriDesktop()) {
      let unlisten: (() => void) | undefined;
      let cancelled = false;
      void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
        const win = getCurrentWindow();
        const stop = await win.onResized(async () => {
          // A resize while we own fullscreen but the window is no longer fullscreen means the user left it.
          if (!ownsFullscreen.current || Date.now() - enteredAt.current < 1500) return;
          if (!(await win.isFullscreen())) onLeft();
        });
        if (cancelled) stop();
        else unlisten = stop;
      });
      // The browser exits its fullscreen on Esc by itself; the desktop app's native fullscreen does not.
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape" && ownsFullscreen.current && focusRef.current) setFocusMode(false);
      };
      window.addEventListener("keydown", onKeyDown);
      return () => {
        cancelled = true;
        unlisten?.();
        window.removeEventListener("keydown", onKeyDown);
      };
    }

    const onChange = () => {
      if (!document.fullscreenElement) onLeft();
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [setFocusMode]);
}

function isAndroidWeb(): boolean {
  if (typeof window === "undefined" || !/Android/i.test(navigator.userAgent)) return false;
  const win = window as unknown as { KafiAndroid?: unknown; __TAURI_INTERNALS__?: unknown };
  return !win.KafiAndroid && !win.__TAURI_INTERNALS__;
}

function isComputer(): boolean {
  if (typeof window === "undefined") return false;
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return false;
  return window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;
}

async function setFullscreen(on: boolean): Promise<boolean> {
  try {
    if (isTauriDesktop()) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().setFullscreen(on);
      return true;
    }
    if (on) {
      if (document.fullscreenElement || !document.documentElement.requestFullscreen) return false;
      await document.documentElement.requestFullscreen({ navigationUI: "hide" });
      return true;
    }
    if (document.fullscreenElement) await document.exitFullscreen();
    return true;
  } catch {
    // Refused (no user gesture, blocked by the browser or an iframe): focus mode still works without it.
    return false;
  }
}
