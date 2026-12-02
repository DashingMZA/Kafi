import { describe, expect, it } from "vitest";
import { createReadAlong } from "../src/state/read-along";

describe("createReadAlong", () => {
  const counts = (s: number, a: number) => (s === 1 && a === 2 ? 4 : 0);

  it("maps 0-based glyph indices to 1-based recited word keys", () => {
    const ra = createReadAlong(new Set(["1:2:1", "1:2:2"]), { surah: 1, ayah: 2, word: 2 }, counts);
    expect(ra.isRecited("1:2", 0)).toBe(true);
    expect(ra.isRecited("1:2", 1)).toBe(true);
    expect(ra.isRecited("1:2", 2)).toBe(false);
    expect(ra.isCurrent("1:2", 1)).toBe(true);
    expect(ra.isCurrent("1:2", 0)).toBe(false);
    expect(ra.isCurrent("1:3", 1)).toBe(false);
  });

  it("reveals the ayah-end ornament only after the last word is recited", () => {
    const partial = createReadAlong(new Set(["1:2:3"]), null, counts);
    expect(partial.isRecited("1:2", 4)).toBe(false);
    const done = createReadAlong(new Set(["1:2:4"]), null, counts);
    expect(done.isRecited("1:2", 4)).toBe(true);
  });
});
