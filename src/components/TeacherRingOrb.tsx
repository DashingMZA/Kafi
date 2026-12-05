import { useEffect, useRef } from "react";
import type { TeacherOrbMood, TeacherUiState } from "../services/quran-teacher";

const MOOD_COLORS: Record<TeacherOrbMood, { primary: string; secondary: string; glow: string }> = {
  calm: {
    primary: "#19a896",
    secondary: "#d4b468",
    glow: "rgba(25, 168, 150, 0.32)",
  },
  positive: {
    primary: "#34d399",
    secondary: "#6ee7b7",
    glow: "rgba(52, 211, 153, 0.36)",
  },
  correct: {
    primary: "#e0a958",
    secondary: "#f07178",
    glow: "rgba(224, 169, 88, 0.36)",
  },
};

export interface TeacherRingOrbProps {
  state: TeacherUiState;
  analyser: AnalyserNode | null;
  onSkip?: () => void;
  onClose?: () => void;
}

/**
 * Floating Siri-like AI Assistant sound ring that pulses organically to live audio energy
 * from QuranTeacherController's AnalyserNode.
 */
export function TeacherRingOrb({ state, analyser, onSkip, onClose }: TeacherRingOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const moodRef = useRef<TeacherOrbMood>(state.mood);
  moodRef.current = state.mood;

  useEffect(() => {
    if (!state.active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 64;
    canvas.width = size * dpr;
    canvas.height = size * dpr;

    const bins = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    let rafId = 0;
    let smoothEnergy = 0;
    let t0 = performance.now();

    const frame = (now: number) => {
      const t = (now - t0) / 1000;
      let targetEnergy = 0.08 + Math.sin(t * 2.2) * 0.03;
      if (analyser && bins) {
        analyser.getByteFrequencyData(bins);
        let sum = 0;
        const n = Math.min(32, bins.length);
        for (let i = 0; i < n; i += 1) sum += bins[i];
        const avg = sum / (n * 255);
        if (avg > 0.01) targetEnergy = Math.min(1, avg * 2.4);
      }
      smoothEnergy += (targetEnergy - smoothEnergy) * 0.18;

      const palette = MOOD_COLORS[moodRef.current];
      const cx = (size * dpr) / 2;
      const cy = (size * dpr) / 2;
      const baseR = 18 * dpr;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Soft outer aura
      const grad = ctx.createRadialGradient(cx, cy, baseR * 0.3, cx, cy, baseR * (1.6 + smoothEnergy * 0.4));
      grad.addColorStop(0, palette.glow);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Two layered harmonic Siri-like rings
      for (let ring = 0; ring < 2; ring += 1) {
        ctx.beginPath();
        const steps = 64;
        const amp = (2.2 + smoothEnergy * 7.5) * dpr * (ring === 0 ? 1 : 0.72);
        const phase = t * (ring === 0 ? 2.4 : -1.9);
        for (let i = 0; i <= steps; i += 1) {
          const ang = (i / steps) * Math.PI * 2;
          const wave =
            Math.sin(ang * 3 + phase) * 0.55 +
            Math.cos(ang * 5 - phase * 1.3) * 0.45;
          const r = baseR + wave * amp;
          const x = cx + Math.cos(ang) * r;
          const y = cy + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = ring === 0 ? palette.primary : palette.secondary;
        ctx.lineWidth = (ring === 0 ? 2.4 : 1.5) * dpr;
        ctx.stroke();
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [state.active, analyser]);

  if (!state.active) return null;

  return (
    <div className="teacher-orb" role="status" aria-live="polite">
      <canvas ref={canvasRef} className="teacher-orb__canvas" aria-hidden="true" />
      <div className="teacher-orb__body">
        <span className="teacher-orb__title">Guru Al-Qur&apos;an AI</span>
        {state.caption && <span className="teacher-orb__caption">{state.caption}</span>}
      </div>
      {state.stage === "playing" && onSkip && (
        <button type="button" className="teacher-orb__btn" onClick={onSkip}>
          Lewati
        </button>
      )}
      {onClose && (
        <button
          type="button"
          className="teacher-orb__close"
          onClick={onClose}
          aria-label="Tutup Guru Al-Qur'an"
        >
          ×
        </button>
      )}
    </div>
  );
}
