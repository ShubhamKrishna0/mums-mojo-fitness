import { motion, useReducedMotion } from 'framer-motion';
import React, { useMemo } from 'react';

/**
 * Festive Mojo decor drawn in SVG (no image assets): hanging lantern strings, mandala corners,
 * diyas with living flames, marigold clusters and drifting gold sparkles, in the Mojo saffron &
 * gold palette from the Diwali Gala artwork. Purely decorative; pointer events pass through.
 * Motion is slow and ambient, and stops for users who prefer reduced motion.
 */

export const MOJO_GOLD = {
  light: '#FFE3A1',
  base: '#F4C35A',
  deep: '#C98B2B',
  cream: '#FFF6E8',
};

/** Saffron-to-vermillion ground used behind the Royal Invitation and the Festival of Lights pass. */
export const MOJO_SAFFRON_BACKDROP =
  'radial-gradient(130% 90% at 50% 0%, #F7934F 0%, #E4572E 40%, #B8391A 76%, #86290F 100%)';

function HangingString({ x, length, delay, reduce, line = MOJO_GOLD.base, gem = MOJO_GOLD.base, shine = MOJO_GOLD.light }: { x: string; length: number; delay: number; reduce: boolean; line?: string; gem?: string; shine?: string }) {
  return (
    <motion.div
      className="absolute top-0"
      style={{ left: x, transformOrigin: 'top center' }}
      animate={reduce ? undefined : { rotate: [-2.5, 2.5, -2.5] }}
      transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut', delay }}
    >
      <svg width="22" height={length + 34} viewBox={`0 0 22 ${length + 34}`} fill="none">
        <line x1="11" y1="0" x2="11" y2={length} stroke={line} strokeWidth="1" strokeDasharray="1 4" strokeLinecap="round" />
        <circle cx="11" cy={length * 0.45} r="1.8" fill={shine} />
        <path d={`M11 ${length} L18 ${length + 12} L11 ${length + 26} L4 ${length + 12} Z`} fill={gem} stroke={shine} strokeWidth="0.8" />
        <path d={`M11 ${length + 4} L15 ${length + 12} L11 ${length + 20} L7 ${length + 12} Z`} fill={shine} opacity="0.55" />
        <line x1="11" y1={length + 26} x2="11" y2={length + 33} stroke={line} strokeWidth="1" />
      </svg>
    </motion.div>
  );
}

/** Line-art rosette used in the corners (echoes the mandalas on the Gala poster). */
export function MandalaCorner({ className = '', size = 180, color = MOJO_GOLD.light }: { className?: string; size?: number; color?: string }) {
  const petals = Array.from({ length: 16 });
  return (
    <svg width={size} height={size} viewBox="-100 -100 200 200" fill="none" className={className} aria-hidden>
      <g stroke={color} strokeWidth="1" opacity="0.9">
        <circle r="18" />
        <circle r="30" strokeDasharray="2 4" />
        {petals.map((_, i) => (
          <g key={i} transform={`rotate(${(360 / petals.length) * i})`}>
            <path d="M0 -32 C 9 -46, 9 -62, 0 -74 C -9 -62, -9 -46, 0 -32 Z" />
            <path d="M0 -76 C 5 -82, 5 -88, 0 -94 C -5 -88, -5 -82, 0 -76 Z" opacity="0.7" />
          </g>
        ))}
        <circle r="96" strokeDasharray="1 6" opacity="0.6" />
      </g>
    </svg>
  );
}

/** Clay diya with a flickering flame. */
export function Diya({ size = 64, reduce = false }: { size?: number; reduce?: boolean }) {
  return (
    <div className="relative" style={{ width: size, height: size }} aria-hidden>
      <motion.div
        className="absolute left-1/2 -translate-x-1/2 rounded-full blur-xl"
        style={{ top: size * 0.02, width: size * 0.7, height: size * 0.55, background: 'radial-gradient(circle, rgba(255,214,120,0.85) 0%, rgba(255,160,60,0.35) 55%, transparent 75%)' }}
        animate={reduce ? undefined : { opacity: [0.75, 1, 0.8], scale: [0.96, 1.05, 0.98] }}
        transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
      />
      <svg viewBox="0 0 64 64" width={size} height={size} className="relative">
        <defs>
          <linearGradient id="diyaBowl" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#E9A04A" />
            <stop offset="1" stopColor="#9A4A17" />
          </linearGradient>
          <radialGradient id="diyaFlame" cx="0.5" cy="0.75" r="0.7">
            <stop offset="0" stopColor="#FFFBEA" />
            <stop offset="0.45" stopColor="#FFD35C" />
            <stop offset="1" stopColor="#FF7A1A" />
          </radialGradient>
        </defs>
        <path d="M8 38 Q32 34 56 38 Q52 56 32 56 Q12 56 8 38 Z" fill="url(#diyaBowl)" />
        <path d="M8 38 Q32 42 56 38" stroke={MOJO_GOLD.light} strokeWidth="1.2" fill="none" />
        <path d="M14 46 Q32 50 50 46" stroke={MOJO_GOLD.base} strokeWidth="0.8" fill="none" strokeDasharray="2 3" />
        <motion.path
          d="M32 12 C 38 22, 38 30, 32 36 C 26 30, 26 22, 32 12 Z"
          fill="url(#diyaFlame)"
          style={{ transformOrigin: '32px 36px' }}
          animate={reduce ? undefined : { scaleY: [1, 1.12, 0.94, 1.06, 1], rotate: [0, 2, -2, 1, 0] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
        />
      </svg>
    </div>
  );
}

/** Cluster of marigold blooms. */
export function Marigolds({ size = 90, className = '' }: { size?: number; className?: string }) {
  const bloom = (cx: number, cy: number, r: number, key: number) => (
    <g key={key} transform={`translate(${cx} ${cy})`}>
      {Array.from({ length: 14 }).map((_, i) => (
        <ellipse
          key={i}
          cx="0"
          cy={-r * 0.55}
          rx={r * 0.32}
          ry={r * 0.55}
          fill={i % 2 ? '#FFB020' : '#FF9410'}
          transform={`rotate(${(360 / 14) * i})`}
        />
      ))}
      <circle r={r * 0.42} fill="#F07A10" />
      <circle r={r * 0.2} fill="#C85A08" />
    </g>
  );
  return (
    <svg width={size} height={size * 0.62} viewBox="0 0 100 62" className={className} aria-hidden>
      {bloom(26, 38, 22, 1)}
      {bloom(62, 34, 26, 2)}
      {bloom(84, 46, 14, 3)}
    </svg>
  );
}

/** Soft gold sparkles that slowly twinkle. */
function Sparkles({ count, reduce }: { count: number; reduce: boolean }) {
  const dots = useMemo(
    () =>
      Array.from({ length: count }).map((_, i) => ({
        left: `${(i * 37 + 11) % 100}%`,
        top: `${(i * 53 + 7) % 100}%`,
        size: 3 + ((i * 7) % 6),
        delay: (i % 7) * 0.6,
        duration: 3.5 + (i % 5) * 0.7,
      })),
    [count]
  );
  return (
    <>
      {dots.map((d, i) => (
        <motion.span
          key={i}
          className="absolute rounded-full"
          style={{
            left: d.left,
            top: d.top,
            width: d.size,
            height: d.size,
            background: `radial-gradient(circle, ${MOJO_GOLD.cream} 0%, ${MOJO_GOLD.base} 45%, transparent 70%)`,
            boxShadow: `0 0 ${d.size * 3}px ${MOJO_GOLD.base}`,
          }}
          initial={{ opacity: 0.35 }}
          animate={reduce ? undefined : { opacity: [0.2, 0.95, 0.2], scale: [0.8, 1.2, 0.8] }}
          transition={{ duration: d.duration, repeat: Infinity, ease: 'easeInOut', delay: d.delay }}
        />
      ))}
    </>
  );
}

/** Full-page festive layer: sits behind the card inside the modal backdrop. */
export const DiwaliOrnaments: React.FC<{ className?: string; tone?: 'saffron' | 'gold' }> = ({ className = '', tone = 'saffron' }) => {
  const reduce = !!useReducedMotion();
  const onGold = tone === 'gold';
  // On the gold backdrop the canvas supplies the glitter; line work switches to antique gold to stay visible
  const mandala = onGold ? '#8A5A12' : MOJO_GOLD.light;
  const strings = onGold ? { line: '#8A5A12', gem: '#B8862B', shine: '#FFF6D8' } : {};
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden>
      {/* Warm bokeh wash */}
      {!onGold && <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(40% 30% at 15% 85%, rgba(255,196,90,0.35) 0%, transparent 70%), radial-gradient(40% 30% at 85% 88%, rgba(255,196,90,0.35) 0%, transparent 70%), radial-gradient(60% 40% at 50% 0%, rgba(255,240,200,0.25) 0%, transparent 70%)',
        }}
      />}
      <MandalaCorner className="absolute -top-16 -left-16 opacity-25" size={260} color={mandala} />
      <MandalaCorner className="absolute -top-16 -right-16 opacity-25" size={260} color={mandala} />
      <MandalaCorner className="absolute -bottom-24 -left-24 opacity-15 hidden sm:block" size={300} color={mandala} />
      <MandalaCorner className="absolute -bottom-24 -right-24 opacity-15 hidden sm:block" size={300} color={mandala} />

      {[
        { x: '4%', length: 70, delay: 0 },
        { x: '10%', length: 120, delay: 0.8 },
        { x: '16%', length: 52, delay: 1.6 },
        { x: '82%', length: 58, delay: 0.4 },
        { x: '88%', length: 128, delay: 1.2 },
        { x: '94%', length: 76, delay: 2 },
      ].map((s, i) => (
        <HangingString key={i} {...s} reduce={reduce} {...strings} />
      ))}

      {!onGold && <Sparkles count={26} reduce={reduce} />}

      {/* Diyas and marigolds along the bottom edge */}
      <div className="absolute bottom-2 left-2 sm:left-6 flex items-end gap-1">
        <Marigolds size={90} className="-mr-6 hidden sm:block" />
        <Diya size={70} reduce={reduce} />
      </div>
      <div className="absolute bottom-2 right-2 sm:right-6 flex items-end gap-1 flex-row-reverse">
        <Marigolds size={90} className="-ml-6 hidden sm:block" />
        <Diya size={70} reduce={reduce} />
      </div>
    </div>
  );
};

export default DiwaliOrnaments;
