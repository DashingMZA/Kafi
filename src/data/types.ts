export type AyahKey = `${number}:${number}`;

export type NormRect = [x: number, y: number, w: number, h: number];

export interface AyahSegment {
  surah: number;
  ayah: number;
  boxes: NormRect[];
}

export interface PageEntry {
  page: number;
  image: string;
  surahs: number[];
  ayahs: AyahSegment[];
  leadingSplitAyah?: AyahKey;
}

export interface MushafMap {
  width: 699;
  height: 1020;
  pages: PageEntry[];
  ayahToPage: Record<AyahKey, number>;
  surahToPage: Record<number, number>;
}

export interface SurahInfo {
  number: number;
  /** Indonesian Latin name (e.g. "Al-Baqarah"). */
  name: string;
  /** International spelling (e.g. "Al-Baqara"), still accepted by search. */
  nameAlt?: string;
  arabicName: string;
  ayahs: number;
  page: number;
  location: "mecca" | "medina";
}

export interface JuzInfo {
  number: number;
  page: number;
  startSurah: number;
  startAyah: number;
}

export interface ReciterInfo {
  id: string;
  name: string;
  arabicName?: string;
  style?: string;
  subfolder: string;
  /** Recitation ID on cdn.mp3quran.net for truly gapless surah MP3 + timings JSON. */
  mp3quranId?: number;
  /** URL template with `{surah:03d}` for surah-level gapless MP3 playback. */
  surahAudioUrl?: string;
}

export interface ResourceInfo {
  id: number;
  name: string;
  author: string;
  language: string;
}

export interface TafsirInfo {
  id: string;
  name: string;
  author: string;
  language: string;
  source: "equran" | "qurancom" | "spa5k";
  resourceId?: number;
}

export interface Catalog {
  surahs: SurahInfo[];
  juzs: JuzInfo[];
  reciters: ReciterInfo[];
  translations: ResourceInfo[];
  tafsirs: TafsirInfo[];
}

export type HighlightColor = "amber" | "emerald" | "sky" | "rose";

export type SpreadMode = "auto" | "single" | "double";

/** "black" is dark mode with a true-black page, for AMOLED screens. */
export type ThemeMode = "light" | "sepia" | "dark" | "black";

export type AppLanguage = "id" | "en";

/**
 * How the reader moves between pages: sideways swipe, a continuous vertical scroll, or a vertical
 * scroll that stops on each page.
 */
export type PageNavMode = "swipe" | "scroll" | "scroll-page";

/**
 * How the Quran is presented on screen: the classic 15-line Madinah mushaf page, verse-by-verse
 * with translation, or continuous flowing Arabic reading text with page dividers.
 */
export type ReadingMode = "mushaf" | "translation" | "reading";

export type HifzBlurLevel = "full" | "first-word";

/**
 * Which calligraphy draws the mushaf words. Both keep the 1405 Madinah page layout: `1405` uses the
 * QCF v1 glyphs, `1441` the QCF v4 glyphs of the 1441 print (the only ones with tajweed colors).
 */
export type LetterStyle = "1405" | "1441";

export type TasmiEngine = "tilawa" | "tajweedformer";

/**
 * How detailed TajweedFormer's recitation feedback is:
 * - "easy": core word & consonant letter differences only
 * - "normal": adds vowels (harakat) and short/long vowel length
 * - "strict": adds full tajweed checks (madd, qalqalah, shadda/gemination)
 */
export type RecitationStrictness = "easy" | "normal" | "strict";

export interface AppSettings {
  language: AppLanguage;
  theme: ThemeMode;
  spreadMode: SpreadMode;
  reciterId: string;
  translationId: number;
  tafsirId: string;
  hifzBlur: boolean;
  hifzBlurLevel: HifzBlurLevel;
  /** Show the word-by-word translation tooltip on mushaf words. */
  wordTranslation: boolean;
  /** Highlight each word in sync with murottal audio playback. */
  wordAudioHighlight: boolean;
  /** During Tasmi', mark the word being recited and reveal blurred words one by one as they are read. */
  tasmiReadAlong: boolean;
  /** Which engine checks a declared passage in Tasmi'; TajweedFormer only where it is offered (the web). */
  tasmiEngine: TasmiEngine;
  /** Which engine follows Tilawah; TajweedFormer starts from a chosen ayah, Tilawa finds its place anywhere. */
  tilawahEngine: TasmiEngine;
  /** With TajweedFormer, read each Tilawah take with the engine once it ends and mark what was heard differently. */
  tilawahCheckTajweed: boolean;
  /** Detail level for TajweedFormer feedback (easy / normal / strict). */
  recitationStrictness: RecitationStrictness;
  /** Manual toggle for the voice Quran Teacher assistant (off by default, never auto-active in Tilawah). */
  teacherMode: boolean;
  /** TajweedFormer's qalqalah check, not validated yet: only where the learner turns it on. */
  qalqalahCheck: boolean;
  /** In talaqqi, listen to the learner's turn after each ayah and note what was heard. */
  talaqqiCheck: boolean;
  /** Color the letters by tajweed rule; only the 1441 letters carry the colors, so it implies them. */
  tajweed: boolean;
  letterStyle: LetterStyle;
  mistakeSound: boolean;
  pageNav: PageNavMode;
  readingMode: ReadingMode;
  /** Font scale multiplier (0.85..1.6) used only in Translation and Reading modes. */
  flowFontScale: number;
}

export interface MistakeBadge {
  errorClass: string;
  count: number;
  wordText?: string;
  /** 1-based words the mistakes point at; the page marks only these words. */
  words: number[];
  /** A mistake with no word (skipped ayah, peek, wrong passage) marks the whole ayah. */
  wholeAyah: boolean;
}

export interface TasmiMistakeRecord {
  id: string;
  errorClass: string;
  surah: number;
  ayah: number;
  word?: number;
  wordText?: string;
  confidence?: number;
  /** TajweedFormer lengthening: the counts heard, and the counts the ayah has there. */
  heardCount?: number;
  expectedCounts?: number[];
  /** TajweedFormer: the dataset's rule id, for where the books state the rule. */
  rule?: string;
  /** TajweedFormer: a check that is not validated yet. */
  unverified?: boolean;
}

export type TasmiSessionKind = "ziyadah" | "murajaah";

export interface TasmiSessionRecord {
  id: string;
  startedAt: string;
  durationSec: number;
  surah: number;
  fromAyah: number;
  toAyah: number;
  mistakes: TasmiMistakeRecord[];
  /** Number of unique target ayahs detected as recited in this session. */
  recitedAyahs?: number;
  /** Number of unique words detected as recited in this session. */
  recitedWords?: number;
  /** Ayahs the user peeked during Hifz blur; counted as needing review/drill. */
  peekedAyahs?: AyahKey[];
  /** Ziyadah (new memorization) vs Muraja'ah (review). */
  kind?: TasmiSessionKind;
}

/** One Tilawah session: the user read aloud with the mushaf open and the app followed along. */
export interface TilawahSessionRecord {
  id: string;
  startedAt: string;
  durationSec: number;
  /** Unique ayahs heard during the session. */
  recitedAyahs: number;
  /** First and last ayah heard, in mushaf order. */
  firstAyah: AyahKey;
  lastAyah: AyahKey;
  /** Optional tajweed notes captured when using TajweedFormer during Tilawah. */
  mistakes?: TasmiMistakeRecord[];
}

export interface MurajaahCard {
  /** Stable key `${surah}:${fromAyah}-${toAyah}` (or custom id). */
  id: string;
  surah: number;
  fromAyah: number;
  toAyah: number;
  kind: TasmiSessionKind;
  /** User-chosen repeat interval in days (e.g. 1, 3, 7, 14, 30). */
  stabilityDays: number;
  /** Legacy/optional difficulty field kept for backwards compatibility. */
  difficulty: number;
  reps: number;
  lapses: number;
  lastReviewedAt: string;
  dueAt: string;
  /** Optional user note (e.g. "Ba'da Subuh"). */
  note?: string;
}

export interface SyncConfig {
  code: string;
  workerUrl: string;
  lastSyncedAt?: string;
  /** Set when the code came from signing in with Google: the account it belongs to. */
  googleEmail?: string;
}

export interface HalaqahMembership {
  code: string;
  name: string;
  displayName: string;
  memberId: string;
  memberSecret: string;
  adminSecret?: string;
  workerUrl: string;
  joinedAt: string;
}

export interface BookmarkEvent {
  on: boolean;
  at: string;
}

export type ExcuseReason = "haid" | "sakit" | "safar" | "lain";

/** A day the learner marked as excused: it pauses the streak without breaking it. */
export interface ExcusedDay {
  on: boolean;
  reason: ExcuseReason;
  at: string;
}

export interface HighlightEvent {
  color: HighlightColor | null;
  at: string;
}

export interface UserData {
  lastPage: number;
  recentPages?: number[];
  bookmarks: AyahKey[];
  /** When each bookmark was last added or removed, so a removal survives sync. */
  bookmarkLog?: Record<AyahKey, BookmarkEvent>;
  highlights: Record<AyahKey, HighlightColor>;
  /** When each highlight was last set or cleared, so a removal survives sync. */
  highlightLog?: Record<AyahKey, HighlightEvent>;
  /** Ayahs hidden one by one, with when each was last hidden or shown, so showing again survives sync. */
  hiddenAyahs?: Record<AyahKey, BookmarkEvent>;
  notes: Record<AyahKey, string>;
  settings: AppSettings;
  tasmiHistory: TasmiSessionRecord[];
  /** Deleted Tasmi' session IDs so removals survive cross-device sync. */
  deletedTasmiIds?: string[];
  /** Tasmi' sessions archived or restored, with timestamp so state survives sync. */
  archivedTasmi?: Record<string, BookmarkEvent>;
  /** Tilawah sessions, newest first. */
  tilawahHistory?: TilawahSessionRecord[];
  /** Deleted Tilawah session IDs so removals survive cross-device sync. */
  deletedTilawahIds?: string[];
  murajaahCards?: MurajaahCard[];
  /** Deleted manual Muraja'ah schedule IDs so removals survive sync. */
  deletedMurajaahIds?: string[];
  /** Manual Muraja'ah schedules archived or restored, with timestamp so state survives sync. */
  archivedMurajaah?: Record<string, BookmarkEvent>;
  /** Excused days by local date (YYYY-MM-DD); the later mark or unmark wins on sync. */
  excusedDays?: Record<string, ExcusedDay>;
  /** Joined Halaqah groups (no-login invite-code groups); synced with UserData. */
  halaqahs?: HalaqahMembership[];
  updatedAt?: string;
  /** When settings last changed; settings merge by this, not by updatedAt. */
  settingsUpdatedAt?: string;
}
