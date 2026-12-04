/**
 * iOS keeps the audio session in record mode after the microphone has been used (Tasmi',
 * Tilawah, voice compare), and in that mode audio comes out of the earpiece instead of the
 * speaker, so murottal seems silent in the installed web app. Safari 16.4+ lets a page say which
 * kind of audio it is making; other browsers have no `navigator.audioSession` and skip this.
 */
type AudioSessionType = "auto" | "playback" | "transient" | "transient-solo" | "ambient" | "play-and-record";

function session(): { type: AudioSessionType } | null {
  if (typeof navigator === "undefined") return null;
  return (navigator as unknown as { audioSession?: { type: AudioSessionType } }).audioSession ?? null;
}

function setType(type: AudioSessionType): void {
  const s = session();
  if (!s || s.type === type) return;
  try {
    s.type = type;
  } catch {
    // Not allowed right now; the browser keeps its own choice.
  }
}

/** Before murottal plays: plain media playback, through the speaker or headphones. */
export function claimPlaybackSession(): void {
  setType("playback");
}

/** Before the microphone opens: explicitly request play-and-record so iOS standalone PWA does not drop capture. */
export function claimMicSession(): void {
  setType("play-and-record");
}
