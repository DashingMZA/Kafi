<div align="center">

<img src="public/icons/icon-192.png" width="96" height="96" alt="Ikon Kafi" />

# Kafi — Penyimak Tilawah & Hafalan Quran Pribadi

**Mushaf Madinah 15 baris dengan penyimak Tilawah, Hafalan (Setor, Kuttab, Uji Acak), dan koreksi tajwid yang berjalan 100% di perangkat.**

**Bahasa Indonesia** · [English (Global)](README.en.md)

[![Deploy web](https://github.com/jafoam/Kafi/actions/workflows/deploy-web.yml/badge.svg)](https://github.com/jafoam/Kafi/actions/workflows/deploy-web.yml)
[![Rilis](https://img.shields.io/github/v/release/jafoam/Kafi?include_prereleases&label=rilis)](https://github.com/jafoam/Kafi/releases)
![Platform](https://img.shields.io/badge/platform-Web%20%C2%B7%20Android%20%C2%B7%20macOS%20%C2%B7%20Windows-2f7d68)
![Privasi](https://img.shields.io/badge/audio-100%25%20on--device-0f766e)
[![Lisensi: GPL-3.0](https://img.shields.io/badge/lisensi-GPL--3.0-blue)](LICENSE)

[**Buka Versi Web**](https://kafi.zudd.in) · [**Unduh Aplikasi (Releases)**](https://github.com/jafoam/Kafi/releases) · [**Laporkan Masalah**](https://github.com/jafoam/Kafi/issues/new/choose)

<br />

<img src="docs/screenshots/desktop-mushaf.png" alt="Kafi Desktop — Mushaf Madinah dua halaman" width="100%" />

</div>

> [!NOTE]
> Kafi masih dalam tahap **alpha**. Fitur dan format data masih dapat berubah antarversi.

## Tampilan Aplikasi

<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/mobile-mushaf-sepia.png" alt="Mushaf Sepia dengan warna tajwid" width="210" /><br />
      <sub><b>Mushaf Sepia & Tajwid</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/mobile-hafalan.png" alt="Mode Hafalan: Setor, Kuttab, dan Uji Acak" width="210" /><br />
      <sub><b>Hafalan, Kuttab & Uji Acak</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/mobile-tilawah.png" alt="Mode Tilawah on-device tema gelap" width="210" /><br />
      <sub><b>Tilawah On-Device</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/mobile-amoled-translation.png" alt="Mode Terjemahan tema Hitam AMOLED" width="210" /><br />
      <sub><b>Terjemahan · Hitam AMOLED</b></sub>
    </td>
  </tr>
</table>

<details>
<summary><b>Lihat tampilan Desktop Mode Gelap + Tajwid + Panel Terjemahan & Tafsir</b></summary>
<br />
<p align="center">
  <img src="docs/screenshots/desktop-dark-study.png" alt="Kafi Desktop Mode Gelap dengan Tajwid dan Panel Terjemahan" width="100%" />
</p>
</details>

## Fitur Utama

### Mushaf & Mode Baca
- **Mushaf Madinah 15 baris** (cetakan 1405 QCF v1 dan cetakan 1441 QCF v4 berwarna tajwid) yang dirender dari font glyph QCF — tajam di semua ukuran layar.
- **Tiga mode baca**: **Mushaf**, **Terjemahan** (per ayat), dan **Bacaan** (aliran teks Arab dengan pembatas halaman).
- **Navigasi & tampilan fleksibel**: geser halaman, gulir berkelanjutan, atau gulir **Per hal.**; tampilan 1 halaman / 2 halaman; serta **Mode Fokus** layar penuh.
- **Empat tema**: **Terang**, **Sepia**, **Gelap**, dan **Hitam AMOLED** dengan antarmuka Liquid Glass.
- **Pencarian teks & suara**: pencarian cepat surah/juz/halaman/teks Arab (`⌘K` / `Ctrl+K`), ditambah **Pencarian Suara** on-device — cukup bacakan potongan ayat untuk melompat langsung ke ayat tersebut.

### Tilawah & Hafalan On-Device
- **100% di perangkat, tanpa kirim audio ke server** — tersedia dua pilihan mesin pengenalan bacaan:
  - **[`@tilawa/core`](https://tilawa.dev/)** (ONNX Runtime WebGPU/WASM).
  - **[TajweedFormer dari Quran Lab](https://sdk.quranlab.ai/)** — berjalan lokal di **Web, Android, dan Windows** (unduh model sekali, ±57 MB) dengan pemeriksaan ketepatan kata sekaligus hukum tajwid (**panjang mad, qalqalah, dan syaddah**) beserta saran perbaikannya.
- **Mode Tilawah**: baca dari ayat mana saja; halaman dan sorotan kata otomatis mengikuti bacaanmu, dengan cek tajwid opsional dan riwayat tilawah.
- **Mode Hafalan**:
  - **Setor Hafalan (Tasmi')**: penanda kesalahan per kata, **Sembunyikan Ayat** (*Hifz Blur*: penuh atau kata awal saja), latihan ulang kesalahan, dan ringkasan evaluasi.
  - **Metode Kuttab**: siklus hafalan terstruktur **Manzil → Tikrar → Rabt → Sabaq → Sabqi** dengan panduan setiap tahap.
  - **Uji Acak** per rentang juz atau surah, jadwal muraja'ah berbasis *spaced repetition* (SRS), **Today Strip** (target harian & hari izin), serta **Statistik Pola Tajwid 30 Hari** pada tampilan Progres.

### Murottal, Talaqqi, Terjemahan & Tafsir
- **Audio murottal** per ayat dari 10 qari dengan transisi tanpa jeda, pengulangan, kecepatan putar, *sleep timer*, dan **Mode Talaqqi** interaktif yang menyimak setiap giliran bacaanmu.
- **Kontrol media native Android**: dukungan **MediaSession**, **MediaStyle**, dan **HyperIsland** untuk kontrol dari layar kunci, notifikasi, dan Bluetooth.
- **Terjemahan & tafsir lengkap**: terjemahan Indonesia (Kemenag RI, Kompleks Raja Fahd, The Sabiq Company) & Inggris (Saheeh International, Abdel Haleem, Yusuf Ali), terjemahan per kata, Tafsir Kemenag RI, serta tafsir klasik.
- **Catatan & sinkronisasi**: bookmark, highlight, catatan pribadi, serta sinkronisasi antarperangkat opsional (enkripsi ujung-ke-ujung AES-GCM via kode sinkronisasi atau **Google Sign-In**).

### Offline-First
- Halaman mushaf, audio murottal, terjemahan, tafsir, dan model pengenalan suara dapat disimpan lokal untuk digunakan sepenuhnya tanpa koneksi internet.

## Platform

| Platform | Status | Cara Memasang |
| --- | --- | --- |
| **Web (PWA)** | Tersedia | Buka [kafi.zudd.in](https://kafi.zudd.in), lalu pasang ke layar utama dari menu browser |
| **Android 7.0+** (`arm64`) | Alpha | Unduh APK dari [Releases](https://github.com/jafoam/Kafi/releases) |
| **macOS** (Apple Silicon / `arm64`) | Alpha | Unduh `.dmg` dari [Releases](https://github.com/jafoam/Kafi/releases), seret **Kafi** ke **Applications**, lalu jalankan `xattr -cr /Applications/Kafi.app` (lihat catatan di bawah) |
| **Windows** (64-bit / `x64`) | Alpha | Unduh `-setup.exe` dari [Releases](https://github.com/jafoam/Kafi/releases); jika muncul SmartScreen klik **More info** → **Run anyway** |

> [!NOTE]
> **Pengguna macOS (Apple Silicon):** Karena build alpha belum ditandatangani dengan sertifikat Apple Developer ID berbayar (*notarized*), macOS Gatekeeper akan menampilkan pesan *"Kafi is damaged and can't be opened"* saat file diunduh dari browser. Ini bukan file korup — hapus atribut karantina sekali di Terminal setelah memindahkan aplikasi ke folder **Applications**:
> ```bash
> xattr -cr /Applications/Kafi.app
> ```

> [!IMPORTANT]
> Pada iPhone, beberapa keterbatasan WebKit di mode PWA Home Screen masih terus disempurnakan. Jika mengalami kendala audio atau mikrofon, gunakan Safari secara langsung sebagai alternatif.

## Memulai Pengembangan

Prasyarat: **Node.js 20+** dan npm.

```bash
git clone https://github.com/jafoam/Kafi.git
cd Kafi
npm install
npm run fetch:fonts   # unduh 604 font halaman QCF (±47 MB, tidak disimpan di repositori)
npm run dev
```

Aplikasi berjalan di `http://localhost:5173`.

### Perintah

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Server pengembangan Vite |
| `npm run build` | Build produksi ke `dist/` |
| `npm test` | Menjalankan seluruh tes (Vitest) |
| `npm run typecheck` | Pemeriksaan tipe TypeScript |
| `npm run verify:mushaf` | Mencocokkan data mushaf offline dengan rujukan Tanzil |
| `npm run fetch:fonts` | Mengunduh font halaman QCF v1 |
| `npm run fetch:pages`, `fetch:pages-v2`, `fetch:words` | Membangun ulang data halaman dan terjemahan per kata dari Quran.com API |
| `npm run android:build` | Build APK Android |

### Variabel Lingkungan

Semua bersifat opsional.

| Variabel | Fungsi |
| --- | --- |
| `VITE_MUSHAF_BASE_URL` | Lokasi gambar halaman mushaf di CDN (misalnya Cloudflare R2) |
| `VITE_ORT_WASM_PATH` | Lokasi runtime ONNX WASM jika di-*host* sendiri |
| `VITE_SYNC_URL` | Alamat layanan sinkronisasi (`sync-worker/`) |

### Struktur Proyek

```
src/
  components/   Komponen antarmuka (mushaf, dock audio, Tilawah, Hafalan/Kuttab, panel)
  services/     Logika inti: audio, Tilawah/Tasmi', Kuttab, SRS, sinkronisasi, pencarian
  platform/     Adapter penyimpanan & integrasi native untuk web dan Tauri
  data/         Data mushaf, katalog surah, tabel tajwid, dan daftar sumber
  i18n/         Dukungan antarmuka Bahasa Indonesia dan Inggris
public/         Service worker, manifest PWA, ikon global
src-tauri/      Aplikasi native (Tauri v2, Rust, Kotlin MediaSession) untuk Android & desktop
sync-worker/    Cloudflare Worker untuk sinkronisasi terenkripsi & Google Sign-In
scripts/        Skrip pengambilan, patch manifest, dan verifikasi data
tests/          Tes unit dan integrasi
```

## Pengujian

```bash
npm test
npm run typecheck
```

`npm run verify:mushaf` memeriksa bahwa 6.236 ayat pada data mushaf offline muncul lengkap, tepat sekali, dan berurutan; jumlah kata setiap ayat sesuai rujukan Tanzil; setiap halaman cetakan 1405 dimulai dari ayat yang benar; dan setiap glyph tergambar pada font halamannya. Pemeriksaan yang sama juga berjalan di `npm test`. Tambahkan `--refresh` untuk mengunduh ulang data rujukan.

Pemeriksaan ini tidak memverifikasi bentuk huruf dan harakat di dalam glyph (bergantung pada font Kompleks Raja Fahd) maupun pewarnaan tajwid.

## Deployment

### Web (Cloudflare Pages)

Setiap *push* ke `main` menjalankan [`deploy-web.yml`](.github/workflows/deploy-web.yml): typecheck, tes, build, lalu `wrangler pages deploy` ke proyek Pages `kafi`.

Konfigurasi yang dibutuhkan pada environment GitHub `cloudflare`:
- Secret `CLOUDFLARE_API_TOKEN` (izin *Cloudflare Pages: Edit*) dan `CLOUDFLARE_ACCOUNT_ID`.
- Variable opsional `VITE_MUSHAF_BASE_URL`, `VITE_ORT_WASM_PATH`, dan `VITE_SYNC_URL`.

Runtime ONNX WASM (±27 MB) dikirim dalam bentuk terkompresi (`dist/ort/*.wasm.gz`, ±6,6 MB) agar setiap file tetap di bawah batas 25 MiB Cloudflare Pages, lalu dibuka di browser oleh `src/services/ort-wasm.ts`.

### Android

Build tanpa SDK lokal: jalankan workflow [**Build Android APK**](.github/workflows/build-android.yml) dari tab **Actions**, lalu unduh artefaknya.

Build lokal membutuhkan **JDK 17**, **Android SDK dan NDK** (`ANDROID_HOME`, `NDK_HOME`), dan target Rust Android:

```bash
rustup target add aarch64-linux-android
npm run fetch:fonts
npm run android:init
npm run android:build    # APK
npm run android:aab      # Android App Bundle
```

Identitas aplikasi: `com.zuddin.kafi`, `minSdkVersion 24`. Audio yang diunduh disimpan melalui `PlatformAdapter` (`cache_put` di Rust menulis ke `app_data_dir/cache/audio/`), sehingga jalur penyimpanannya sama di web, desktop, dan Android.

### Sinkronisasi

`sync-worker/` adalah Cloudflare Worker yang menyimpan data pengguna di Workers KV. Data dienkripsi di perangkat dengan AES-GCM menggunakan kunci yang diturunkan dari kode sinkronisasi pengguna, sehingga server hanya menerima data terenkripsi dan tidak pernah menerima kode tersebut.

```bash
cd sync-worker
npx wrangler deploy
```

## Kontribusi

Laporan bug dan usulan fitur dapat diajukan melalui [Issues](https://github.com/jafoam/Kafi/issues/new/choose). Untuk kontribusi kode, baca [CONTRIBUTING.md](CONTRIBUTING.md) terlebih dahulu.

## Sumber Data dan Atribusi

Daftar ini juga tersedia di aplikasi melalui **Pengaturan → Tentang aplikasi → Tentang & Sumber Data** (`src/data/acknowledgements.ts`).

### Mushaf dan Teks
- **[Kompleks Percetakan Al-Qur'an Raja Fahd (KFGQPC)](https://qurancomplex.gov.sa/)**: halaman Mushaf Madinah 15 baris dan font glyph QCF.
- **[Quran.com API v4](https://api-docs.quran.com/)**: tata letak halaman, font QCF v1 dan font tajwid (v4), terjemahan (Kemenag RI, Kompleks Raja Fahd, The Sabiq Company, Saheeh International, M.A.S. Abdel Haleem, A. Yusuf Ali, transliterasi), terjemahan per kata, dan tafsir (Al-Muyassar, Ibnu Katsir, Ath-Thabari, Al-Qurthubi, As-Sa'di).
- **[Tanzil](https://tanzil.net/)** (CC BY 3.0): teks Utsmani untuk pencarian dan Hafalan/Tasmi', serta data rujukan untuk `verify:mushaf`.
- **[eQuran.id](https://equran.id/)**: Tafsir Kemenag RI berbahasa Indonesia.
- **[Tafsir API](https://github.com/spa5k/tafsir_api)**: Tafsir As-Sa'di dan Al-Mukhtashar berbahasa Indonesia.
- **[Amiri](https://github.com/aliftype/amiri)** (SIL OFL 1.1): glyph basmalah dan nama surah, di-*subset* dan disertakan bersama lisensinya di `src/assets/fonts/`.

### Murottal
- **[EveryAyah](https://everyayah.com/)**: audio per ayat dari Mishary Alafasy, Mahmoud Khalil Al-Husary, Abdul Basit, Muhammad Siddiq Al-Minshawi, Abdurrahman As-Sudais, Saad Al-Ghamdi, Maher Al-Muaiqly, Saud Ash-Shuraim, Abu Bakr Ash-Shatri, dan Hani Ar-Rifai.

### Tilawah, Hafalan, dan Model
- **[Tilawa](https://tilawa.dev/)** (`@tilawa/core`, MIT): engine pengenalan bacaan on-device beserta model `spliced-clean` (CC BY 4.0).
- **[Quran Lab TajweedFormer](https://sdk.quranlab.ai/)** (SDK NPL-1.3): mesin pilihan untuk Tilawah dan Hafalan/Tasmi' di perangkat. Kafi memuat SDK yang di-host Quran Lab saat dipakai, jadi kodenya tidak ikut dibundel dengan kode GPL Kafi. Penandaan bacaan memakai engine yang didokumentasikan Quran Lab. Terima kasih kepada Quran Lab, sebuah wakaf, yang menyediakan SDK ini gratis.
- **[Quran Lab `quran-tajweed-phonetics`](https://huggingface.co/datasets/Quran-Lab/quran-tajweed-phonetics)** (NPL-1.2): dataset tempat mad, qalqalah, dan syaddah per ayat beserta nama hukum dan rujukan kitabnya.
- **[Tarteel `tlog`](https://huggingface.co/datasets/tarteel-ai/tlog)** (CC BY) dan **[QUD Technologies Quranic Universal Ayahs](https://huggingface.co/datasets/QUD-Technologies/quranic-universal-ayahs)** (CC BY): dataset audio pelatihan dan evaluasi.
- **[Muaalem](https://huggingface.co/obadx/muaalem-model-v3_2)** dan **[`quran-transcript`](https://github.com/obadx/quran-transcript)** (MIT): model guru dan fonemisasi rujukan.
- **[k2-fsa Icefall](https://github.com/k2-fsa/icefall)** (Apache-2.0): arsitektur streaming Zipformer.
- **[ONNX Runtime](https://github.com/microsoft/onnxruntime)** (MIT): inferensi WebGPU dan WASM di browser.

## Lisensi

Kode sumber Kafi dirilis di bawah [GNU General Public License v3.0](LICENSE) atau versi yang lebih baru. Anda bebas menggunakan, mempelajari, mengubah, dan mendistribusikan ulang Kafi, dengan syarat setiap karya turunan yang didistribusikan juga dirilis beserta kode sumbernya di bawah lisensi yang sama.

Lisensi ini hanya berlaku untuk kode Kafi. Teks Al-Qur'an, font mushaf, terjemahan, tafsir, audio murottal, dan model pengenalan bacaan tetap tunduk pada ketentuan masing-masing sumber yang tercantum pada bagian [Sumber Data dan Atribusi](#sumber-data-dan-atribusi).
