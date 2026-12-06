import type { AppLanguage } from "../data/types";
import quranPagesUrl from "../data/quran-pages.json?url";
import wordsIdUrl from "../data/word-translations.json?url";
import wordsEnUrl from "../data/word-translations-en.json?url";

export interface WordInfo {
  /** Word-by-word gloss in the active language. */
  translation: string;
  transliteration: string;
  position: number;
}

export interface SelectedWord {
  key: string;
  translation: string;
  transliteration: string;
}

export type PageWords = Map<string, WordInfo>;

interface ApiWord {
  position: number;
  char_type_name: string;
  code_v1?: string;
  translation?: { text?: string };
  transliteration?: { text?: string | null };
}

export function parsePageWords(raw: unknown): PageWords {
  const out: PageWords = new Map();
  const verses = (raw as { verses?: { words?: ApiWord[] }[] } | null)?.verses;
  if (!Array.isArray(verses)) return out;
  for (const verse of verses) {
    for (const w of verse.words ?? []) {
      if (w.char_type_name !== "word" || !w.code_v1) continue;
      out.set(w.code_v1, {
        translation: w.translation?.text ?? "",
        transliteration: w.transliteration?.text ?? "",
        position: w.position,
      });
    }
  }
  return out;
}

export interface WordTranslationLoader {
  load(page: number, lang?: AppLanguage): Promise<PageWords>;
  /** Loads word glosses keyed by `${surah}:${ayah}:${wordPosition}` (1-based), for QVP canvas hit-testing. */
  loadByAyahWord(page: number, lang?: AppLanguage): Promise<PageWords>;
}

interface BundledPageRow {
  t: "s" | "b" | "a";
  w?: [string, string[]][];
}

/**
 * Maps a mushaf page's `code_v1 -> WordInfo` table to `${surah}:${ayah}:${wordPos}` (1-based),
 * accounting for ayahs that started on the previous page.
 */
export function buildAyahWordMap(
  pageRows: unknown,
  prevPageRows: unknown,
  pageWords: PageWords,
): PageWords {
  const out: PageWords = new Map();
  if (!Array.isArray(pageRows)) return out;

  const counts = new Map<string, number>();
  if (Array.isArray(prevPageRows)) {
    for (const row of prevPageRows as BundledPageRow[]) {
      if (row.t !== "a" || !Array.isArray(row.w)) continue;
      for (const [ayah, codes] of row.w) {
        counts.set(ayah, (counts.get(ayah) ?? 0) + codes.length);
      }
    }
  }

  for (const row of pageRows as BundledPageRow[]) {
    if (row.t !== "a" || !Array.isArray(row.w)) continue;
    for (const [ayah, codes] of row.w) {
      for (const code of codes) {
        const pos = (counts.get(ayah) ?? 0) + 1;
        counts.set(ayah, pos);
        const info = pageWords.get(code);
        if (info) {
          out.set(`${ayah}:${pos}`, { ...info, position: pos });
        }
      }
    }
  }
  return out;
}

const BUNDLED_URLS: Record<AppLanguage, string> = {
  id: wordsIdUrl,
  en: wordsEnUrl,
};

/** Fetches word-by-word glosses per mushaf page (QCF v1 codes) and keeps them in memory. */
export function createWordTranslationLoader(
  fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
): WordTranslationLoader {
  const cache = new Map<string, Promise<PageWords>>();
  const ayahWordCache = new Map<string, Promise<PageWords>>();
  const bundled: Partial<Record<AppLanguage, Promise<Record<string, Record<string, [string, string]>> | null>>> = {};
  let bundledPages: Promise<Record<string, unknown> | null> | null = null;
  const loadBundled = (lang: AppLanguage) =>
    (bundled[lang] ??= fetch(BUNDLED_URLS[lang])
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null));
  const loadBundledPages = () =>
    (bundledPages ??= fetch(quranPagesUrl)
      .then((res) => (res.ok ? (res.json() as Promise<Record<string, unknown>>) : null))
      .catch(() => null));

  function load(page: number, lang: AppLanguage = "id"): Promise<PageWords> {
    const key = `${lang}:${page}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const p = loadBundled(lang).then((all): PageWords | Promise<PageWords> => {
      const entry: Record<string, [string, string]> | undefined = all?.[String(page)];
      if (!entry) return fetchPage(page, lang, key);
      const out: PageWords = new Map();
      for (const [code, [translation, transliteration]] of Object.entries(entry)) {
        out.set(code, { translation, transliteration, position: 0 });
      }
      return out;
    });
    cache.set(key, p);
    return p;
  }

  return {
    load,
    loadByAyahWord(page, lang: AppLanguage = "id") {
      const key = `${lang}:${page}`;
      const hit = ayahWordCache.get(key);
      if (hit) return hit;
      const p = Promise.all([loadBundledPages(), load(page, lang)])
        .then(([pages, pageWords]) => {
          if (!pages) return new Map<string, WordInfo>();
          return buildAyahWordMap(
            pages[String(page)],
            page > 1 ? pages[String(page - 1)] : undefined,
            pageWords,
          );
        })
        .catch((err) => {
          ayahWordCache.delete(key);
          throw err;
        });
      ayahWordCache.set(key, p);
      return p;
    },
  };

  function fetchPage(page: number, lang: AppLanguage, cacheKey: string): Promise<PageWords> {
    const url = `https://api.quran.com/api/v4/verses/by_page/${page}?words=true&language=${lang}&word_fields=code_v1,transliteration&per_page=50&mushaf=2`;
    return fetcher(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} fetching word translations`);
        return res.json();
      })
      .then(parsePageWords)
      .catch((err) => {
        cache.delete(cacheKey);
        throw err;
      });
  }
}
