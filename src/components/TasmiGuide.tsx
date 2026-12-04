import { useEffect, useState } from "react";
import { useI18n } from "../i18n";

export interface TasmiGuideProps {
  onClose: () => void;
  /** Close the guide and open the Tasmi' sheet. */
  onStart: () => void;
}

interface Step {
  title: string;
  body: string;
  points?: string[];
}

const STEPS_ID: Step[] = [
  {
    title: "Tilawah atau Hafalan",
    body: "Kafi menyimak bacaanmu dengan dua cara. Tombolnya ada di atas pemutar murottal, atau di kanan atas pada layar lebar.",
    points: [
      "Tilawah: mushaf terbuka, baca dari ayat mana saja. Halaman ikut berpindah mengikuti suaramu",
      "Hafalan: hafal dengan metode Kuttab, setor hafalan, atau uji acak",
    ],
  },
  {
    title: "Pilih ayat yang mau dihafal atau disetor",
    body: "Ketuk Hafalan. Surah dan ayat di halaman yang sedang terbuka sudah terpilih, tinggal atur rentangnya.",
    points: [
      "Setor: setor hafalan dari ayat ke ayat",
      "Kuttab: bimbingan menghafal bertahap dari nol sampai lancar",
      "Uji Acak: Kafi membacakan potongan ayat, kamu melanjutkan",
    ],
  },
  {
    title: "Cara kerja Siklus Kuttab",
    body: "Mode Kuttab meniru pola menghafal di halaqah agar hafalan baru cepat menempel dan hafalan lama tidak lupa. Kamu bisa pilih intensitas ulangan (Ringkas, Standar, atau Intensif).",
    points: [
      "1. Manzil (pemanasan): muraja'ah hafalan lama yang jatuh tempo sebelum menambah hafalan baru (opsional)",
      "2. Talaqqi, Tikrar & Rabt: dengar qari, ulangi tiap ayat sambil melihat mushaf (Tikrar), lalu sambung berantai dari ayat awal tanpa melihat (Rabt)",
      "3. Setoran Akhir (Sabaq): baca penuh rentang hari ini tanpa melihat. Jika ada yang salah, ulangi ayat yang ditandai lalu setor lagi",
      "4. Sabqi (7 hari terakhir): setelah Setoran Akhir lulus bersih, hafalan otomatis masuk jadwal Sabqi dan kamu diajak menguatkan hafalan 7 hari terakhir",
    ],
  },
  {
    title: "Izinkan mikrofon, sekali saja",
    body: "Saat pertama kali, Kafi mengunduh model suara lalu meminta izin mikrofon. Setelah itu Tilawah dan Hafalan jalan tanpa internet, dan suaramu tidak pernah dikirim ke mana pun.",
  },
  {
    title: "Bacakan dengan tartil",
    body: "Baca seperti setor ke guru. Ayat yang sudah kamu baca terbuka satu per satu di halaman.",
    points: [
      "Aktifkan Sembunyikan Ayat agar tidak tergoda melihat",
      "Lupa? Ketuk ayat untuk mengintip, nanti dicatat untuk diulang",
    ],
  },
  {
    title: "Lihat hasil dan ulangi yang salah",
    body: "Setelah selesai, kamu melihat ayat yang salah atau terlewat. Ayat itu masuk ke Muraja'ah Hari Ini supaya diulang di waktu yang tepat.",
  },
];

const STEPS_EN: Step[] = [
  {
    title: "Tilawah or Hifz",
    body: "Kafi listens to your recitation in two ways. The buttons sit above the murottal player, or at the top right on wide screens.",
    points: [
      "Tilawah: the mushaf stays open, recite from any ayah, and the page follows your voice",
      "Hifz: memorize with the Kuttab method, recite from memory, or take a random test",
    ],
  },
  {
    title: "Choose the ayahs to memorize or recite",
    body: "Tap Hifz. The surah and ayahs on your open page are already selected, just adjust the range.",
    points: [
      "Recite: recite your passage from memory ayah by ayah",
      "Kuttab: guided step-by-step memorization from scratch until fluent",
      "Random: Kafi plays a prompt ayah, and you continue",
    ],
  },
  {
    title: "How the Kuttab Cycle works",
    body: "Kuttab follows the classic halaqah rhythm so new verses stick while older memorization stays fresh. Pick your repeat pace (Quick, Standard, or Intensive).",
    points: [
      "1. Manzil (warm-up): review older due memorization before starting new ayahs (optional)",
      "2. Talaqqi, Tikrar & Rabt: listen to the reciter, repeat each ayah while looking at the mushaf (Tikrar), then chain from the first ayah from memory (Rabt)",
      "3. Final Sabaq: recite today's full passage from memory. If any word is flagged, drill those ayahs and try again",
      "4. Sabqi (last 7 days): once Final Sabaq passes cleanly, it is saved to your Sabqi schedule and you can reinforce other passages from the last 7 days",
    ],
  },
  {
    title: "Allow microphone access once",
    body: "On first use, the app downloads the speech model and requests microphone access. After that, Tilawah and Hifz run completely offline and your voice never leaves your device.",
  },
  {
    title: "Recite steadily",
    body: "Recite as you would to a teacher. Each ayah you recite reveals automatically on the page.",
    points: [
      "Turn on Hide Ayahs to avoid peeking",
      "Forgot a word? Tap an ayah to peek, and it will be logged for review",
    ],
  },
  {
    title: "Review results and drill mistakes",
    body: "When finished, you will see any missed or incorrect ayahs. They are scheduled in Today's Muraja'ah so you revisit them at the right time.",
  },
];

export function TasmiGuide({ onClose, onStart }: TasmiGuideProps) {
  const { isEn, tr } = useI18n();
  const steps = isEn ? STEPS_EN : STEPS_ID;
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const last = index === steps.length - 1;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={tr("Panduan Tilawah & Hafalan", "Tilawah & Hifz Guide")}
      onClick={onClose}
    >
      <div className="tasmi-guide" onClick={(e) => e.stopPropagation()}>
        <div className="tasmi-guide__header">
          <span className="tasmi-guide__eyebrow">
            {tr("Panduan Tilawah & Hafalan", "Tilawah & Hifz Guide")} · {index + 1}/{steps.length}
          </span>
          <button type="button" className="ayah-popover__close" aria-label={tr("Tutup", "Close")} onClick={onClose}>
            ×
          </button>
        </div>

        <div className="tasmi-guide__progress" aria-hidden="true">
          {steps.map((_, i) => (
            <span key={i} className={`tasmi-guide__bar ${i <= index ? "tasmi-guide__bar--on" : ""}`} />
          ))}
        </div>

        <div className="tasmi-guide__step" key={index}>
          <span className="tasmi-guide__num">{index + 1}</span>
          <h2 className="tasmi-guide__title">{step.title}</h2>
          <p className="tasmi-guide__body">{step.body}</p>
          {step.points && (
            <ul className="tasmi-guide__points">
              {step.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="tasmi-guide__actions">
          {index > 0 ? (
            <button type="button" className="tasmi-hint__later" onClick={() => setIndex(index - 1)}>
              {tr("Kembali", "Back")}
            </button>
          ) : (
            <button type="button" className="tasmi-hint__later" onClick={onStart}>
              {tr("Lewati, langsung mulai", "Skip and start")}
            </button>
          )}
          <button
            type="button"
            className="tasmi-hint__primary"
            onClick={() => (last ? onStart() : setIndex(index + 1))}
          >
            {last ? tr("Mulai Tasmi' sekarang", "Start Tasmi' now") : tr("Lanjut", "Next")}
          </button>
        </div>
      </div>
    </div>
  );
}
