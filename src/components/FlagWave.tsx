// Bandeira ondulando: desenha a imagem em fatias verticais com um
// deslocamento senoidal (mastro à esquerda, ponta livre à direita) e um
// sombreado leve nas "dobras". Respeita "reduzir movimento".
import { useEffect, useRef } from "react";
import { flagWave, shadeFor } from "@/lib/flag-wave";

export function FlagWave({
  src,
  maxWidth = 640,
  widthRatio = 0.94,
  onReady,
}: {
  src: string;
  maxWidth?: number;
  /** Fração da largura da tela usada pela bandeira. */
  widthRatio?: number;
  onReady?: () => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let stopped = false;
    const reduced =
      typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const img = new Image();
    img.onload = () => {
      if (stopped) return;
      const w = Math.round(Math.min(window.innerWidth * widthRatio, maxWidth));
      const h = Math.round((w * img.height) / img.width);
      const amp = h * 0.05;
      const pad = Math.ceil(amp * 1.5);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round((h + pad * 2) * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h + pad * 2}px`;
      wrap.style.width = `${w}px`;
      wrap.style.height = `${h + pad * 2}px`;
      wrap.style.setProperty("--flag-pad", `${pad}px`);
      wrap.style.setProperty("--flag-h", `${h}px`);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const strip = 3; // largura de cada fatia (px da tela)
      const n = Math.ceil(w / strip);
      const srcStrip = img.width / n;

      const draw = (t: number) => {
        ctx.clearRect(0, 0, w, h + pad * 2);
        for (let i = 0; i < n; i++) {
          const x = i * strip;
          const { dy, slope } = flagWave(x / w, t, amp);
          const y = pad + dy;
          ctx.drawImage(img, i * srcStrip, 0, srcStrip + 0.6, img.height, x, y, strip + 0.8, h);
          const s = shadeFor(slope);
          if (s.dark > 0) {
            ctx.fillStyle = `rgba(0,0,0,${s.dark})`;
            ctx.fillRect(x, y, strip + 0.8, h);
          } else if (s.light > 0) {
            ctx.fillStyle = `rgba(255,255,255,${s.light})`;
            ctx.fillRect(x, y, strip + 0.8, h);
          }
        }
      };

      onReady?.();
      if (reduced) {
        draw(900);
        return;
      }
      const start = performance.now();
      const tick = (now: number) => {
        if (stopped) return;
        draw(now - start);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    img.src = src;
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, maxWidth, widthRatio]);

  return (
    <div ref={wrapRef} className="relative" style={{ width: 0, height: 0 }}>
      {/* Mastro: ocupa a altura da bandeira e passa um pouco acima e abaixo. */}
      <div
        aria-hidden
        className="absolute"
        style={{
          left: -9,
          top: "calc(var(--flag-pad, 0px) - 26px)",
          width: 9,
          height: "calc(var(--flag-h, 0px) + 140px)",
          borderRadius: 6,
          background: "linear-gradient(90deg,#5b3a1c,#b9893f 45%,#e8c777 55%,#6b4423)",
          boxShadow: "0 6px 14px rgba(0,0,0,.45)",
        }}
      />
      <div
        aria-hidden
        className="absolute"
        style={{
          left: -13,
          top: "calc(var(--flag-pad, 0px) - 40px)",
          width: 17,
          height: 17,
          borderRadius: 9999,
          background: "radial-gradient(circle at 35% 30%,#fff3c4,#d9a441 55%,#8a5a1b)",
          boxShadow: "0 3px 8px rgba(0,0,0,.5)",
        }}
      />
      <canvas ref={canvasRef} style={{ display: "block", filter: "drop-shadow(0 14px 18px rgba(0,0,0,.5))" }} />
    </div>
  );
}
