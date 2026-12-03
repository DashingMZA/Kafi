import { useI18n } from "../i18n";

/**
 * The qalqalah check of TajweedFormer: experimental in the calibration, so it shows only where the
 * learner turns it on, and says that it is not validated yet (engine.md, "What may show").
 */
export function QalqalahChoice({
  on,
  disabled,
  onChange,
}: {
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  const { tr } = useI18n();
  return (
    <>
      <div className="tasmi-sheet__inline">
        <span className="tasmi-sheet__label">{tr("Qalqalah", "Qalqalah")}</span>
        <div className="app-menu__segmented" role="radiogroup" aria-label={tr("Cek qalqalah", "Qalqalah check")}>
          {(
            [
              [false, tr("Tidak dicek", "Not checked")],
              [true, tr("Dicek", "Checked")],
            ] as const
          ).map(([value, label]) => (
            <button
              key={String(value)}
              type="button"
              role="radio"
              disabled={disabled}
              aria-checked={on === value}
              className={`app-menu__seg ${on === value ? "app-menu__seg--active" : ""}`}
              onClick={() => onChange(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="tasmi-sheet__option-scope">
        {tr(
          "Pengecekan qalqalah belum tervalidasi oleh Quran Lab, jadi tandanya bisa keliru. Mad selalu dicek.",
          "Quran Lab has not validated the qalqalah check yet, so its marks may be wrong. Madd is always checked.",
        )}
      </p>
    </>
  );
}
