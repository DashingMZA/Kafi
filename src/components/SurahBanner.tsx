import catalogJson from "../data/catalog.json";
import {
  SURAH_HEADER_INK_PATHS,
  SURAH_HEADER_SCALE,
  SURAH_HEADER_SLOT_PATHS,
  SURAH_HEADER_VIEWBOX,
  surahCalligraphyGlyph,
} from "../data/quran-assets-ornaments";
import type { Catalog } from "../data/types";

const surahByNumber = new Map(
  (catalogJson as unknown as Catalog).surahs.map((s) => [s.number, s]),
);

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

function toArabicDigits(n: number): string {
  return String(n).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)]);
}

/**
 * Authentic KFGQPC surah header ornament from quran-ws/quran-assets (mushaf-hafs-madinah-mumtaza),
 * recolored to Kafi's teal & gold theme, with Surah number on the right, calligraphic surah name
 * centered (QuranWsSurahNames), and Ayah count on the left — shared across all reading modes.
 */
export function SurahBanner({ surah }: { surah: number }) {
  const info = surahByNumber.get(surah);
  const surahNumLabel = info ? `سورة ${toArabicDigits(info.number)}` : "";
  const ayahCountLabel = info ? `${toArabicDigits(info.ayahs)} آية` : "";

  return (
    <div className="surah-banner surah-banner--ornate" aria-hidden="true">
      <svg
        className="surah-banner__bg"
        viewBox={SURAH_HEADER_VIEWBOX}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <rect width="100%" height="100%" rx="8" fill="var(--banner-bg)" />
        <g transform={`scale(${SURAH_HEADER_SCALE})`}>
          {SURAH_HEADER_SLOT_PATHS.map((d, i) => (
            <path key={`s-${i}`} d={d} fill="var(--banner-window)" />
          ))}
          {SURAH_HEADER_INK_PATHS.map((d, i) => (
            <path key={`i-${i}`} d={d} fill="var(--banner-gold)" />
          ))}
        </g>
      </svg>

      <div className="surah-banner__content" dir="rtl">
        <span className="surah-banner__meta surah-banner__meta--right surah-banner__pill">
          {surahNumLabel}
        </span>
        <span className="surah-banner__name surah-banner__name--calligraphy">
          {surahCalligraphyGlyph(surah)}
        </span>
        <span className="surah-banner__meta surah-banner__meta--left surah-banner__pill">
          {ayahCountLabel}
        </span>
      </div>
    </div>
  );
}
