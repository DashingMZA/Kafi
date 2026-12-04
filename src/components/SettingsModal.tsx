import { useEffect, useState, type ReactNode } from "react";
import { TilawahIcon } from "./CoreModes";
import { useBackClose } from "../state/useBackClose";
import { SOURCE_CODE_URL } from "../data/acknowledgements";
import type {
  AppLanguage,
  HifzBlurLevel,
  LetterStyle,
  PageNavMode,
  ReadingMode,
  SpreadMode,
  ThemeMode,
} from "../data/types";
import { useI18n } from "../i18n";

const RELEASES_URL = `${SOURCE_CODE_URL}/releases/latest`;

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  language?: AppLanguage;
  onChangeLanguage?: (language: AppLanguage) => void;
  readingMode: ReadingMode;
  flowFontScale: number;
  spreadMode: SpreadMode;
  pageNav: PageNavMode;
  letterStyle: LetterStyle;
  theme: ThemeMode;
  hifzBlur: boolean;
  hifzBlurLevel: HifzBlurLevel;
  wordTranslation: boolean;
  tajweed: boolean;
  halaqahConnected?: boolean;
  syncConnected?: boolean;
  syncError?: string | null;
  onChangeReadingMode: (mode: ReadingMode) => void;
  onChangeFlowFontScale: (scale: number) => void;
  onChangeSpreadMode: (mode: SpreadMode) => void;
  onChangePageNav: (mode: PageNavMode) => void;
  onChangeLetterStyle: (style: LetterStyle) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onToggleHifzBlur: () => void;
  onChangeHifzBlurLevel: (level: HifzBlurLevel) => void;
  onToggleWordTranslation: () => void;
  onToggleTajweed: () => void;
  onOpenProgress: () => void;
  onOpenTilawahHistory: () => void;
  onOpenGuide: () => void;
  onOpenSchedule: () => void;
  onOpenQuiz: () => void;
  onOpenHalaqah: () => void;
  onOpenReader: () => void;
  onOpenTajweedGuide: () => void;
  onOpenManageData: () => void;
  onOpenDownloads: () => void;
  onOpenSync: () => void;
  onOpenAbout: () => void;
  onCheckUpdate?: () => void;
  updateAvailableLabel?: string;
}

/** The settings tree: the first screen lists these, each opens its own page. */
type Page = "root" | "display" | "mushaf" | "hafalan" | "study" | "data" | "app";

const LANGUAGE_OPTIONS: { value: AppLanguage; label: string }[] = [
  { value: "id", label: "Indonesia" },
  { value: "en", label: "English" },
];

const LETTER_STYLE_OPTIONS: { value: LetterStyle; label: string }[] = [
  { value: "1405", label: "1405" },
  { value: "1441", label: "1441" },
];

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="app-menu__segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className={`app-menu__seg ${value === option.value ? "app-menu__seg--active" : ""}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const ICONS: Record<string, ReactNode> = {
  display: (
    <Svg>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </Svg>
  ),
  mushaf: (
    <Svg>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v18H6.5A2.5 2.5 0 0 1 4 18.5v-13Z" />
      <path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v18h5.5a2.5 2.5 0 0 0 2.5-2.5v-13Z" />
    </Svg>
  ),
  hafalan: (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </Svg>
  ),
  study: (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 10v6M12 7h.01" />
    </Svg>
  ),
  data: (
    <Svg>
      <ellipse cx="12" cy="6" rx="8" ry="3" />
      <path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6" />
      <path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
    </Svg>
  ),
  app: (
    <Svg>
      <rect x="6" y="3" width="12" height="18" rx="2.5" />
      <path d="M10 17h4" />
    </Svg>
  ),
  progress: (
    <Svg>
      <path d="M4 19h16M7 15v-4M12 15V7M17 15v-6" />
    </Svg>
  ),
  schedule: (
    <Svg>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M8 3v4M16 3v4M3 10h18" />
    </Svg>
  ),
  quiz: (
    <Svg>
      <path d="M9 11l3 3 6-6" />
      <path d="M20 12a8 8 0 1 1-4-6.9" />
    </Svg>
  ),
  halaqah: (
    <Svg>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 19a6 6 0 0 1 12 0" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M16 14.5a5 5 0 0 1 5 4.5" />
    </Svg>
  ),
  download: (
    <Svg>
      <path d="M12 3v12m0 0-4-4m4 4 4-4" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </Svg>
  ),
  sync: (
    <Svg>
      <path d="M20 11a8 8 0 0 0-14.5-4.6M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.5 4.6M20 20v-4h-4" />
    </Svg>
  ),
  about: (
    <Svg>
      <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z" />
    </Svg>
  ),
  guide: (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.2 9.4a2.8 2.8 0 0 1 5.4.9c0 1.8-2.6 2.4-2.6 3.7" />
      <path d="M12 17.2h.01" />
    </Svg>
  ),
};

function NavRow({
  icon,
  title,
  sub,
  status,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  sub?: string;
  status?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" className="settings-row" onClick={onClick}>
      <span className="settings-row__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="settings-row__text">
        <span className="settings-row__title">{title}</span>
        {sub && <span className="settings-row__sub">{sub}</span>}
      </span>
      {status}
      <span className="settings-row__trail" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

function SwitchRow({ title, sub, on, onToggle }: { title: string; sub?: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="settings-row" onClick={onToggle}>
      <span className="settings-row__text">
        <span className="settings-row__title">{title}</span>
        {sub && <span className="settings-row__sub">{sub}</span>}
      </span>
      <span className={`settings-switch ${on ? "settings-switch--on" : ""}`} aria-hidden="true" />
    </button>
  );
}

export function SettingsModal(props: SettingsModalProps) {
  const {
    open,
    onClose,
    language = "id",
    onChangeLanguage,
    readingMode,
    flowFontScale,
    spreadMode,
    pageNav,
    letterStyle,
    theme,
    hifzBlur,
    hifzBlurLevel,
    wordTranslation,
    tajweed,
    halaqahConnected = false,
    syncConnected = false,
    syncError = null,
    onChangeReadingMode,
    onChangeFlowFontScale,
    onChangeSpreadMode,
    onChangePageNav,
    onChangeLetterStyle,
    onChangeTheme,
    onToggleHifzBlur,
    onChangeHifzBlurLevel,
    onToggleWordTranslation,
    onToggleTajweed,
    onOpenProgress,
    onOpenTilawahHistory,
    onOpenGuide,
    onOpenSchedule,
    onOpenQuiz,
    onOpenHalaqah,
    onOpenReader,
    onOpenTajweedGuide,
    onOpenManageData,
    onOpenDownloads,
    onOpenSync,
    onOpenAbout,
    onCheckUpdate,
    updateAvailableLabel,
  } = props;
  const { tr } = useI18n();
  const [page, setPage] = useState<Page>("root");

  const closeSettings = () => {
    setPage("root");
    onClose();
  };

  useBackClose(open && page !== "root", () => setPage("root"));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (page !== "root") setPage("root");
      else closeSettings();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, page, onClose]);

  if (!open) return null;

  const openAndClose = (action: () => void) => () => {
    onClose();
    action();
  };

  const readingModeOptions: { value: ReadingMode; label: string }[] = [
    { value: "mushaf", label: "Mushaf" },
    { value: "translation", label: tr("Terjemahan", "Translation") },
    { value: "reading", label: tr("Bacaan", "Reading") },
  ];

  const pageNavOptions: { value: PageNavMode; label: string }[] = [
    { value: "swipe", label: tr("Geser", "Swipe") },
    { value: "scroll", label: tr("Gulir", "Scroll") },
    { value: "scroll-page", label: tr("Per hal.", "Snap") },
  ];

  const spreadOptions: { value: SpreadMode; label: string }[] = [
    { value: "auto", label: tr("Otomatis", "Auto") },
    { value: "single", label: tr("1 Hal.", "1 Page") },
    { value: "double", label: tr("2 Hal.", "2 Pages") },
  ];

  const themeOptions: { value: ThemeMode; label: string; ariaLabel: string }[] = [
    { value: "light", label: tr("Terang", "Light"), ariaLabel: tr("Tema Kertas Terang", "Light Paper Theme") },
    { value: "sepia", label: "Sepia", ariaLabel: tr("Tema Sepia Hangat", "Warm Sepia Theme") },
    { value: "dark", label: tr("Gelap", "Dark"), ariaLabel: tr("Tema Malam Gelap", "Dark Night Theme") },
    { value: "black", label: tr("Hitam", "Black"), ariaLabel: tr("Tema Hitam untuk layar AMOLED", "True Black Theme for AMOLED screens") },
  ];

  const labelOf = <T extends string>(options: readonly { value: T; label: string }[], value: T) =>
    options.find((o) => o.value === value)?.label ?? value;

  const pageTitles: Record<Exclude<Page, "root">, string> = {
    display: tr("Tampilan", "Display"),
    mushaf: "Mushaf",
    hafalan: tr("Hafalan dan muraja'ah", "Memorization and review"),
    study: tr("Belajar", "Study"),
    data: tr("Data dan offline", "Data and offline"),
    app: tr("Tentang aplikasi", "About the app"),
  };

  const syncStatus = syncError ? (
    <span className="settings-row__status settings-row__status--warn">{tr("Perlu cek", "Check sync")}</span>
  ) : syncConnected ? (
    <span className="settings-row__status">{tr("Aktif", "Active")}</span>
  ) : null;

  const renderRoot = () => (
    <>
      <section className="settings-group" aria-labelledby="settings-grp-read">
        <h3 id="settings-grp-read" className="settings-group__title">
          {tr("Membaca", "Reading")}
        </h3>
        <div className="settings-card">
          <NavRow
            icon={ICONS.display}
            title={pageTitles.display}
            sub={[
              labelOf(themeOptions, theme),
              labelOf(readingModeOptions, readingMode),
              onChangeLanguage ? labelOf(LANGUAGE_OPTIONS, language) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            onClick={() => setPage("display")}
          />
          <NavRow
            icon={ICONS.mushaf}
            title={pageTitles.mushaf}
            sub={[
              tr(`Huruf ${letterStyle}`, `${letterStyle} script`),
              tajweed ? tr("Tajwid warna", "Color tajweed") : null,
              hifzBlur ? tr("Ayat disembunyikan", "Ayahs hidden") : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            onClick={() => setPage("mushaf")}
          />
        </div>
      </section>

      <section className="settings-group" aria-labelledby="settings-grp-hafalan">
        <h3 id="settings-grp-hafalan" className="settings-group__title">
          {tr("Hafalan dan belajar", "Memorization and study")}
        </h3>
        <div className="settings-card">
          <NavRow
            icon={ICONS.hafalan}
            title={pageTitles.hafalan}
            sub={tr("Riwayat, progres, jadwal, kuis, halaqah", "History, progress, schedule, quiz, halaqah")}
            status={halaqahConnected ? <span className="settings-row__status">Halaqah</span> : undefined}
            onClick={() => setPage("hafalan")}
          />
          <NavRow
            icon={ICONS.study}
            title={pageTitles.study}
            sub={tr("Tafsir dan hukum tajwid", "Tafsir and tajweed rules")}
            onClick={() => setPage("study")}
          />
        </div>
      </section>

      <section className="settings-group" aria-labelledby="settings-grp-data">
        <h3 id="settings-grp-data" className="settings-group__title">
          {tr("Data dan aplikasi", "Data and app")}
        </h3>
        <div className="settings-card">
          <NavRow
            icon={ICONS.data}
            title={pageTitles.data}
            sub={tr("Unduhan, sync, dan data tersimpan", "Downloads, sync, and saved data")}
            status={syncStatus}
            onClick={() => setPage("data")}
          />
          <NavRow
            icon={ICONS.app}
            title={pageTitles.app}
            sub={tr("Sumber data, Quran Lab, dan versi aplikasi", "Data sources, Quran Lab, and app versions")}
            status={updateAvailableLabel ? <span className="settings-row__status">{tr("Baru", "New")}</span> : undefined}
            onClick={() => setPage("app")}
          />
        </div>
      </section>
    </>
  );

  const renderDisplay = () => (
    <div className="settings-card">
      {onChangeLanguage && (
        <div className="settings-control-row">
          <span className="settings-row__title">{tr("Bahasa", "Language")}</span>
          <div className="app-menu__seg-compact">
            <Segmented label={tr("Pilih bahasa", "Choose language")} value={language} options={LANGUAGE_OPTIONS} onChange={onChangeLanguage} />
          </div>
        </div>
      )}

      <div className="settings-control-row settings-control-row--stack">
        <span className="settings-row__title">{tr("Tema", "Theme")}</span>
        <div className="app-menu__swatches" role="group" aria-label={tr("Tema warna", "Color theme")}>
          {themeOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`app-menu__swatch ${theme === option.value ? "app-menu__swatch--active" : ""}`}
              aria-pressed={theme === option.value}
              aria-label={option.ariaLabel}
              onClick={() => onChangeTheme(option.value)}
            >
              <span className={`theme-dot theme-dot--${option.value}`} aria-hidden="true" />
              <span className="app-menu__swatch-name">{option.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="settings-control-row settings-control-row--stack">
        <span className="settings-row__title">{tr("Mode baca", "Reading mode")}</span>
        <Segmented label={tr("Mode baca", "Reading mode")} value={readingMode} options={readingModeOptions} onChange={onChangeReadingMode} />
      </div>

      {readingMode !== "mushaf" && (
        <div className="settings-control-row">
          <span className="settings-row__title">{tr("Ukuran huruf", "Font size")}</span>
          <div className="flow-font-stepper" role="group" aria-label={tr("Ukuran huruf", "Font size")}>
            <button
              type="button"
              className="flow-font-stepper__btn"
              aria-label={tr("Perkecil huruf", "Decrease font size")}
              disabled={flowFontScale <= 0.85}
              onClick={() => onChangeFlowFontScale(Math.max(0.85, Math.round((flowFontScale - 0.15) * 100) / 100))}
            >
              A−
            </button>
            <span className="flow-font-stepper__val">{Math.round(flowFontScale * 100)}%</span>
            <button
              type="button"
              className="flow-font-stepper__btn"
              aria-label={tr("Perbesar huruf", "Increase font size")}
              disabled={flowFontScale >= 1.6}
              onClick={() => onChangeFlowFontScale(Math.min(1.6, Math.round((flowFontScale + 0.15) * 100) / 100))}
            >
              A+
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const renderMushaf = () => (
    <>
      <section className="settings-group" aria-labelledby="settings-mushaf-letters">
        <h3 id="settings-mushaf-letters" className="settings-group__title">
          {tr("Huruf", "Script")}
        </h3>
        <div className="settings-card">
          <div className="settings-control-row">
            <span className="settings-row__title">{tr("Huruf Madinah", "Madinah script")}</span>
            <div className="app-menu__seg-compact">
              <Segmented label={tr("Gaya huruf", "Script style")} value={letterStyle} options={LETTER_STYLE_OPTIONS} onChange={onChangeLetterStyle} />
            </div>
          </div>
          <SwitchRow
            title={tr("Tajwid warna", "Color tajweed")}
            sub={tr("Hanya untuk huruf 1441", "1441 script only")}
            on={tajweed}
            onToggle={onToggleTajweed}
          />
          <SwitchRow
            title={tr("Terjemah kata", "Word by word")}
            sub={tr("Arti tiap kata saat diketuk", "Meaning of each word on tap")}
            on={wordTranslation}
            onToggle={onToggleWordTranslation}
          />
        </div>
      </section>

      {readingMode === "mushaf" && (
        <section className="settings-group" aria-labelledby="settings-mushaf-pages">
          <h3 id="settings-mushaf-pages" className="settings-group__title">
            {tr("Halaman", "Pages")}
          </h3>
          <div className="settings-card">
            <div className="settings-control-row">
              <span className="settings-row__title">{tr("Pindah halaman", "Page nav")}</span>
              <div className="app-menu__seg-compact">
                <Segmented label={tr("Pindah halaman", "Page navigation")} value={pageNav} options={pageNavOptions} onChange={onChangePageNav} />
              </div>
            </div>
            <div className="settings-control-row settings-control-row--spread">
              <span className="settings-row__title">{tr("Tata halaman", "Page layout")}</span>
              <div className="app-menu__seg-compact">
                <Segmented label={tr("Mode halaman", "Page spread")} value={spreadMode} options={spreadOptions} onChange={onChangeSpreadMode} />
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="settings-group" aria-labelledby="settings-mushaf-hifz">
        <h3 id="settings-mushaf-hifz" className="settings-group__title">
          {tr("Latihan hafalan", "Memorization practice")}
        </h3>
        <div className="settings-card">
          <SwitchRow
            title={tr("Sembunyikan ayat", "Hide ayahs")}
            sub={tr("Tutup teks untuk menguji hafalan", "Cover the text to test your memory")}
            on={hifzBlur}
            onToggle={onToggleHifzBlur}
          />
          {hifzBlur && (
            <div className="settings-control-row settings-control-row--sub">
              <Segmented
                label={tr("Tingkat sembunyi", "Blur level")}
                value={hifzBlurLevel}
                options={[
                  { value: "full", label: tr("Sembunyi penuh", "Full blur") },
                  { value: "first-word", label: tr("Tampil kata pertama", "Show first word") },
                ]}
                onChange={onChangeHifzBlurLevel}
              />
            </div>
          )}
        </div>
      </section>
    </>
  );

  const renderHafalan = () => (
    <div className="settings-card">
      <NavRow
        icon={<TilawahIcon size={18} />}
        title={tr("Riwayat Tilawah", "Tilawah history")}
        sub={tr("Sesi bacaan dan lanjutkan dari ayat terakhir", "Reading sessions and continue where you stopped")}
        onClick={openAndClose(onOpenTilawahHistory)}
      />
      <NavRow
        icon={ICONS.progress}
        title={tr("Progres dan streak", "Progress and streak")}
        sub={tr("Peta 30 juz, 114 surah, dan 604 halaman", "Map of 30 juz, 114 surahs, and 604 pages")}
        onClick={openAndClose(onOpenProgress)}
      />
      <NavRow
        icon={ICONS.schedule}
        title={tr("Jadwal muraja'ah", "Muraja'ah schedule")}
        sub={tr("Atur target ziyadah dan muraja'ah", "Set your ziyadah and revision targets")}
        onClick={openAndClose(onOpenSchedule)}
      />
      <NavRow
        icon={ICONS.quiz}
        title={tr("Kuis teks offline", "Offline text quiz")}
        sub={tr("Sambung dan urutkan ayat tanpa suara", "Continue and order ayahs silently")}
        onClick={openAndClose(onOpenQuiz)}
      />
      <NavRow
        icon={ICONS.halaqah}
        title="Halaqah"
        sub={tr("Grup setoran dengan kode, tanpa login", "Study circle with a code, no login")}
        status={halaqahConnected ? <span className="settings-row__status">{tr("Aktif", "Active")}</span> : undefined}
        onClick={openAndClose(onOpenHalaqah)}
      />
      <NavRow
        icon={ICONS.guide}
        title={tr("Panduan Tilawah & Hafalan", "Tilawah & Hifz guide")}
        sub={tr("Cara pakai Tilawah, Setor, dan siklus Kuttab", "How Tilawah, Recite, and the Kuttab cycle work")}
        onClick={openAndClose(onOpenGuide)}
      />
    </div>
  );

  const renderStudy = () => (
    <div className="settings-card">
      <NavRow
        icon={ICONS.mushaf}
        title={tr("Baca tafsir", "Read tafsir")}
        sub={tr("Terjemahan dan tafsir layar penuh", "Full-screen translation and tafsir")}
        onClick={openAndClose(onOpenReader)}
      />
      <NavRow
        icon={ICONS.study}
        title={tr("Hukum tajwid", "Tajweed rules")}
        sub={tr("Arti tiap warna tajwid", "What each tajweed color means")}
        onClick={openAndClose(onOpenTajweedGuide)}
      />
    </div>
  );

  const renderData = () => (
    <div className="settings-card">
      <NavRow
        icon={ICONS.download}
        title={tr("Unduh offline", "Offline downloads")}
        sub={tr("Murottal, halaman mushaf, tafsir, dan mesin suara", "Audio, mushaf pages, tafsir, and voice engines")}
        onClick={openAndClose(onOpenDownloads)}
      />
      <NavRow
        icon={ICONS.sync}
        title={tr("Sync perangkat", "Device sync")}
        sub={
          syncError
            ? tr("Sinkronisasi gagal. Ketuk untuk memeriksa.", "Sync failed. Tap to review.")
            : tr("Sinkronisasi terenkripsi tanpa login", "Encrypted sync, no login")
        }
        status={syncStatus}
        onClick={openAndClose(onOpenSync)}
      />
      <NavRow
        icon={ICONS.data}
        title={tr("Kelola data", "Manage data")}
        sub={tr("Arsipkan atau hapus riwayat, jadwal, dan catatan", "Archive or delete history, schedules, and notes")}
        onClick={openAndClose(onOpenManageData)}
      />
    </div>
  );

  const renderApp = () => (
    <div className="settings-card">
      {onCheckUpdate && (
        <NavRow
          icon={ICONS.download}
          title={tr("Cek pembaruan", "Check for updates")}
          sub={
            updateAvailableLabel
              ? tr(`Versi baru tersedia (${updateAvailableLabel})`, `New version available (${updateAvailableLabel})`)
              : tr("Periksa dan unduh APK terbaru", "Check and download the latest APK")
          }
          status={updateAvailableLabel ? <span className="settings-row__status">{tr("Baru", "New")}</span> : undefined}
          onClick={openAndClose(onCheckUpdate)}
        />
      )}
      <NavRow
        icon={ICONS.about}
        title={tr("Tentang dan sumber", "About and sources")}
        sub={tr("Lisensi, sumber mushaf, dan Quran Lab", "Licenses, mushaf sources, and Quran Lab")}
        onClick={openAndClose(onOpenAbout)}
      />
      <a className="settings-row settings-row--ext" href={RELEASES_URL} target="_blank" rel="noopener noreferrer" onClick={onClose}>
        <span className="settings-row__icon" aria-hidden="true">
          {ICONS.app}
        </span>
        <span className="settings-row__text">
          <span className="settings-row__title">{tr("Aplikasi di GitHub", "App on GitHub")}</span>
          <span className="settings-row__sub">{tr("Unduh APK Android dan versi desktop", "Download the Android APK and desktop builds")}</span>
        </span>
        <span className="settings-row__trail settings-row__trail--ext" aria-hidden="true">
          ↗
        </span>
      </a>
    </div>
  );

  const body: Record<Page, () => ReactNode> = {
    root: renderRoot,
    display: renderDisplay,
    mushaf: renderMushaf,
    hafalan: renderHafalan,
    study: renderStudy,
    data: renderData,
    app: renderApp,
  };

  const title = page === "root" ? tr("Pengaturan", "Settings") : pageTitles[page];

  return (
    <div className="settings-backdrop" role="dialog" aria-modal="true" aria-label={title} onClick={closeSettings}>
      <div className="settings-sheet" onClick={(e) => e.stopPropagation()}>
        <header className="settings-sheet__header">
          {page === "root" ? (
            <h2 className="settings-sheet__title">{title}</h2>
          ) : (
            <div className="settings-sheet__nav">
              <button
                type="button"
                className="settings-sheet__back"
                onClick={() => setPage("root")}
                aria-label={tr("Kembali ke Pengaturan", "Back to Settings")}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>
              <div className="settings-sheet__heading">
                <span className="settings-sheet__crumb">{tr("Pengaturan", "Settings")}</span>
                <h2 className="settings-sheet__title">{title}</h2>
              </div>
            </div>
          )}
          <button
            type="button"
            className="ayah-popover__close settings-sheet__close"
            aria-label={tr("Tutup pengaturan", "Close settings")}
            onClick={closeSettings}
          >
            ×
          </button>
        </header>

        <div className="settings-sheet__body" key={page}>
          {body[page]()}
        </div>
      </div>
    </div>
  );
}
