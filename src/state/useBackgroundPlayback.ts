import { useEffect, useRef } from "react";

interface AndroidBridge {
  setPlaybackActive?: (on: boolean, title: string) => void;
}

export interface BackgroundPlaybackOptions {
  /** Murottal is playing, loading the next ayah, or in a talaqqi pause. */
  active: boolean;
  /** The audio itself is sounding (not loading or paused). */
  playing: boolean;
  title: string;
  artist: string;
  onPlay: () => void;
  onPause: () => void;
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
 */
export function useBackgroundPlayback(opts: BackgroundPlaybackOptions): void {
  const { active, playing, title, artist } = opts;
  const handlers = useRef(opts);
  handlers.current = opts;

  // Android foreground service.
  const androidOn = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const android = (window as unknown as { KafiAndroid?: AndroidBridge }).KafiAndroid;
    if (!android?.setPlaybackActive) return;
    if (active) {
      androidOn.current = true;
      try {
        android.setPlaybackActive(true, title);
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
  }, [active, title]);

  useEffect(
    () => () => {
      if (!androidOn.current) return;
      androidOn.current = false;
      const android = (window as unknown as { KafiAndroid?: AndroidBridge }).KafiAndroid;
      try {
        android?.setPlaybackActive?.(false, "");
      } catch {
        // ignore
      }
    },
    [],
  );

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
    set("stop", () => handlers.current.onPause());
    set("nexttrack", () => handlers.current.onNext());
    set("previoustrack", () => handlers.current.onPrev());
    return () => {
      for (const action of ["play", "pause", "stop", "nexttrack", "previoustrack"] as const) {
        set(action, null);
      }
    };
  }, [session]);

  useEffect(() => {
    if (!session || typeof MediaMetadata === "undefined") return;
    if (!title) {
      session.metadata = null;
      return;
    }
    try {
      session.metadata = new MediaMetadata({ title, artist, album: "Kafi", artwork: ARTWORK });
    } catch {
      // ignore
    }
  }, [session, title, artist]);

  useEffect(() => {
    if (!session) return;
    session.playbackState = playing || active ? "playing" : title ? "paused" : "none";
  }, [session, playing, active, title]);
}
