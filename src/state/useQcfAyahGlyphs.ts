import { useEffect, useState } from "react";
import type { AyahKey } from "../data/types";
import type { GlyphPageLoader } from "../services/glyph-pages";

export interface QcfGlyph {
  code: string;
  fontFamily: string;
}

/**
 * Loads 1441H QCF page glyphs for a set of ayahs so report/mistake modals render the exact same
 * Mushaf Madinah 1441H calligraphy as the reader instead of falling back to system Arabic fonts.
 */
export function useQcfAyahGlyphs(
  ayahKeys: readonly AyahKey[],
  glyphLoader?: GlyphPageLoader | null,
  ayahToPage?: Record<string, number> | null,
  enabled = true,
): Record<string, QcfGlyph[]> {
  const [qcfByAyah, setQcfByAyah] = useState<Record<string, QcfGlyph[]>>({});
  const signature = enabled ? ayahKeys.join(",") : "";

  useEffect(() => {
    if (!enabled || !glyphLoader || !ayahToPage || ayahKeys.length === 0) return;

    const neededPages = new Set<number>();
    const wanted = new Set<AyahKey>();
    for (const key of ayahKeys) {
      wanted.add(key);
      const p = ayahToPage[key];
      if (p) {
        neededPages.add(p);
        if (p < 604) neededPages.add(p + 1);
      }
    }
    if (neededPages.size === 0) return;

    let live = true;
    const sortedPages = Array.from(neededPages).sort((a, b) => a - b);
    void Promise.all(sortedPages.map((p) => glyphLoader.load(p).catch(() => null))).then((loaded) => {
      if (!live) return;
      const map: Record<string, QcfGlyph[]> = {};
      for (const data of loaded) {
        if (!data) continue;
        for (const line of data.lines) {
          for (const w of line.words) {
            if (!wanted.has(w.ayah)) continue;
            (map[w.ayah] ??= []).push({ code: w.code, fontFamily: w.fontFamily ?? data.fontFamily });
          }
        }
      }
      setQcfByAyah(map);
    });

    return () => {
      live = false;
    };
    // `signature` captures `ayahKeys` content without re-fetching on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, signature, glyphLoader, ayahToPage]);

  return qcfByAyah;
}
