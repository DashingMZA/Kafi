import { useCallback, useEffect, useState } from "react";
import type { ReciterInfo } from "../data/types";

const FAVORITE_RECITERS_KEY = "kafi:favorite-reciters";
const CHANGE_EVENT = "kafi:favorite-reciters-changed";

function readFavorites(): Set<string> {
  try {
    const raw = window.localStorage.getItem(FAVORITE_RECITERS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((x): x is string => typeof x === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

export function sortRecitersWithFavorites(
  reciters: readonly ReciterInfo[],
  favorites: ReadonlySet<string>,
  query = "",
): ReciterInfo[] {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? reciters.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          (r.arabicName?.toLowerCase().includes(q) ?? false) ||
          (r.style?.toLowerCase().includes(q) ?? false),
      )
    : [...reciters];
  return filtered.sort((a, b) => {
    const aFav = favorites.has(a.id) ? 0 : 1;
    const bFav = favorites.has(b.id) ? 0 : 1;
    if (aFav !== bFav) return aFav - bFav;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
}

export function useFavoriteReciters() {
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => readFavorites());

  useEffect(() => {
    const sync = () => setFavoriteIds(readFavorites());
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const toggleFavorite = useCallback((id: string) => {
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem(FAVORITE_RECITERS_KEY, JSON.stringify([...next]));
        window.dispatchEvent(new Event(CHANGE_EVENT));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, []);

  return { favoriteIds, toggleFavorite };
}
