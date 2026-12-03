import { describe, it, expect, vi } from "vitest";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { NumberField } from "../src/components/NumberField";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function typeInto(input: HTMLInputElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("NumberField", () => {
  it("lets the learner clear the box and type another ayah, and snaps back to a valid one on blur", () => {
    const seen = vi.fn();
    function Harness() {
      const [v, setV] = useState(1);
      return (
        <NumberField
          min={1}
          max={7}
          value={v}
          onChange={(n) => {
            seen(n);
            setV(n);
          }}
        />
      );
    }
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(<Harness />));
    const input = host.querySelector("input")!;

    act(() => input.focus());
    act(() => typeInto(input, ""));
    expect(input.value).toBe("");
    act(() => typeInto(input, "7"));
    expect(input.value).toBe("7");
    expect(seen).toHaveBeenLastCalledWith(7);

    act(() => typeInto(input, "99"));
    act(() => input.blur());
    expect(input.value).toBe("7");
    expect(seen).toHaveBeenLastCalledWith(7);

    act(() => input.focus());
    act(() => typeInto(input, ""));
    act(() => input.blur());
    expect(input.value).toBe("7");
    act(() => root.unmount());
  });
});
