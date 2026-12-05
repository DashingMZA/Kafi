import catalogJson from "../data/catalog.json";
import {
  SURAH_FRAME_BOX,
  SURAH_FRAME_PATH,
  SURAH_FRAME_VIEWBOX,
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
 * Symmetrical 1441H filigree surah header matching the Mushaf QVP canvas header,
 * with Surah number in the right medallion, calligraphic surah name centered, and
 * Makkiyah/Madaniyah in the left medallion (regular weight, teal & gold theme).
 */
export function SurahBanner({ surah }: { surah: number }) {
  const info = surahByNumber.get(surah);
  const surahNumLabel = info ? toArabicDigits(info.number) : "";
  const placeLabel = info?.location === "medina" ? "مدنية" : "مكية";

  return (
    <div className="surah-banner surah-banner--ornate" aria-hidden="true">
      <svg
        className="surah-banner__bg"
        viewBox={SURAH_FRAME_VIEWBOX}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <rect
          x={SURAH_FRAME_BOX.x}
          y={SURAH_FRAME_BOX.y}
          width={SURAH_FRAME_BOX.w}
          height={SURAH_FRAME_BOX.h}
          rx="180"
          fill="var(--banner-bg)"
        />
        <path d={SURAH_FRAME_PATH} fill="var(--banner-gold)" />
      </svg>

      <div className="surah-banner__content surah-banner__content--medallion" dir="rtl">
        <span className="surah-banner__medallion surah-banner__medallion--right">
          {surahNumLabel}
        </span>
        <span className="surah-banner__name surah-banner__name--calligraphy">
          {surahCalligraphyGlyph(surah)}
        </span>
        <span className="surah-banner__medallion surah-banner__medallion--left">
          {placeLabel}
        </span>
      </div>
    </div>
  );
}
