<div align="center">

<img src="public/icons/icon-192.png" width="96" height="96" alt="Kafi Icon" />

# Kafi — Quran Recitation & Memorization On-Device Assistant

**15-line Madinah Mushaf with live Recitation tracking, Memorization (Tasmi', Kuttab, Random Test), and Tajweed feedback running 100% on-device.**

[Bahasa Indonesia](README.md) · **English (Global)**

[![Web Deploy](https://github.com/jafoam/Kafi/actions/workflows/deploy-web.yml/badge.svg)](https://github.com/jafoam/Kafi/actions/workflows/deploy-web.yml)
[![Release](https://img.shields.io/github/v/release/jafoam/Kafi?include_prereleases&label=release)](https://github.com/jafoam/Kafi/releases)
![Platforms](https://img.shields.io/badge/platforms-Web%20%C2%B7%20Android%20%C2%B7%20macOS%20%C2%B7%20Windows-2f7d68)
![Privacy](https://img.shields.io/badge/audio-100%25%20on--device-0f766e)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue)](LICENSE)

[**Open Web App**](https://kafi.zudd.in) · [**Download Releases**](https://github.com/jafoam/Kafi/releases) · [**Report an Issue**](https://github.com/jafoam/Kafi/issues/new/choose)

<br />

<img src="docs/screenshots/desktop-mushaf.png" alt="Kafi Desktop — Two-page Madinah Mushaf spread" width="100%" />

</div>

> [!NOTE]
> Kafi is currently in **alpha**. Features and data formats may evolve between releases.

## Screenshots

<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/mobile-mushaf-sepia.png" alt="Sepia Mushaf with Tajweed colors" width="210" /><br />
      <sub><b>Sepia Mushaf & Tajweed</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/mobile-hafalan.png" alt="Memorization modes: Tasmi', Kuttab, and Random Test" width="210" /><br />
      <sub><b>Hifz, Kuttab & Random Test</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/mobile-tilawah.png" alt="On-device Tilawah read-along in dark theme" width="210" /><br />
      <sub><b>On-Device Recitation</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/mobile-amoled-translation.png" alt="Translation mode in AMOLED True Black theme" width="210" /><br />
      <sub><b>Translation · AMOLED Black</b></sub>
    </td>
  </tr>
</table>

<details>
<summary><b>View Desktop Dark Theme + Tajweed + Translation & Tafsir Drawer</b></summary>
<br />
<p align="center">
  <img src="docs/screenshots/desktop-dark-study.png" alt="Kafi Desktop Dark Theme with Tajweed and Study Drawer" width="100%" />
</p>
</details>

## Features

### Mushaf & Reading Modes
- **15-line Madinah Mushaf** (1405H QCF v1 print and 1441H QCF v4 Tajweed-colored print) rendered directly from QCF glyph fonts — razor-sharp on any display.
- **Three reading modes**: **Mushaf**, **Translation** (verse-by-verse), and **Flow Reading** (continuous Arabic text with page dividers).
- **Flexible navigation**: sideways swipe, continuous vertical scroll, or snap-per-page scroll; single-page and two-page spread layouts; fullscreen **Focus Mode**.
- **Four themes**: **Light**, **Sepia**, **Dark**, and **AMOLED Black** with a translucent Liquid Glass UI.
- **Text & Voice Search**: instant Surah/Juz/page/Arabic text search (`⌘K` / `Ctrl+K`), plus on-device **Voice Search** — recite any snippet to jump straight to the matching ayah.

### On-Device Recitation & Memorization
- **100% on-device audio processing** — your voice never leaves your device. Choose between two local speech engines:
  - **[`@tilawa/core`](https://tilawa.dev/)** (ONNX Runtime WebGPU/WASM).
  - **[Quran Lab TajweedFormer](https://sdk.quranlab.ai/)** — available on **Web, Android, and Windows** (one-time ~57 MB model download), checking both word accuracy and Tajweed rules (**madd length, qalqalah, and shadda**) with actionable guidance.
- **Recitation (Tilawah) Mode**: recite from any ayah; pages and word highlights automatically follow your voice, with optional live Tajweed checks and recitation history.
- **Memorization (Hifz) Mode**:
  - **Tasmi' / Recite from Memory**: word-level mistake highlighting, **Hifz Blur** (hide full ayahs or show first word only), targeted mistake drills, and session reviews.
  - **Kuttab Method**: structured memorization cycle (**Manzil → Tikrar → Rabt → Sabaq → Sabqi**) with step-by-step phase guidance.
  - **Random Test** by Juz or Surah range, **Spaced Repetition (SRS)** muraja'ah scheduler, **Today Strip** (daily goals & excused days), and a **30-Day Tajweed Pattern Statistics** card in Progress view.

### Audio, Talaqqi, Translations & Tafsir
- **Gapless ayah-by-ayah audio** from 10 reciters with loop controls, playback speed, sleep timer, and interactive **Talaqqi Mode** that listens to each turn you recite back.
- **Native Android media controls**: **MediaSession**, **MediaStyle**, and **HyperIsland** support for lock-screen, notification, and Bluetooth playback controls.
- **Translations & Tafsir**: English (Saheeh International, Abdel Haleem, Yusuf Ali) and Indonesian (Kemenag RI, King Fahd Complex, Sabiq) translations, word-by-word meanings, and classical tafsirs (Al-Muyassar, Ibn Kathir, At-Tabari, Al-Qurtubi, As-Sa'di, Kemenag RI).
- **Personal study & sync**: bookmarks, highlights, personal notes, and optional end-to-end encrypted cross-device sync (AES-GCM via sync code or **Google Sign-In**).

### Offline-First
- Download mushaf pages, reciter audio, translations, tafsirs, and on-device speech models for complete offline use.

## Platforms

| Platform | Status | Installation |
| --- | --- | --- |
| **Web (PWA)** | Available | Open [kafi.zudd.in](https://kafi.zudd.in) and install to your home screen from your browser menu |
| **Android 7.0+** (`arm64`) | Alpha | Download the APK from [Releases](https://github.com/jafoam/Kafi/releases) |
| **macOS** (Apple Silicon / `arm64`) | Alpha | Download `.dmg` from [Releases](https://github.com/jafoam/Kafi/releases), drag **Kafi** to **Applications**, then run `xattr -cr /Applications/Kafi.app` (see note below) |
| **Windows** (64-bit / `x64`) | Alpha | Download `-setup.exe` from [Releases](https://github.com/jafoam/Kafi/releases); if SmartScreen appears, click **More info** → **Run anyway** |

> [!NOTE]
> **macOS (Apple Silicon) users:** Alpha builds are not yet notarized with a paid Apple Developer ID certificate, so Gatekeeper may show *"Kafi is damaged and can't be opened"*. The file is not corrupted — clear the quarantine attribute once in Terminal after moving the app to **Applications**:
> ```bash
> xattr -cr /Applications/Kafi.app
> ```

## Getting Started

Prerequisites: **Node.js 20+** and npm.

```bash
git clone https://github.com/jafoam/Kafi.git
cd Kafi
npm install
npm run fetch:fonts   # download 604 QCF page fonts (~47 MB, not stored in git)
npm run dev
```

The app runs at `http://localhost:5173`.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite development server |
| `npm run build` | Production build to `dist/` |
| `npm test` | Run all tests (Vitest) |
| `npm run typecheck` | TypeScript type checking |
| `npm run verify:mushaf` | Verify offline mushaf data against Tanzil reference |
| `npm run fetch:fonts` | Download QCF v1 page fonts |
| `npm run fetch:pages`, `fetch:pages-v2`, `fetch:words` | Rebuild page layouts and word translations from Quran.com API |
| `npm run android:build` | Build Android APK |

### Environment Variables

All variables are optional.

| Variable | Purpose |
| --- | --- |
| `VITE_MUSHAF_BASE_URL` | CDN base URL for mushaf page images (e.g., Cloudflare R2) |
| `VITE_ORT_WASM_PATH` | Self-hosted ONNX Runtime WASM path |
| `VITE_SYNC_URL` | Encrypted sync worker URL (`sync-worker/`) |

### Project Structure

```
src/
  components/   UI components (mushaf, audio dock, Tilawah, Hifz/Kuttab, study drawer)
  services/     Core logic: audio, recitation engines, Kuttab, SRS, sync, search
  platform/     Storage & native adapters for Web and Tauri
  data/         Mushaf data, surah catalog, tajweed tables, acknowledgements
  i18n/         Indonesian and English UI strings
public/         Service worker, PWA manifest, global app icons
src-tauri/      Native app (Tauri v2, Rust, Kotlin MediaSession) for Android & desktop
sync-worker/    Cloudflare Worker for E2E encrypted sync & Google Sign-In
scripts/        Data fetching, manifest patching, and verification scripts
tests/          Unit and integration tests
```

## Testing

```bash
npm test
npm run typecheck
```

`npm run verify:mushaf` verifies that all 6,236 ayahs in the offline mushaf data appear complete, exactly once, and in order; word counts match Tanzil; every 1405H page begins at the exact right ayah; and every glyph exists in its page font.

## Contributing

Bug reports and feature requests are welcome via [Issues](https://github.com/jafoam/Kafi/issues/new/choose). For code contributions, please read [CONTRIBUTING.md](CONTRIBUTING.md).

## Data Sources & Attributions

Also accessible in-app via **Settings → About → About & Data Sources** (`src/data/acknowledgements.ts`).

### Mushaf & Text
- **[King Fahd Glorious Quran Printing Complex (KFGQPC)](https://qurancomplex.gov.sa/)**: 15-line Madinah Mushaf pages and QCF glyph fonts.
- **[Quran.com API v4](https://api-docs.quran.com/)**: page layouts, QCF v1 & Tajweed (v4) fonts, translations, word-by-word meanings, and classical tafsirs.
- **[Tanzil](https://tanzil.net/)** (CC BY 3.0): Uthmani text for search & recitation matching, plus verification reference data.
- **[eQuran.id](https://equran.id/)**: Indonesian Kemenag RI Tafsir.
- **[Tafsir API](https://github.com/spa5k/tafsir_api)**: Indonesian As-Sa'di and Al-Mukhtashar tafsirs.
- **[Amiri](https://github.com/aliftype/amiri)** (SIL OFL 1.1): subsetted Basmalah and Surah header glyphs (`src/assets/fonts/`).

### Audio
- **[EveryAyah](https://everyayah.com/)**: ayah-by-ayah recitations by Mishary Alafasy, Mahmoud Khalil Al-Husary, Abdul Basit, Muhammad Siddiq Al-Minshawi, Abdurrahman As-Sudais, Saad Al-Ghamdi, Maher Al-Muaiqly, Saud Ash-Shuraim, Abu Bakr Ash-Shatri, and Hani Ar-Rifai.

### Recitation, Memorization & Models
- **[Tilawa](https://tilawa.dev/)** (`@tilawa/core`, MIT): on-device recitation recognition engine and `spliced-clean` model (CC BY 4.0).
- **[Quran Lab TajweedFormer](https://sdk.quranlab.ai/)** (SDK NPL-1.3): optional on-device engine for Recitation and Hifz/Tasmi'. Kafi loads the Quran Lab-hosted SDK at runtime so it is not bundled with Kafi's GPL code. Recitation judgements follow Quran Lab's documented engine. Thanks to Quran Lab, a waqf, for providing this SDK free of charge.
- **[Quran Lab `quran-tajweed-phonetics`](https://huggingface.co/datasets/Quran-Lab/quran-tajweed-phonetics)** (NPL-1.2): per-ayah madd, qalqalah, and shadda dataset with rule names and classical references.
- **[Tarteel `tlog`](https://huggingface.co/datasets/tarteel-ai/tlog)** (CC BY) & **[QUD Technologies Quranic Universal Ayahs](https://huggingface.co/datasets/QUD-Technologies/quranic-universal-ayahs)** (CC BY): training and evaluation datasets.
- **[Muaalem](https://huggingface.co/obadx/muaalem-model-v3_2)** & **[`quran-transcript`](https://github.com/obadx/quran-transcript)** (MIT): teacher model and phonetic reference.
- **[k2-fsa Icefall](https://github.com/k2-fsa/icefall)** (Apache-2.0): streaming Zipformer architecture.
- **[ONNX Runtime](https://github.com/microsoft/onnxruntime)** (MIT): WebGPU and WASM inference.

## License

Kafi's source code is released under the [GNU General Public License v3.0](LICENSE) or later. You are free to use, study, modify, and redistribute Kafi, provided any distributed derivative work is also released with its source code under the same license.

This license applies only to Kafi's source code. Quran text, mushaf fonts, translations, tafsirs, audio recitations, and speech models remain subject to their respective sources listed in [Data Sources & Attributions](#data-sources--attributions).
