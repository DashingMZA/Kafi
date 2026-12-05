import {
  QALUN_HEADER_LAYERS,
  QALUN_HEADER_SCALE,
  QALUN_HEADER_VIEWBOX,
  surahCalligraphyGlyph,
} from "../data/quran-assets-ornaments";

/**
 * Qalun 'an Nafi' surah header ornament from quran-ws/quran-assets recolored to Kafi's
 * soft teal & soft gold theme, with calligraphic surah name centered (QuranWsSurahNames).
 * Shared across Mushaf fallback, Reading mode, and Translation mode.
 */
export function SurahBanner({ surah, subtitle }: { surah: number; subtitle?: string }) {
  return (
    <div className="surah-banner surah-banner--qalun" aria-hidden={!subtitle}>
      <div className="surah-banner__box">
        <svg
          className="surah-banner__bg"
          viewBox={QALUN_HEADER_VIEWBOX}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <g transform={`scale(${QALUN_HEADER_SCALE})`}>
            {QALUN_HEADER_LAYERS.map((layer) => (
              <g
                key={layer.cls}
                className={`qalun-hdr__${layer.cls}`}
                fill={layer.stroke ? "none" : undefined}
                stroke={layer.stroke ? "currentColor" : "none"}
                strokeWidth={layer.stroke ? 4.2 : undefined}
              >
                {layer.paths.map((d, i) => (
                  <path key={i} d={d} />
                ))}
              </g>
            ))}
          </g>
        </svg>

        <div className="surah-banner__content" dir="rtl">
          <span className="surah-banner__name surah-banner__name--calligraphy">
            {surahCalligraphyGlyph(surah)}
          </span>
        </div>
      </div>
      {subtitle && <span className="surah-banner__sub">{subtitle}</span>}
    </div>
  );
}
