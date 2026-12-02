import { useEffect, useState } from "react";

/** How long after mount the startup window lasts before deferred work may run. */
export const STARTUP_DELAY_MS = 3000;

type IdleWindow = typeof globalThis & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/**
 * Turns true a few seconds after mount, once the browser is idle. Listing large caches
 * (`cache.keys()` over hundreds of fonts or thousands of audio files) is slow in WebKit and
 * competes with drawing the first mushaf page, so download status waits for this.
 */
export function useAfterStartup(delayMs: number = STARTUP_DELAY_MS): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const g = globalThis as IdleWindow;
    let idleId: number | undefined;
    const timer = setTimeout(() => {
      if (g.requestIdleCallback) idleId = g.requestIdleCallback(() => setReady(true), { timeout: 2000 });
      else setReady(true);
    }, delayMs);
    return () => {
      clearTimeout(timer);
      if (idleId !== undefined) g.cancelIdleCallback?.(idleId);
    };
  }, [delayMs]);

  return ready;
}
