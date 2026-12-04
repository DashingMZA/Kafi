import { useEffect, useRef } from "react";
import { useI18n } from "../i18n";
import { TasmiIcon, TilawahIcon } from "./CoreModes";

export interface TasmiLauncherProps {
  /** False while something else owns the screen (focus mode, an open Tasmi' session, a drawer). */
  visible: boolean;
  /** Show the one-time introduction to Tilawah and Tasmi'. */
  showHint: boolean;
  onDismissHint: () => void;
  onOpenGuide: () => void;
}

/** A one-time card beside the Tilawah and Tasmi' buttons that says what each one does. */
export function TasmiLauncher({
  visible,
  showHint,
  onDismissHint,
  onOpenGuide,
}: TasmiLauncherProps) {
  const { tr } = useI18n();
  const hintRef = useRef<HTMLDivElement>(null);
  const open = visible && showHint;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (hintRef.current?.contains(target)) return;
      onDismissHint();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDismissHint();
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onDismissHint]);

  return (
    <>
      {open && (
        <div
          ref={hintRef}
          className="tasmi-hint"
          role="dialog"
          aria-label={tr("Kenalan dengan Tilawah dan Hafalan", "Meet Tilawah and Hifz")}
        >
          <strong className="tasmi-hint__title">
            {tr("Kafi menyimak bacaanmu", "Kafi listens as you recite")}
          </strong>
          <dl className="tasmi-hint__modes">
            <div className="tasmi-hint__mode">
              <dt>
                <TilawahIcon size={15} />
                Tilawah
              </dt>
              <dd>
                {tr(
                  "Baca dari ayat mana saja. Halaman ikut berpindah mengikuti suaramu.",
                  "Recite from any ayah. The page turns as your voice moves on.",
                )}
              </dd>
            </div>
            <div className="tasmi-hint__mode">
              <dt>
                <TasmiIcon size={15} />
                {tr("Hafalan", "Hifz")}
              </dt>
              <dd>
                {tr(
                  "Hafal dengan metode Kuttab atau setor hafalan. Kafi menandai kata yang salah atau terlewat.",
                  "Memorize with the Kuttab method or recite from memory. Kafi flags missed or wrong words.",
                )}
              </dd>
            </div>
          </dl>
          <p className="tasmi-hint__text">
            {tr(
              "Suaramu diproses di perangkat dan tidak dikirim ke mana pun.",
              "Your voice is processed on-device and never sent anywhere.",
            )}
          </p>
          <div className="tasmi-hint__actions">
            <button
              type="button"
              className="tasmi-hint__primary"
              onClick={() => {
                onDismissHint();
                onOpenGuide();
              }}
            >
              {tr("Lihat panduan", "View guide")}
            </button>
            <button type="button" className="tasmi-hint__later" onClick={onDismissHint}>
              {tr("Nanti", "Later")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
