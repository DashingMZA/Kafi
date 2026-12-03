import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { TalaqqiReportModal, TalaqqiResultCard } from "../src/components/TalaqqiReport";
import type { TalaqqiAyahResult } from "../src/services/talaqqi-check";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const surahs = [{ number: 1, name: "Al-Fatihah", ayahs: 7 }] as never;
const results: TalaqqiAyahResult[] = [
  { ayah: "1:2", words: 4, heardWords: 4, status: "complete", mistakes: [], at: 1 },
  { ayah: "1:5", words: 4, heardWords: 2, status: "partial", mistakes: [], at: 3 },
  {
    ayah: "1:3",
    words: 2,
    heardWords: 2,
    status: "notes",
    mistakes: [{ id: "m", errorClass: "heard_vowel", surah: 1, ayah: 3, wordText: "ٱلرَّحِيمِ" }],
    at: 2,
  },
];

function mount(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return { host, root };
}

describe("talaqqi report", () => {
  it("shows the last turn while talaqqi runs", () => {
    const { host, root } = mount(
      <TalaqqiResultCard results={results} running surahs={surahs} onOpen={() => {}} onDismiss={() => {}} />,
    );
    expect(host.textContent).toContain("Ayat 5 · belum lengkap");
    expect(host.textContent).toContain("1 dari 3 ayat lengkap");
    act(() => root.unmount());
  });

  it("lists turns in reading order and offers the stretch that needs another turn", () => {
    const onRepeat = vi.fn();
    const { host, root } = mount(
      <TalaqqiReportModal
        results={results}
        surahs={surahs}
        onClose={() => {}}
        onDone={() => {}}
        onRepeat={onRepeat}
        onListenAyah={() => {}}
      />,
    );
    const items = [...host.querySelectorAll(".talaqqi-report__ayah")].map((e) => e.textContent);
    expect(items).toEqual(["Al-Fatihah ayat 2", "Al-Fatihah ayat 3", "Al-Fatihah ayat 5"]);
    expect(host.textContent).toContain("2 dari 4 kata terdengar");
    expect(host.textContent).toContain("bukan penilaian");
    const repeat = [...host.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Talaqqi lagi"))!;
    expect(repeat.textContent).toBe("Talaqqi lagi ayat 3–5");
    act(() => repeat.click());
    expect(onRepeat).toHaveBeenCalledWith({ surah: 1, from: 3, to: 5 });
    act(() => root.unmount());
  });
});
