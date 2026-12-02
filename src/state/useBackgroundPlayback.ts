import { useEffect, useRef } from "react";

interface AndroidBridge {
  setPlaybackActive?: (on: boolean, title: string) => void;
}

type MediaActionHook = ((action: string) => void) | undefined;

export interface BackgroundPlaybackOptions {
  /** Murottal is playing, loading the next ayah, or in a talaqqi pause. */
  active: boolean;
  /** The audio itself is sounding (not loading or paused). */
  playing: boolean;
  /** Surah name; the main line, which stays the same while the surah plays on. */
  surah: string;
  /** "Ayat 5" or "Basmalah"; the line under it, which changes every ayah. */
  ayahLabel: string;
  reciter: string;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onNext: () => void;
  onPrev: () => void;
}

/**
 * The Android app turns the bridge off this long after playback stops, so the short gap while the
 * next ayah loads does not tear down the foreground service and its notification.
 */
const ANDROID_OFF_DELAY_MS = 2500;

const ARTWORK = [
  { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
  { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
];

/**
 * Keeps murottal going once Kafi is in the background. The Android app gets a native bridge that
 * starts a media foreground service and keeps the WebView's JavaScript running, which moves
 * playback from one ayah to the next. Browsers and the installed web app get a Media Session, so
 * the system treats Kafi as a media player and shows lock-screen and notification controls.
 *
 * Audio comes one file per ayah, so the surah is the title and only the line under it moves on
 * with each ayah; the Android notification shows the surah and reciter and changes only with them.
 */
export function useBackgroundPlayback(opts: BackgroundPlaybackOptions): void {
  const { active, playing, surah, ayahLabel, reciter } = opts;
  const handlers = useRef(opts);
  handlers.current = opts;

  // Android foreground service.
  const androidTitle = surah && reciter ? `${surah} · ${reciter}` : surah;
  const androidOn = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const android = (window as unknown as { KafiAndroid?: AndroidBridge }).KafiAndroid;
    if (!android?.setPlaybackActive) return;
    if (active) {
      androidOn.current = true;
      try {
        android.setPlaybackActive(true, androidTitle);
      } catch {
        // An older app build without the bridge method.
      }
      return;
    }
    if (!androidOn.current) return;
    const timer = window.setTimeout(() => {
      androidOn.current = false;
      try {
        android.setPlaybackActive?.(false, "");
      } catch {
        // ignore
      }
    }, ANDROID_OFF_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [active, androidTitle]);

  // The "Jeda" button on the Android notification calls back into the page.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const w = window as unknown as { __kafiMediaAction?: MediaActionHook };
    w.__kafiMediaAction = (action) => {
      if (action === "pause") handlers.current.onPause();
    };
    return () => {
      w.__kafiMediaAction = undefined;
      if (!androidOn.current) return;
      androidOn.current = false;
      const android = (window as unknown as { KafiAndroid?: AndroidBridge }).KafiAndroid;
      try {
        android?.setPlaybackActive?.(false, "");
      } catch {
        // ignore
      }
    };
  }, []);

  // Media Session.
  const session = typeof navigator !== "undefined" ? navigator.mediaSession : undefined;

  useEffect(() => {
    if (!session) return;
    const set = (action: MediaSessionAction, fn: (() => void) | null) => {
      try {
        session.setActionHandler(action, fn);
      } catch {
        // The browser does not support this action.
      }
    };
    set("play", () => handlers.current.onPlay());
    set("pause", () => handlers.current.onPause());
    set("stop", () => handlers.current.onStop());
    set("nexttrack", () => handlers.current.onNext());
    set("previoustrack", () => handlers.current.onPrev());
    // Each file is one ayah, so a seek bar would only span that ayah; leave seeking out.
    set("seekto", null);
    set("seekbackward", null);
    set("seekforward", null);
    return () => {
      for (const action of ["play", "pause", "stop", "nexttrack", "previoustrack"] as const) {
        set(action, null);
      }
    };
  }, [session]);

  useEffect(() => {
    if (!session || typeof MediaMetadata === "undefined") return;
    if (!surah) {
      session.metadata = null;
      return;
    }
    const subline = [ayahLabel, reciter].filter(Boolean).join(" · ");
    try {
      session.metadata = new MediaMetadata({
        title: surah,
        artist: subline,
        album: "Kafi",
        artwork: ARTWORK,
      });
    } catch {
      // ignore
    }
  }, [session, surah, ayahLabel, reciter]);

  useEffect(() => {
    if (!session) return;
    session.playbackState = playing || active ? "playing" : surah ? "paused" : "none";
  }, [session, playing, active, surah]);
}
