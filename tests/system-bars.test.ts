import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { applyThemeColorMeta } from "../src/state/useSystemBars";

describe("theme-color meta", () => {
  it("ships a light and a dark theme-color matched to the system theme", () => {
    const html = fs.readFileSync("index.html", "utf8");
    expect(html).toContain('media="(prefers-color-scheme: light)" content="#ffffff"');
    expect(html).toContain('media="(prefers-color-scheme: dark)" content="#14181b"');
  });

  it("replaces the per-scheme pair with one tag in the app's colour", () => {
    document.head.innerHTML =
      '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">' +
      '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#14181b">';
    applyThemeColorMeta("#f7f0e2");
    const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    expect(metas).toHaveLength(1);
    expect(metas[0].content).toBe("#f7f0e2");
    expect(metas[0].hasAttribute("media")).toBe(false);
  });
});
