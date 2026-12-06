import type { AyahKey, SurahInfo } from "../data/types";
import { useI18n } from "../i18n";
import type { KuttabPhase } from "../services/kuttab-logic";
import type { TasmiLiveState } from "../services/tasmi-logic";

export interface RandomPromptInfo {
  ayah: AyahKey;
  playing: boolean;
  reciterName?: string;
}

export interface ErrorDrillInfo {
  ayah: AyahKey;
  index: number;
  total: number;
  phase: "listen" | "recite";
  loop: number;
  totalLoops: number;
}

export interface KuttabRibbonInfo {
  phase: KuttabPhase;
  ayah: AyahKey;
  fromAyah: number;
  toAyah: number;
  stepNumber: number;
  totalSteps: number;
  repeatDone: number;
  repeatTarget: number;
}

export interface RecitationRibbonProps {
  state: TasmiLiveState;
  surahs: SurahInfo[];
  /** Non-null while the Hifz engine or microphone is still initializing. */
  startingStatus?: string | null;
  randomPrompt?: RandomPromptInfo | null;
  errorDrill?: ErrorDrillInfo | null;
  kuttab?: KuttabRibbonInfo | null;
  onReplayPrompt?: () => void;
  onNextRandom?: () => void;
  onDrillSkipListen?: () => void;
  onDrillRepeat?: () => void;
  onDrillNext?: () => void;
  onKuttabSkipListen?: () => void;
  onKuttabRepeat?: () => void;
  onKuttabNext?: () => void;
  onStop: () => void;
  /** Read-along: mark the recited word on the page and reveal blurred words as they are read. */
  readAlong?: boolean;
  onToggleReadAlong?: (enabled: boolean) => void;
  /** Manual toggle for voice Quran Teacher assistant (off by default). */
  teacherMode?: boolean;
  onToggleTeacherMode?: (enabled: boolean) => void;
  /** Opens Tilawah/Tasmi' options sheet (engine, strictness, ayah). */
  onOpenOptions?: () => void;
}

const TRACKER_LABELS_ID: Record<TasmiLiveState["trackerState"], string> = {
  acquiring: "Mendengarkan…",
  locked: "Terkunci",
  ambiguous: "Mencari posisi…",
  lost: "Mencari ulang…",
};

const TRACKER_LABELS_EN: Record<TasmiLiveState["trackerState"], string> = {
  acquiring: "Listening…",
  locked: "Locked",
  ambiguous: "Finding position…",
  lost: "Re-syncing…",
};

export function RecitationRibbon({
  state,
  surahs,
  startingStatus = null,
  randomPrompt,
  errorDrill,
  kuttab,
  onReplayPrompt,
  onNextRandom,
  onDrillSkipListen,
  onDrillRepeat,
  onDrillNext,
  onKuttabSkipListen,
  onKuttabRepeat,
  onKuttabNext,
  onStop,
  readAlong,
  onToggleReadAlong,
  teacherMode = false,
  onToggleTeacherMode,
  onOpenOptions,
}: RecitationRibbonProps) {
  const { isEn, tr } = useI18n();
  const trackerLabels = isEn ? TRACKER_LABELS_EN : TRACKER_LABELS_ID;

  const activeWord = state.activeWord;
  const cueAyah = kuttab?.ayah ?? errorDrill?.ayah ?? randomPrompt?.ayah ?? null;
  const promptParts = cueAyah ? cueAyah.split(":").map(Number) : null;
  const surahNum = activeWord?.surah ?? promptParts?.[0] ?? state.passage?.surah ?? null;
  const surahName =
    surahNum !== null ? surahs.find((s) => s.number === surahNum)?.name ?? `Surah ${surahNum}` : "";

  return (
    <div className="recitation-ribbon-zone">
      <div className="recitation-ribbon" role="status" aria-live="polite">
        <div className="recitation-ribbon__bar">
          <div className="recitation-ribbon__status">
            <span
              className={`recitation-ribbon__dot recitation-ribbon__dot--${
                startingStatus || randomPrompt?.playing || errorDrill?.phase === "listen" || kuttab?.phase === "listen"
                  ? "acquiring"
                  : state.trackerState
              }`}
              aria-hidden="true"
            />
            <span className="recitation-ribbon__state-text">
              {startingStatus
                ? startingStatus
                : kuttab
                  ? kuttab.phase === "listen"
                    ? tr(
                        `Kuttab (${kuttab.stepNumber}/${kuttab.totalSteps}) · Talaqqi ayat ${kuttab.toAyah}…`,
                        `Kuttab (${kuttab.stepNumber}/${kuttab.totalSteps}) · Listen to ayah ${kuttab.toAyah}…`,
                      )
                    : kuttab.phase === "repeat"
                      ? tr(
                          `Kuttab (${kuttab.stepNumber}/${kuttab.totalSteps}) · Tikrar ayat ${kuttab.toAyah}${kuttab.repeatTarget > 1 ? ` (${kuttab.repeatDone + 1}/${kuttab.repeatTarget})` : ""}`,
                          `Kuttab (${kuttab.stepNumber}/${kuttab.totalSteps}) · Repeat ayah ${kuttab.toAyah}${kuttab.repeatTarget > 1 ? ` (${kuttab.repeatDone + 1}/${kuttab.repeatTarget})` : ""}`,
                        )
                      : kuttab.phase === "chain"
                        ? tr(
                            `Kuttab (${kuttab.stepNumber}/${kuttab.totalSteps}) · Rabt ${kuttab.fromAyah}–${kuttab.toAyah}${kuttab.repeatTarget > 1 ? ` (${kuttab.repeatDone + 1}/${kuttab.repeatTarget})` : ""}`,
                            `Kuttab (${kuttab.stepNumber}/${kuttab.totalSteps}) · Chain ${kuttab.fromAyah}–${kuttab.toAyah}${kuttab.repeatTarget > 1 ? ` (${kuttab.repeatDone + 1}/${kuttab.repeatTarget})` : ""}`,
                          )
                        : tr(
                            `Kuttab (${kuttab.stepNumber}/${kuttab.totalSteps}) · Setoran Akhir ${kuttab.fromAyah}–${kuttab.toAyah}`,
                            `Kuttab (${kuttab.stepNumber}/${kuttab.totalSteps}) · Final Sabaq ${kuttab.fromAyah}–${kuttab.toAyah}`,
                          )
                  : errorDrill
                    ? errorDrill.phase === "listen"
                      ? tr(
                          `Latih Kesalahan (${errorDrill.index + 1}/${errorDrill.total}) · Dengarkan ${errorDrill.loop}/${errorDrill.totalLoops}…`,
                          `Mistake Drill (${errorDrill.index + 1}/${errorDrill.total}) · Listen ${errorDrill.loop}/${errorDrill.totalLoops}…`,
                        )
                      : `${tr("Latih Kesalahan", "Mistake Drill")} (${errorDrill.index + 1}/${errorDrill.total}) · ${trackerLabels[state.trackerState]}`
                    : randomPrompt
                      ? randomPrompt.playing
                        ? tr("Uji Acak · Membacakan pemicu…", "Random Test · Playing prompt…")
                        : `${tr("Uji Acak", "Random Test")} · ${trackerLabels[state.trackerState]}`
                      : state.mode === "free" && state.trackerState === "acquiring"
                        ? tr("Mencari ayat yang kamu baca…", "Listening for your ayah…")
                        : `${state.mode === "memorization" ? tr("Hafalan", "Hifz") : "Tilawah"} · ${trackerLabels[state.trackerState]}`}
            </span>
            {activeWord ? (
              <span className="recitation-ribbon__loc">
                {surahName} : {activeWord.ayah}
              </span>
            ) : promptParts ? (
              <span className="recitation-ribbon__loc">
                {surahName} : {promptParts[1]}
              </span>
            ) : null}
            {state.confirmedMistakes.length > 0 && (
              <span className="recitation-ribbon__mistake-pill">
                {state.confirmedMistakes.length}{" "}
                {tr("catatan", state.confirmedMistakes.length === 1 ? "note" : "notes")}
              </span>
            )}
          </div>

          <div className="recitation-ribbon__actions">
            {kuttab && kuttab.phase === "listen" && onKuttabSkipListen && (
              <button
                type="button"
                className="recitation-ribbon__toggle-btn"
                onClick={onKuttabSkipListen}
              >
                {tr("Mulai baca", "Recite now")}
              </button>
            )}
            {kuttab && kuttab.phase !== "listen" && onKuttabRepeat && (
              <button
                type="button"
                className="recitation-ribbon__toggle-btn"
                onClick={onKuttabRepeat}
              >
                {tr("Ulangi", "Repeat")}
              </button>
            )}
            {kuttab && kuttab.phase !== "listen" && onKuttabNext && (
              <button
                type="button"
                className="recitation-ribbon__toggle-btn"
                onClick={onKuttabNext}
              >
                {kuttab.stepNumber < kuttab.totalSteps
                  ? tr("Lanjut", "Next")
                  : tr("Selesai", "Finish")}
              </button>
            )}
            {errorDrill && errorDrill.phase === "listen" && onDrillSkipListen && (
              <button
                type="button"
                className="recitation-ribbon__toggle-btn"
                onClick={onDrillSkipListen}
              >
                {tr("Mulai Hafalan", "Start Hifz")}
              </button>
            )}
            {errorDrill && errorDrill.phase === "recite" && onDrillRepeat && (
              <button
                type="button"
                className="recitation-ribbon__toggle-btn"
                onClick={onDrillRepeat}
              >
                {tr("Ulangi", "Repeat")}
              </button>
            )}
            {errorDrill && errorDrill.phase === "recite" && onDrillNext && (
              <button
                type="button"
                className="recitation-ribbon__toggle-btn"
                onClick={onDrillNext}
              >
                {errorDrill.index + 1 < errorDrill.total
                  ? tr("Lanjut", "Next")
                  : tr("Selesai", "Finish")}
              </button>
            )}
            {onReplayPrompt && (
              <button
                type="button"
                className="recitation-ribbon__toggle-btn"
                onClick={onReplayPrompt}
              >
                {tr("Ulang", "Replay")}
              </button>
            )}
            {onNextRandom && (
              <button
                type="button"
                className="recitation-ribbon__toggle-btn"
                onClick={onNextRandom}
              >
                {tr("Acak", "Shuffle")}
              </button>
            )}
            {onToggleReadAlong && !startingStatus && (
              <button
                type="button"
                className={`recitation-ribbon__toggle-btn recitation-ribbon__read-along ${
                  readAlong ? "recitation-ribbon__read-along--on" : ""
                }`}
                aria-pressed={Boolean(readAlong)}
                title={tr(
                  "Tandai kata yang sedang dibaca dan munculkan kata tersembunyi satu per satu",
                  "Mark the word being read and reveal hidden words one by one",
                )}
                onClick={() => onToggleReadAlong(!readAlong)}
              >
                {tr("Ikuti", "Follow")}
              </button>
            )}
            {onToggleTeacherMode && !startingStatus && (
              <button
                type="button"
                className={`recitation-ribbon__toggle-btn recitation-ribbon__read-along ${
                  teacherMode ? "recitation-ribbon__read-along--on" : ""
                }`}
                aria-pressed={teacherMode}
                title={tr("Aktifkan atau matikan suara Guru Al-Quran", "Toggle voice Quran Teacher")}
                onClick={() => onToggleTeacherMode(!teacherMode)}
              >
                {tr("Guru", "Teacher")}
              </button>
            )}
            {onOpenOptions && !startingStatus && (
              <button
                type="button"
                className="recitation-ribbon__toggle-btn recitation-ribbon__icon-btn"
                aria-label={tr("Pengaturan tilawah", "Recitation options")}
                title={tr("Pilih mesin, ketelitian, atau ayat", "Change engine, strictness, or ayah")}
                onClick={onOpenOptions}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                </svg>
              </button>
            )}
            <button
              type="button"
              className="recitation-ribbon__stop-btn"
              onClick={onStop}
            >
              {startingStatus ? tr("Batalkan", "Cancel") : tr("Selesai", "Done")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
