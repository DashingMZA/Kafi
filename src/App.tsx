import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBackClose } from "./state/useBackClose";
import { useKeepAwake } from "./state/useKeepAwake";
import { useBackgroundPlayback } from "./state/useBackgroundPlayback";
import { ReadAlongContext, createReadAlong } from "./state/read-along";
import type { EngineEvent, LoadProgress } from "@tilawa/core";
import catalogJson from "./data/catalog.json";
import mushafMapJson from "./data/mushaf-map.json";
import type {
  AppLanguage,
  AppSettings,
  AyahKey,
  Catalog,
  HifzBlurLevel,
  HighlightColor,
  MistakeBadge,
  MushafMap,
  SpreadMode,
  SyncConfig,
  TasmiMistakeRecord,
  TasmiSessionKind,
  TasmiSessionRecord,
  TilawahSessionRecord,
  ThemeMode,
  UserData,
} from "./data/types";
import { getPlatform, isTauriDesktop } from "./platform";
import { createQuranSearch, type RefV2Data } from "./services/arabic-search";
import { createSilenceAnalyzer } from "./services/audio-trim";
import { backupFileName, buildBackup, mergeBackup, saveBackupFile } from "./services/backup";
import {
  compareAyahKeys,
  createAudioController,
  DEFAULT_SCOPE,
  parseAyahKey,
  silentWavDataUri,
  type AudioState,
  type PlaybackScope,
} from "./services/audio-controller";
import { isSurahComplete } from "./services/audio-downloads";
import { juzRange, pageRange } from "./services/playback-ranges";
import { useAudioDownloads } from "./state/useAudioDownloads";
import { useSegmentDownloads } from "./state/useSegmentDownloads";
import { useTextDownloads } from "./state/useTextDownloads";
import { createQuranApi } from "./services/quran-api";
import {
  buildMistakeBadges,
  cleanlyRecitedAyahs,
  computeBlurMask,
  countRecitedAyahs,
  recitedAyahSpan,
  createTasmiState,
  isPassageCompleted,
  recordPeekMistake,
  pickRandomChallenge,
  reduceTilawaEvent,
  buildPageTasmiCandidates,
  resolvePromptAudio,
  type DeclaredPassage,
  type RandomChallenge,
  type RandomPool,
  type TasmiLiveState,
} from "./services/tasmi-logic";
import { createTilawaController } from "./services/tilawa-controller";
import {
  createEngineSwitch,
  createTajweedController,
  tajweedFormerAvailable,
} from "./services/tajweed-controller";
import {
  parseSyncConfig,
  mergeUserData,
  SYNC_CONFIG_KEY,
  DEFAULT_SYNC_WORKER_URL,
  syncUserData,
} from "./services/sync-service";
import {
  checkForAppUpdate,
  detectUpdaterPlatform,
  isAppUpdaterAvailable,
  notifyDesktopUpdate,
  startAppUpdate,
  type AndroidUpdateInfo,
} from "./services/android-updater";
import { createUserStore, DEFAULT_USER_DATA, isHiddenAyahActive } from "./services/user-store";
import { LanguageProvider } from "./i18n";
import { getSurahDisplayName } from "./data/surah-names";
import {
  clampPage,
  getVisiblePages,
  MAX_PAGE,
  MIN_PAGE,
  resolveEffectiveSpread,
  turnPage,
} from "./state/reader-logic";
import { AudioDock } from "./components/AudioDock";
import { TalaqqiReportModal, TalaqqiResultCard } from "./components/TalaqqiReport";
import { useTalaqqiCheck } from "./state/useTalaqqiCheck";
import { TodayStrip, dismissTodayStrip, todayStripDismissed } from "./components/TodayStrip";
import { getDueMurajaahCards, murajaahCardId, scheduleAdvancedBySession } from "./services/murajaah-srs";
import { AudioDownloadsPanel, type DownloadsTab } from "./components/AudioDownloadsPanel";
import { TasmiLauncher } from "./components/TasmiLauncher";
import { TilawahHistoryModal } from "./components/TilawahHistoryModal";
import { MistakesModal } from "./components/MistakesModal";
import { useFocusFullscreen } from "./state/useFocusFullscreen";
import { useSystemBars } from "./state/useSystemBars";
import { useFrozenReader } from "./state/useFrozenReader";
import { AyahPopover } from "./components/AyahPopover";
import { MushafSpread } from "./components/MushafSpread";
import { MushafScroll } from "./components/MushafScroll";
import { FlowReader } from "./components/FlowReader";
import { NavPalette, type PaletteTab } from "./components/NavPalette";
import { createGlyphPageLoader } from "./services/glyph-pages";
import { createQvpMushafLoader } from "./services/qvp-mushaf";
import {
  createQuranTeacherController,
  type TeacherMistakeKind,
  type TeacherUiState,
} from "./services/quran-teacher";
import { TeacherRingOrb } from "./components/TeacherRingOrb";
import {
  createWordSegmentLoader,
  findActiveWordRange,
  type WordSegment,
} from "./services/word-segments";
import { createGaplessAudioService, isGaplessReciter } from "./services/mp3quran-gapless";
import type { SelectedWord } from "./services/word-translations";
import { useOfflinePages } from "./state/useOfflinePages";
import { useTajweedPages } from "./state/useTajweedPages";
import { usePwaInstall } from "./state/usePwaInstall";
import {
  RecitationRibbon,
  type ErrorDrillInfo,
  type KuttabRibbonInfo,
  type RandomPromptInfo,
} from "./components/RecitationRibbon";
import {
  advanceKuttabSession,
  createKuttabSession,
  currentKuttabStep,
  repeatKuttabStep,
  skipKuttabStep,
  type KuttabSession,
} from "./services/kuttab-logic";
import { StudyDrawer } from "./components/StudyDrawer";
import { TranslationReader } from "./components/TranslationReader";
import { SyncModal } from "./components/SyncModal";
import { completeGoogleSignIn, isGoogleCallback, takeAppAuthReturn } from "./services/google-auth";
import { claimMicSession, claimPlaybackSession } from "./platform/audio-session";
import { TasmiSheet } from "./components/TasmiSheet";
import { TilawahSheet } from "./components/TilawahSheet";
import { TasmiGuide } from "./components/TasmiGuide";
import { TajweedGuide } from "./components/TajweedGuide";
import { AboutSources } from "./components/AboutSources";
import { TasmiSummaryModal, type TasmiSummaryTab } from "./components/TasmiSummaryModal";
import { TopBar } from "./components/TopBar";
import { CompareAudioModal } from "./components/CompareAudioModal";
import { TextQuizModal } from "./components/TextQuizModal";
import { HalaqahModal } from "./components/HalaqahModal";
import { ManageDataModal } from "./components/ManageDataModal";
import { SettingsModal } from "./components/SettingsModal";
import { activeExcusedDays, computeHafalanStreak, toLocalDateKey } from "./services/hafalan-stats";
import {
  buildReportFromTasmi,
  parseHalaqahInviteFromSearch,
  submitHalaqahReport,
} from "./services/halaqah-service";

const catalog = catalogJson as unknown as Catalog;
const mushafMap = mushafMapJson as unknown as MushafMap;
// Bumped when Baca Bebas became Tilawah, so everyone meets both core modes once.
const TASMI_HINT_KEY = "kafi:hint:tilawah-tasmi";

type WordLookupFn = (surah: number, ayah: number) => string[];
const EMPTY_WORD_LOOKUP: WordLookupFn = () => [];
let cachedWordLookupPromise: Promise<WordLookupFn> | null = null;

function loadWordLookup(): Promise<WordLookupFn> {
  if (!cachedWordLookupPromise) {
    cachedWordLookupPromise = import("@tilawa/core/assets/ref-v2.json")
      .then((mod) => {
        const refData = (mod.default ?? mod) as unknown as RefV2Data;
        const search = createQuranSearch(refData, catalog.surahs);
        return search.getAyahWords;
      })
      .catch((err) => {
        cachedWordLookupPromise = null;
        throw err;
      });
  }
  return cachedWordLookupPromise;
}

function getAyahArabicText(ayah: AyahKey): Promise<string> {
  const [surah, num] = ayah.split(":").map(Number);
  return loadWordLookup().then((lookup) => lookup(surah, num).join(" "));
}

export interface AppProps {
  playingAyah?: AyahKey | null;
  mistakeAyahs?: Map<AyahKey, MistakeBadge>;
  onPlayAyah?: (ayah: AyahKey) => void;
  onOpenStudy?: (ayah: AyahKey) => void;
  onStartTasmi?: (ayah: AyahKey) => void;
}

const INITIAL_AUDIO_STATE: AudioState = {
  currentAyah: null,
  isPlaying: false,
  isLoading: false,
  isBismillah: false,
  reciterId: DEFAULT_USER_DATA.settings.reciterId,
  repeatCount: 1,
  scope: DEFAULT_SCOPE,
  speed: 1,
  talaqqi: false,
  isTalaqqiPause: false,
  fromCache: false,
  error: null,
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function getJuzForPage(page: number): number {
  let current = 1;
  for (const juz of catalog.juzs) {
    if (juz.page <= page) {
      current = juz.number;
    } else {
      break;
    }
  }
  return current;
}

export function App({
  playingAyah = null,
  mistakeAyahs,
  onPlayAyah,
  onOpenStudy,
  onStartTasmi,
}: AppProps) {
  const platform = useMemo(() => getPlatform(), []);
  const userStore = useMemo(() => createUserStore(platform), [platform]);
  const quranApi = useMemo(() => createQuranApi(platform), [platform]);
  // Tasmi' of a declared passage can run on Quran Lab's TajweedFormer instead (with a key: the web,
  // and the Android and Windows apps, whose page origin the key lists).
  const tajweedAvailable = useMemo(() => tajweedFormerAvailable(isTauriDesktop()), []);
  const tajweedController = useMemo(
    () => (tajweedAvailable ? createTajweedController() : null),
    [tajweedAvailable],
  );
  const tilawaController = useMemo(
    () =>
      createEngineSwitch(createTilawaController(platform), tajweedController, (use) => {
        const settings = userDataRef.current.settings;
        return Boolean(tajweedController) && (use === "tasmi" ? settings.tasmiEngine : settings.tilawahEngine) === "tajweedformer";
      }),
    [platform, tajweedController],
  );
  const tilawaStorage = useMemo(() => platform.createTilawaStorage(), [platform]);
  const v1GlyphLoader = useMemo(() => createGlyphPageLoader(platform), [platform]);
  const tajweedGlyphLoader = useMemo(() => createGlyphPageLoader(platform, "tajweed"), [platform]);
  const segmentLoader = useMemo(() => createWordSegmentLoader(platform), [platform]);
  const [ayahPages, setAyahPages] = useState<Map<AyahKey, number[]> | null>(null);
  const [surahSegments, setSurahSegments] = useState<Map<AyahKey, WordSegment[]> | null>(null);
  const [playingWordRange, setPlayingWordRange] = useState<[number, number] | null>(null);

  useEffect(() => {
    let live = true;
    v1GlyphLoader.loadAyahPages().then(
      (idx) => {
        if (live) setAyahPages(idx);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [v1GlyphLoader]);

  const reciterById = useMemo(() => {
    const map = new Map<string, Catalog["reciters"][number]>();
    for (const r of catalog.reciters) map.set(r.id, r);
    return map;
  }, []);

  const gaplessAudio = useMemo(() => createGaplessAudioService(platform), [platform]);
  useEffect(() => () => gaplessAudio.dispose(), [gaplessAudio]);

  const qvpLoader = useMemo(() => createQvpMushafLoader(platform), [platform]);
  useEffect(() => () => qvpLoader.dispose(), [qvpLoader]);

  const teacherController = useMemo(() => createQuranTeacherController(), []);
  const [teacherState, setTeacherState] = useState<TeacherUiState>({
    active: false,
    mood: "calm",
    caption: "",
    stage: "idle",
    energy: 0,
  });
  useEffect(() => teacherController.subscribe(setTeacherState), [teacherController]);
  useEffect(() => () => teacherController.stop(), [teacherController]);

  const audioController = useMemo(
    () =>
      createAudioController({
        surahs: catalog.surahs,
        reciterId: DEFAULT_USER_DATA.settings.reciterId,
        getAudioBlobUrl: (reciterId, surah, ayah, signal) => {
          const folder = reciterById.get(reciterId)?.subfolder ?? reciterId;
          return quranApi.getAudioBlobUrl(folder, surah, ayah, signal);
        },
        getGaplessSurah: (reciterId, surah, signal) => {
          const reciter = reciterById.get(reciterId);
          return reciter ? gaplessAudio.getSurah(reciter, surah, signal) : Promise.resolve(null);
        },
        analyzeSilence: createSilenceAnalyzer(),
        unlockSrc: silentWavDataUri(),
        resolveRange: (kind, ayah) =>
          kind === "page" ? pageRange(mushafMap, ayah) : juzRange(catalog, ayah),
      }),
    [quranApi, gaplessAudio, reciterById],
  );

  const [userData, setUserData] = useState<UserData>(DEFAULT_USER_DATA);

  // Dynamically sync iOS Safari & mobile browser URL bar color to the active Kafi theme.
  useEffect(() => {
    const THEME_META_COLOR: Record<ThemeMode, string> = {
      light: "#faf8f3",
      sepia: "#f4ead5",
      dark: "#14181b",
      black: "#000000",
    };
    const color = THEME_META_COLOR[userData.settings.theme] ?? "#14181b";
    document.querySelectorAll('meta[name="theme-color"]').forEach((el, idx) => {
      if (idx === 0) {
        el.removeAttribute("media");
        el.setAttribute("content", color);
      } else {
        el.remove();
      }
    });
    if (!document.querySelector('meta[name="theme-color"]')) {
      const meta = document.createElement("meta");
      meta.name = "theme-color";
      meta.content = color;
      document.head.appendChild(meta);
    }
  }, [userData.settings.theme]);
  useEffect(() => {
    tilawaController.setTajweedChecks?.(["qalqalah"]);
  }, [tilawaController]);
  useEffect(() => {
    tilawaController.setStrictness?.(userData.settings.recitationStrictness);
  }, [tilawaController, userData.settings.recitationStrictness]);
  const [currentPage, setCurrentPage] = useState<number>(DEFAULT_USER_DATA.lastPage);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 1280,
  );
  const [pageUrls, setPageUrls] = useState<Record<number, string>>({});
  const [selected, setSelected] = useState<{
    ayah: AyahKey;
    rect: DOMRect;
    word?: SelectedWord;
  } | null>(null);
  const [lastSelectedAyah, setLastSelectedAyah] = useState<AyahKey | null>(null);
  const [locatedAyah, setLocatedAyah] = useState<AyahKey | null>(null);
  const pendingLocatedAyahRef = useRef<AyahKey | null>(null);
  const locatedTimerRef = useRef<number | null>(null);
  const [glyphAyahs, setGlyphAyahs] = useState<Record<number, AyahKey[]>>({});
  // The 1441 letters come from the tajweed fonts; without tajweed they are drawn in plain ink.
  // Always use Madinah 1441H (QVP Quran Engine + 1441 letters); 1405H option removed.
  const uses1441Letters = true;
  const glyphLoader = uses1441Letters ? tajweedGlyphLoader : v1GlyphLoader;
  const [focusMode, setFocusMode] = useState(false);
  const [tasmiHint, setTasmiHint] = useState(false);
  const [tasmiGuideOpen, setTasmiGuideOpen] = useState(false);
  const [tajweedGuideOpen, setTajweedGuideOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [tilawahHistoryOpen, setTilawahHistoryOpen] = useState(false);
  const [tilawahMistakesModal, setTilawahMistakesModal] = useState<{
    firstAyah: AyahKey;
    lastAyah: AyahKey;
    mistakes: TasmiMistakeRecord[];
  } | null>(null);
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [dockPopupOpen, setDockPopupOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteTab, setPaletteTab] = useState<PaletteTab>("surah");
  const [revealedSet, setRevealedSet] = useState<Set<AyahKey>>(() => new Set());
  const [audioState, setAudioState] = useState<AudioState>(INITIAL_AUDIO_STATE);
  const [studyOpen, setStudyOpen] = useState(false);
  const [studyAyah, setStudyAyah] = useState<AyahKey | null>(null);
  const [readerAyah, setReaderAyah] = useState<AyahKey | null>(null);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const [downloadsTab, setDownloadsTab] = useState<DownloadsTab>("audio");
  const [toast, setToast] = useState<{ message: string; persistent?: boolean } | null>(null);

  const [tasmiSheetOpen, setTasmiSheetOpen] = useState(false);
  const [tilawahSheetOpen, setTilawahSheetOpen] = useState(false);
  const [tasmiInitialAyah, setTasmiInitialAyah] = useState<AyahKey | null>(null);
  const [tasmiActive, setTasmiActive] = useState(false);
  const [tasmiState, setTasmiState] = useState<TasmiLiveState | null>(null);
  const [lastTasmiMistakes, setLastTasmiMistakes] = useState<TasmiMistakeRecord[]>([]);
  const [tasmiBlurEnabled, setTasmiBlurEnabled] = useState(true);
  const [randomPool, setRandomPool] = useState<RandomPool | null>(null);
  const [randomPrompt, setRandomPrompt] = useState<RandomPromptInfo | null>(null);
  const [errorDrill, setErrorDrill] = useState<(ErrorDrillInfo & { ayahs: AyahKey[] }) | null>(null);
  const [kuttabSession, setKuttabSession] = useState<KuttabSession | null>(null);
  const kuttabStepTimerRef = useRef<number | null>(null);
  const kuttabRibbon = useMemo<KuttabRibbonInfo | null>(() => {
    if (!kuttabSession) return null;
    const step = currentKuttabStep(kuttabSession);
    if (!step) return null;
    return {
      phase: step.phase,
      ayah: step.ayahKey,
      fromAyah: step.passage.fromAyah,
      toAyah: step.passage.toAyah,
      stepNumber: step.stepNumber,
      totalSteps: step.totalSteps,
      repeatDone: kuttabSession.repeatDone,
      repeatTarget: step.repeatTarget,
    };
  }, [kuttabSession]);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncConfig, setSyncConfig] = useState<SyncConfig | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [peekedAyah, setPeekedAyah] = useState<AyahKey | null>(null);
  const [modelLoading, setModelLoading] = useState<LoadProgress | null>(null);
  const [tasmiStarting, setTasmiStarting] = useState(false);
  const [tasmiError, setTasmiError] = useState<string | null>(null);
  const [wordLookup, setWordLookup] = useState<WordLookupFn>(() => EMPTY_WORD_LOOKUP);
  const [summaryModal, setSummaryModal] = useState<{
    open: boolean;
    tab: TasmiSummaryTab;
    summaryOnly?: boolean;
    record: TasmiSessionRecord | null;
  }>({ open: false, tab: "progress", summaryOnly: false, record: null });
  const [compareAyah, setCompareAyah] = useState<AyahKey | null>(null);
  const [quizOpen, setQuizOpen] = useState(false);
  const [halaqahOpen, setHalaqahOpen] = useState(false);
  const [halaqahInviteCode, setHalaqahInviteCode] = useState<string | null>(null);
  const [manageDataOpen, setManageDataOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [androidUpdate, setAndroidUpdate] = useState<AndroidUpdateInfo | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const [updateNeedsPerm, setUpdateNeedsPerm] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const peekTimerRef = useRef<number | null>(null);
  const requestedPagesRef = useRef<Set<number>>(new Set());
  const tilawaAbortRef = useRef<AbortController | null>(null);
  const promptAbortRef = useRef<AbortController | null>(null);
  const promptAudioRef = useRef<HTMLAudioElement | null>(null);
  const randomRoundSeqRef = useRef<number>(0);
  const tasmiSessionKindRef = useRef<TasmiSessionKind>("murajaah");
  const tasmiPeekedAyahsRef = useRef<Set<AyahKey>>(new Set());
  const syncInFlightRef = useRef(false);
  const skipNextAutoSyncRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const userDataRef = useRef<UserData>(DEFAULT_USER_DATA);
  const lastAutoTurnAyahRef = useRef<string | null>(null);
  const lastTasmiTurnAyahRef = useRef<string | null>(null);
  const lastSyncedStudyAyahRef = useRef<AyahKey | null>(null);
  const tasmiStateRef = useRef<TasmiLiveState | null>(null);
  const tasmiStartedAtRef = useRef<number>(0);
  const tasmiStartingRef = useRef<boolean>(false);
  const tasmiAutoStopTimerRef = useRef<number | null>(null);
  const handleStopTasmiRef = useRef<() => Promise<void>>(async () => {});
  const wordLookupRef = useRef<WordLookupFn>(EMPTY_WORD_LOOKUP);
  const mountedRef = useRef(true);
  type ModalParent =
    | "settings"
    | "tasmi"
    | "tilawah"
    | "study"
    | { kind: "ayah"; selected: { ayah: AyahKey; rect: DOMRect } };
  const modalReturnStackRef = useRef<ModalParent[]>([]);

  const clearModalReturn = useCallback(() => {
    modalReturnStackRef.current = [];
  }, []);

  const openChildFrom = useCallback((parent: ModalParent, openFn: () => void) => {
    modalReturnStackRef.current.push(parent);
    openFn();
  }, []);

  const closeChildModal = useCallback((closeFn: () => void) => {
    closeFn();
    const returnTo = modalReturnStackRef.current.pop();
    if (!returnTo) return;
    if (returnTo === "settings") {
      setSettingsOpen(true);
    } else if (returnTo === "tasmi") {
      setTasmiSheetOpen(true);
    } else if (returnTo === "tilawah") {
      setTilawahSheetOpen(true);
    } else if (returnTo === "study") {
      setStudyOpen(true);
    } else if (returnTo.kind === "ayah") {
      setSelected(returnTo.selected);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = audioController.subscribe(setAudioState);
    return () => {
      mountedRef.current = false;
      unsubscribe();
      tilawaAbortRef.current?.abort();
      promptAbortRef.current?.abort();
      if (promptAudioRef.current) {
        promptAudioRef.current.onended = null;
        promptAudioRef.current.onerror = null;
        promptAudioRef.current.pause();
        promptAudioRef.current.src = "";
        promptAudioRef.current = null;
      }
      if (peekTimerRef.current !== null) window.clearTimeout(peekTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
      audioController.dispose();
      quranApi.dispose();
      tilawaController.dispose();
    };
  }, [audioController, quranApi, tilawaController]);

  const localizedSurahs = useMemo(
    () =>
      catalog.surahs.map((s) => ({
        ...s,
        name: getSurahDisplayName(s, userData.settings.language),
      })),
    [userData.settings.language],
  );

  const localizedCatalog = useMemo<Catalog>(
    () => ({ ...catalog, surahs: localizedSurahs }),
    [localizedSurahs],
  );

  const surahByNumber = useMemo(() => {
    const map = new Map<number, Catalog["surahs"][number]>();
    for (const s of localizedSurahs) map.set(s.number, s);
    return map;
  }, [localizedSurahs]);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const toastSwipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const showToast = useCallback((message: string, options?: { persistent?: boolean }) => {
    const persistent = options?.persistent === true;
    setToast({ message, persistent });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (!persistent) {
      const durationMs = Math.min(7500, Math.max(4000, 2600 + message.length * 45));
      toastTimerRef.current = window.setTimeout(() => setToast(null), durationMs);
    }
  }, []);

  const trApp = useCallback(
    (id: string, en: string) => (userDataRef.current.settings.language === "en" ? en : id),
    [],
  );

  const persistUser = useCallback(
    (promise: Promise<UserData>) => {
      void promise
        .then((next) => {
          if (mountedRef.current) setUserData(next);
        })
        .catch(() => {
          if (mountedRef.current) showToast(trApp("Gagal menyimpan data lokal", "Failed to save local data"));
        });
    },
    [showToast, trApp],
  );

  useEffect(() => {
    userDataRef.current = userData;
  }, [userData]);

  const executeSync = useCallback(
    async (cfg: SyncConfig, data: UserData, silent: boolean) => {
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      if (!silent) {
        setSyncing(true);
        setSyncError(null);
      }
      try {
        const result = await syncUserData({
          code: cfg.code,
          workerUrl: cfg.workerUrl,
          localData: data,
        });
        if (!mountedRef.current) return;
        // Merge into what is stored now, so a change made while the request was
        // in flight (e.g. removing a bookmark) is not overwritten.
        const saved = await userStore.replaceWith((current) => mergeUserData(current, result.merged));
        skipNextAutoSyncRef.current = true;
        setUserData(saved);
        setCurrentPage(saved.lastPage);
        audioController.setReciter(saved.settings.reciterId);

        const nextCfg: SyncConfig = { ...cfg, lastSyncedAt: result.updatedAt };
        setSyncConfig(nextCfg);
        await platform.kvSet(SYNC_CONFIG_KEY, JSON.stringify(nextCfg));
        if (!silent) {
          showToast(
            result.pulled
              ? trApp("Data tersinkron antar perangkat", "Data synced across devices")
              : trApp("Data terunggah ke sync", "Data uploaded to sync"),
          );
        }
      } catch (err) {
        if (!mountedRef.current) return;
        const message =
          err instanceof Error ? err.message : trApp("Gagal menyinkronkan data.", "Failed to sync data.");
        if (!silent) setSyncError(message);
      } finally {
        syncInFlightRef.current = false;
        if (mountedRef.current && !silent) setSyncing(false);
      }
    },
    [userStore, audioController, platform, showToast, trApp],
  );

  // Google sends the browser back to /auth/callback after "Sign in with Google". Take the URL once
  // and put the address back to the app's root before anything else reads it. The Android app gets
  // the answer as the kafi:// link it was opened with instead.
  const googleCallbackRef = useRef<URL | null>(null);
  const googleCallbackTakenRef = useRef(false);
  if (!googleCallbackTakenRef.current && typeof window !== "undefined") {
    googleCallbackTakenRef.current = true;
    try {
      const here = new URL(window.location.href);
      if (isGoogleCallback(here)) {
        googleCallbackRef.current = here;
        window.history.replaceState({}, "", "/");
      } else {
        googleCallbackRef.current = takeAppAuthReturn();
      }
    } catch {
      // ignore
    }
  }

  /** Trades Google's answer for the account's sync code, then syncs with it. */
  const finishGoogleSignIn = useCallback(
    (googleReturn: URL, cfg: SyncConfig | null, data: UserData) => {
      setSyncOpen(true);
      setSyncing(true);
      setSyncError(null);
      const workerUrl = cfg?.workerUrl || DEFAULT_SYNC_WORKER_URL;
      void completeGoogleSignIn(googleReturn, workerUrl, cfg?.code ?? null)
        .then(({ syncCode, email }) => {
          setSyncing(false);
          return executeSync({ code: syncCode, workerUrl, googleEmail: email }, data, false);
        })
        .catch((err: unknown) => {
          if (!mountedRef.current) return;
          setSyncing(false);
          setSyncError(err instanceof Error ? err.message : String(err));
          if (cfg) setSyncConfig(cfg);
        });
    },
    [executeSync],
  );

  // The Android app was already open when the browser handed Google's answer back to it.
  const syncConfigRef = useRef<SyncConfig | null>(null);
  syncConfigRef.current = syncConfig;
  useEffect(() => {
    if (typeof window === "undefined") return;
    const w = window as unknown as { __kafiAuthReturn?: () => void };
    w.__kafiAuthReturn = () => {
      const url = takeAppAuthReturn();
      if (url) finishGoogleSignIn(url, syncConfigRef.current, userDataRef.current);
    };
    return () => {
      w.__kafiAuthReturn = undefined;
    };
  }, [finishGoogleSignIn]);

  // Open Halaqah modal automatically when launched from an invite link (?halaqah=HLQ-XXXX-XXXX)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const code = parseHalaqahInviteFromSearch(window.location.search);
    if (!code) return;
    setHalaqahInviteCode(code);
    setHalaqahOpen(true);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("halaqah");
      window.history.replaceState({}, "", url.toString());
    } catch {
      // Ignore history API restrictions
    }
  }, []);

  // Load persisted user data & sync config on mount
  useEffect(() => {
    let active = true;
    void Promise.all([userStore.load(), platform.kvGet(SYNC_CONFIG_KEY).catch(() => null)])
      .then(([loaded, rawSync]) => {
        if (!active) return;
        userDataRef.current = loaded;
        setUserData(loaded);
        setCurrentPage(loaded.lastPage);
        audioController.setReciter(loaded.settings.reciterId);

        const cfg = parseSyncConfig(rawSync);
        const googleReturn = googleCallbackRef.current;
        if (googleReturn) {
          googleCallbackRef.current = null;
          finishGoogleSignIn(googleReturn, cfg, loaded);
          return;
        }
        if (cfg) {
          setSyncConfig(cfg);
          if (typeof navigator === "undefined" || navigator.onLine !== false) {
            void executeSync(cfg, loaded, true);
          }
        }
      })
      .catch(() => {
        if (active) showToast(trApp("Gagal memuat data lokal", "Failed to load local data"));
      });
    return () => {
      active = false;
    };
  }, [userStore, platform, audioController, showToast, executeSync, finishGoogleSignIn, trApp]);

  // Debounced background sync whenever local userData changes while connected
  useEffect(() => {
    if (!syncConfig || !userData.updatedAt) return;
    if (skipNextAutoSyncRef.current) {
      skipNextAutoSyncRef.current = false;
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      void executeSync(syncConfig, userDataRef.current, true);
    }, 4000);
    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [syncConfig, userData.updatedAt, executeSync]);

  // Sync theme attribute on <html>
  useEffect(() => {
    // Black is dark mode with a true-black page: every dark style applies, data-amoled lowers the floor.
    const theme = userData.settings.theme;
    const root = document.documentElement;
    root.dataset.theme = theme === "black" ? "dark" : theme;
    if (theme === "black") root.dataset.amoled = "";
    else delete root.dataset.amoled;
  }, [userData.settings.theme]);

  // Track viewport width for responsive Auto spread
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const readingMode = userData.settings.readingMode;
  const flowMode = readingMode !== "mushaf";
  const scrollMode = userData.settings.pageNav !== "swipe";
  const effectiveSpread =
    flowMode || scrollMode
      ? "single"
      : resolveEffectiveSpread(userData.settings.spreadMode, viewportWidth);
  const { rightPage, leftPage } = getVisiblePages(currentPage, effectiveSpread);

  const rightPageEntry = mushafMap.pages[rightPage - 1];
  const leftPageEntry = leftPage ? mushafMap.pages[leftPage - 1] : null;

  // Resolve image URLs for visible pages without cancelling in-flight sibling loads
  useEffect(() => {
    const pagesToLoad = leftPage ? [rightPage, leftPage] : [rightPage];
    for (const p of pagesToLoad) {
      if (requestedPagesRef.current.has(p)) continue;
      requestedPagesRef.current.add(p);
      void platform
        .getPageImageUrl(p)
        .then((url) => {
          if (!mountedRef.current) return;
          setPageUrls((prev) => (prev[p] ? prev : { ...prev, [p]: url }));
        })
        .catch(() => {
          requestedPagesRef.current.delete(p);
        });
    }
  }, [rightPage, leftPage, platform]);

  const handleRetryPage = useCallback(
    (page: number) => {
      requestedPagesRef.current.delete(page);
      requestedPagesRef.current.add(page);
      void platform
        .getPageImageUrl(page)
        .then((url) => {
          if (!mountedRef.current) return;
          setPageUrls((prev) => ({ ...prev, [page]: url }));
        })
        .catch(() => {
          requestedPagesRef.current.delete(page);
        });
    },
    [platform],
  );

  // Clear temporary Hifz peeks and selection when navigating pages, while preserving an explicit jump target
  useEffect(() => {
    setSelected(null);
    setRevealedSet(new Set());
    setPeekedAyah(null);
    const pending = pendingLocatedAyahRef.current;
    if (pending) {
      pendingLocatedAyahRef.current = null;
      setLastSelectedAyah(pending);
      return;
    }
    setLastSelectedAyah(null);
    setLocatedAyah(null);
  }, [rightPage, leftPage]);

  useEffect(() => {
    return () => {
      if (locatedTimerRef.current !== null) {
        window.clearTimeout(locatedTimerRef.current);
      }
    };
  }, []);

  const navigateToPage = useCallback(
    (page: number) => {
      const clamped = clampPage(page);
      setCurrentPage(clamped);
      persistUser(userStore.setLastPage(clamped));
    },
    [userStore, persistUser],
  );

  const getPagesForAyah = useCallback(
    (ayah: AyahKey): number[] => {
      const qcfPages = ayahPages?.get(ayah);
      if (qcfPages && qcfPages.length > 0) return qcfPages;
      const fallback = mushafMap.ayahToPage[ayah];
      return fallback ? [fallback] : [];
    },
    [ayahPages],
  );

  const resolveFollowPage = useCallback(
    (ayah: AyahKey, activeWordZeroBased: number | null): number | null => {
      const { surah: s, ayah: a } = parseAyahKey(ayah);
      const visiblePages = leftPage !== null ? [rightPage, leftPage] : [rightPage];
      const maxVisiblePage = leftPage ?? rightPage;
      const minVisiblePage = rightPage;

      // Inspect actual loaded QVP (1441H) pages first so multi-page ayahs and 1441H page
      // boundaries flip immediately when the active glyph crosses onto the neighboring page.
      let anyQvpLoaded = false;
      let minWordOnVisible = Infinity;
      let maxWordOnVisible = -1;
      for (const p of visiblePages) {
        const qp = qvpLoader.peekPage(p);
        if (!qp) continue;
        anyQvpLoaded = true;
        for (const w of qp.words) {
          if (w.surah === s && w.ayah === a) {
            const pos = Math.max(0, w.word - 1);
            if (pos < minWordOnVisible) minWordOnVisible = pos;
            if (pos > maxWordOnVisible) maxWordOnVisible = pos;
          }
        }
      }

      if (anyQvpLoaded) {
        if (maxWordOnVisible >= 0) {
          if (activeWordZeroBased !== null) {
            if (activeWordZeroBased > maxWordOnVisible) {
              const nextPage = clampPage(maxVisiblePage + 1);
              if (nextPage !== maxVisiblePage) {
                const nextQvp = qvpLoader.peekPage(nextPage);
                const continuesOnNext = nextQvp
                  ? nextQvp.words.some((w) => w.surah === s && w.ayah === a)
                  : getPagesForAyah(ayah).includes(nextPage);
                if (continuesOnNext) {
                  return nextPage;
                }
              }
            }
            if (activeWordZeroBased < minWordOnVisible) {
              const prevPage = clampPage(minVisiblePage - 1);
              if (prevPage !== minVisiblePage) {
                const prevQvp = qvpLoader.peekPage(prevPage);
                const continuesOnPrev = prevQvp
                  ? prevQvp.words.some((w) => w.surah === s && w.ayah === a)
                  : getPagesForAyah(ayah).includes(prevPage);
                if (continuesOnPrev) {
                  return prevPage;
                }
              }
            }
          }
          return null;
        }
        // Ayah is not on the visible QVP spread: check adjacent QVP pages before falling back.
        const nextQvp = qvpLoader.peekPage(maxVisiblePage + 1);
        if (nextQvp?.words.some((w) => w.surah === s && w.ayah === a)) {
          return clampPage(maxVisiblePage + 1);
        }
        const prevQvp = qvpLoader.peekPage(minVisiblePage - 1);
        if (prevQvp?.words.some((w) => w.surah === s && w.ayah === a)) {
          return clampPage(minVisiblePage - 1);
        }
      }

      const pages = getPagesForAyah(ayah);
      const isVisible = pages.includes(rightPage) || (leftPage !== null && pages.includes(leftPage));
      if (!isVisible && pages[0]) {
        return pages[0];
      }
      return null;
    },
    [qvpLoader, rightPage, leftPage, getPagesForAyah],
  );

  // Auto-turn mushaf page when active playing ayah or spoken glyph moves outside the visible spread
  useEffect(() => {
    if (!audioState.currentAyah) {
      lastAutoTurnAyahRef.current = null;
      return;
    }
    if (!audioState.isPlaying && !audioState.isLoading) return;
    const wordIdx = playingWordRange ? playingWordRange[0] : null;
    const targetPage = resolveFollowPage(audioState.currentAyah, wordIdx);
    const turnKey = `${audioState.currentAyah}:${targetPage ?? "stay"}`;
    if (targetPage === null) {
      lastAutoTurnAyahRef.current = `${audioState.currentAyah}:stay`;
      return;
    }
    if (lastAutoTurnAyahRef.current === turnKey) return;
    lastAutoTurnAyahRef.current = turnKey;
    navigateToPage(targetPage);
  }, [
    audioState.currentAyah,
    audioState.isPlaying,
    audioState.isLoading,
    playingWordRange,
    resolveFollowPage,
    navigateToPage,
  ]);

  // Auto-turn mushaf page when active Tasmi' / Tilawah ayah or read-along glyph moves outside visible spread
  useEffect(() => {
    const tasmiAyah = tasmiActive ? tasmiState?.activeAyah ?? null : null;
    if (!tasmiAyah) {
      lastTasmiTurnAyahRef.current = null;
      return;
    }
    const activeWord = tasmiState?.activeWord;
    const wordIdx =
      activeWord && `${activeWord.surah}:${activeWord.ayah}` === tasmiAyah
        ? Math.max(0, activeWord.word - 1)
        : null;
    const targetPage = resolveFollowPage(tasmiAyah, wordIdx);
    const turnKey = `${tasmiAyah}:${targetPage ?? "stay"}`;
    if (targetPage === null) {
      lastTasmiTurnAyahRef.current = `${tasmiAyah}:stay`;
      return;
    }
    if (lastTasmiTurnAyahRef.current === turnKey) return;
    lastTasmiTurnAyahRef.current = turnKey;
    navigateToPage(targetPage);
  }, [
    tasmiActive,
    tasmiState?.activeAyah,
    tasmiState?.activeWord,
    resolveFollowPage,
    navigateToPage,
  ]);

  // Load word-level audio timing segments for the currently playing surah & reciter
  const wordAudioHighlight = userData.settings.wordAudioHighlight;
  const playingSurahNum = audioState.currentAyah ? parseAyahKey(audioState.currentAyah).surah : null;
  useEffect(() => {
    if (!playingSurahNum || !wordAudioHighlight) {
      setSurahSegments(null);
      return;
    }
    let live = true;
    setSurahSegments(null);
    const reciter = reciterById.get(audioState.reciterId);
    if (isGaplessReciter(reciter)) {
      gaplessAudio.loadRecitationTimings(reciter.mp3quranId).then(
        (all) => {
          if (!live) return;
          const surahTimings = all.get(playingSurahNum);
          setSurahSegments(surahTimings && surahTimings.wordSegments.size > 0 ? surahTimings.wordSegments : null);
        },
        () => undefined,
      );
    } else {
      segmentLoader.load(audioState.reciterId, playingSurahNum).then(
        (map) => {
          if (live) setSurahSegments(map);
        },
        () => undefined,
      );
    }
    return () => {
      live = false;
    };
  }, [segmentLoader, gaplessAudio, reciterById, audioState.reciterId, playingSurahNum, wordAudioHighlight]);

  // Sync per-glyph highlight with audio.currentTime while playing
  useEffect(() => {
    const ayah = audioState.currentAyah;
    const segments =
      wordAudioHighlight && audioState.isPlaying && !audioState.isBismillah && ayah
        ? surahSegments?.get(ayah)
        : null;
    if (!segments || segments.length === 0) {
      setPlayingWordRange(null);
      return;
    }

    let rafId = 0;
    const tick = () => {
      const next = findActiveWordRange(segments, audioController.getCurrentTimeMs());
      setPlayingWordRange((prev) =>
        prev?.[0] === next?.[0] && prev?.[1] === next?.[1] ? prev : next,
      );
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    wordAudioHighlight,
    audioState.isPlaying,
    audioState.isBismillah,
    audioState.currentAyah,
    surahSegments,
    audioController,
  ]);

  // Temporarily disabled while focusing on core Tilawah/Hafalan flow; restore via userData.settings.teacherMode when needed.
  const teacherMode = false;
  const lastTeacherActiveRef = useRef(false);
  const lastTeacherMistakeCountRef = useRef(0);
  useEffect(() => {
    const active = tasmiActive && teacherMode;
    const wasActive = lastTeacherActiveRef.current;
    lastTeacherActiveRef.current = active;
    if (active && !wasActive) {
      lastTeacherMistakeCountRef.current = tasmiState?.confirmedMistakes.length ?? 0;
      void teacherController.greet();
    } else if (!active && wasActive) {
      lastTeacherMistakeCountRef.current = 0;
      teacherController.stop();
    }
  }, [tasmiActive, teacherMode, tasmiState?.confirmedMistakes.length, teacherController]);

  useEffect(() => {
    if (!tasmiActive || !teacherMode || !tasmiState) return;
    const count = tasmiState.confirmedMistakes.length;
    if (count <= lastTeacherMistakeCountRef.current) return;
    lastTeacherMistakeCountRef.current = count;
    const latest = tasmiState.confirmedMistakes[count - 1];
    if (!latest) return;
    const kindMap: Record<string, TeacherMistakeKind> = {
      heard_vowel: "haraka",
      heard_length: "maddShort",
      heard_madd: "maddShort",
      heard_qalqalah: "qalqalah",
      heard_letter: "word",
      heard_word: "word",
      heard_shadda: "haraka",
      omitted_word: "skipped",
      skipped_passage: "skipped",
    };
    const kind: TeacherMistakeKind = kindMap[latest.errorClass] ?? "word";
    void teacherController.handleMistakeHold({
      surah: latest.surah,
      ayah: latest.ayah,
      word: latest.word ?? 1,
      kind,
    });
  }, [tasmiActive, teacherMode, tasmiState, teacherController]);

  // Sync open StudyDrawer only when active playing ayah actually changes
  useEffect(() => {
    if (!audioState.currentAyah) {
      lastSyncedStudyAyahRef.current = null;
      return;
    }
    if (audioState.currentAyah === lastSyncedStudyAyahRef.current) return;
    lastSyncedStudyAyahRef.current = audioState.currentAyah;
    if (studyOpen) {
      setStudyAyah(audioState.currentAyah);
    }
  }, [studyOpen, audioState.currentAyah]);

  const fallbackAyah = useMemo<AyahKey>(() => {
    const printedFirst = glyphAyahs[rightPage]?.[0];
    if (printedFirst) return printedFirst;
    const first = rightPageEntry.ayahs[0];
    return first ? (`${first.surah}:${first.ayah}` as AyahKey) : "1:1";
  }, [glyphAyahs, rightPage, rightPageEntry]);

  const isAyahOnVisiblePages = useCallback(
    (ayah: AyahKey | null): boolean => {
      if (!ayah) return false;
      const rightPrinted = glyphAyahs[rightPage];
      const leftPrinted = leftPage ? glyphAyahs[leftPage] : undefined;
      if (rightPrinted || leftPrinted) {
        return Boolean(rightPrinted?.includes(ayah) || leftPrinted?.includes(ayah));
      }
      const p = mushafMap.ayahToPage[ayah];
      return p === rightPage || (leftPage !== null && p === leftPage);
    },
    [glyphAyahs, rightPage, leftPage],
  );

  // Free recitation always reads along; declared Tasmi' follows the ribbon toggle.
  const readAlongOn = tasmiState?.mode === "free" || userData.settings.tasmiReadAlong;
  const tasmiLiveAyah: AyahKey | null =
    tasmiActive && tasmiState?.activeWord
      ? `${tasmiState.activeWord.surah}:${tasmiState.activeWord.ayah}`
      : tasmiActive
        ? (tasmiState?.activeAyah ?? null)
        : null;
  const tasmiLiveWordRange = useMemo<[number, number] | null>(() => {
    if (!tasmiActive || !readAlongOn || !tasmiState?.activeWord) return null;
    const w = Math.max(0, tasmiState.activeWord.word - 1);
    return [w, w + 1];
  }, [tasmiActive, readAlongOn, tasmiState?.activeWord?.surah, tasmiState?.activeWord?.ayah, tasmiState?.activeWord?.word]);
  const effectivePlayingWordRange = tasmiActive ? tasmiLiveWordRange : playingWordRange;
  const effectivePlayingAyah =
    playingAyah ??
    (tasmiActive
      ? (tasmiLiveAyah ?? kuttabRibbon?.ayah ?? errorDrill?.ayah ?? randomPrompt?.ayah ?? null)
      : // Only while it sounds: a paused ayah's tint would read as a second, stray highlight.
        audioState.isPlaying || audioState.isLoading || audioState.isTalaqqiPause
        ? audioState.currentAyah
        : null);
  const isAudioOnVisiblePage = isAyahOnVisiblePages(audioState.currentAyah);

  const playTargetAyah = useMemo<AyahKey>(() => {
    const picked = selected?.ayah ?? (isAyahOnVisiblePages(lastSelectedAyah) ? lastSelectedAyah : null);
    let candidate: AyahKey =
      picked ?? (isAudioOnVisiblePage && audioState.currentAyah ? audioState.currentAyah : fallbackAyah);

    if (audioState.scope.kind === "custom" && audioState.scope.from && audioState.scope.to) {
      const inRange =
        compareAyahKeys(candidate, audioState.scope.from) >= 0 &&
        compareAyahKeys(candidate, audioState.scope.to) <= 0;
      if (!inRange) candidate = audioState.scope.from;
    }
    return candidate;
  }, [
    selected?.ayah,
    lastSelectedAyah,
    isAyahOnVisiblePages,
    isAudioOnVisiblePage,
    audioState.currentAyah,
    audioState.scope,
    fallbackAyah,
  ]);

  const activeAyah: AyahKey =
    playingAyah ??
    (tasmiActive ? (tasmiState?.activeAyah ?? null) : null) ??
    (audioState.isPlaying || audioState.isLoading || audioState.isTalaqqiPause
      ? (audioState.currentAyah ?? playTargetAyah)
      : playTargetAyah);
  const activeSurahNum = parseAyahKey(activeAyah).surah;
  const activeSurah = surahByNumber.get(activeSurahNum);

  const ensureWordLookup = useCallback(async () => {
    if (wordLookupRef.current !== EMPTY_WORD_LOOKUP) return wordLookupRef.current;
    try {
      const fn = await loadWordLookup();
      wordLookupRef.current = fn;
      if (mountedRef.current) setWordLookup(() => fn);
      return fn;
    } catch {
      return EMPTY_WORD_LOOKUP;
    }
  }, []);

  const handlePlayAyah = useCallback(
    (ayah: AyahKey, options?: { singleAyah?: boolean }) => {
      setLastSelectedAyah(ayah);
      if (onPlayAyah) {
        onPlayAyah(ayah);
        return;
      }
      const { surah, ayah: ayahNum } = parseAyahKey(ayah);
      // Starting a surah from its first ayah recites the bismillah first, as playback does when it
      // moves on into a new surah. Al-Fatihah counts it as its first ayah; At-Tawbah has none.
      const single = options?.singleAyah === true;
      const withBismillah = !single && ayahNum === 1 && surah !== 1 && surah !== 9;
      void audioController.playAyah(surah, ayahNum, withBismillah, single);
    },
    [onPlayAyah, audioController],
  );

  // Once playback is under way, the ayah that started it has been used: forget it, so play after a
  // pause resumes where the recitation stopped instead of jumping back to where it began. An ayah
  // tapped after that still wins.
  useEffect(() => {
    if (audioState.isPlaying && audioState.currentAyah) setLastSelectedAyah(null);
  }, [audioState.isPlaying, audioState.currentAyah]);

  const handleTogglePlay = useCallback(() => {
    if (audioState.isPlaying || audioState.isLoading || audioState.isTalaqqiPause) {
      audioController.togglePlay();
      return;
    }
    if (audioState.currentAyah && playTargetAyah === audioState.currentAyah) {
      audioController.togglePlay();
    } else {
      handlePlayAyah(playTargetAyah);
    }
  }, [
    audioState.isPlaying,
    audioState.isLoading,
    audioState.isTalaqqiPause,
    audioState.currentAyah,
    playTargetAyah,
    audioController,
    handlePlayAyah,
  ]);

  const handleTurnPage = useCallback(
    (direction: "next" | "prev") => {
      const target = turnPage(currentPage, direction, effectiveSpread);
      if (target !== currentPage) {
        navigateToPage(target);
      }
    },
    [currentPage, effectiveSpread, navigateToPage],
  );

  const handleJumpToAyah = useCallback(
    (ayah: AyahKey, opts?: { fromVoice?: boolean }) => {
      clearModalReturn();
      const targetPage = getPagesForAyah(ayah)[0];
      const alreadyVisible =
        targetPage !== undefined &&
        (targetPage === rightPage || (leftPage !== null && targetPage === leftPage));

      setSelected(null);
      setLastSelectedAyah(ayah);
      setLocatedAyah(ayah);
      if (locatedTimerRef.current !== null) {
        window.clearTimeout(locatedTimerRef.current);
      }
      locatedTimerRef.current = window.setTimeout(() => {
        setLocatedAyah((prev) => (prev === ayah ? null : prev));
        locatedTimerRef.current = null;
      }, 7000);

      if (targetPage && !alreadyVisible) {
        pendingLocatedAyahRef.current = ayah;
        navigateToPage(targetPage);
      } else {
        pendingLocatedAyahRef.current = null;
      }

      if (opts?.fromVoice) {
        const { surah, ayah: ayahNum } = parseAyahKey(ayah);
        const sName = surahByNumber.get(surah)?.name ?? `Surah ${surah}`;
        showToast(
          userData.settings.language === "en"
            ? `Found: ${sName} : ${ayahNum}`
            : `Ditemukan: ${sName} : ${ayahNum}`,
        );
      }
    },
    [
      getPagesForAyah,
      rightPage,
      leftPage,
      navigateToPage,
      surahByNumber,
      showToast,
      userData.settings.language,
    ],
  );

  const handleChangeSpreadMode = useCallback(
    (spreadMode: SpreadMode) => {
      persistUser(userStore.updateSettings({ spreadMode }));
    },
    [userStore, persistUser],
  );

  const handleChangeTheme = useCallback(
    (theme: ThemeMode) => {
      persistUser(userStore.updateSettings({ theme }));
    },
    [userStore, persistUser],
  );

  const handleChangeLanguage = useCallback(
    (language: AppLanguage) => {
      const patch: Partial<AppSettings> = { language };
      if (language === "en") {
        if (userData.settings.translationId === 33) patch.translationId = 20;
        if (userData.settings.tafsirId === "equran-id") patch.tafsirId = "169";
      } else {
        if (userData.settings.translationId === 20) patch.translationId = 33;
        if (userData.settings.tafsirId === "169") patch.tafsirId = "equran-id";
      }
      persistUser(userStore.updateSettings(patch));
    },
    [userData.settings.translationId, userData.settings.tafsirId, userStore, persistUser],
  );

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = userData.settings.language;
    }
  }, [userData.settings.language]);

  const handleChangeReciter = useCallback(
    (reciterId: string) => {
      audioController.setReciter(reciterId);
      persistUser(userStore.updateSettings({ reciterId }));
    },
    [audioController, userStore, persistUser],
  );

  const handleChangeTranslation = useCallback(
    (translationId: number) => {
      persistUser(userStore.updateSettings({ translationId }));
    },
    [userStore, persistUser],
  );

  const handleChangeTafsir = useCallback(
    (tafsirId: string) => {
      persistUser(userStore.updateSettings({ tafsirId }));
    },
    [userStore, persistUser],
  );

  const handleChangeScope = useCallback(
    (scope: PlaybackScope) => audioController.setScope(scope),
    [audioController],
  );

  const handleToggleTalaqqi = useCallback(
    (enabled: boolean) => {
      audioController.setTalaqqi(enabled);
      if (enabled) {
        showToast(
          trApp(
            "Talaqqi aktif — audio jeda otomatis tiap ayat untuk menirukan",
            "Talaqqi on — audio pauses after each ayah for you to repeat",
          ),
        );
      }
    },
    [audioController, showToast, trApp],
  );

  // Talaqqi turns: the Tasmi' engine listens to each pause, for that ayah only.
  const engineBusyRef = useRef(false);
  engineBusyRef.current = tasmiActive || tasmiStarting;
  const talaqqiCheck = useTalaqqiCheck({
    audioController,
    engine: tilawaController,
    enabled: audioState.talaqqi && userData.settings.talaqqiCheck,
    engineBusy: () => engineBusyRef.current,
    engineSaved: async () => {
      if (userDataRef.current.settings.tasmiEngine === "tajweedformer" && tajweedController) {
        return tajweedController.model.isSaved();
      }
      const keys = await tilawaStorage.keys().catch(() => [] as string[]);
      return keys.length > 0;
    },
    ensureWordLookup,
    onNotice: (_message, kind) =>
      showToast(
        kind === "no-engine"
          ? trApp(
              "Untuk menyimak giliranmu, unduh mesin Tasmi' dulu di Pengaturan → Data dan offline",
              "To listen to your turn, download the Tasmi' engine first in Settings → Data and offline",
            )
          : trApp("Mikrofon belum bisa dipakai. Talaqqi tetap jalan tanpa menyimak.", "The microphone isn't available. Talaqqi carries on without listening."),
      ),
  });
  const [talaqqiReportOpen, setTalaqqiReportOpen] = useState(false);
  const talaqqiRunning = audioState.talaqqi && (audioState.isPlaying || audioState.isLoading || audioState.isTalaqqiPause);

  const handleChangeHifzBlurLevel = useCallback(
    (hifzBlurLevel: HifzBlurLevel) => {
      persistUser(userStore.updateSettings({ hifzBlurLevel }));
    },
    [userStore, persistUser],
  );

  const downloadAudioApi = useMemo(
    () => ({
      downloadSurahAudio: async (
        folder: string,
        surah: number,
        ayahCount: number,
        onProgress: (done: number, total: number) => void,
        signal?: AbortSignal,
      ) => {
        const reciter = reciterById.get(folder);
        if (isGaplessReciter(reciter)) {
          await gaplessAudio.downloadSurah(reciter, surah, signal, (loaded, total) => {
            const done = total > 0 ? Math.min(ayahCount, Math.round((loaded / total) * ayahCount)) : 0;
            onProgress(done, ayahCount);
          });
          onProgress(ayahCount, ayahCount);
          return;
        }
        await quranApi.downloadSurahAudio(folder, surah, ayahCount, onProgress, signal);
      },
    }),
    [quranApi, gaplessAudio, reciterById],
  );

  const downloads = useAudioDownloads({
    platform,
    api: downloadAudioApi,
    surahs: catalog.surahs,
    reciterId: audioState.reciterId,
    folder: reciterById.get(audioState.reciterId)?.subfolder ?? audioState.reciterId,
  });

  const segmentDownloads = useSegmentDownloads({
    platform,
    reciterId: audioState.reciterId,
  });

  const textDownloads = useTextDownloads({
    platform,
    api: quranApi,
    translations: catalog.translations,
    tafsirs: catalog.tafsirs,
  });

  const openDownloads = useCallback((tab: DownloadsTab = "audio") => {
    setDownloadsTab(tab);
    setDownloadsOpen(true);
  }, []);

  // One tap on the player's button saves the surah being read; when it is saved or already
  // downloading, the same button opens the download screen to manage it.
  const handleDockDownload = useCallback(() => {
    if (!activeSurah) return;
    const saved = isSurahComplete(downloads.status?.bySurah.get(activeSurah.number));
    const downloading = downloads.state.phase !== "idle";
    if (saved || downloading) {
      clearModalReturn();
      openDownloads("audio");
      return;
    }
    downloads.start([activeSurah.number]);
  }, [activeSurah, downloads, openDownloads, clearModalReturn]);

  // Tell the reader when a text download finishes.
  const prevTextSeqRef = useRef(0);
  useEffect(() => {
    const done = textDownloads.lastCompleted;
    if (!done || done.seq === prevTextSeqRef.current) return;
    prevTextSeqRef.current = done.seq;
    const label = done.kind === "tafsir" ? "Tafsir" : trApp("Terjemahan", "Translation");
    showToast(trApp(`${label} tersimpan offline`, `${label} saved offline`));
  }, [textDownloads.lastCompleted, showToast, trApp]);

  // Tell the reader when a download finishes.
  const previousPhaseRef = useRef(downloads.state.phase);
  useEffect(() => {
    const was = previousPhaseRef.current;
    previousPhaseRef.current = downloads.state.phase;
    if (was !== "running" || downloads.state.phase !== "idle") return;
    const done = downloads.state.finished;
    if (done.length === 1) {
      const name = surahByNumber.get(done[0])?.name;
      showToast(trApp(`${name ?? "Surah"} tersimpan offline`, `${name ?? "Surah"} saved offline`));
    } else if (done.length > 1) {
      showToast(trApp(`${done.length} surah tersimpan offline`, `${done.length} surahs saved offline`));
    }
  }, [downloads.state.phase, downloads.state.finished, surahByNumber, showToast, trApp]);

  const handleToggleHifzBlur = useCallback(() => {
    const next = !userData.settings.hifzBlur;
    setRevealedSet(new Set());
    persistUser(userStore.updateSettings({ hifzBlur: next }));
    if (next) {
      showToast(
        trApp(
          "Ayat disembunyikan — ketuk ayat untuk mengintip",
          "Ayahs hidden — tap an ayah to peek",
        ),
      );
    }
  }, [userData.settings.hifzBlur, userStore, persistUser, showToast, trApp]);

  const handleToggleWordTranslation = useCallback(() => {
    const next = !userData.settings.wordTranslation;
    persistUser(userStore.updateSettings({ wordTranslation: next }));
    if (next) {
      showToast(
        trApp(
          "Arti per kata aktif — ketuk kata untuk artinya, tekan lama untuk menu ayat",
          "Word translation on — tap a word for its meaning, hold for ayah menu",
        ),
      );
    }
  }, [userData.settings.wordTranslation, userStore, persistUser, showToast, trApp]);

  const handleToggleFocusMode = useCallback(() => {
    setFocusMode((prev) => {
      const next = !prev;
      if (next) {
        showToast(
          trApp(
            "Mode fokus — ketuk area kosong untuk kembali",
            "Focus mode — tap empty space to return",
          ),
        );
      }
      return next;
    });
  }, [showToast, trApp]);

  const handleToggleBookmark = useCallback(
    (ayah: AyahKey) => {
      persistUser(userStore.toggleBookmark(ayah));
    },
    [userStore, persistUser],
  );

  const handleSetHighlight = useCallback(
    (ayah: AyahKey, color: HighlightColor | null) => {
      persistUser(userStore.setHighlight(ayah, color));
    },
    [userStore, persistUser],
  );

  const handleSaveNote = useCallback(
    (ayah: AyahKey, text: string) => {
      persistUser(userStore.setNote(ayah, text));
    },
    [userStore, persistUser],
  );

  const handleOpenStudy = useCallback(
    (ayah: AyahKey) => {
      if (onOpenStudy) {
        onOpenStudy(ayah);
        return;
      }
      setStudyAyah(ayah);
      setStudyOpen(true);
    },
    [onOpenStudy],
  );

  // Tilawah and Tasmi' are the app's core features: introduce them once, a moment after launch.
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    platform
      .kvGet(TASMI_HINT_KEY)
      .then((seen) => {
        if (!seen && !cancelled) timer = window.setTimeout(() => setTasmiHint(true), 1800);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [platform]);

  const dismissTasmiHint = useCallback(() => {
    setTasmiHint(false);
    void platform.kvSet(TASMI_HINT_KEY, "1").catch(() => undefined);
  }, [platform]);

  // Warm the Tasmi' engine only when its sheet opens: loading the 8.5 MB reference, the ORT WASM and
  // the model right after launch froze the iPhone web app while the first page was still drawing.
  useEffect(() => {
    if (tasmiSheetOpen || tilawahSheetOpen) {
      void tilawaController.warmupIfCached();
    }
  }, [tasmiSheetOpen, tilawahSheetOpen, tilawaController]);

  // After the first mushaf page has settled, silently cache the Tilawa voice model bytes in the
  // background (no WASM boot, skips on Save-Data/2G/offline) so first-time Tilawah starts faster.
  useEffect(() => {
    let idleId: number | undefined;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const timer = window.setTimeout(() => {
      if (w.requestIdleCallback) {
        idleId = w.requestIdleCallback(() => {
          void tilawaController.prefetchModel?.();
        }, { timeout: 5000 });
      } else {
        void tilawaController.prefetchModel?.();
      }
    }, 4000);
    return () => {
      window.clearTimeout(timer);
      if (idleId !== undefined) w.cancelIdleCallback?.(idleId);
    };
  }, [tilawaController]);

  const handleOpenTasmi = useCallback(
    (ayah: AyahKey | null) => {
      clearModalReturn();
      if (onStartTasmi) {
        onStartTasmi(ayah ?? fallbackAyah);
        return;
      }
      setTasmiError(null);
      setTasmiInitialAyah(ayah);
      setTasmiSheetOpen(true);
    },
    [onStartTasmi, fallbackAyah, clearModalReturn],
  );

  const handleCancelModelLoad = useCallback(() => {
    tilawaAbortRef.current?.abort();
    tilawaAbortRef.current = null;
    tilawaController.releasePreparedMic?.();
    setModelLoading(null);
    setTasmiError(trApp("Unduhan model dibatalkan.", "Model download cancelled."));
  }, [trApp, tilawaController]);

  const getPromptAudio = useCallback((): HTMLAudioElement => {
    if (!promptAudioRef.current) {
      promptAudioRef.current = new Audio();
    }
    return promptAudioRef.current;
  }, []);

  /** Prime the reusable prompt audio element inside a user gesture so later automatic ayahs can play. */
  const unlockPromptAudio = useCallback(() => {
    const audio = getPromptAudio();
    try {
      audio.load();
    } catch {
      // Ignore environments without HTMLMediaElement.load
    }
  }, [getPromptAudio]);

  const stopPromptAudio = useCallback(() => {
    randomRoundSeqRef.current += 1;
    promptAbortRef.current?.abort();
    promptAbortRef.current = null;
    const audio = promptAudioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
    }
  }, []);

  const playSinglePromptAudio = useCallback(
    (url: string, speed: number, signal: AbortSignal): Promise<void> =>
      new Promise((resolve, reject) => {
        if (signal.aborted) {
          resolve();
          return;
        }
        // Reuse the same unlocked HTMLAudioElement across steps so browser/WebView autoplay
        // allows Ayah 2, 3, ... after mic turns without a new user gesture.
        const audio = getPromptAudio();
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.src = url;
        audio.playbackRate = speed;

        const cleanup = () => {
          audio.onended = null;
          audio.onerror = null;
          signal.removeEventListener("abort", onAbort);
        };
        const onAbort = () => {
          cleanup();
          audio.pause();
          resolve();
        };

        signal.addEventListener("abort", onAbort, { once: true });
        audio.onended = () => {
          cleanup();
          resolve();
        };
        audio.onerror = () => {
          cleanup();
          reject(new Error(trApp("Gagal memutar audio pemicu", "Failed to play prompt audio")));
        };
        void audio.play().catch((err) => {
          cleanup();
          reject(err);
        });
      }),
    [getPromptAudio, trApp],
  );

  const startTasmiSession = useCallback(
    async (
      mode: "free" | "memorization",
      passage: DeclaredPassage | null,
      enableBlur: boolean,
      kind: TasmiSessionKind = "murajaah",
    ) => {
      if (tasmiStartingRef.current) return;
      tasmiStartingRef.current = true;
      setTasmiStarting(true);
      claimMicSession();
      tilawaController.prepareMic?.(mode === "memorization");

      // Pause Murottal and any Uji Acak / Error Drill audio before activating Tasmi' mic
      stopPromptAudio();
      setRandomPool(null);
      setRandomPrompt(null);
      setErrorDrill(null);
      setKuttabSession(null);
      tasmiSessionKindRef.current = kind;
      tasmiPeekedAyahsRef.current = new Set();
      audioController.pause();
      setTasmiError(null);

      tilawaAbortRef.current?.abort();
      const abort = new AbortController();
      tilawaAbortRef.current = abort;

      // Close sheet immediately and show the live ribbon + blur so startup feels responsive.
      if (tasmiAutoStopTimerRef.current !== null) {
        window.clearTimeout(tasmiAutoStopTimerRef.current);
        tasmiAutoStopTimerRef.current = null;
      }
      const initial = createTasmiState(mode, passage);
      tasmiStateRef.current = initial;
      tasmiStartedAtRef.current = Date.now();
      setLastTasmiMistakes([]);
      setTasmiState(initial);
      setTasmiBlurEnabled(mode === "memorization" ? enableBlur : false);
      setPeekedAyah(null);
      setTasmiSheetOpen(false);
      setTilawahSheetOpen(false);
      if (passage) {
        const startPage = getPagesForAyah(`${passage.surah}:${passage.fromAyah}`)[0];
        if (startPage && startPage !== rightPage && startPage !== leftPage) {
          navigateToPage(startPage);
        }
      }

      try {
        const [lookup] = await Promise.all([
          ensureWordLookup(),
          tilawaController.ensureReady((progress) => {
            if (!mountedRef.current || abort.signal.aborted) return;
            setModelLoading(progress);
          }, abort.signal, mode === "memorization"),
        ]);

        if (!mountedRef.current || abort.signal.aborted) return;
        setModelLoading(null);

        const onEvent = (event: EngineEvent) => {
          if (!mountedRef.current) return;
          const base = tasmiStateRef.current ?? initial;
          const next = reduceTilawaEvent(base, event, lookup);
          tasmiStateRef.current = next;
          setTasmiState(next);
          if (
            mode === "memorization" &&
            tasmiAutoStopTimerRef.current === null &&
            isPassageCompleted(next, lookup)
          ) {
            tasmiAutoStopTimerRef.current = window.setTimeout(() => {
              tasmiAutoStopTimerRef.current = null;
              void handleStopTasmiRef.current();
            }, 900);
          }
        };

        if (mode === "free" && passage && tilawaController.startFollow) {
          await tilawaController.startFollow(passage, onEvent, {
            judge: Boolean(tajweedController) && userDataRef.current.settings.tilawahEngine === "tajweedformer",
          });
        } else if (mode === "free") {
          await tilawaController.startFree(onEvent);
        } else if (passage) {
          await tilawaController.startMemorization(passage, onEvent);
        }

        if (!mountedRef.current || abort.signal.aborted) return;
        setTasmiActive(true);
      } catch (err) {
        if (!mountedRef.current) return;
        setModelLoading(null);
        tasmiStateRef.current = null;
        setTasmiState(null);
        if (abort.signal.aborted) return;
        const message = err instanceof Error ? err.message : trApp("Gagal memulai Tasmi'.", "Failed to start Tasmi'.");
        if (mode === "free" && !passage) {
          // Tilawah started without its sheet, so its errors surface where the user is looking.
          showToast(message);
        } else if (mode === "free") {
          setTasmiError(message);
          setTilawahSheetOpen(true);
        } else {
          setTasmiError(message);
          setTasmiSheetOpen(true);
        }
      } finally {
        tasmiStartingRef.current = false;
        if (mountedRef.current) setTasmiStarting(false);
      }
    },
    [
      stopPromptAudio,
      audioController,
      ensureWordLookup,
      tilawaController,
      getPagesForAyah,
      rightPage,
      leftPage,
      navigateToPage,
      trApp,
      showToast,
    ],
  );

  // Tilawah opens its sheet: where to start, continue from the last session, and which engine follows.
  const handleOpenTilawah = useCallback(() => {
    clearModalReturn();
    setTasmiError(null);
    setTasmiSheetOpen(false);
    setTilawahSheetOpen(true);
  }, [clearModalReturn]);

  const startRandomChallenge = useCallback(
    async (challenge: RandomChallenge, pool: RandomPool, enableBlur: boolean) => {
      if (tasmiStartingRef.current) return;
      tasmiStartingRef.current = true;
      setTasmiStarting(true);
      claimMicSession();
      tilawaController.prepareMic?.(true);

      stopPromptAudio();
      const seq = randomRoundSeqRef.current;
      setErrorDrill(null);
      setKuttabSession(null);
      tasmiSessionKindRef.current = "murajaah";
      tasmiPeekedAyahsRef.current = new Set();
      audioController.pause();
      setTasmiError(null);

      tilawaAbortRef.current?.abort();
      const abort = new AbortController();
      tilawaAbortRef.current = abort;

      try {
        // Stop any active mic before reciting the prompt ayah so the mic doesn't hear the speaker.
        await tilawaController.stop().catch(() => {});

        const [lookup] = await Promise.all([
          ensureWordLookup(),
          tilawaController.ensureReady((progress) => {
            if (!mountedRef.current || abort.signal.aborted) return;
            setModelLoading(progress);
          }, abort.signal, true),
        ]);

        if (!mountedRef.current || abort.signal.aborted || seq !== randomRoundSeqRef.current) return;
        setModelLoading(null);

        const initial = createTasmiState("memorization", challenge.passage);
        tasmiStateRef.current = initial;
        tasmiStartedAtRef.current = Date.now();
        setLastTasmiMistakes([]);
        setRandomPool(pool);
        setRandomPrompt({ ayah: challenge.promptAyah, playing: true });
        setTasmiState(initial);
        setTasmiBlurEnabled(enableBlur);
        setPeekedAyah(null);
        setTasmiActive(true);
        setTasmiSheetOpen(false);

        const promptPage = mushafMap.ayahToPage[challenge.promptAyah];
        if (promptPage && promptPage !== rightPage && promptPage !== leftPage) {
          navigateToPage(promptPage);
        }

        // Release sheet busy lock now that the session is live on screen.
        tasmiStartingRef.current = false;
        setTasmiStarting(false);

        const promptAbort = new AbortController();
        promptAbortRef.current = promptAbort;
        const { surah: pSurah, ayah: pAyah } = parseAyahKey(challenge.promptAyah);
        const match = await resolvePromptAudio(
          pSurah,
          pAyah,
          audioState.reciterId,
          catalog.reciters,
          platform,
          quranApi,
          { signal: promptAbort.signal },
        );

        if (!mountedRef.current || promptAbort.signal.aborted || seq !== randomRoundSeqRef.current) {
          return;
        }

        if (match) {
          setRandomPrompt({
            ayah: challenge.promptAyah,
            playing: true,
            reciterName: match.reciter.name,
          });
          try {
            await playSinglePromptAudio(match.url, audioState.speed, promptAbort.signal);
          } catch {
            if (mountedRef.current && !promptAbort.signal.aborted && seq === randomRoundSeqRef.current) {
              showToast(
                trApp(
                  "Gagal memutar audio pemicu; lanjutkan bacaan",
                  "Failed to play prompt audio; continue reciting",
                ),
              );
            }
          }
        } else {
          showToast(
            trApp(
              "Audio pemicu tidak tersedia offline; lanjutkan bacaan",
              "Prompt audio unavailable offline; continue reciting",
            ),
          );
        }

        if (!mountedRef.current || promptAbort.signal.aborted || seq !== randomRoundSeqRef.current) {
          return;
        }

        setRandomPrompt({
          ayah: challenge.promptAyah,
          playing: false,
          reciterName: match?.reciter.name,
        });

        const onEvent = (event: EngineEvent) => {
          if (!mountedRef.current || seq !== randomRoundSeqRef.current) return;
          const base = tasmiStateRef.current ?? initial;
          const next = reduceTilawaEvent(base, event, lookup);
          tasmiStateRef.current = next;
          setTasmiState(next);
          if (
            tasmiAutoStopTimerRef.current === null &&
            isPassageCompleted(next, lookup)
          ) {
            tasmiAutoStopTimerRef.current = window.setTimeout(() => {
              tasmiAutoStopTimerRef.current = null;
              void handleStopTasmiRef.current();
            }, 900);
          }
        };

        await tilawaController.startMemorization(challenge.passage, onEvent);
      } catch (err) {
        if (!mountedRef.current || seq !== randomRoundSeqRef.current) return;
        setModelLoading(null);
        if (abort.signal.aborted) return;
        const message = err instanceof Error ? err.message : trApp("Gagal memulai Uji Acak.", "Failed to start Random Test.");
        setTasmiError(message);
        showToast(message);
      } finally {
        tasmiStartingRef.current = false;
        if (mountedRef.current) setTasmiStarting(false);
      }
    },
    [
      stopPromptAudio,
      audioController,
      tilawaController,
      ensureWordLookup,
      rightPage,
      leftPage,
      navigateToPage,
      audioState.reciterId,
      audioState.speed,
      platform,
      quranApi,
      playSinglePromptAudio,
      showToast,
      trApp,
    ],
  );

  const runDrillStep = useCallback(
    async (ayahs: AyahKey[], index: number, skipListen = false) => {
      const targetAyah = ayahs[index];
      if (!targetAyah) return;
      if (tasmiStartingRef.current) return;
      tasmiStartingRef.current = true;
      setTasmiStarting(true);

      stopPromptAudio();
      const seq = randomRoundSeqRef.current;
      setRandomPool(null);
      setRandomPrompt(null);
      setSummaryModal((prev) => ({ ...prev, open: false }));
      tasmiSessionKindRef.current = "murajaah";
      tasmiPeekedAyahsRef.current = new Set();
      audioController.pause();
      setTasmiError(null);

      tilawaAbortRef.current?.abort();
      const abort = new AbortController();
      tilawaAbortRef.current = abort;

      const { surah, ayah } = parseAyahKey(targetAyah);
      const passage: DeclaredPassage = { surah, fromAyah: ayah, toAyah: ayah };
      const totalLoops = 2;

      try {
        await tilawaController.stop().catch(() => {});

        const [lookup] = await Promise.all([
          ensureWordLookup(),
          tilawaController.ensureReady((progress) => {
            if (!mountedRef.current || abort.signal.aborted) return;
            setModelLoading(progress);
          }, abort.signal, true),
        ]);

        if (!mountedRef.current || abort.signal.aborted || seq !== randomRoundSeqRef.current) return;
        setModelLoading(null);

        const initial = createTasmiState("memorization", passage);
        tasmiStateRef.current = initial;
        tasmiStartedAtRef.current = Date.now();
        setLastTasmiMistakes([]);
        setTasmiState(initial);
        setPeekedAyah(null);
        setTasmiActive(true);
        setTasmiSheetOpen(false);

        const page = mushafMap.ayahToPage[targetAyah];
        if (page && page !== rightPage && page !== leftPage) {
          navigateToPage(page);
        }

        tasmiStartingRef.current = false;
        setTasmiStarting(false);

        if (!skipListen) {
          // Keep the ayah visible while looping murottal so the reader reinforces the right text.
          setTasmiBlurEnabled(false);
          const promptAbort = new AbortController();
          promptAbortRef.current = promptAbort;

          const match = await resolvePromptAudio(
            surah,
            ayah,
            audioState.reciterId,
            catalog.reciters,
            platform,
            quranApi,
            { signal: promptAbort.signal },
          );

          if (!mountedRef.current || promptAbort.signal.aborted || seq !== randomRoundSeqRef.current) {
            return;
          }

          if (match) {
            for (let loop = 1; loop <= totalLoops; loop += 1) {
              if (!mountedRef.current || promptAbort.signal.aborted || seq !== randomRoundSeqRef.current) {
                return;
              }
              setErrorDrill({
                ayahs,
                ayah: targetAyah,
                index,
                total: ayahs.length,
                phase: "listen",
                loop,
                totalLoops,
              });
              try {
                await playSinglePromptAudio(match.url, audioState.speed, promptAbort.signal);
              } catch {
                break;
              }
            }
          } else {
            showToast(
              trApp(
                "Audio murottal tidak tersedia offline; langsung Tasmi' ulang",
                "Reciter audio unavailable offline; starting Tasmi' directly",
              ),
            );
          }

          if (!mountedRef.current || promptAbort.signal.aborted || seq !== randomRoundSeqRef.current) {
            return;
          }
        }

        setTasmiBlurEnabled(true);
        setErrorDrill({
          ayahs,
          ayah: targetAyah,
          index,
          total: ayahs.length,
          phase: "recite",
          loop: totalLoops,
          totalLoops,
        });

        const onEvent = (event: EngineEvent) => {
          if (!mountedRef.current || seq !== randomRoundSeqRef.current) return;
          const base = tasmiStateRef.current ?? initial;
          const next = reduceTilawaEvent(base, event, lookup);
          tasmiStateRef.current = next;
          setTasmiState(next);
        };

        await tilawaController.startMemorization(passage, onEvent);
      } catch (err) {
        if (!mountedRef.current || seq !== randomRoundSeqRef.current) return;
        setModelLoading(null);
        if (abort.signal.aborted) return;
        const message =
          err instanceof Error ? err.message : trApp("Gagal memulai Latih Kesalahan.", "Failed to start Mistake Drill.");
        setTasmiError(message);
        showToast(message);
      } finally {
        tasmiStartingRef.current = false;
        if (mountedRef.current) setTasmiStarting(false);
      }
    },
    [
      stopPromptAudio,
      audioController,
      tilawaController,
      ensureWordLookup,
      rightPage,
      leftPage,
      navigateToPage,
      audioState.reciterId,
      audioState.speed,
      platform,
      quranApi,
      playSinglePromptAudio,
      showToast,
      trApp,
    ],
  );

  const handleStopTasmi = useCallback(async () => {
    if (tasmiAutoStopTimerRef.current !== null) {
      window.clearTimeout(tasmiAutoStopTimerRef.current);
      tasmiAutoStopTimerRef.current = null;
    }
    if (kuttabStepTimerRef.current !== null) {
      window.clearTimeout(kuttabStepTimerRef.current);
      kuttabStepTimerRef.current = null;
    }
    stopPromptAudio();
    const wasDrill = errorDrill !== null;
    const endedKuttab = kuttabSession;
    setTasmiActive(false);
    setRandomPool(null);
    setRandomPrompt(null);
    setErrorDrill(null);
    setKuttabSession(null);
    setPeekedAyah(null);
    const durationSec = Math.max(1, Math.round((Date.now() - tasmiStartedAtRef.current) / 1000));
    try {
      await tilawaController.stop();
    } catch {
      // Ignore drain errors on stop
    }

    const finalState = tasmiStateRef.current;
    tasmiStateRef.current = null;
    setTasmiState(null);
    setLastTasmiMistakes(finalState?.confirmedMistakes ?? []);

    if (wasDrill) {
      showToast(trApp("Latih Kesalahan selesai", "Mistake Drill finished"));
      return;
    }

    if (endedKuttab) {
      const onLastStep = endedKuttab.index >= endedKuttab.steps.length - 1;
      if (onLastStep && finalState && finalState.recitedWords.size > 0) {
        const peekedList = Array.from(tasmiPeekedAyahsRef.current);
        const record: TasmiSessionRecord = {
          id: `tasmi-${Date.now()}`,
          startedAt: new Date(tasmiStartedAtRef.current || Date.now()).toISOString(),
          durationSec,
          surah: endedKuttab.passage.surah,
          fromAyah: endedKuttab.passage.fromAyah,
          toAyah: endedKuttab.passage.toAyah,
          mistakes: finalState.confirmedMistakes,
          recitedAyahs: countRecitedAyahs(finalState),
          recitedWords: finalState.recitedWords.size,
          ...(peekedList.length > 0 ? { peekedAyahs: peekedList } : {}),
          kind: "ziyadah",
        };
        persistUser(userStore.addTasmiHistory(record));
        // Clean final setoran commits directly to Sabqi (7-day consolidation schedule).
        if (finalState.confirmedMistakes.length === 0 && peekedList.length === 0) {
          const cardId = murajaahCardId(
            endedKuttab.passage.surah,
            endedKuttab.passage.fromAyah,
            endedKuttab.passage.toAyah,
          );
          const existingCard = (userDataRef.current.murajaahCards ?? []).find((c) => c.id === cardId);
          if (existingCard) {
            persistUser(userStore.markMurajaahReviewed(cardId));
          } else {
            persistUser(
              userStore.addMurajaahCard({
                surah: endedKuttab.passage.surah,
                fromAyah: endedKuttab.passage.fromAyah,
                toAyah: endedKuttab.passage.toAyah,
                kind: "ziyadah",
                intervalDays: 1,
                dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
              }),
            );
          }
        }
        clearModalReturn();
        setSummaryModal({ open: true, tab: "progress", summaryOnly: true, record });
      } else {
        showToast(trApp("Sesi Kuttab selesai", "Kuttab session finished"));
      }
      return;
    }

    if (finalState?.mode === "memorization" && finalState.passage) {
      const peekedList = Array.from(tasmiPeekedAyahsRef.current);
      const record: TasmiSessionRecord = {
        id: `tasmi-${Date.now()}`,
        startedAt: new Date(tasmiStartedAtRef.current || Date.now()).toISOString(),
        durationSec,
        surah: finalState.passage.surah,
        fromAyah: finalState.passage.fromAyah,
        toAyah: finalState.passage.toAyah,
        mistakes: finalState.confirmedMistakes,
        recitedAyahs: countRecitedAyahs(finalState),
        recitedWords: finalState.recitedWords.size,
        ...(peekedList.length > 0 ? { peekedAyahs: peekedList } : {}),
        kind: tasmiSessionKindRef.current,
      };
      persistUser(userStore.addTasmiHistory(record));
      // A Tasmi' of a scheduled passage is that schedule's review: move it on by its own interval.
      const advanced = scheduleAdvancedBySession(
        userDataRef.current.murajaahCards ?? [],
        record,
        archivedMurajaahIdsRef.current,
      );
      if (advanced) persistUser(userStore.markMurajaahReviewed(advanced.id));
      clearModalReturn();
      setSummaryModal({ open: true, tab: "progress", summaryOnly: true, record });
    } else if (finalState) {
      const span = recitedAyahSpan(finalState);
      const mistakes = finalState.confirmedMistakes;
      const firstAyah: AyahKey | null =
        span?.first ??
        (mistakes.length > 0 ? `${mistakes[0].surah}:${mistakes[0].ayah}` : null);
      const lastAyah: AyahKey | null =
        span?.last ??
        (mistakes.length > 0
          ? `${mistakes[mistakes.length - 1].surah}:${mistakes[mistakes.length - 1].ayah}`
          : null);
      if (firstAyah && lastAyah) {
        const record: TilawahSessionRecord = {
          id: `tilawah-${Date.now()}`,
          startedAt: new Date(tasmiStartedAtRef.current || Date.now()).toISOString(),
          durationSec,
          recitedAyahs: span?.count ?? 1,
          firstAyah,
          lastAyah,
          ...(mistakes.length > 0 ? { mistakes } : {}),
        };
        persistUser(userStore.addTilawahHistory(record));
      }
      if (mistakes.length > 0 && firstAyah && lastAyah) {
        void ensureWordLookup();
        clearModalReturn();
        setTilawahMistakesModal({ firstAyah, lastAyah, mistakes });
      } else {
        const ayahs = span?.count ?? 0;
        showToast(
          ayahs > 0
            ? trApp(`Tilawah selesai · ${ayahs} ayat`, `Tilawah finished · ${ayahs} ${ayahs === 1 ? "ayah" : "ayahs"}`)
            : trApp("Tilawah selesai", "Tilawah finished"),
        );
      }
    }
  }, [stopPromptAudio, errorDrill, kuttabSession, tilawaController, userStore, persistUser, showToast, trApp, clearModalReturn]);

  handleStopTasmiRef.current = handleStopTasmi;

  const runKuttabStep = useCallback(
    async (session: KuttabSession) => {
      if (kuttabStepTimerRef.current !== null) {
        window.clearTimeout(kuttabStepTimerRef.current);
        kuttabStepTimerRef.current = null;
      }
      const step = currentKuttabStep(session);
      if (!step) {
        showToast(trApp("Alhamdulillah, sesi Kuttab selesai!", "Alhamdulillah, Kuttab session complete!"));
        void handleStopTasmiRef.current();
        return;
      }

      stopPromptAudio();
      const seq = randomRoundSeqRef.current;
      audioController.pause();
      setErrorDrill(null);
      setRandomPool(null);
      setRandomPrompt(null);
      setTasmiError(null);
      tasmiStartingRef.current = true;
      setTasmiStarting(true);

      tilawaAbortRef.current?.abort();
      const abort = new AbortController();
      tilawaAbortRef.current = abort;

      try {
        try {
          await tilawaController.stop();
        } catch {
          // Ignore stop errors between Kuttab steps
        }
        const [lookup] = await Promise.all([
          ensureWordLookup(),
          tilawaController.ensureReady(
            (progress) => {
              if (!mountedRef.current || abort.signal.aborted) return;
              setModelLoading(progress);
            },
            abort.signal,
            true,
          ),
        ]);
        if (!mountedRef.current || abort.signal.aborted || seq !== randomRoundSeqRef.current) return;
        setModelLoading(null);

        const initial = createTasmiState("memorization", step.passage);
        tasmiStateRef.current = initial;
        if (session.index === 0) {
          tasmiStartedAtRef.current = Date.now();
          tasmiPeekedAyahsRef.current = new Set();
        }
        setLastTasmiMistakes([]);
        setTasmiState(initial);
        setPeekedAyah(null);
        setKuttabSession(session);
        setTasmiBlurEnabled(step.shouldBlur);
        setTasmiActive(true);
        setTasmiSheetOpen(false);

        const page = mushafMap.ayahToPage[step.ayahKey];
        if (page && page !== rightPage && page !== leftPage) {
          navigateToPage(page);
        }

        tasmiStartingRef.current = false;
        setTasmiStarting(false);

        if (step.phase === "listen") {
          showToast(trApp(`Dengarkan ayat ${step.currentAyah}…`, `Listen to ayah ${step.currentAyah}…`));
          const promptAbort = new AbortController();
          promptAbortRef.current = promptAbort;
          const match = await resolvePromptAudio(
            step.passage.surah,
            step.currentAyah,
            audioState.reciterId,
            catalog.reciters,
            platform,
            quranApi,
            { signal: promptAbort.signal },
          );
          if (!mountedRef.current || promptAbort.signal.aborted || seq !== randomRoundSeqRef.current) return;

          if (match) {
            try {
              claimPlaybackSession();
              await playSinglePromptAudio(match.url, audioState.speed, promptAbort.signal);
            } catch {
              if (!promptAbort.signal.aborted && mountedRef.current && seq === randomRoundSeqRef.current) {
                showToast(
                  trApp(
                    "Audio qari gagal diputar; lanjut tirukan ayat",
                    "Could not play reciter audio; continue repeating",
                  ),
                );
              }
            }
          } else {
            showToast(
              trApp(
                "Audio murottal tidak tersedia offline; langsung tirukan ayat",
                "Reciter audio unavailable offline; recite directly",
              ),
            );
          }

          if (!mountedRef.current || promptAbort.signal.aborted || seq !== randomRoundSeqRef.current) return;
          const next = advanceKuttabSession(session);
          if (next) {
            void runKuttabStep(next);
          } else {
            void handleStopTasmiRef.current();
          }
          return;
        }

        // `repeat` (Tikrar), `chain` (Rabt), or `sabaq` (Setoran Akhir): listen via memorization engine
        const repSuffix =
          step.repeatTarget > 1 ? ` (${session.repeatDone + 1}/${step.repeatTarget})` : "";
        showToast(
          step.phase === "repeat"
            ? trApp(
                `Tikrar ayat ${step.currentAyah}${repSuffix}`,
                `Repeat ayah ${step.currentAyah}${repSuffix}`,
              )
            : step.phase === "chain"
              ? trApp(
                  `Rabt sambung ${step.passage.fromAyah}–${step.passage.toAyah}${repSuffix}`,
                  `Chain ayahs ${step.passage.fromAyah}–${step.passage.toAyah}${repSuffix}`,
                )
              : trApp(
                  `Setoran Akhir ${step.passage.fromAyah}–${step.passage.toAyah} tanpa melihat`,
                  `Final Sabaq ${step.passage.fromAyah}–${step.passage.toAyah} from memory`,
                ),
        );
        claimMicSession();
        const onEvent = (event: EngineEvent) => {
          if (!mountedRef.current || seq !== randomRoundSeqRef.current) return;
          const base = tasmiStateRef.current ?? initial;
          const next = reduceTilawaEvent(base, event, lookup);
          tasmiStateRef.current = next;
          setTasmiState(next);

          if (kuttabStepTimerRef.current === null && isPassageCompleted(next, lookup)) {
            kuttabStepTimerRef.current = window.setTimeout(() => {
              kuttabStepTimerRef.current = null;
              if (!mountedRef.current || seq !== randomRoundSeqRef.current) return;
              if (
                step.phase === "sabaq" &&
                (next.confirmedMistakes.length > 0 || tasmiPeekedAyahsRef.current.size > 0)
              ) {
                showToast(
                  trApp(
                    "Setoran Akhir ada catatan — ulangi ayat yang salah lalu setor lagi",
                    "Final Sabaq had notes — drill the flagged ayahs and try again",
                  ),
                );
                void handleStopTasmiRef.current();
                return;
              }
              const nextSession = advanceKuttabSession(session);
              if (nextSession) {
                void runKuttabStep(nextSession);
              } else {
                showToast(
                  trApp(
                    "Alhamdulillah, Setoran Akhir lulus dan tersimpan ke Sabqi!",
                    "Alhamdulillah, Final Sabaq passed and saved to Sabqi!",
                  ),
                );
                void handleStopTasmiRef.current();
              }
            }, 900);
          }
        };

        await tilawaController.startMemorization(step.passage, onEvent);
      } catch (err) {
        if (!mountedRef.current || seq !== randomRoundSeqRef.current) return;
        setModelLoading(null);
        if (abort.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : trApp("Gagal memulai sesi Kuttab.", "Failed to start Kuttab session.");
        setTasmiError(message);
        showToast(message);
      } finally {
        tasmiStartingRef.current = false;
        if (mountedRef.current) setTasmiStarting(false);
      }
    },
    [
      stopPromptAudio,
      audioController,
      tilawaController,
      ensureWordLookup,
      rightPage,
      leftPage,
      navigateToPage,
      audioState.reciterId,
      audioState.speed,
      platform,
      quranApi,
      playSinglePromptAudio,
      showToast,
      trApp,
    ],
  );

  const handleStartKuttab = useCallback(
    (
      passage: DeclaredPassage,
      options: {
        kuttabChain: boolean;
        blurOnChain: boolean;
        tikrarCount: number;
        rabtCount: number;
        includeSabaq: boolean;
      },
    ) => {
      clearModalReturn();
      unlockPromptAudio();
      const session = createKuttabSession(passage, options);
      void runKuttabStep(session);
    },
    [clearModalReturn, unlockPromptAudio, runKuttabStep],
  );

  const handleKuttabSkipListen = useCallback(() => {
    if (!kuttabSession) return;
    tilawaController.prepareMic?.(true);
    const next = skipKuttabStep(kuttabSession);
    if (next) void runKuttabStep(next);
  }, [kuttabSession, runKuttabStep, tilawaController]);

  const handleKuttabRepeat = useCallback(() => {
    if (!kuttabSession) return;
    tilawaController.prepareMic?.(true);
    void runKuttabStep(repeatKuttabStep(kuttabSession));
  }, [kuttabSession, runKuttabStep, tilawaController]);

  const handleKuttabNext = useCallback(() => {
    if (!kuttabSession) return;
    tilawaController.prepareMic?.(true);
    const next = skipKuttabStep(kuttabSession);
    if (next) {
      void runKuttabStep(next);
    } else {
      showToast(trApp("Alhamdulillah, sesi Kuttab selesai!", "Alhamdulillah, Kuttab session complete!"));
      void handleStopTasmi();
    }
  }, [kuttabSession, runKuttabStep, handleStopTasmi, showToast, trApp, tilawaController]);

  const handleDrillNext = useCallback(() => {
    if (!errorDrill) return;
    const hasMistake = (tasmiStateRef.current?.confirmedMistakes.length ?? 0) > 0;
    const wasPeeked = tasmiPeekedAyahsRef.current.has(errorDrill.ayah);
    if (hasMistake || wasPeeked) {
      showToast(
        trApp(
          "Masih ada catatan/intipan; ulangi ayat ini sampai bersih",
          "Still has notes or peeks; repeat this ayah until clean",
        ),
      );
      void runDrillStep(errorDrill.ayahs, errorDrill.index, false);
      return;
    }
    if (errorDrill.index + 1 < errorDrill.ayahs.length) {
      void runDrillStep(errorDrill.ayahs, errorDrill.index + 1, false);
    } else {
      showToast(
        trApp(
          "Alhamdulillah, semua ayat kesalahan sudah bersih!",
          "Alhamdulillah, all mistake ayahs are now clean!",
        ),
      );
      void handleStopTasmi();
    }
  }, [errorDrill, runDrillStep, handleStopTasmi, showToast, trApp]);

  const handleOpenTasmiHistory = useCallback(() => {
    void ensureWordLookup();
    setTasmiSheetOpen(false);
    setSummaryModal({
      open: true,
      tab: "progress",
      summaryOnly: false,
      record: userData.tasmiHistory[0] ?? null,
    });
  }, [ensureWordLookup, userData.tasmiHistory]);

  const handlePeekAyah = useCallback(
    (ayah: AyahKey) => {
      if ((tasmiActive || tasmiStarting) && tasmiState?.mode === "memorization" && tasmiBlurEnabled) {
        tasmiPeekedAyahsRef.current.add(ayah);
        // Peeking a blurred ayah without reciting it counts as a mistake.
        if (tasmiActive && tasmiStateRef.current) {
          const next = recordPeekMistake(tasmiStateRef.current, ayah);
          tasmiStateRef.current = next;
          setTasmiState(next);
        }
        setPeekedAyah(ayah);
        if (peekTimerRef.current !== null) window.clearTimeout(peekTimerRef.current);
        peekTimerRef.current = window.setTimeout(() => {
          setPeekedAyah((prev) => (prev === ayah ? null : prev));
        }, 3500);
        return;
      }
      setRevealedSet((prev) => {
        const next = new Set(prev);
        next.add(ayah);
        return next;
      });
    },
    [tasmiActive, tasmiStarting, tasmiState?.mode, tasmiBlurEnabled],
  );

  // Bind Space (play/pause), M (Tasmi'), and H (Hifz blur) when not typing in an editable control
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (paletteOpen || summaryModal.open || settingsOpen) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      const key = event.key.toLowerCase();
      if (key === "m") {
        event.preventDefault();
        if (tasmiActive) {
          void handleStopTasmi();
        } else {
          setTasmiError(null);
          setTasmiInitialAyah(null);
          setTasmiSheetOpen((prev) => !prev);
        }
        return;
      }

      if (tasmiSheetOpen || tilawahSheetOpen) return;

      if (key === "h") {
        event.preventDefault();
        if (tasmiActive && tasmiState?.mode === "memorization") {
          setTasmiBlurEnabled((prev) => !prev);
        } else {
          handleToggleHifzBlur();
        }
        return;
      }

      if (event.code === "Space" || event.key === " ") {
        event.preventDefault();
        handleTogglePlay();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    paletteOpen,
    summaryModal.open,
    settingsOpen,
    tasmiSheetOpen,
    tilawahSheetOpen,
    tasmiActive,
    tasmiState?.mode,
    handleStopTasmi,
    handleToggleHifzBlur,
    handleTogglePlay,
  ]);

  const handleSelectAyah = useCallback(
    (ayah: AyahKey, anchorRect: DOMRect, word?: SelectedWord) => {
      setLocatedAyah(null);
      setLastSelectedAyah(ayah);
      if (studyOpen) {
        setStudyAyah(ayah);
      }
      setSelected((prev) =>
        prev?.ayah === ayah && prev.word?.key === word?.key
          ? null
          : { ayah, rect: anchorRect, word },
      );
    },
    [studyOpen],
  );

  // Touch: a tap on the page toggles focus mode (the ayah menu opens on a hold). A tap while a
  // popover is open only closes it. Mouse clicks keep selecting ayahs and only clear selection.
  const lastPointerRef = useRef<string>("mouse");
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      lastPointerRef.current = event.pointerType || "mouse";
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, []);
  const handleTapPage = useCallback(() => {
    if (locatedAyah) {
      setLocatedAyah(null);
    }
    if (selected) {
      setSelected(null);
      return;
    }
    if (lastPointerRef.current === "mouse" || tasmiActive) return;
    setFocusMode((prev) => !prev);
  }, [locatedAyah, selected, tasmiActive]);

  useFocusFullscreen(focusMode, setFocusMode);
  useSystemBars(userData.settings.theme, focusMode);
  useFrozenReader(focusMode, !flowMode && !scrollMode);

  // Dismiss ayah/word popover when entering focus mode
  useEffect(() => {
    if (focusMode) setSelected(null);
  }, [focusMode]);

  const bookmarkSet = useMemo(() => new Set(userData.bookmarks), [userData.bookmarks]);

  const visiblePages = useMemo(
    () => (leftPageEntry ? [rightPageEntry, leftPageEntry] : [rightPageEntry]),
    [rightPageEntry, leftPageEntry],
  );

  // 1-tap instant Tilawah from the current page using the already-chosen engine & strictness.
  const handleQuickStartTilawah = useCallback(() => {
    clearModalReturn();
    setTasmiError(null);
    setTasmiSheetOpen(false);
    setTilawahSheetOpen(false);
    const candidate = buildPageTasmiCandidates(
      visiblePages,
      localizedSurahs,
      glyphAyahs,
      userData.settings.language,
    )[0];
    if (candidate) {
      const surahInfo = surahByNumber.get(candidate.surah);
      const passage: DeclaredPassage = {
        surah: candidate.surah,
        fromAyah: candidate.fromAyah,
        toAyah: surahInfo?.ayahs ?? candidate.toAyah,
      };
      void startTasmiSession("free", passage, false);
    } else {
      void startTasmiSession("free", null, false);
    }
  }, [
    clearModalReturn,
    visiblePages,
    localizedSurahs,
    glyphAyahs,
    userData.settings.language,
    surahByNumber,
    startTasmiSession,
  ]);

  const isTasmiBlurActive = Boolean(
    (tasmiActive || tasmiStarting) && tasmiState?.mode === "memorization" && tasmiBlurEnabled,
  );

  const readAlong = useMemo(
    () =>
      tasmiActive && readAlongOn && tasmiState
        ? createReadAlong(tasmiState.recitedWords, tasmiState.activeWord, (s, a) => wordLookup(s, a).length)
        : talaqqiCheck.listening
          ? createReadAlong(talaqqiCheck.recitedWords, talaqqiCheck.activeWord, (s, a) => wordLookup(s, a).length)
          : null,
    [
      tasmiActive,
      readAlongOn,
      tasmiState?.recitedWords,
      tasmiState?.activeWord,
      talaqqiCheck.listening,
      talaqqiCheck.recitedWords,
      talaqqiCheck.activeWord,
      wordLookup,
    ],
  );
  const talaqqiLiveWordRange = useMemo<[number, number] | null>(() => {
    if (!talaqqiCheck.listening || !talaqqiCheck.activeWord) return null;
    const w = Math.max(0, talaqqiCheck.activeWord.word - 1);
    return [w, w + 1];
  }, [
    talaqqiCheck.listening,
    talaqqiCheck.activeWord?.surah,
    talaqqiCheck.activeWord?.ayah,
    talaqqiCheck.activeWord?.word,
  ]);
  const mushafPlayingWordRange = tasmiActive
    ? tasmiLiveWordRange
    : talaqqiCheck.listening
      ? talaqqiLiveWordRange
      : effectivePlayingWordRange;

  useBackClose(paletteOpen, () => setPaletteOpen(false));
  useBackClose(talaqqiReportOpen, () => setTalaqqiReportOpen(false));
  useBackClose(studyOpen, () => closeChildModal(() => setStudyOpen(false)));
  useBackClose(readerAyah !== null, () => closeChildModal(() => setReaderAyah(null)));
  useBackClose(downloadsOpen, () => closeChildModal(() => setDownloadsOpen(false)));
  useBackClose(syncOpen, () => closeChildModal(() => setSyncOpen(false)));
  useBackClose(tasmiSheetOpen, () => closeChildModal(() => setTasmiSheetOpen(false)));
  useBackClose(tilawahSheetOpen, () => closeChildModal(() => setTilawahSheetOpen(false)));
  useBackClose(tasmiGuideOpen, () => closeChildModal(() => setTasmiGuideOpen(false)));
  useBackClose(summaryModal.open, () =>
    closeChildModal(() => setSummaryModal((prev) => ({ ...prev, open: false }))),
  );
  useBackClose(selected !== null, () => setSelected(null));
  useBackClose(focusMode, () => setFocusMode(false));
  useBackClose(tajweedGuideOpen, () => closeChildModal(() => setTajweedGuideOpen(false)));
  useBackClose(aboutOpen, () => closeChildModal(() => setAboutOpen(false)));
  useBackClose(tilawahHistoryOpen, () => closeChildModal(() => setTilawahHistoryOpen(false)));
  useBackClose(compareAyah !== null, () => closeChildModal(() => setCompareAyah(null)));
  useBackClose(quizOpen, () => closeChildModal(() => setQuizOpen(false)));
  useBackClose(halaqahOpen, () =>
    closeChildModal(() => {
      setHalaqahOpen(false);
      setHalaqahInviteCode(null);
    }),
  );
  useBackClose(manageDataOpen, () => closeChildModal(() => setManageDataOpen(false)));
  useBackClose(settingsOpen, () => setSettingsOpen(false));

  // Only one popup at a time: anything that opens on top of the page closes the ayah popover and
  // hides the Tasmi' card and button.
  const overlayOpen =
    paletteOpen ||
    tasmiSheetOpen ||
    tilawahSheetOpen ||
    summaryModal.open ||
    syncOpen ||
    downloadsOpen ||
    tasmiGuideOpen ||
    tajweedGuideOpen ||
    aboutOpen ||
    tilawahHistoryOpen ||
    compareAyah !== null ||
    quizOpen ||
    halaqahOpen ||
    manageDataOpen ||
    settingsOpen ||
    topMenuOpen ||
    talaqqiReportOpen ||
    dockPopupOpen;

  useEffect(() => {
    if (overlayOpen) setSelected(null);
  }, [overlayOpen]);

  // On phones the study panel is a bottom sheet under the same screen, so the menu or any other
  // popup replaces it instead of stacking on top of it. On wide screens it stays as a side panel.
  useEffect(() => {
    if (!overlayOpen || !studyOpen) return;
    if (window.matchMedia?.("(max-width: 900px)").matches) setStudyOpen(false);
  }, [overlayOpen, studyOpen]);

  const tasmiLauncherVisible =
    !focusMode && !tasmiActive && !studyOpen && !overlayOpen && selected === null;

  // Switching glyph sets reloads the pages, so what each one prints is read again.
  useEffect(() => {
    setGlyphAyahs({});
  }, [glyphLoader]);

  // Which ayahs each glyph page really prints; the scanned-image map can disagree at page breaks.
  useEffect(() => {
    let live = true;
    for (const entry of visiblePages) {
      glyphLoader.load(entry.page).then(
        (data) => {
          if (!live) return;
          const keys = [...new Set(data.lines.flatMap((line) => line.words.map((w) => w.ayah)))];
          setGlyphAyahs((prev) => (prev[entry.page] ? prev : { ...prev, [entry.page]: keys }));
        },
        () => undefined,
      );
    }
    return () => {
      live = false;
    };
  }, [visiblePages, glyphLoader]);

  // Tilawah under Sembunyikan Ayat: an ayah opens only once it was recited whole and right.
  const freeRecitedAyahs = useMemo(() => {
    if (tasmiState?.mode !== "free" || !userData.settings.hifzBlur) return null;
    return cleanlyRecitedAyahs(tasmiState, wordLookup);
  }, [tasmiState, userData.settings.hifzBlur, wordLookup]);

  // Keep what the session opened after it ends, like a tapped peek, until the page changes.
  const freeRecitedRef = useRef<Set<AyahKey> | null>(null);
  useEffect(() => {
    if (freeRecitedAyahs) {
      freeRecitedRef.current = freeRecitedAyahs;
      return;
    }
    const kept = freeRecitedRef.current;
    freeRecitedRef.current = null;
    if (kept && kept.size > 0) {
      setRevealedSet((prev) => new Set([...prev, ...kept]));
    }
  }, [freeRecitedAyahs]);

  const [hiddenNowMs, setHiddenNowMs] = useState<number>(() => Date.now());

  const hasAnyStoredHidden = useMemo(
    () => Object.values(userData.hiddenAyahs ?? {}).some((ev) => ev.on),
    [userData.hiddenAyahs],
  );

  // Auto-expire per-ayah manual hides after 15 minutes of inactivity (including after returning to the app).
  useEffect(() => {
    if (!hasAnyStoredHidden) return;
    const checkExpiry = () => {
      const now = Date.now();
      setHiddenNowMs(now);
      const anyExpired = Object.values(userDataRef.current.hiddenAyahs ?? {}).some(
        (ev) => ev.on && !isHiddenAyahActive(ev, now),
      );
      if (anyExpired) {
        persistUser(userStore.pruneExpiredHiddenAyahs(now));
      }
    };
    checkExpiry();
    const timer = window.setInterval(checkExpiry, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") checkExpiry();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [hasAnyStoredHidden, userStore, persistUser]);

  const hiddenAyahSet = useMemo(() => {
    const set = new Set<AyahKey>();
    for (const [key, event] of Object.entries(userData.hiddenAyahs ?? {})) {
      if (isHiddenAyahActive(event, hiddenNowMs)) set.add(key as AyahKey);
    }
    return set;
  }, [userData.hiddenAyahs, hiddenNowMs]);

  const blurSet = useMemo(() => {
    const mode = isTasmiBlurActive ? "tasmi" : userData.settings.hifzBlur ? "all" : "off";
    if (mode === "off" && hiddenAyahSet.size === 0) return undefined;

    const passage = isTasmiBlurActive ? (tasmiState?.passage ?? null) : null;
    const revealed = isTasmiBlurActive
      ? (tasmiState?.revealedAyahs ?? new Set<AyahKey>())
      : freeRecitedAyahs
        ? new Set([...revealedSet, ...freeRecitedAyahs])
        : revealedSet;

    const merged = new Set<AyahKey>();
    for (const page of visiblePages) {
      const pageMask = computeBlurMask(
        page,
        mode,
        passage,
        revealed,
        peekedAyah,
        glyphAyahs[page.page],
      );
      for (const k of pageMask) merged.add(k);
      // Ayahs hidden one by one stay hidden under any mode, until peeked or shown again.
      if (hiddenAyahSet.size > 0) {
        for (const k of computeBlurMask(page, "all", null, revealed, peekedAyah, glyphAyahs[page.page])) {
          if (hiddenAyahSet.has(k)) merged.add(k);
        }
      }
    }
    return merged.size > 0 ? merged : undefined;
  }, [
    hiddenAyahSet,
    isTasmiBlurActive,
    userData.settings.hifzBlur,
    tasmiState?.passage,
    tasmiState?.revealedAyahs,
    revealedSet,
    freeRecitedAyahs,
    visiblePages,
    peekedAyah,
    glyphAyahs,
  ]);

  const handleToggleAyahHidden = useCallback(
    (ayah: AyahKey) => {
      if (blurSet?.has(ayah)) {
        // Show it: drop its own hide, and open it for this page when Sembunyikan Ayat hides everything.
        if (hiddenAyahSet.has(ayah)) persistUser(userStore.setAyahHidden(ayah, false));
        setRevealedSet((prev) => new Set(prev).add(ayah));
      } else {
        persistUser(userStore.setAyahHidden(ayah, true));
        setRevealedSet((prev) => {
          if (!prev.has(ayah)) return prev;
          const next = new Set(prev);
          next.delete(ayah);
          return next;
        });
        setPeekedAyah((prev) => (prev === ayah ? null : prev));
      }
    },
    [blurSet, hiddenAyahSet, userStore, persistUser],
  );

  const activeMistakes = useMemo(
    () =>
      tasmiState && tasmiState.confirmedMistakes.length > 0
        ? tasmiState.confirmedMistakes
        : lastTasmiMistakes,
    [tasmiState, lastTasmiMistakes],
  );

  const effectiveMistakeAyahs = useMemo(() => {
    if (mistakeAyahs) return mistakeAyahs;
    if (activeMistakes.length > 0) {
      return buildMistakeBadges(activeMistakes, userData.settings.language);
    }
    return undefined;
  }, [mistakeAyahs, activeMistakes, userData.settings.language]);

  const archivedTasmiIds = useMemo(() => {
    const set = new Set<string>();
    for (const [id, ev] of Object.entries(userData.archivedTasmi ?? {})) {
      if (ev.on) set.add(id);
    }
    return set;
  }, [userData.archivedTasmi]);

  const archivedMurajaahIds = useMemo(() => {
    const set = new Set<string>();
    for (const [id, ev] of Object.entries(userData.archivedMurajaah ?? {})) {
      if (ev.on) set.add(id);
    }
    return set;
  }, [userData.archivedMurajaah]);

  const archivedMurajaahIdsRef = useRef(archivedMurajaahIds);
  archivedMurajaahIdsRef.current = archivedMurajaahIds;

  const activeMurajaahCards = useMemo(
    () => (userData.murajaahCards ?? []).filter((c) => !archivedMurajaahIds.has(c.id)),
    [userData.murajaahCards, archivedMurajaahIds],
  );

  const dueMurajaah = useMemo(() => getDueMurajaahCards(activeMurajaahCards), [activeMurajaahCards]);
  const todayKey = toLocalDateKey(Date.now());
  const [todayStripClosed, setTodayStripClosed] = useState(() => todayStripDismissed(todayKey));

  const activeTasmiHistoryCount = useMemo(
    () => userData.tasmiHistory.filter((item) => !archivedTasmiIds.has(item.id)).length,
    [userData.tasmiHistory, archivedTasmiIds],
  );

  const hafalanStreak = useMemo(
    () =>
      computeHafalanStreak(userData.tasmiHistory, undefined, "id", activeExcusedDays(userData.excusedDays)),
    [userData.tasmiHistory, userData.excusedDays],
  );

  const selectedTasmiMistakes = useMemo(() => {
    if (!selected || activeMistakes.length === 0) return undefined;
    const list = activeMistakes.filter((m) => `${m.surah}:${m.ayah}` === selected.ayah);
    return list.length > 0 ? list : undefined;
  }, [selected, activeMistakes]);

  const surahLabel = useMemo(() => {
    const ids = new Set<number>();
    for (const entry of visiblePages) {
      const printed = glyphAyahs[entry.page];
      if (printed && printed.length > 0) {
        for (const key of printed) ids.add(Number(key.split(":")[0]));
      } else {
        for (const s of entry.surahs) ids.add(s);
      }
    }
    const names = Array.from(ids)
      .map((id) => surahByNumber.get(id)?.name)
      .filter((name): name is string => Boolean(name));
    if (names.length === 0) return "Al-Qur'an";
    return names.length <= 2 ? names.join(" · ") : `${names[0]} – ${names[names.length - 1]}`;
  }, [visiblePages, glyphAyahs, surahByNumber]);

  const juzNumber = getJuzForPage(rightPage);
  const pageLabel = leftPage ? `${rightPage}–${leftPage}` : `${rightPage}`;
  const canGoPrev = rightPage > MIN_PAGE;
  const canGoNext = (leftPage ?? rightPage) < MAX_PAGE;

  const selectedSurahName = selected
    ? surahByNumber.get(Number(selected.ayah.split(":")[0]))?.name ?? "Surah"
    : "";

  const effectiveStudyAyah = studyAyah ?? activeAyah;
  const studySurah = surahByNumber.get(parseAyahKey(effectiveStudyAyah).surah);

  const isSurahDownloaded = isSurahComplete(downloads.status?.bySurah.get(activeSurahNum));
  const downloadProgress =
    downloads.state.phase === "running" && downloads.state.current === activeSurahNum
      ? { done: downloads.state.done, total: downloads.state.total }
      : null;
  const activeJuzRange = juzRange(catalog, activeAyah);
  const activeJuzSurahs = activeJuzRange
    ? Array.from(
        { length: Number(activeJuzRange.to.split(":")[0]) - Number(activeJuzRange.from.split(":")[0]) + 1 },
        (_, i) => Number(activeJuzRange.from.split(":")[0]) + i,
      )
    : [activeSurahNum];
  // Listening, talaqqi and Tasmi' all run without touching the screen; keep it from turning off.
  useKeepAwake(
    audioState.isPlaying ||
      audioState.isLoading ||
      audioState.isTalaqqiPause ||
      tasmiActive ||
      tasmiStarting ||
      errorDrill !== null ||
      kuttabSession !== null ||
      randomPrompt !== null,
  );

  const mediaSurah = useMemo(() => {
    if (!audioState.currentAyah) return "";
    const { surah } = parseAyahKey(audioState.currentAyah);
    return catalog.surahs.find((s) => s.number === surah)?.name ?? `Surah ${surah}`;
  }, [audioState.currentAyah]);
  const mediaAyahLabel = !audioState.currentAyah
    ? ""
    : audioState.isBismillah
      ? "Basmalah"
      : `Ayat ${parseAyahKey(audioState.currentAyah).ayah}`;
  useBackgroundPlayback({
    active: audioState.isPlaying || audioState.isLoading || audioState.isTalaqqiPause,
    playing: audioState.isPlaying,
    surah: mediaSurah,
    ayahLabel: mediaAyahLabel,
    reciter: reciterById.get(audioState.reciterId)?.name ?? "",
    speed: audioState.speed,
    getPositionMs: () => audioController.getCurrentTimeMs(),
    getDurationMs: () => audioController.getDurationMs(),
    onPlay: () => {
      if (!audioState.isPlaying) audioController.togglePlay();
    },
    onPause: () => audioController.pause(),
    onStop: () => audioController.stop(),
    onNext: () => void audioController.next(),
    onPrev: () => void audioController.prev(),
    onSeekTo: (ms) => audioController.seekToMs(ms),
  });

  const hideAudioDock = focusMode;

  const offlinePages = useOfflinePages(platform);
  const tajweedPages = useTajweedPages(platform);
  const pwaInstall = usePwaInstall(!platform.isDesktop);

  const getPageImageUrl = useCallback(
    (page: number) => platform.getPageImageUrl(page),
    [platform],
  );

  const tasmiStartingStatus = useMemo(() => {
    if (!tasmiStarting) return null;
    const isEn = userData.settings.language === "en";
    if (modelLoading && modelLoading.stage === "model" && !modelLoading.fromCache) {
      const pct = Math.round(modelLoading.fraction * 100);
      if (pct > 0 && pct < 100) {
        return isEn ? `Preparing listener (${pct}%)…` : `Menyiapkan penyimak (${pct}%)…`;
      }
    }
    return isEn ? "Listening for your ayah…" : "Mencari ayat yang kamu baca…";
  }, [tasmiStarting, modelLoading, userData.settings.language]);

  const handleStartAndroidUpdate = useCallback(() => {
    if (!androidUpdate) return;
    const useCached = updateNeedsPerm;
    if (!useCached) setUpdateProgress(0);
    setUpdateNeedsPerm(false);
    const platform = detectUpdaterPlatform();
    const ok = startAppUpdate(
      androidUpdate,
      {
        onProgress: (pct) => {
          if (mountedRef.current) setUpdateProgress(pct);
        },
        onStatus: (status) => {
          if (!mountedRef.current) return;
          if (status === "permission_required") {
            setUpdateProgress(null);
            setUpdateNeedsPerm(true);
            showToast(
              trApp(
                "Izinkan pasang aplikasi, lalu ketuk Pasang lagi",
                "Allow installing unknown apps, then tap Install again",
              ),
            );
          } else if (status === "installing") {
            setUpdateProgress(null);
            if (platform === "macos") {
              showToast(
                trApp(
                  "Installer DMG terbuka — seret Kafi ke Applications",
                  "DMG installer opened — drag Kafi to Applications",
                ),
              );
            } else if (platform === "windows") {
              showToast(trApp("Installer pembaruan dibuka", "Update installer opened"));
            }
          } else {
            setUpdateProgress(null);
            showToast(trApp("Gagal mengunduh pembaruan", "Failed to download update"));
          }
        },
      },
      useCached,
    );
    if (!ok) {
      setUpdateProgress(null);
    }
  }, [androidUpdate, updateNeedsPerm, showToast, trApp]);

  const handleManualCheckUpdate = useCallback(async () => {
    try {
      const found = await checkForAppUpdate();
      if (!mountedRef.current) return;
      if (found) {
        setAndroidUpdate(found);
        setUpdateBannerDismissed(false);
        showToast(trApp(`Pembaruan tersedia: ${found.tag || found.name}`, `Update available: ${found.tag || found.name}`));
      } else {
        showToast(trApp("Aplikasi sudah versi terbaru", "App is already up to date"));
      }
    } catch {
      if (mountedRef.current) {
        showToast(trApp("Gagal memeriksa pembaruan", "Failed to check for updates"));
      }
    }
  }, [showToast, trApp]);

  useEffect(() => {
    if (!isAppUpdaterAvailable()) return;
    const runCheck = () => {
      void checkForAppUpdate()
        .then((found) => {
          if (!mountedRef.current || !found) return;
          setAndroidUpdate(found);
          const tagSuffix = found.tag ? ` ${found.tag}` : "";
          notifyDesktopUpdate(
            found,
            trApp(`Pembaruan Kafi${tagSuffix} tersedia`, `Kafi${tagSuffix} update available`),
            trApp("Buka Kafi untuk mengunduh & memasang pembaruan.", "Open Kafi to download & install the update."),
          );
        })
        .catch(() => {});
    };
    const timer = window.setTimeout(runCheck, 2000);
    const interval = window.setInterval(runCheck, 12 * 60 * 60 * 1000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [trApp]);

  return (
    <LanguageProvider language={userData.settings.language}>
    <div
      className={`app-shell ${focusMode ? "app-shell--focus" : ""} ${studyOpen ? "app-shell--drawer-open" : ""} ${!flowMode && !scrollMode ? "app-shell--swipe" : ""} ${uses1441Letters && !userData.settings.tajweed ? "app-shell--plain-1441" : ""} ${tasmiActive || tasmiStarting ? "app-shell--tasmi" : ""}`}
    >
      <TopBar
        surahLabel={surahLabel}
        juzNumber={juzNumber}
        pageLabel={pageLabel}
        spreadMode={userData.settings.spreadMode}
        pageNav={userData.settings.pageNav}
        readingMode={readingMode}
        flowFontScale={userData.settings.flowFontScale}
        onChangePageNav={(pageNav) => persistUser(userStore.updateSettings({ pageNav }))}
        onChangeReadingMode={(nextMode) => persistUser(userStore.updateSettings({ readingMode: nextMode }))}
        onChangeFlowFontScale={(flowFontScale) => persistUser(userStore.updateSettings({ flowFontScale }))}
        onOpenTajweedGuide={() => {
          clearModalReturn();
          setTajweedGuideOpen(true);
        }}
        onOpenAbout={() => {
          clearModalReturn();
          setAboutOpen(true);
        }}
        hifzBlur={
          tasmiActive && tasmiState?.mode === "memorization"
            ? tasmiBlurEnabled
            : userData.settings.hifzBlur
        }
        hifzBlurLevel={userData.settings.hifzBlurLevel}
        focusMode={focusMode}
        wordTranslation={userData.settings.wordTranslation && !focusMode}
        tajweed={userData.settings.tajweed}
        theme={userData.settings.theme}
        pwaInstall={pwaInstall}
        onOpenPalette={(tab = "surah") => {
          setPaletteTab(tab);
          setPaletteOpen(true);
        }}
        onChangeSpreadMode={handleChangeSpreadMode}
        onToggleHifzBlur={() => {
          if (tasmiActive && tasmiState?.mode === "memorization") {
            setTasmiBlurEnabled((prev) => !prev);
          } else {
            handleToggleHifzBlur();
          }
        }}
        onChangeHifzBlurLevel={handleChangeHifzBlurLevel}
        onToggleFocusMode={handleToggleFocusMode}
        onToggleWordTranslation={handleToggleWordTranslation}
        letterStyle={uses1441Letters ? "1441" : "1405"}
        onChangeLetterStyle={(letterStyle) =>
          persistUser(
            userStore.updateSettings(letterStyle === "1405" ? { letterStyle, tajweed: false } : { letterStyle }),
          )
        }
        onToggleTajweed={() =>
          persistUser(
            userStore.updateSettings(
              userData.settings.tajweed ? { tajweed: false } : { tajweed: true, letterStyle: "1441" },
            ),
          )
        }
        onChangeTheme={handleChangeTheme}
        onOpenTasmi={() => handleOpenTasmi(null)}
        onStartTilawah={handleOpenTilawah}
        onOpenDownloads={() => {
          clearModalReturn();
          openDownloads("audio");
        }}
        onOpenSync={() => {
          clearModalReturn();
          setSyncError(null);
          setSyncOpen(true);
        }}
        onOpenReader={() => {
          clearModalReturn();
          setReaderAyah(selected?.ayah ?? activeAyah);
        }}
        onOpenTilawahHistory={() => {
          clearModalReturn();
          setTilawahHistoryOpen(true);
        }}
        onOpenProgress={() => {
          clearModalReturn();
          void ensureWordLookup();
          setSummaryModal({
            open: true,
            tab: "progress",
            record: userData.tasmiHistory[0] ?? null,
          });
        }}
        onOpenSchedule={() => {
          clearModalReturn();
          setSummaryModal({
            open: true,
            tab: "schedule",
            record: userData.tasmiHistory[0] ?? null,
          });
        }}
        onOpenQuiz={() => {
          clearModalReturn();
          setQuizOpen(true);
        }}
        onOpenHalaqah={() => {
          clearModalReturn();
          setHalaqahInviteCode(null);
          setHalaqahOpen(true);
        }}
        onOpenManageData={() => {
          clearModalReturn();
          setManageDataOpen(true);
        }}
        onOpenSettings={() => {
          clearModalReturn();
          setSettingsOpen(true);
        }}
        language={userData.settings.language}
        onChangeLanguage={handleChangeLanguage}
        hasActionableAlert={syncError !== null}
        halaqahConnected={(userData.halaqahs?.length ?? 0) > 0}
        syncConnected={syncConfig !== null}
        onMenuOpenChange={setTopMenuOpen}
      />

      {downloadsOpen && (
        <AudioDownloadsPanel
          initialTab={downloadsTab}
          surahs={localizedSurahs}
          reciters={catalog.reciters}
          reciterId={audioState.reciterId}
          onChangeReciter={handleChangeReciter}
          activeSurah={activeSurahNum}
          juzNumber={juzNumber}
          juzSurahs={activeJuzSurahs}
          downloads={downloads}
          segmentDownloads={segmentDownloads}
          translations={catalog.translations}
          tafsirs={catalog.tafsirs}
          activeTranslationId={userData.settings.translationId}
          activeTafsirId={userData.settings.tafsirId}
          textDownloads={textDownloads}
          offlinePages={offlinePages}
          tajweedPages={tajweedPages}
          tilawaStorage={tilawaStorage}
          onDownloadTilawa={(onProgress, signal) => tilawaController.ensureReady(onProgress, signal)}
          tajweedModel={tajweedController?.model ?? null}
          onClose={() => closeChildModal(() => setDownloadsOpen(false))}
        />
      )}

      <TasmiLauncher
        visible={tasmiLauncherVisible}
        showHint={tasmiHint && !overlayOpen && selected === null}
        onDismissHint={dismissTasmiHint}
        onOpenGuide={() => {
          clearModalReturn();
          setTasmiGuideOpen(true);
        }}
      />

      {!flowMode && !scrollMode && (
        <div className="page-chrome" aria-hidden="true">
          <span>{surahLabel}</span>
          <span>
            Juz {juzNumber} · {userData.settings.language === "en" ? "p." : "Hal."} {pageLabel}
          </span>
        </div>
      )}

      <ReadAlongContext.Provider value={readAlong}>
      {flowMode ? (
        <FlowReader
          mode={readingMode}
          onChangeMode={(nextMode) => persistUser(userStore.updateSettings({ readingMode: nextMode }))}
          fontScale={userData.settings.flowFontScale}
          onChangeFontScale={(flowFontScale) => persistUser(userStore.updateSettings({ flowFontScale }))}
          pages={mushafMap.pages}
          surahs={localizedSurahs}
          juzs={catalog.juzs}
          currentPage={currentPage}
          focusMode={focusMode}
          selectedAyah={selected?.ayah ?? null}
          locatedAyah={locatedAyah}
          playingAyah={effectivePlayingAyah}
          playingWordRange={mushafPlayingWordRange}
          highlights={userData.highlights}
          bookmarks={bookmarkSet}
          blurSet={blurSet}
          blurLevel={userData.settings.hifzBlurLevel}
          revealedSet={isTasmiBlurActive ? tasmiState?.revealedAyahs : revealedSet}
          mistakeAyahs={effectiveMistakeAyahs}
          wordTranslation={userData.settings.wordTranslation && !focusMode}
          isModalOpen={paletteOpen || tasmiSheetOpen || tilawahSheetOpen || summaryModal.open || settingsOpen}
          glyphLoader={glyphLoader}
          quranApi={quranApi}
          translationId={userData.settings.translationId}
          onPageChange={navigateToPage}
          onSelectAyah={handleSelectAyah}
          onPeekAyah={handlePeekAyah}
          onClearSelection={() => setSelected(null)}
          onTapPage={handleTapPage}
          onToggleFocus={handleToggleFocusMode}
          onTogglePalette={() => {
            if (tasmiSheetOpen || tilawahSheetOpen || summaryModal.open) return;
            setPaletteTab("search");
            setPaletteOpen((prev) => !prev);
          }}
        />
      ) : scrollMode ? (
        <MushafScroll
          snap={userData.settings.pageNav === "scroll-page"}
          pages={mushafMap.pages}
          currentPage={currentPage}
          selectedAyah={selected?.ayah ?? null}
          locatedAyah={locatedAyah}
          playingAyah={effectivePlayingAyah}
          playingWordRange={mushafPlayingWordRange}
          highlights={userData.highlights}
          bookmarks={bookmarkSet}
          blurSet={blurSet}
          blurLevel={userData.settings.hifzBlurLevel}
          revealedSet={isTasmiBlurActive ? tasmiState?.revealedAyahs : revealedSet}
          mistakeAyahs={effectiveMistakeAyahs}
          wordTranslation={userData.settings.wordTranslation && !focusMode}
          isModalOpen={paletteOpen || tasmiSheetOpen || tilawahSheetOpen || summaryModal.open || settingsOpen}
          getPageImageUrl={getPageImageUrl}
          glyphLoader={glyphLoader}
          qvpLoader={qvpLoader}
          theme={userData.settings.theme}
          tajweed={userData.settings.tajweed}
          onRetryPage={handleRetryPage}
          onPageChange={navigateToPage}
          onSelectAyah={handleSelectAyah}
          onPeekAyah={handlePeekAyah}
          onClearSelection={() => setSelected(null)}
          onTapPage={handleTapPage}
          onToggleFocus={handleToggleFocusMode}
          onTogglePalette={() => {
            if (tasmiSheetOpen || tilawahSheetOpen || summaryModal.open) return;
            setPaletteTab("search");
            setPaletteOpen((prev) => !prev);
          }}
        />
      ) : (
        <MushafSpread
          rightPageEntry={rightPageEntry}
          leftPageEntry={leftPageEntry}
          allPages={mushafMap.pages}
          pageUrls={pageUrls}
          selectedAyah={selected?.ayah ?? null}
          locatedAyah={locatedAyah}
          playingAyah={effectivePlayingAyah}
          playingWordRange={mushafPlayingWordRange}
          highlights={userData.highlights}
          bookmarks={bookmarkSet}
          blurSet={blurSet}
          blurLevel={userData.settings.hifzBlurLevel}
          revealedSet={isTasmiBlurActive ? tasmiState?.revealedAyahs : revealedSet}
          mistakeAyahs={effectiveMistakeAyahs}
          wordTranslation={userData.settings.wordTranslation && !focusMode}
          canGoPrev={canGoPrev}
          canGoNext={canGoNext}
          isModalOpen={paletteOpen || tasmiSheetOpen || tilawahSheetOpen || summaryModal.open || settingsOpen}
          getPageImageUrl={getPageImageUrl}
          glyphLoader={glyphLoader}
          qvpLoader={qvpLoader}
          theme={userData.settings.theme}
          tajweed={userData.settings.tajweed}
          onRetryPage={handleRetryPage}
          onTurnPage={handleTurnPage}
          onPageChange={navigateToPage}
          onSelectAyah={handleSelectAyah}
          onPeekAyah={handlePeekAyah}
          onClearSelection={() => setSelected(null)}
          onTapPage={handleTapPage}
          onToggleFocus={handleToggleFocusMode}
          onTogglePalette={() => {
            if (tasmiSheetOpen || tilawahSheetOpen || summaryModal.open) return;
            setPaletteTab("search");
            setPaletteOpen((prev) => !prev);
          }}
        />
      )}
      </ReadAlongContext.Provider>

      {selected && (
        <AyahPopover
          ayah={selected.ayah}
          surahName={selectedSurahName}
          anchorRect={selected.rect}
          quranApi={quranApi}
          translationId={userData.settings.translationId}
          getArabicText={getAyahArabicText}
          isBookmarked={bookmarkSet.has(selected.ayah)}
          highlightColor={userData.highlights[selected.ayah] ?? null}
          tasmiMistakes={selectedTasmiMistakes}
          onClose={() => setSelected(null)}
          onPlayAyah={(ayah) => {
            if (selectedTasmiMistakes && selectedTasmiMistakes.length > 0) {
              handlePlayAyah(ayah, { singleAyah: true });
            } else {
              handlePlayAyah(ayah);
              setSelected(null);
            }
          }}
          onOpenStudy={(ayah) => {
            const snap = selected;
            setSelected(null);
            openChildFrom({ kind: "ayah", selected: snap }, () => handleOpenStudy(ayah));
          }}
          onStartTasmi={(ayah) => {
            const snap = selected;
            setSelected(null);
            openChildFrom({ kind: "ayah", selected: snap }, () => {
              setTasmiError(null);
              setTasmiInitialAyah(ayah);
              setTasmiSheetOpen(true);
            });
          }}
          onCompareAudio={(ayah) => {
            const snap = selected;
            audioController.pause();
            setSelected(null);
            openChildFrom({ kind: "ayah", selected: snap }, () => setCompareAyah(ayah));
          }}
          onToggleBookmark={handleToggleBookmark}
          onSetHighlight={handleSetHighlight}
          isHidden={blurSet?.has(selected.ayah) ?? false}
          onToggleHidden={handleToggleAyahHidden}
        />
      )}

      <AudioDock
        onPopupChange={setDockPopupOpen}
        audioState={audioState}
        activeAyah={activeAyah}
        surahs={localizedSurahs}
        surahName={activeSurah?.name ?? "Surah"}
        surahNumber={activeSurah?.number ?? 1}
        surahAyahCount={activeSurah?.ayahs ?? 1}
        reciters={catalog.reciters}
        hidden={hideAudioDock}
        downloadProgress={downloadProgress}
        isSurahDownloaded={isSurahDownloaded}
        onTogglePlay={handleTogglePlay}
        getProgress={audioController.getProgress}
        onChangeReciter={handleChangeReciter}
        onSetRepeat={audioController.setRepeat}
        onSetSpeed={audioController.setSpeed}
        onPause={audioController.pause}
        onStop={audioController.stop}
        onPrev={() => void audioController.prev()}
        onNext={() => void audioController.next()}
        onChangeScope={handleChangeScope}
        onToggleTalaqqi={handleToggleTalaqqi}
        talaqqiCheck={userData.settings.talaqqiCheck}
        onToggleTalaqqiCheck={(enabled) => persistUser(userStore.updateSettings({ talaqqiCheck: enabled }))}
        talaqqiListening={talaqqiCheck.listening !== null}
        wordAudioHighlight={wordAudioHighlight}
        onToggleWordAudioHighlight={(enabled) =>
          persistUser(userStore.updateSettings({ wordAudioHighlight: enabled }))
        }
        onDownloadSurah={handleDockDownload}
        onOpenStudy={() => handleOpenStudy(activeAyah)}
        onOpenTasmi={() => handleOpenTasmi(null)}
        onStartTilawah={handleQuickStartTilawah}
      />

      <StudyDrawer
        open={studyOpen}
        ayah={effectiveStudyAyah}
        surahName={studySurah?.name ?? "Surah"}
        surahArabicName={studySurah?.arabicName ?? ""}
        quranApi={quranApi}
        translations={catalog.translations}
        tafsirs={catalog.tafsirs}
        translationId={userData.settings.translationId}
        tafsirId={userData.settings.tafsirId}
        isBookmarked={bookmarkSet.has(effectiveStudyAyah)}
        highlightColor={userData.highlights[effectiveStudyAyah] ?? null}
        note={userData.notes[effectiveStudyAyah] ?? ""}
        onClose={() => closeChildModal(() => setStudyOpen(false))}
        onChangeTranslation={handleChangeTranslation}
        onChangeTafsir={handleChangeTafsir}
        onToggleBookmark={handleToggleBookmark}
        onSetHighlight={handleSetHighlight}
        onSaveNote={handleSaveNote}
        onPlayAyah={handlePlayAyah}
        onOpenDownloads={(tab) => openChildFrom("study", () => openDownloads(tab))}
        onOpenReader={(ayah) =>
          openChildFrom("study", () => {
            setStudyOpen(false);
            setReaderAyah(ayah);
          })
        }
      />

      <TranslationReader
        open={readerAyah !== null}
        startAyah={readerAyah ?? activeAyah}
        playingAyah={audioState.isPlaying ? audioState.currentAyah : null}
        surahs={localizedSurahs}
        quranApi={quranApi}
        glyphLoader={glyphLoader}
        ayahPages={ayahPages}
        translations={catalog.translations}
        tafsirs={catalog.tafsirs}
        translationId={userData.settings.translationId}
        tafsirId={userData.settings.tafsirId}
        onChangeTranslation={handleChangeTranslation}
        onChangeTafsir={handleChangeTafsir}
        onPlayAyah={handlePlayAyah}
        onClose={(last) => {
          const page = getPagesForAyah(last)[0];
          if (page) navigateToPage(page);
          closeChildModal(() => setReaderAyah(null));
        }}
      />

      <NavPalette
        open={paletteOpen}
        initialTab={paletteTab}
        catalog={localizedCatalog}
        mushafMap={mushafMap}
        currentPage={currentPage}
        recentPages={userData.recentPages}
        bookmarks={userData.bookmarks}
        notes={userData.notes}
        tilawaController={tilawaController}
        onBeforeVoiceSearch={() => audioController.pause()}
        onClose={() => setPaletteOpen(false)}
        onJumpToPage={navigateToPage}
        onJumpToAyah={handleJumpToAyah}
        onToggleBookmark={handleToggleBookmark}
      />

      {teacherMode && (
        <TeacherRingOrb
          state={teacherState}
          analyser={teacherController.getAnalyser()}
          onSkip={() => teacherController.skipCorrection()}
          onClose={() => {
            teacherController.stop();
            persistUser(userStore.updateSettings({ teacherMode: false }));
          }}
        />
      )}

      {(tasmiActive || tasmiStarting) && tasmiState && (
        <RecitationRibbon
          state={tasmiState}
          surahs={localizedSurahs}
          startingStatus={tasmiStartingStatus}
          randomPrompt={randomPrompt}
          errorDrill={errorDrill}
          kuttab={kuttabRibbon}
          onKuttabSkipListen={kuttabSession ? handleKuttabSkipListen : undefined}
          onKuttabRepeat={kuttabSession ? handleKuttabRepeat : undefined}
          onKuttabNext={kuttabSession ? handleKuttabNext : undefined}
          onReplayPrompt={
            randomPrompt && randomPool && tasmiState.passage
              ? () => {
                  void startRandomChallenge(
                    { promptAyah: randomPrompt.ayah, passage: tasmiState.passage! },
                    randomPool,
                    tasmiBlurEnabled,
                  );
                }
              : undefined
          }
          onNextRandom={
            randomPool
              ? () => {
                  const next = pickRandomChallenge(randomPool, catalog, {
                    excludePrompt: randomPrompt?.ayah ?? null,
                  });
                  if (next) {
                    void startRandomChallenge(next, randomPool, tasmiBlurEnabled);
                  }
                }
              : undefined
          }
          onDrillSkipListen={
            errorDrill
              ? () => {
                  void runDrillStep(errorDrill.ayahs, errorDrill.index, true);
                }
              : undefined
          }
          onDrillRepeat={
            errorDrill
              ? () => {
                  void runDrillStep(errorDrill.ayahs, errorDrill.index, false);
                }
              : undefined
          }
          onDrillNext={errorDrill ? handleDrillNext : undefined}
          readAlong={readAlongOn}
          onToggleReadAlong={
            tasmiState.mode === "memorization"
              ? (enabled) => persistUser(userStore.updateSettings({ tasmiReadAlong: enabled }))
              : undefined
          }
          onOpenOptions={() => {
            const isMemo = tasmiState.mode === "memorization";
            void handleStopTasmi().then(() => {
              if (isMemo) handleOpenTasmi(null);
              else handleOpenTilawah();
            });
          }}
          onStop={() => {
            if (tasmiStarting) {
              tilawaAbortRef.current?.abort();
              tilawaAbortRef.current = null;
              setModelLoading(null);
              tasmiStateRef.current = null;
              setTasmiState(null);
              setTasmiStarting(false);
              tasmiStartingRef.current = false;
            } else {
              void handleStopTasmi();
            }
          }}
        />
      )}

      {!todayStripClosed &&
        !hideAudioDock &&
        !overlayOpen &&
        !tasmiActive &&
        !tasmiStarting &&
        !audioState.isPlaying &&
        !audioState.isTalaqqiPause && (
        <TodayStrip
          due={dueMurajaah}
          streak={hafalanStreak.currentStreak}
          surahs={localizedSurahs}
          onStart={(card) =>
            void startTasmiSession(
              "memorization",
              { surah: card.surah, fromAyah: card.fromAyah, toAyah: card.toAyah },
              true,
              card.kind,
            )
          }
          onOpenSchedule={() => setSummaryModal({ open: true, tab: "schedule", summaryOnly: false, record: null })}
          onDismiss={() => {
            dismissTodayStrip(todayKey);
            setTodayStripClosed(true);
          }}
        />
      )}
      {(talaqqiCheck.listening !== null || talaqqiCheck.results.length > 0) &&
        !hideAudioDock &&
        !talaqqiReportOpen && (
        <TalaqqiResultCard
          results={talaqqiCheck.results}
          running={talaqqiRunning}
          listening={talaqqiCheck.listening}
          heardWords={talaqqiCheck.recitedWords.size}
          totalWords={talaqqiCheck.wordCount}
          surahs={localizedSurahs}
          onOpen={() => setTalaqqiReportOpen(true)}
          onDismiss={talaqqiCheck.clear}
        />
      )}
      {talaqqiReportOpen && (
        <TalaqqiReportModal
          results={talaqqiCheck.results}
          surahs={localizedSurahs}
          getAyahWords={wordLookup}
          onClose={() => setTalaqqiReportOpen(false)}
          onDone={() => {
            talaqqiCheck.clear();
            setTalaqqiReportOpen(false);
          }}
          onRepeat={({ surah, from, to }) => {
            talaqqiCheck.clear();
            setTalaqqiReportOpen(false);
            audioController.setTalaqqi(true);
            audioController.setScope({ kind: "custom", loop: false, from: `${surah}:${from}`, to: `${surah}:${to}` });
            handleJumpToAyah(`${surah}:${from}`);
            void audioController.playAyah(surah, from, false);
          }}
          onListenAyah={(ayah) => {
            setTalaqqiReportOpen(false);
            handleJumpToAyah(ayah);
            handlePlayAyah(ayah);
          }}
        />
      )}

      <TilawahSheet
        open={tilawahSheetOpen}
        visiblePages={visiblePages}
        glyphAyahs={glyphAyahs}
        surahs={localizedSurahs}
        lastSession={
          (userData.tilawahHistory ?? []).reduce<TilawahSessionRecord | null>(
            (newest, rec) => (!newest || rec.startedAt > newest.startedAt ? rec : newest),
            null,
          )
        }
        historyCount={userData.tilawahHistory?.length ?? 0}
        loadingProgress={modelLoading}
        isStarting={tasmiStarting}
        error={tasmiError}
        engine={tajweedAvailable ? userData.settings.tilawahEngine : "tilawa"}
        strictness={userData.settings.recitationStrictness}
        onChangeStrictness={
          tajweedAvailable
            ? (recitationStrictness) => persistUser(userStore.updateSettings({ recitationStrictness }))
            : undefined
        }
        onClose={() => setTilawahSheetOpen(false)}
        onCancelLoad={handleCancelModelLoad}
        onStart={(passage) => {
          clearModalReturn();
          void startTasmiSession("free", passage, false);
        }}
        onOpenHistory={() =>
          openChildFrom("tilawah", () => {
            setTilawahSheetOpen(false);
            setTilawahHistoryOpen(true);
          })
        }
        onOpenGuide={() =>
          openChildFrom("tilawah", () => {
            setTilawahSheetOpen(false);
            setTasmiGuideOpen(true);
          })
        }
      />

      <TasmiSheet
        open={tasmiSheetOpen}
        visiblePages={visiblePages}
        glyphAyahs={glyphAyahs}
        surahs={localizedSurahs}
        currentJuz={juzNumber}
        initialAyah={tasmiInitialAyah}
        historyCount={activeTasmiHistoryCount}
        murajaahCards={activeMurajaahCards}
        loadingProgress={modelLoading}
        isStarting={tasmiStarting}
        error={tasmiError}
        hifzBlurLevel={userData.settings.hifzBlurLevel}
        onChangeHifzBlurLevel={handleChangeHifzBlurLevel}
        engine={tajweedAvailable ? userData.settings.tasmiEngine : "tilawa"}
        strictness={userData.settings.recitationStrictness}
        onChangeStrictness={
          tajweedAvailable
            ? (recitationStrictness) => persistUser(userStore.updateSettings({ recitationStrictness }))
            : undefined
        }
        onClose={() => closeChildModal(() => setTasmiSheetOpen(false))}
        onCancelLoad={handleCancelModelLoad}
        onStartTilawah={handleOpenTilawah}
        onStartMemorization={(passage, enableBlur, kind) => {
          clearModalReturn();
          void startTasmiSession("memorization", passage, enableBlur, kind);
        }}
        onStartKuttab={handleStartKuttab}
        reciters={catalog.reciters}
        reciterId={audioState.reciterId}
        onChangeReciter={handleChangeReciter}
        playbackSpeed={audioState.speed}
        onChangePlaybackSpeed={audioController.setSpeed}
        onStartRandom={(pool, enableBlur) => {
          clearModalReturn();
          const challenge = pickRandomChallenge(pool, localizedCatalog);
          if (challenge) {
            void startRandomChallenge(challenge, pool, enableBlur);
          }
        }}
        onOpenHistory={() => openChildFrom("tasmi", handleOpenTasmiHistory)}
        onOpenGuide={() =>
          openChildFrom("tasmi", () => {
            setTasmiSheetOpen(false);
            setTasmiGuideOpen(true);
          })
        }
        streakSummary={{
          currentStreak: hafalanStreak.currentStreak,
          todaySessions: hafalanStreak.todaySessions,
          todayMinutes: hafalanStreak.todayMinutes,
        }}
      />

      <MistakesModal
        open={tilawahMistakesModal !== null}
        firstAyah={tilawahMistakesModal?.firstAyah ?? activeAyah}
        lastAyah={tilawahMistakesModal?.lastAyah ?? activeAyah}
        mistakes={tilawahMistakesModal?.mistakes ?? []}
        surahs={localizedSurahs}
        getAyahWords={wordLookup}
        onClose={() => setTilawahMistakesModal(null)}
        onJumpToAyah={handleJumpToAyah}
      />

      {tajweedGuideOpen && (
        <TajweedGuide onClose={() => closeChildModal(() => setTajweedGuideOpen(false))} />
      )}
      {aboutOpen && <AboutSources onClose={() => closeChildModal(() => setAboutOpen(false))} />}
      {tilawahHistoryOpen && (
        <TilawahHistoryModal
          history={userData.tilawahHistory ?? []}
          surahs={localizedSurahs}
          onClose={() => closeChildModal(() => setTilawahHistoryOpen(false))}
          onContinue={(ayah) => {
            clearModalReturn();
            setTilawahHistoryOpen(false);
            handleJumpToAyah(ayah);
          }}
          onOpenMistakes={(rec) => {
            if (!rec.mistakes || rec.mistakes.length === 0) return;
            void ensureWordLookup();
            setTilawahHistoryOpen(false);
            setTilawahMistakesModal({
              firstAyah: rec.firstAyah,
              lastAyah: rec.lastAyah,
              mistakes: rec.mistakes,
            });
          }}
          onDelete={(id) => persistUser(userStore.deleteTilawahHistory(id))}
          onStartTilawah={() => {
            setTilawahHistoryOpen(false);
            handleOpenTilawah();
          }}
        />
      )}

      {tasmiGuideOpen && (
        <TasmiGuide
          onClose={() => closeChildModal(() => setTasmiGuideOpen(false))}
          onStart={() => {
            clearModalReturn();
            setTasmiGuideOpen(false);
            if (!tasmiSheetOpen) handleOpenTasmi(null);
          }}
        />
      )}

      <TasmiSummaryModal
        open={summaryModal.open}
        initialTab={summaryModal.tab}
        summaryOnly={summaryModal.summaryOnly}
        record={summaryModal.record}
        history={userData.tasmiHistory}
        tilawahHistory={userData.tilawahHistory}
        excusedDays={userData.excusedDays}
        onSetExcusedDay={(dateKey, reason) => persistUser(userStore.setExcusedDay(dateKey, reason))}
        archivedIds={archivedTasmiIds}
        murajaahCards={userData.murajaahCards}
        archivedMurajaahIds={archivedMurajaahIds}
        surahs={localizedSurahs}
        catalog={localizedCatalog}
        mushafMap={mushafMap}
        halaqahs={userData.halaqahs}
        getAyahWords={wordLookup}
        ayahToPage={mushafMap.ayahToPage}
        onClose={() => closeChildModal(() => setSummaryModal((prev) => ({ ...prev, open: false })))}
        onPlayAyah={(ayah) => {
          handlePlayAyah(ayah, { singleAyah: true });
        }}
        onJumpToAyah={(ayah) => {
          clearModalReturn();
          setSummaryModal((prev) => ({ ...prev, open: false }));
          handleJumpToAyah(ayah);
        }}
        onJumpToPage={(page) => {
          clearModalReturn();
          setSummaryModal((prev) => ({ ...prev, open: false }));
          navigateToPage(page);
        }}
        onStartDrill={(ayahs) => {
          clearModalReturn();
          setSummaryModal((prev) => ({ ...prev, open: false }));
          void runDrillStep(ayahs, 0, false);
        }}
        onStartTasmiPassage={(passage) => {
          clearModalReturn();
          setSummaryModal((prev) => ({ ...prev, open: false }));
          void startTasmiSession("memorization", passage, true, "murajaah");
        }}
        onStartMurajaahCard={(card) => {
          clearModalReturn();
          setSummaryModal((prev) => ({ ...prev, open: false }));
          void startTasmiSession(
            "memorization",
            { surah: card.surah, fromAyah: card.fromAyah, toAyah: card.toAyah },
            true,
            card.kind,
          );
        }}
        onAddMurajaahCard={(input) => {
          persistUser(userStore.addMurajaahCard(input));
          showToast(trApp("Jadwal muraja'ah ditambahkan", "Muraja'ah schedule added"));
        }}
        onMarkMurajaahReviewed={(id) => {
          persistUser(userStore.markMurajaahReviewed(id));
          showToast(trApp("Jadwal ditandai selesai", "Schedule marked done"));
        }}
        onDeleteMurajaahCard={(id) => {
          persistUser(userStore.deleteMurajaahCard(id));
          showToast(trApp("Jadwal dihapus", "Schedule deleted"));
        }}
        onToggleArchiveMurajaahCard={(id, archived) => {
          persistUser(userStore.setMurajaahArchived(id, archived));
          showToast(
            archived
              ? trApp("Jadwal diarsipkan", "Schedule archived")
              : trApp("Jadwal dipulihkan", "Schedule restored"),
          );
        }}
        onDeleteHistory={(id) => {
          persistUser(userStore.deleteTasmiHistory(id));
        }}
        onToggleArchiveHistory={(id, archived) => {
          persistUser(userStore.setTasmiArchived(id, archived));
          showToast(
            archived
              ? trApp("Riwayat diarsipkan", "History archived")
              : trApp("Riwayat dipulihkan", "History restored"),
          );
        }}
        onSubmitToHalaqah={async (membership, rec) => {
          try {
            await submitHalaqahReport({
              membership,
              report: buildReportFromTasmi(rec),
            });
            showToast(trApp(`Setoran terkirim ke ${membership.name}`, `Report sent to ${membership.name}`));
          } catch (err) {
            showToast(
              err instanceof Error
                ? err.message
                : trApp("Gagal mengirim ke halaqah", "Failed to send to halaqah"),
            );
            throw err;
          }
        }}
      />

      <CompareAudioModal
        open={compareAyah !== null}
        ayah={compareAyah}
        surahName={
          compareAyah
            ? (surahByNumber.get(parseAyahKey(compareAyah).surah)?.name ?? "Surah")
            : ""
        }
        reciter={reciterById.get(audioState.reciterId) ?? catalog.reciters[0]}
        quranApi={quranApi}
        getArabicText={getAyahArabicText}
        onClose={() => closeChildModal(() => setCompareAyah(null))}
      />

      <TextQuizModal
        open={quizOpen}
        catalog={localizedCatalog}
        currentJuz={juzNumber}
        ensureWordLookup={ensureWordLookup}
        onClose={() => closeChildModal(() => setQuizOpen(false))}
        onJumpToAyah={handleJumpToAyah}
      />

      <HalaqahModal
        open={halaqahOpen}
        halaqahs={userData.halaqahs ?? []}
        initialJoinCode={halaqahInviteCode}
        surahs={localizedSurahs}
        onClose={() =>
          closeChildModal(() => {
            setHalaqahOpen(false);
            setHalaqahInviteCode(null);
          })
        }
        onSaveMembership={(membership) => {
          persistUser(userStore.upsertHalaqah(membership));
        }}
        onRemoveMembership={(code) => {
          persistUser(userStore.removeHalaqah(code));
        }}
        onNotify={showToast}
      />

      <ManageDataModal
        open={manageDataOpen}
        userData={userData}
        surahs={localizedSurahs}
        onClose={() => closeChildModal(() => setManageDataOpen(false))}
        onJumpToAyah={handleJumpToAyah}
        onToggleBookmark={handleToggleBookmark}
        onDeleteHighlight={(ayah) => handleSetHighlight(ayah, null)}
        onDeleteNote={(ayah) => handleSaveNote(ayah, "")}
        onUnhideAyah={(ayah) => persistUser(userStore.setAyahHidden(ayah, false))}
        onToggleArchiveTasmi={(id, archived) => {
          persistUser(userStore.setTasmiArchived(id, archived));
          showToast(
            archived
              ? trApp("Riwayat diarsipkan", "History archived")
              : trApp("Riwayat dipulihkan", "History restored"),
          );
        }}
        onDeleteTasmi={(id) => {
          persistUser(userStore.deleteTasmiHistory(id));
          showToast(trApp("Riwayat dihapus", "History deleted"));
        }}
        onToggleArchiveMurajaah={(id, archived) => {
          persistUser(userStore.setMurajaahArchived(id, archived));
          showToast(
            archived
              ? trApp("Jadwal diarsipkan", "Schedule archived")
              : trApp("Jadwal dipulihkan", "Schedule restored"),
          );
        }}
        onDeleteMurajaah={(id) => {
          persistUser(userStore.deleteMurajaahCard(id));
          showToast(trApp("Jadwal dihapus", "Schedule deleted"));
        }}
        onRemoveHalaqah={(code) => {
          persistUser(userStore.removeHalaqah(code));
          showToast(trApp("Halaqah dihapus dari daftar", "Halaqah removed from list"));
        }}
      />

      <SyncModal
        open={syncOpen}
        config={syncConfig}
        syncing={syncing}
        error={syncError}
        onClose={() => closeChildModal(() => setSyncOpen(false))}
        onConnect={async (code, workerUrl) => {
          const cfg: SyncConfig = { code, workerUrl };
          await executeSync(cfg, userDataRef.current, false);
        }}
        onSyncNow={async () => {
          if (!syncConfig) return;
          await executeSync(syncConfig, userDataRef.current, false);
        }}
        onDisconnect={() => {
          setSyncConfig(null);
          setSyncError(null);
          void platform.kvSet(SYNC_CONFIG_KEY, "").catch(() => undefined);
          showToast(trApp("Sync antar perangkat diputus", "Cross-device sync disconnected"));
        }}
        onExportBackup={async () => {
          const now = new Date();
          await saveBackupFile(buildBackup(userDataRef.current, now), backupFileName(now));
        }}
        onImportBackup={async (data) => {
          const saved = await userStore.replaceWith((current) => mergeBackup(current, data));
          if (mountedRef.current) setUserData(saved);
          showToast(trApp("Cadangan digabungkan", "Backup merged"));
        }}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        readingMode={readingMode}
        flowFontScale={userData.settings.flowFontScale}
        spreadMode={userData.settings.spreadMode}
        pageNav={userData.settings.pageNav}
        letterStyle={uses1441Letters ? "1441" : "1405"}
        theme={userData.settings.theme}
        language={userData.settings.language}
        hifzBlur={
          tasmiActive && tasmiState?.mode === "memorization"
            ? tasmiBlurEnabled
            : userData.settings.hifzBlur
        }
        hifzBlurLevel={userData.settings.hifzBlurLevel}
        wordTranslation={userData.settings.wordTranslation && !focusMode}
        tajweed={userData.settings.tajweed}
        recitationEngine={tajweedAvailable ? userData.settings.tasmiEngine : "tilawa"}
        onChangeRecitationEngine={
          tajweedAvailable
            ? (engine) =>
                persistUser(userStore.updateSettings({ tasmiEngine: engine, tilawahEngine: engine }))
            : undefined
        }
        recitationStrictness={userData.settings.recitationStrictness}
        onChangeRecitationStrictness={(recitationStrictness) =>
          persistUser(userStore.updateSettings({ recitationStrictness }))
        }
        halaqahConnected={(userData.halaqahs?.length ?? 0) > 0}
        syncConnected={syncConfig !== null}
        syncError={syncError}
        onChangeLanguage={handleChangeLanguage}
        onChangeReadingMode={(nextMode) => persistUser(userStore.updateSettings({ readingMode: nextMode }))}
        onChangeFlowFontScale={(flowFontScale) => persistUser(userStore.updateSettings({ flowFontScale }))}
        onChangeSpreadMode={handleChangeSpreadMode}
        onChangePageNav={(pageNav) => persistUser(userStore.updateSettings({ pageNav }))}
        onChangeLetterStyle={(letterStyle) =>
          persistUser(
            userStore.updateSettings(letterStyle === "1405" ? { letterStyle, tajweed: false } : { letterStyle }),
          )
        }
        onChangeTheme={handleChangeTheme}
        onToggleHifzBlur={() => {
          if (tasmiActive && tasmiState?.mode === "memorization") {
            setTasmiBlurEnabled((prev) => !prev);
          } else {
            handleToggleHifzBlur();
          }
        }}
        onChangeHifzBlurLevel={handleChangeHifzBlurLevel}
        onToggleWordTranslation={handleToggleWordTranslation}
        onToggleTajweed={() =>
          persistUser(
            userStore.updateSettings(
              userData.settings.tajweed ? { tajweed: false } : { tajweed: true, letterStyle: "1441" },
            ),
          )
        }
        onOpenTilawahHistory={() => openChildFrom("settings", () => setTilawahHistoryOpen(true))}
        onOpenGuide={() => openChildFrom("settings", () => setTasmiGuideOpen(true))}
        onOpenProgress={() =>
          openChildFrom("settings", () => {
            void ensureWordLookup();
            setSummaryModal({
              open: true,
              tab: "progress",
              record: userData.tasmiHistory[0] ?? null,
            });
          })
        }
        onOpenSchedule={() =>
          openChildFrom("settings", () => {
            setSummaryModal({
              open: true,
              tab: "schedule",
              record: userData.tasmiHistory[0] ?? null,
            });
          })
        }
        onOpenQuiz={() => openChildFrom("settings", () => setQuizOpen(true))}
        onOpenHalaqah={() =>
          openChildFrom("settings", () => {
            setHalaqahInviteCode(null);
            setHalaqahOpen(true);
          })
        }
        onOpenReader={() =>
          openChildFrom("settings", () => setReaderAyah(selected?.ayah ?? activeAyah))
        }
        onOpenTajweedGuide={() => openChildFrom("settings", () => setTajweedGuideOpen(true))}
        onOpenManageData={() => openChildFrom("settings", () => setManageDataOpen(true))}
        onOpenDownloads={() => openChildFrom("settings", () => openDownloads("audio"))}
        onOpenSync={() =>
          openChildFrom("settings", () => {
            setSyncError(null);
            setSyncOpen(true);
          })
        }
        onOpenAbout={() => openChildFrom("settings", () => setAboutOpen(true))}
        onCheckUpdate={isAppUpdaterAvailable() ? () => void handleManualCheckUpdate() : undefined}
        updateAvailableLabel={androidUpdate ? androidUpdate.tag || androidUpdate.name : undefined}
      />

      {androidUpdate && !updateBannerDismissed && (
        <div className="update-banner" role="region" aria-label={trApp("Pembaruan aplikasi", "App update")}>
          <div className="update-banner__text">
            <strong>
              {trApp("Pembaruan tersedia", "Update available")}
              {androidUpdate.tag ? ` · ${androidUpdate.tag}` : ""}
            </strong>
            <span>
              {updateProgress !== null
                ? trApp(`Mengunduh ${updateProgress}%…`, `Downloading ${updateProgress}%…`)
                : updateNeedsPerm
                  ? trApp("Izinkan sumber ini lalu ketuk Pasang", "Allow this source then tap Install")
                  : trApp("Unduh & pasang langsung di aplikasi", "Download & install directly in-app")}
            </span>
          </div>
          <div className="update-banner__actions">
            <button
              type="button"
              className="update-banner__btn"
              disabled={updateProgress !== null}
              onClick={handleStartAndroidUpdate}
            >
              {updateProgress !== null
                ? `${updateProgress}%`
                : updateNeedsPerm
                  ? trApp("Pasang", "Install")
                  : trApp("Update", "Update")}
            </button>
            <button
              type="button"
              className="ayah-popover__close"
              aria-label={trApp("Tutup", "Dismiss")}
              onClick={() => setUpdateBannerDismissed(true)}
            >
              ×
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`reader-toast ${toast.persistent ? "reader-toast--persistent" : ""}`}
          role="status"
          aria-live="polite"
          onPointerDown={(e) => {
            toastSwipeStartRef.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            const start = toastSwipeStartRef.current;
            toastSwipeStartRef.current = null;
            if (!start) return;
            const dx = Math.abs(e.clientX - start.x);
            const dy = e.clientY - start.y;
            if (dx >= 36 || dy >= 28) dismissToast();
          }}
          onPointerCancel={() => {
            toastSwipeStartRef.current = null;
          }}
        >
          <span className="reader-toast__text">{toast.message}</span>
          {toast.persistent && (
            <button
              type="button"
              className="reader-toast__close"
              aria-label={trApp("Tutup notifikasi", "Dismiss notification")}
              onClick={dismissToast}
            >
              ×
            </button>
          )}
        </div>
      )}
    </div>
    </LanguageProvider>
  );
}

export default App;
