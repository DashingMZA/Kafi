import { useLayoutEffect } from "react";

/**
 * Focus mode must not move or resize the mushaf page: a reader keeps their place by where a line
 * sits on the glass. Entering focus hides the app's bars and goes fullscreen, which changes the
 * window's size and where it starts on the screen. So on entering focus the reading stage is pinned
 * to the exact size and screen position it had, and kept there through every resize that follows.
 * The viewport height phones size the page from (--reader-vh) is frozen with it.
 *
 * Turning the device between portrait and landscape lets go, since the old size no longer fits.
 */
export function useFrozenReader(focusMode: boolean, active: boolean): void {
  useLayoutEffect(() => {
    if (!focusMode || !active) return;
    const stage = document.querySelector<HTMLElement>(".reader-stage:not(.reader-scroll)");
    if (!stage) return;

    // Measure the stage as it was before focus: focus styles may already be applied in this commit,
    // so take them off for the reading (nothing is painted in between).
    const shell = stage.closest(".app-shell");
    const saved = stage.getAttribute("style");
    stage.style.transition = "none";
    shell?.classList.remove("app-shell--focus");
    const rect = stage.getBoundingClientRect();
    const padding = getComputedStyle(stage).padding;
    shell?.classList.add("app-shell--focus");

    const portrait = isPortrait();
    const startHeight = window.innerHeight;
    const origin = viewportOrigin();
    const root = document.documentElement;

    const pin = () => {
      const now = viewportOrigin();
      const s = stage.style;
      s.position = "fixed";
      s.top = `${rect.top + origin.y - now.y}px`;
      s.left = `${rect.left + origin.x - now.x}px`;
      s.width = `${rect.width}px`;
      s.height = `${rect.height}px`;
      s.flex = "none";
      s.boxSizing = "border-box";
      s.padding = padding;
      s.transition = "none";
      root.style.setProperty("--reader-vh", `${startHeight}px`);
    };

    const release = () => {
      if (saved === null) stage.removeAttribute("style");
      else stage.setAttribute("style", saved);
      root.style.removeProperty("--reader-vh");
    };

    pin();
    let released = false;
    const onResize = () => {
      if (released) return;
      if (isPortrait() !== portrait) {
        released = true;
        release();
        return;
      }
      pin();
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (!released) release();
    };
  }, [focusMode, active]);
}

/**
 * Where the page's viewport starts on the physical screen. On computers the window's position and
 * its own chrome (tabs, URL bar, title bar) say it, and fullscreen takes them away. On phones the
 * status bar is the difference, which shows up as the top safe area once fullscreen draws behind it.
 */
function viewportOrigin(): { x: number; y: number } {
  if (window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) {
    return {
      x: window.screenX + (window.outerWidth - window.innerWidth) / 2,
      y: window.screenY + Math.max(0, window.outerHeight - window.innerHeight),
    };
  }
  return { x: 0, y: -safeTop() };
}

function isPortrait(): boolean {
  return window.innerHeight >= window.innerWidth;
}

function safeTop(): number {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px)";
  document.body.appendChild(probe);
  const value = parseFloat(getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  return value;
}
