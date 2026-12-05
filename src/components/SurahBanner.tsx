import { useId } from "react";
import {
  QALUN_HEADER_HEIGHT,
  QALUN_HEADER_LAYERS,
  QALUN_HEADER_SCALE,
  QALUN_HEADER_VIEWBOX,
  QALUN_HEADER_WIDTH,
  surahCalligraphyGlyph,
} from "../data/quran-assets-ornaments";

/**
 * Qalun 'an Nafi' surah header ornament from quran-ws/quran-assets (4-fold mirrored symmetry),
 * recolored to Kafi's soft teal & soft gold theme, with calligraphic surah name centered.
 * Shared across Mushaf fallback, Reading mode, and Translation mode.
 */
export function SurahBanner({ surah, subtitle }: { surah: number; subtitle?: string }) {
  const uid = useId().replace(/:/g, "");
  const quadId = `qalun-q-${uid}`;
  const cx = QALUN_HEADER_WIDTH / 2;
  const cy = QALUN_HEADER_HEIGHT / 2;

  return (
    <div className="surah-banner surah-banner--qalun" aria-hidden={!subtitle}>
      <div className="surah-banner__box">
        <svg
          className="surah-banner__bg"
          viewBox={QALUN_HEADER_VIEWBOX}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <g id={quadId} transform={`scale(${QALUN_HEADER_SCALE})`}>
              {QALUN_HEADER_LAYERS.map((layer) => (
                <g
                  key={layer.cls}
                  className={`qalun-hdr__${layer.cls}`}
                  fill={layer.stroke ? "none" : undefined}
                  stroke={layer.stroke ? "currentColor" : "none"}
                  strokeWidth={layer.stroke ? 4.39 : undefined}
                  strokeLinecap={layer.stroke ? "round" : undefined}
                  strokeLinejoin={layer.stroke ? "round" : undefined}
                >
                  {layer.paths.map((d, i) => (
                    <path key={i} d={d} />
                  ))}
                </g>
              ))}
            </g>
          </defs>
          <use href={`#${quadId}`} />
          <use href={`#${quadId}`} transform={`matrix(-1 0 0 1 ${QALUN_HEADER_WIDTH} 0)`} />
          <use href={`#${quadId}`} transform={`matrix(1 0 0 -1 0 ${QALUN_HEADER_HEIGHT})`} />
          <use href={`#${quadId}`} transform={`rotate(180 ${cx} ${cy})`} />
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
