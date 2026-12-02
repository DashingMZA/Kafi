import { useI18n } from "../i18n";

export interface CoreModesProps {
  /** "bar" sits in the wide-screen top bar; "dock" is the full-width row above the phone player. */
  variant: "bar" | "dock";
  onStartTilawah: () => void;
  onOpenTasmi: () => void;
  className?: string;
}

export function TilawahIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 6.5C10.2 5 7.6 4.5 4 4.8v13.4c3.6-.3 6.2.2 8 1.8 1.8-1.6 4.4-2.1 8-1.8V4.8c-3.6-.3-6.2.2-8 1.7Z" />
      <path d="M12 6.5V20" />
    </svg>
  );
}

export function TasmiIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z" />
    </svg>
  );
}

/** The two things Kafi does with your voice: follow your reading (Tilawah) and check your memorization (Tasmi'). */
export function CoreModes({ variant, onStartTilawah, onOpenTasmi, className = "" }: CoreModesProps) {
  const { tr } = useI18n();
  return (
    <div
      className={`core-modes core-modes--${variant} ${className}`}
      role="group"
      aria-label={tr("Baca dengan suara", "Recite aloud")}
    >
      <button
        type="button"
        className="core-modes__btn core-modes__btn--tilawah"
        onClick={onStartTilawah}
        title={tr(
          "Tilawah: baca dari ayat mana saja, halaman mengikuti suaramu",
          "Tilawah: recite from any ayah and the mushaf follows your voice",
        )}
      >
        <TilawahIcon />
        <span>Tilawah</span>
      </button>
      <button
        type="button"
        className="core-modes__btn core-modes__btn--tasmi"
        onClick={onOpenTasmi}
        title={tr(
          "Tasmi': setor hafalan, Kafi menandai kata yang salah atau terlewat",
          "Tasmi': recite from memory and Kafi flags missed or wrong words",
        )}
      >
        <TasmiIcon />
        <span>Tasmi&apos;</span>
      </button>
    </div>
  );
}
