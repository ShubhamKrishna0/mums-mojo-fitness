import React, { useEffect, useRef } from 'react';

/**
 * Festive gold backdrop for the Royal Invitation and the Festival of Lights pass: a warm gold wash
 * with a bright centre, diagonal light rays, drifting bokeh and twinkling four-point star flares.
 * All particles are drawn on one canvas (cheap on phones); it pauses when the tab is hidden and
 * draws a single still frame for users who prefer reduced motion.
 */

const GOLD_BASE =
  'radial-gradient(120% 90% at 50% 45%, #FFF3C4 0%, #F6D77A 22%, #E6B64A 48%, #C9912C 74%, #9C6A1B 100%)';

interface Bokeh {
  x: number;
  y: number;
  r: number;
  alpha: number;
  phase: number;
  speed: number;
  drift: number;
}

interface Star {
  x: number;
  y: number;
  size: number;
  phase: number;
  speed: number;
  tilt: number;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);

function drawBokeh(ctx: CanvasRenderingContext2D, b: Bokeh, glow: number) {
  const a = b.alpha * glow;
  const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
  g.addColorStop(0, `rgba(255, 252, 235, ${a})`);
  g.addColorStop(0.35, `rgba(255, 228, 150, ${a * 0.75})`);
  g.addColorStop(1, 'rgba(255, 200, 90, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.fill();
}

function drawStar(ctx: CanvasRenderingContext2D, s: Star, glow: number) {
  const len = s.size * (0.6 + glow * 0.9);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.tilt);
  ctx.globalCompositeOperation = 'lighter';
  // Long thin rays (cross flare), like light caught on gold foil
  for (let i = 0; i < 2; i++) {
    const grad = ctx.createLinearGradient(-len, 0, len, 0);
    grad.addColorStop(0, 'rgba(255, 240, 190, 0)');
    grad.addColorStop(0.5, `rgba(255, 252, 235, ${0.85 * glow})`);
    grad.addColorStop(1, 'rgba(255, 240, 190, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-len, -0.7, len * 2, 1.4);
    ctx.rotate(Math.PI / 2);
  }
  // Bright core with a soft halo
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, s.size * 0.45);
  core.addColorStop(0, `rgba(255, 255, 250, ${glow})`);
  core.addColorStop(0.4, `rgba(255, 236, 170, ${0.6 * glow})`);
  core.addColorStop(1, 'rgba(255, 210, 110, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, s.size * 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export const GoldenSparkleBackdrop: React.FC<{ className?: string }> = ({ className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let bokeh: Bokeh[] = [];
    let stars: Star[] = [];
    let frame = 0;
    let running = true;

    const seed = () => {
      const area = (width * height) / (1280 * 800);
      const bokehCount = Math.round(Math.min(320, 190 * area + 40));
      const starCount = Math.round(Math.min(70, 42 * area + 10));
      bokeh = Array.from({ length: bokehCount }, () => {
        const big = Math.random() < 0.12;
        return {
          x: rand(0, width),
          y: rand(0, height),
          r: big ? rand(7, 14) : rand(1.5, 5.5),
          alpha: big ? rand(0.25, 0.5) : rand(0.45, 0.95),
          phase: rand(0, Math.PI * 2),
          speed: rand(0.6, 1.6),
          drift: rand(4, 14),
        };
      });
      stars = Array.from({ length: starCount }, () => ({
        x: rand(0, width),
        y: rand(0, height),
        size: rand(10, 34),
        phase: rand(0, Math.PI * 2),
        speed: rand(0.5, 1.3),
        tilt: Math.random() < 0.5 ? 0 : Math.PI / 4,
      }));
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      const time = t / 1000;
      for (const b of bokeh) {
        // Slow upward drift, wrapping around, like floating embers
        const span = height + 20;
        const y = ((((b.y - time * b.drift) % span) + span) % span) - 10;
        const glow = reduce ? 0.8 : 0.55 + 0.45 * Math.sin(time * b.speed + b.phase);
        drawBokeh(ctx, { ...b, y }, glow);
      }
      for (const s of stars) {
        const tw = reduce ? 0.8 : Math.max(0, Math.sin(time * s.speed + s.phase));
        if (tw > 0.05) drawStar(ctx, s, tw);
      }
    };

    const loop = (t: number) => {
      if (!running) return;
      draw(t);
      frame = requestAnimationFrame(loop);
    };

    resize();
    if (reduce) draw(0);
    else frame = requestAnimationFrame(loop);

    const ro = new ResizeObserver(() => {
      resize();
      if (reduce) draw(0);
    });
    ro.observe(canvas);
    const onVisibility = () => {
      if (reduce) return;
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(frame);
      } else if (!running) {
        running = true;
        frame = requestAnimationFrame(loop);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      running = false;
      cancelAnimationFrame(frame);
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden style={{ background: GOLD_BASE }}>
      {/* Diagonal light rays and a slow sheen sweep, like foil catching the light */}
      <div
        className="absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            'repeating-linear-gradient(45deg, rgba(255,250,225,0.22) 0 1px, transparent 1px 90px), repeating-linear-gradient(-45deg, rgba(255,250,225,0.18) 0 1px, transparent 1px 110px)',
        }}
      />
      {/* Moved with transform (GPU) rather than background-position, which repainted the whole screen every frame */}
      <div className="absolute inset-y-0 left-0 w-[250%] motion-safe:animate-[goldSheen_9s_ease-in-out_infinite]" style={{ backgroundImage: 'linear-gradient(115deg, transparent 30%, rgba(255,255,240,0.35) 48%, transparent 66%)' }} />
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
      {/* Soft vignette so the card stays the focus */}
      <div className="absolute inset-0" style={{ background: 'radial-gradient(90% 75% at 50% 50%, transparent 55%, rgba(110, 62, 8, 0.28) 100%)' }} />
      <style>{`@keyframes goldSheen { 0% { transform: translateX(4%) } 100% { transform: translateX(-60%) } }`}</style>
    </div>
  );
};

export default GoldenSparkleBackdrop;
