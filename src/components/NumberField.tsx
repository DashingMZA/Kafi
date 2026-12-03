import { useEffect, useState } from "react";

export interface NumberFieldProps {
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  ariaLabel?: string;
  onChange: (value: number) => void;
}

/**
 * A number box the learner can empty while typing. The value goes up only when the text is a number;
 * an empty or out-of-range box snaps back to a valid number when it loses focus.
 */
export function NumberField({ value, min, max, disabled, ariaLabel, onChange }: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(String(value));
  }, [value, editing]);

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      aria-label={ariaLabel}
      value={draft}
      disabled={disabled}
      onFocus={(e) => {
        setEditing(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "").slice(0, 3);
        setDraft(digits);
        if (digits !== "") onChange(Number(digits));
      }}
      onBlur={() => {
        setEditing(false);
        const n = Number(draft);
        const next = draft === "" || !Number.isFinite(n) ? value : Math.max(min, Math.min(max, n));
        if (next !== value) onChange(next);
        setDraft(String(next));
      }}
    />
  );
}
