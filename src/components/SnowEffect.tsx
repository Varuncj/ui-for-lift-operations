import { useEffect, useRef } from 'react';

interface Flake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
  opacity: number;
  tint: string;
}

interface SnowEffectProps {
  /** 0..1 intensity multiplier so snow pops on dark backgrounds and stays subtle in daylight. */
  intensity?: number;
  zIndex?: number;
}

function createFlake(width: number, height: number, scatterY = true): Flake {
  const depth = Math.random(); // 0 = far, 1 = near
  const r = 0.9 + depth * depth * 2.8;
  return {
    x: Math.random() * width,
    y: scatterY ? Math.random() * height : -8 - Math.random() * 40,
    r,
    speedY: 16 + depth * 36,
    driftAmp: 10 + depth * 22,
    driftFreq: 0.35 + Math.random() * 0.55,
    phase: Math.random() * Math.PI * 2,
    opacity: 0.28 + depth * 0.62,
    tint: depth > 0.5 ? '#f8fcff' : '#cfe5ff',
  };
}

export function SnowEffect({ intensity = 1, zIndex = 12 }: SnowEffectProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const flakeCount = Math.min(130, Math.max(55, Math.round((width * height) / 11000)));
    const flakes: Flake[] = Array.from({ length: flakeCount }, () =>
      createFlake(width, height, true)
    );

    let rafId = 0;
    let last = performance.now();
    let elapsed = 0;

    const render = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      elapsed += prefersReduced ? 0 : dt;

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        if (!prefersReduced) {
          f.y += f.speedY * dt;
          if (f.y > height + 10) {
            flakes[i] = createFlake(width, height, false);
            continue;
          }
        }
        const drawX =
          (f.x + Math.sin(elapsed * f.driftFreq + f.phase) * f.driftAmp + width) % width;
        const alpha = f.opacity * intensity;

        ctx.globalAlpha = alpha;
        ctx.fillStyle = f.tint;
        ctx.beginPath();
        ctx.arc(drawX, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();

        // Soft halo on larger foreground snowflakes
        if (f.r > 2.2) {
          ctx.globalAlpha = alpha * 0.24;
          ctx.beginPath();
          ctx.arc(drawX, f.y, f.r * 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      if (!prefersReduced) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);
    window.addEventListener('resize', resize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [intensity]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex,
      }}
    />
  );
}
