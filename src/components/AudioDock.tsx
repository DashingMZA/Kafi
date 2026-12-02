import { useEffect, useRef, useState } from "react";
import { CoreModes } from "./CoreModes";
import { useBackClose } from "../state/useBackClose";
import type { AyahKey, ReciterInfo, SurahInfo } from "../data/types";
import type { AudioState, PlaybackScope, RepeatCount } from "../services/audio-controller";
import { PlaybackMenu, scopeLabel } from "./PlaybackMenu";
import { useI18n } from "../i18n";

export interface AudioDockProps {
  audioState: AudioState;
  activeAyah: AyahKey;
  surahs?: SurahInfo[];
  surahName: string;
  surahNumber: number;
  surahAyahCount: number;
  reciters: ReciterInfo[];
  hidden: boolean;
  downloadProgress: { done: number; total: number } | null;
  isSurahDownloaded: boolean;
  onTogglePlay: () => void;
  /** Pauses without toggling (the stop button and the sleep timer). */
  onPause?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSetRepeat: (count: RepeatCount) => void;
  onSetSpeed: (rate: number) => void;
  /** Playhead position within the loaded ayah, 0 to 1 (see AudioController.getProgress). */
  getProgress?: () => number;
  onChangeReciter: (reciterId: string) => void;
  onCycleRepeat: () => void;
  onCycleSpeed: () => void;
  onChangeScope: (scope: PlaybackScope) => void;
  onToggleTalaqqi?: (enabled: boolean) => void;
  wordAudioHighlight?: boolean;
  onToggleWordAudioHighlight?: (enabled: boolean) => void;
  onDownloadSurah: () => void;
  onOpenStudy: () => void;
  onOpenTasmi: () => void;
  onStartTilawah: () => void;
  /** Told when the playback or reciter menu opens or closes, so other popups can step aside. */
  onPopupChange?: (open: boolean) => void;
}

const RING_R = 20.5;
const RING_LENGTH = 2 * Math.PI * RING_R;

function formatRepeat(repeat: RepeatCount): string {
  return repeat === Infinity ? "∞" : `${repeat}×`;
}

export function AudioDock({
  audioState,
  activeAyah,
  surahs,
  surahName,
  surahNumber,
  surahAyahCount,
  reciters,
  hidden,
  downloadProgress,
  isSurahDownloaded,
  onTogglePlay,
  onPause,
  onPrev,
  onNext,
  onSetRepeat,
  onSetSpeed,
  getProgress,
  onChangeReciter,
  onCycleRepeat,
  onCycleSpeed,
  onChangeScope,
  onToggleTalaqqi,
  wordAudioHighlight = true,
  onToggleWordAudioHighlight,
  onDownloadSurah,
  onOpenStudy,
  onOpenTasmi,
  onStartTilawah,
  onPopupChange,
}: AudioDockProps) {
  const { lang, tr } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const [reciterOpen, setReciterOpen] = useState(false);
  useEffect(() => {
    onPopupChange?.(menuOpen || reciterOpen);
  }, [menuOpen, reciterOpen, onPopupChange]);
  useBackClose(menuOpen, () => setMenuOpen(false));
  useBackClose(reciterOpen, () => setReciterOpen(false));

  useEffect(() => {
    if (!reciterOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReciterOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [reciterOpen]);

  const ayahNum = activeAyah.split(":")[1];
  // Busy means a tap stops it: playing, fetching the ayah, or waiting in a talaqqi pause.
  const busy = audioState.isPlaying || audioState.isLoading || audioState.isTalaqqiPause;
  const onShownAyah = audioState.currentAyah === activeAyah;
  const ringRef = useRef<SVGCircleElement>(null);
  const [heldProgress, setHeldProgress] = useState(0);
  // Paused partway through the ayah on screen: play carries on from the same spot.
  const resumable = !busy && onShownAyah && heldProgress > 0.01 && heldProgress < 0.99;

  useEffect(() => {
    const ring = ringRef.current;
    const read = () => (onShownAyah && getProgress ? getProgress() : 0);
    const paint = (p: number) => {
      if (ring) ring.style.strokeDashoffset = String(RING_LENGTH * (1 - p));
    };
    if (!audioState.isPlaying) {
      const p = audioState.isTalaqqiPause ? 1 : read();
      paint(p);
      setHeldProgress(p);
      return;
    }
    let frame = 0;
    const tick = () => {
      paint(read());
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [audioState.isPlaying, audioState.isLoading, audioState.isTalaqqiPause, audioState.currentAyah, onShownAyah, getProgress]);

  const playLabel = busy
    ? tr("Jeda murottal", "Pause recitation")
    : resumable
      ? tr(`Lanjutkan ${surahName} ayat ${ayahNum}`, `Resume ${surahName} ayah ${ayahNum}`)
      : tr(`Putar dari ${surahName} ayat ${ayahNum}`, `Play from ${surahName} ayah ${ayahNum}`);
  // Listening (playing, or paused partway) turns the pill into the player: what plays and how. Tilawah and
  // Tasmi' step aside until the stop button or the end of playback brings them back.
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (busy) setDismissed(false);
  }, [busy]);
  const listening = !dismissed && (busy || resumable);

  // Sleep timer: pause after the chosen minutes.
  const [sleepMinutes, setSleepMinutes] = useState<number | null>(null);
  useEffect(() => {
    if (sleepMinutes === null) return;
    const id = window.setTimeout(() => {
      onPause?.();
      setSleepMinutes(null);
    }, sleepMinutes * 60_000);
    return () => window.clearTimeout(id);
  }, [sleepMinutes, onPause]);

  const stop = () => {
    if (busy) onPause?.();
    setDismissed(true);
    setMenuOpen(false);
  };

  const playPhase = audioState.isLoading ? "loading" : busy ? "playing" : resumable ? "paused" : "idle";
  const isDownloading = downloadProgress !== null;
  const activeReciter = reciters.find((r) => r.id === audioState.reciterId) ?? reciters[0];

  return (
    <div className="audio-dock-zone">
      <section
        className={`audio-dock ${hidden ? "audio-dock--hidden" : ""} ${listening ? "audio-dock--listening" : ""}`}
        aria-label={tr("Pemutar Murottal", "Audio Player")}
      >
        <div className="audio-dock__info">
          <button
            type="button"
            className="audio-dock__ayah-btn"
            onClick={onOpenStudy}
            title={tr("Buka Terjemahan, Tafsir & Catatan", "Open Translation, Tafsir & Notes")}
          >
            {/* Which ayah plays (or plays next). While listening the surah always shows; idle on a narrow
              phone it gives way to Tilawah and Tasmi', and the top bar names it. */}
            <span className="audio-dock__ayah-title">
              <span className="audio-dock__title-surah">{surahName}</span>
              <span className="audio-dock__title-ayah">{tr(`Ayat ${ayahNum}`, `Ayah ${ayahNum}`)}</span>
            </span>
          </button>

          {audioState.error ? (
            <span className="audio-dock__sub-status audio-dock__sub-status--error">
              {tr("Gagal memuat", "Failed to load")}
            </span>
          ) : audioState.isTalaqqiPause ? (
            <span className="audio-dock__sub-status">{tr("Tirukan…", "Repeat…")}</span>
          ) : audioState.isBismillah ? (
            <span className="audio-dock__sub-status">Basmalah</span>
          ) : resumable && listening ? (
            <span className="audio-dock__sub-status audio-dock__sub-status--paused">
              {tr("Dijeda", "Paused")}
              {activeReciter && <span className="audio-dock__sub-reciter">{activeReciter.name}</span>}
            </span>
          ) : (
            activeReciter && (
              <button
                type="button"
                className={`audio-dock__reciter-btn ${reciterOpen ? "audio-dock__reciter-btn--open" : ""}`}
                onClick={() => {
                  setMenuOpen(false);
                  setReciterOpen((open) => !open);
                }}
                aria-label={`Qari: ${activeReciter.name}. Ketuk untuk mengganti`}
                aria-haspopup="dialog"
                aria-expanded={reciterOpen}
                title={`Qari: ${activeReciter.name} — klik untuk mengganti`}
              >
                <span className="audio-dock__reciter-name">{activeReciter.name}</span>
                <svg
                  className="audio-dock__reciter-chevron"
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            )
          )}
        </div>

        {/* On phones Tilawah and Tasmi' share the player's row, so the page keeps that height. */}
        {!listening && <CoreModes variant="dock" onStartTilawah={onStartTilawah} onOpenTasmi={onOpenTasmi} />}

        {listening && (
          <button
            type="button"
            className="audio-dock__stop-btn"
            onClick={stop}
            aria-label={tr("Berhenti mendengarkan", "Stop listening")}
            title={tr("Berhenti mendengarkan", "Stop listening")}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        )}

        <div className="audio-dock__transport">
          <button
            type="button"
            className={`audio-dock__play-btn audio-dock__play-btn--${playPhase}`}
            onClick={onTogglePlay}
            aria-label={playLabel}
            title={`${playLabel} (${tr("Spasi", "Space")})`}
          >
            {/* How far into the ayah: fills while playing and holds its place when paused. */}
            <svg className="audio-dock__ring" viewBox="0 0 44 44" aria-hidden="true">
              <circle className="audio-dock__ring-track" cx="22" cy="22" r={RING_R} />
              <circle
                ref={ringRef}
                className="audio-dock__ring-fill"
                cx="22"
                cy="22"
                r={RING_R}
                strokeDasharray={RING_LENGTH}
                strokeDashoffset={RING_LENGTH}
              />
            </svg>
            {busy ? (
              <svg className="audio-dock__play-icon" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="6" y="5" width="4" height="14" rx="1.2" />
                <rect x="14" y="5" width="4" height="14" rx="1.2" />
              </svg>
            ) : (
              <svg className="audio-dock__play-icon audio-dock__play-icon--play" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8 5.6v12.8a1 1 0 0 0 1.53.85l10.2-6.4a1 1 0 0 0 0-1.7L9.53 4.75A1 1 0 0 0 8 5.6z" />
              </svg>
            )}
          </button>

        </div>

        <div className="audio-dock__controls">
          <button
            type="button"
            className={`audio-dock__pill-btn audio-dock__repeat-btn ${audioState.repeatCount !== 1 ? "audio-dock__pill-btn--active" : ""}`}
            onClick={onCycleRepeat}
            aria-label={`${tr("Ulang ayat", "Repeat ayah")}: ${formatRepeat(audioState.repeatCount)}`}
            title={tr("Ulang ayat", "Repeat ayah")}
          >
            <svg className="audio-dock__pill-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M17 2l4 4-4 4" />
              <path d="M3 11V9a3 3 0 0 1 3-3h15" />
              <path d="M7 22l-4-4 4-4" />
              <path d="M21 13v2a3 3 0 0 1-3 3H3" />
            </svg>
            <span className="audio-dock__pill-label">{tr("Ulang ", "Repeat ")}</span>
            {formatRepeat(audioState.repeatCount)}
          </button>

          <button
            type="button"
            className={`audio-dock__pill-btn audio-dock__scope-btn ${audioState.scope.kind !== "continue" || audioState.repeatCount !== 1 || audioState.speed !== 1 ? "audio-dock__pill-btn--active" : ""}`}
            onClick={() => {
              setReciterOpen(false);
              setMenuOpen((open) => !open);
            }}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            aria-label={tr("Pengaturan putar", "Playback settings")}
            title={tr("Pengaturan putar: cakupan, ulang, kecepatan, timer, qari", "Playback settings: scope, repeat, speed, timer, reciter")}
          >
            {/* Sliders: the settings of how it plays. */}
            <svg className="audio-dock__pill-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
              <circle cx="15" cy="7" r="2" />
              <circle cx="9" cy="17" r="2" />
            </svg>
            <span className="audio-dock__pill-text">{scopeLabel(audioState.scope, lang)}</span>
          </button>

          <button
            type="button"
            className={`audio-dock__pill-btn audio-dock__speed-btn ${audioState.speed !== 1 ? "audio-dock__pill-btn--active" : ""}`}
            onClick={onCycleSpeed}
            aria-label={`${tr("Kecepatan", "Speed")}: ${audioState.speed}x`}
            title={tr("Kecepatan bacaan", "Playback speed")}
          >
            {audioState.speed}×
          </button>

          <button
            type="button"
            className={`audio-dock__pill-btn audio-dock__download-btn ${isSurahDownloaded ? "audio-dock__pill-btn--active" : ""}`}
            onClick={onDownloadSurah}
            title={isSurahDownloaded ? tr("Surah tersimpan offline", "Surah saved offline") : tr("Unduh audio surah untuk offline", "Download surah audio for offline")}
          >
            {isDownloading
              ? `${downloadProgress.done}/${downloadProgress.total}`
              : isSurahDownloaded
                ? tr("Tersimpan offline", "Saved offline")
                : tr("Unduh Surah", "Download Surah")}
          </button>
        </div>
      </section>
      {reciterOpen && (
        <>
          <button
            type="button"
            className="playback-menu__backdrop"
            aria-label={tr("Tutup daftar qari", "Close reciter list")}
            onClick={() => setReciterOpen(false)}
          />
          <div className="reciter-menu" role="dialog" aria-label={tr("Pilih Qari", "Choose Reciter")}>
            <div className="playback-menu__title">{tr("Pilih Qari", "Choose Reciter")}</div>
            <div className="reciter-menu__list" role="radiogroup" aria-label={tr("Daftar Qari", "Reciter list")}>
              {reciters.map((r) => {
                const active = r.id === audioState.reciterId;
                return (
                  <button
                    key={r.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`reciter-menu__item ${active ? "reciter-menu__item--active" : ""}`}
                    onClick={() => {
                      onChangeReciter(r.id);
                      setReciterOpen(false);
                    }}
                  >
                    <span className="reciter-menu__names">
                      <span className="reciter-menu__latin">{r.name}</span>
                    </span>
                    {active && (
                      <svg
                        className="reciter-menu__check"
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
      {menuOpen && (
        <PlaybackMenu
          scope={audioState.scope}
          repeatCount={audioState.repeatCount}
          speed={audioState.speed}
          talaqqi={audioState.talaqqi}
          surahs={surahs}
          surahNumber={surahNumber}
          surahName={surahName}
          ayahCount={surahAyahCount}
          activeAyah={activeAyah}
          onChange={onChangeScope}
          onSetRepeat={onSetRepeat}
          onSetSpeed={onSetSpeed}
          reciters={reciters}
          reciterId={audioState.reciterId}
          onChangeReciter={onChangeReciter}
          sleepMinutes={sleepMinutes}
          onChangeSleep={setSleepMinutes}
          onPrev={onPrev}
          onNext={onNext}
          isSurahDownloaded={isSurahDownloaded}
          downloadProgress={downloadProgress}
          onDownloadSurah={onDownloadSurah}
          onToggleTalaqqi={(enabled) => onToggleTalaqqi?.(enabled)}
          wordAudioHighlight={wordAudioHighlight}
          onToggleWordAudioHighlight={onToggleWordAudioHighlight}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </div>
  );
}
