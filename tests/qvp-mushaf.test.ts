import { describe, expect, it, vi } from "vitest";
import {
  applyTajweedToQvpPage,
  classifyTajweedRule,
  clearTajweedFromQvpPage,
  qvpCacheKey,
  qvpLettersUrl,
  qvpPageUrl,
  qvpWordsUrl,
  TAJWEED_FAMILIES,
} from "../src/services/qvp-mushaf";
import type { QvpPage } from "@quran.ws/engine";

describe("qvp-mushaf (Quran Engine + Quran Tajweed)", () => {
  it("builds versioned cdn.quran.ws URLs and stable cache keys", () => {
    expect(qvpPageUrl(1)).toBe("https://cdn.quran.ws/qvp/v0.6.0/001.qvp");
    expect(qvpLettersUrl(604)).toBe("https://cdn.quran.ws/qvp/v0.6.0/604.qvl");
    expect(qvpWordsUrl(42)).toBe("https://cdn.quran.ws/qvp/v0.6.0/042.words.json");
    expect(qvpCacheKey("001.qvp")).toBe("qvp_v0.6.0_001.qvp");
  });

  it("classifies @quran.ws/tajwid-annotations ruleIds into Tajweed color families", () => {
    expect(TAJWEED_FAMILIES[classifyTajweedRule("qalqalah-sughra.1")]?.id).toBe("qalqalah");
    expect(TAJWEED_FAMILIES[classifyTajweedRule("noon-mushaddadah.1")]?.id).toBe("ghunnah");
    expect(TAJWEED_FAMILIES[classifyTajweedRule("madd-lazim-kalimi.1")]?.id).toBe("madd-lazim");
    expect(TAJWEED_FAMILIES[classifyTajweedRule("ikhfa-haqiqi.2")]?.id).toBe("ikhfa");
    expect(TAJWEED_FAMILIES[classifyTajweedRule("idgham-bighunnah.1")]?.id).toBe("idgham");
    expect(classifyTajweedRule("unknown-rule")).toBe(-1);
  });

  it("applies ayah code-point spans onto QvpPage wordChars and clears layer cleanly", () => {
    const style = vi.fn(() => 1);
    const clearLayer = vi.fn();
    const fakePage = {
      words: [
        { index: 0, surah: 1, ayah: 1, word: 1, text: "بِسْمِ" },
        { index: 1, surah: 1, ayah: 1, word: 2, text: "اللَّهِ" },
      ],
      hasLetters: () => true,
      hasForm: () => false,
      wordForm: () => "",
      style,
      clearLayer,
    } as unknown as QvpPage;

    const qalqalahIdx = classifyTajweedRule("qalqalah.1");
    applyTajweedToQvpPage(
      fakePage,
      {
        ruleIds: ["qalqalah.1"],
        spans: { "1:1": [[0, 2, 0]] },
        ruleFamily: new Int8Array([qalqalahIdx]),
      },
      false,
    );

    expect(clearLayer).toHaveBeenCalledTimes(1);
    expect(style).toHaveBeenCalledTimes(1);
    expect(style.mock.calls[0][1]).toBe(TAJWEED_FAMILIES[qalqalahIdx].colorLight);

    clearTajweedFromQvpPage(fakePage);
    expect(clearLayer).toHaveBeenCalledTimes(2);
  });
});
