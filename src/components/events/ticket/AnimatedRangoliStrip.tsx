import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/**
 * AnimatedRangoliStrip:
 * A rich, ceremonial Diwali Rangoli centerpiece featuring:
 * 1. An intricate sacred geometry Rangoli mandala with rotating concentric petal rings.
 * 2. Center illuminated Diya with realistic organic flickering flame and warm breathing aura.
 * 3. Symmetrical flanking traditional diyas and ornate kolam paisley flourishes.
 * 4. Ambient drifting golden ember motes.
 * Pure vector SVG & Framer Motion (zero external assets, crisp on retina displays).
 */
export const AnimatedRangoliStrip: React.FC<{ className?: string }> = ({ className = '' }) => {
  const reduceMotion = useReducedMotion();

  // Floating golden ember particles
  const emberParticles = useMemo(
    () =>
      Array.from({ length: 14 }).map((_, i) => ({
        id: i,
        x: 6 + (i * 91) / 14 + ((i * 7) % 9) - 4,
        size: 1.8 + (i % 3) * 0.7,
        color: ['#FFE3A1', '#FFD778', '#F59E0B', '#FBBF24', '#FFAA33'][i % 5],
        delay: (i % 5) * 0.45,
        duration: 2.4 + (i % 4) * 0.5,
      })),
    []
  );

  return (
    <div
      aria-hidden
      className={`relative h-24 rounded-2xl bg-gradient-to-r from-[#8E2A12]/40 via-[#541203]/70 to-[#8E2A12]/40 border border-[#FFD778]/25 overflow-hidden shadow-[inset_0_2px_12px_rgba(0,0,0,0.35)] flex items-center justify-center select-none ${className}`}
    >
      {/* ------------------------------------------------------------- */}
      {/* 1. Ambient Central Golden Light Halo                          */}
      {/* ------------------------------------------------------------- */}
      <motion.div
        className="absolute inset-0 pointer-events-none flex items-center justify-center"
        animate={reduceMotion ? undefined : { opacity: [0.45, 0.85, 0.45], scale: [0.98, 1.04, 0.98] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
      >
        <div
          className="w-48 sm:w-56 h-20 rounded-full blur-xl"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(255,215,120,0.28) 0%, rgba(245,158,11,0.14) 50%, transparent 75%)',
          }}
        />
      </motion.div>

      {/* Decorative Gold Filigree Border Liners */}
      <div className="absolute inset-x-3 top-1.5 h-px bg-gradient-to-r from-transparent via-[#FFD778]/30 to-transparent" />
      <div className="absolute inset-x-3 bottom-1.5 h-px bg-gradient-to-r from-transparent via-[#FFD778]/30 to-transparent" />

      {/* ------------------------------------------------------------- */}
      {/* 2. Floating Golden Ember Motes                                */}
      {/* ------------------------------------------------------------- */}
      {!reduceMotion &&
        emberParticles.map((p) => (
          <motion.span
            key={`ember-${p.id}`}
            className="absolute rounded-full pointer-events-none"
            style={{
              left: `${p.x}%`,
              bottom: '12%',
              width: p.size,
              height: p.size,
              background: p.color,
              boxShadow: `0 0 ${p.size * 3}px ${p.color}`,
            }}
            animate={{
              y: [0, -22 - (p.id % 4) * 8, -45 - (p.id % 3) * 10],
              x: [0, (p.id % 2 === 0 ? 1 : -1) * (5 + (p.id % 5)), 0],
              opacity: [0, 0.9, 0],
              scale: [0.4, 1.3, 0],
            }}
            transition={{
              duration: p.duration,
              delay: p.delay,
              repeat: Infinity,
              repeatDelay: 0.4 + (p.id % 3) * 0.3,
              ease: 'easeOut',
            }}
          />
        ))}

      {/* ------------------------------------------------------------- */}
      {/* 3. Left Symmetrical Flourish & Diya                           */}
      {/* ------------------------------------------------------------- */}
      <div className="absolute left-3 sm:left-6 flex items-center gap-2 pointer-events-none">
        {/* Kolam Paisley Wing (Left) */}
        <svg width="42" height="42" viewBox="0 0 50 50" fill="none" className="opacity-70 hidden sm:block">
          <path
            d="M5 25 C12 10, 32 10, 38 20 C42 27, 36 38, 25 38 C15 38, 8 32, 5 25 Z"
            stroke="#FFE3A1"
            strokeWidth="0.9"
            strokeDasharray="1.5 2.5"
            fill="rgba(255,215,120,0.06)"
          />
          <circle cx="24" cy="24" r="5" stroke="#FFD778" strokeWidth="0.8" fill="rgba(244,195,90,0.12)" />
          <circle cx="24" cy="24" r="1.5" fill="#FFE3A1" />
          <path d="M38 20 C42 16, 46 14, 48 10" stroke="#FFE3A1" strokeWidth="0.9" strokeLinecap="round" />
          <circle cx="48" cy="10" r="1.2" fill="#FFE3A1" />
        </svg>

        {/* Left Mini Diya */}
        <div className="relative w-8 h-8 flex items-center justify-center">
          <motion.div
            className="absolute rounded-full blur-sm"
            style={{ width: 14, height: 14, background: 'rgba(255,214,120,0.7)' }}
            animate={reduceMotion ? undefined : { opacity: [0.6, 1, 0.6], scale: [0.9, 1.15, 0.9] }}
            transition={{ duration: 1.9, repeat: Infinity, ease: 'easeInOut' }}
          />
          <svg width="28" height="24" viewBox="0 0 28 24" fill="none">
            <defs>
              <linearGradient id="miniDiyaL" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#F5A344" />
                <stop offset="1" stopColor="#96350E" />
              </linearGradient>
            </defs>
            {/* Clay Bowl */}
            <path d="M4 14 Q14 11 24 14 Q22 22 14 22 Q6 22 4 14 Z" fill="url(#miniDiyaL)" stroke="#FFD778" strokeWidth="0.7" />
            <path d="M5 14 Q14 16 23 14" stroke="#FFE3A1" strokeWidth="0.6" />
            {/* Flame */}
            <motion.path
              d="M14 2 C16.5 6, 16.5 10, 14 13 C11.5 10, 11.5 6, 14 2 Z"
              fill="#FFD35C"
              stroke="#FFF6E8"
              strokeWidth="0.4"
              style={{ transformOrigin: '14px 13px' }}
              animate={
                reduceMotion
                  ? undefined
                  : { scaleY: [1, 1.18, 0.92, 1.1, 1], rotate: [0, 2.5, -2.5, 1, 0] }
              }
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            />
          </svg>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 4. Central Grand Sacred Rangoli Mandala                       */}
      {/* ------------------------------------------------------------- */}
      {/* Sized box so the absolutely placed rings below center on it (w-22/h-22 are not Tailwind classes) */}
      <div className="relative shrink-0 w-[5.5rem] sm:w-24 h-[5.5rem] sm:h-24 flex items-center justify-center">
        {/* Layer A: Outer 16-Petal Rotating Lotus Ring */}
        <motion.svg
          width="92"
          height="92"
          viewBox="-50 -50 100 100"
          className="absolute inset-0 m-auto"
          animate={reduceMotion ? undefined : { rotate: 360 }}
          transition={{ duration: 48, repeat: Infinity, ease: 'linear' }}
        >
          {/* Concentric Decorative Rings */}
          <circle r="46" stroke="#FFD778" strokeWidth="0.75" strokeDasharray="2 3" opacity="0.6" fill="none" />
          <circle r="36" stroke="#FFE3A1" strokeWidth="0.65" opacity="0.5" fill="none" />

          {/* 16 Outer Lotus Petals */}
          {Array.from({ length: 16 }).map((_, i) => (
            <g key={`outer-petal-${i}`} transform={`rotate(${(360 / 16) * i})`}>
              {/* Petal body */}
              <path
                d="M0 -36 C 6 -40, 6 -44, 0 -47 C -6 -44, -6 -40, 0 -36 Z"
                fill="rgba(255, 215, 120, 0.2)"
                stroke="#FFE3A1"
                strokeWidth="0.65"
              />
              {/* Gold bindu dot at petal peak */}
              <circle cx="0" cy="-48" r="1.1" fill="#FFE3A1" />
            </g>
          ))}
        </motion.svg>

        {/* Layer B: Inner 8-Petal Counter-Rotating Star Kolam */}
        <motion.svg
          width="68"
          height="68"
          viewBox="-35 -35 70 70"
          className="absolute inset-0 m-auto"
          animate={reduceMotion ? undefined : { rotate: -360 }}
          transition={{ duration: 36, repeat: Infinity, ease: 'linear' }}
        >
          {/* Inner ring */}
          <circle r="22" stroke="#FFD778" strokeWidth="0.7" strokeDasharray="1.5 2" opacity="0.8" fill="none" />

          {/* 8 Vivid Saffron & Gold Petals */}
          {Array.from({ length: 8 }).map((_, i) => (
            <g key={`inner-petal-${i}`} transform={`rotate(${(360 / 8) * i})`}>
              <path
                d="M0 -15 C 6 -20, 6 -27, 0 -31 C -6 -27, -6 -20, 0 -15 Z"
                fill="rgba(228, 87, 46, 0.55)"
                stroke="#FFD778"
                strokeWidth="0.75"
              />
              <circle cx="0" cy="-24" r="1.3" fill="#FFE3A1" />
            </g>
          ))}
        </motion.svg>

        {/* Layer C: Center Sacred Floral Rosette */}
        <svg width="40" height="40" viewBox="-20 -20 40 40" className="absolute inset-0 m-auto pointer-events-none">
          {Array.from({ length: 8 }).map((_, i) => (
            <path
              key={`rosette-${i}`}
              d="M0 -8 C 3 -11, 3 -14, 0 -16 C -3 -14, -3 -11, 0 -8 Z"
              fill="#FFE3A1"
              opacity="0.85"
              transform={`rotate(${(360 / 8) * i + 22.5})`}
            />
          ))}
          <circle r="7.5" fill="#B8391A" stroke="#FFD778" strokeWidth="0.8" />
        </svg>

        {/* Layer D: Living Center Diya with Flickering Teardrop Flame */}
        <div className="relative z-10 w-9 h-9 flex items-center justify-center">
          {/* Pulsing flame backlight */}
          <motion.div
            className="absolute rounded-full blur-md"
            style={{ width: 18, height: 18, background: 'rgba(255,214,120,0.85)' }}
            animate={reduceMotion ? undefined : { opacity: [0.65, 1, 0.65], scale: [0.92, 1.22, 0.92] }}
            transition={{ duration: 1.7, repeat: Infinity, ease: 'easeInOut' }}
          />

          <svg width="34" height="30" viewBox="0 0 34 30" fill="none" className="relative drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)]">
            <defs>
              <linearGradient id="centerDiyaBowl" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#FFA94D" />
                <stop offset="45%" stopColor="#D95C14" />
                <stop offset="100%" stopColor="#7A2405" />
              </linearGradient>
              <radialGradient id="centerDiyaFlame" cx="50%" cy="75%" r="70%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="35%" stopColor="#FFE082" />
                <stop offset="70%" stopColor="#FFA000" />
                <stop offset="100%" stopColor="#FF5722" />
              </radialGradient>
            </defs>

            {/* Diya Clay Base */}
            <path
              d="M5 18 Q17 14 29 18 Q26 28 17 28 Q8 28 5 18 Z"
              fill="url(#centerDiyaBowl)"
              stroke="#FFE3A1"
              strokeWidth="0.8"
            />
            {/* Golden Upper Lip Rim */}
            <path d="M6 18 Q17 21 28 18" stroke="#FFE3A1" strokeWidth="0.9" fill="none" />
            <path d="M10 23 Q17 25 24 23" stroke="#FFD778" strokeWidth="0.6" strokeDasharray="1.5 2" fill="none" />

            {/* Organic Living Flame */}
            <motion.path
              d="M17 3 C 20.5 8, 20.5 13, 17 17 C 13.5 13, 13.5 8, 17 3 Z"
              fill="url(#centerDiyaFlame)"
              stroke="#FFF6E8"
              strokeWidth="0.5"
              style={{ transformOrigin: '17px 17px' }}
              animate={
                reduceMotion
                  ? undefined
                  : {
                      scaleY: [1, 1.2, 0.94, 1.12, 1],
                      scaleX: [1, 0.95, 1.05, 0.98, 1],
                      rotate: [0, 2.5, -2.5, 1.2, 0],
                    }
              }
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            />
          </svg>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 5. Right Symmetrical Flourish & Diya                          */}
      {/* ------------------------------------------------------------- */}
      <div className="absolute right-3 sm:right-6 flex items-center gap-2 pointer-events-none flex-row-reverse">
        {/* Kolam Paisley Wing (Right) */}
        <svg
          width="42"
          height="42"
          viewBox="0 0 50 50"
          fill="none"
          className="opacity-70 hidden sm:block"
          style={{ transform: 'scaleX(-1)' }}
        >
          <path
            d="M5 25 C12 10, 32 10, 38 20 C42 27, 36 38, 25 38 C15 38, 8 32, 5 25 Z"
            stroke="#FFE3A1"
            strokeWidth="0.9"
            strokeDasharray="1.5 2.5"
            fill="rgba(255,215,120,0.06)"
          />
          <circle cx="24" cy="24" r="5" stroke="#FFD778" strokeWidth="0.8" fill="rgba(244,195,90,0.12)" />
          <circle cx="24" cy="24" r="1.5" fill="#FFE3A1" />
          <path d="M38 20 C42 16, 46 14, 48 10" stroke="#FFE3A1" strokeWidth="0.9" strokeLinecap="round" />
          <circle cx="48" cy="10" r="1.2" fill="#FFE3A1" />
        </svg>

        {/* Right Mini Diya */}
        <div className="relative w-8 h-8 flex items-center justify-center">
          <motion.div
            className="absolute rounded-full blur-sm"
            style={{ width: 14, height: 14, background: 'rgba(255,214,120,0.7)' }}
            animate={reduceMotion ? undefined : { opacity: [0.6, 1, 0.6], scale: [0.9, 1.15, 0.9] }}
            transition={{ duration: 1.9, repeat: Infinity, ease: 'easeInOut', delay: 0.3 }}
          />
          <svg width="28" height="24" viewBox="0 0 28 24" fill="none">
            <defs>
              <linearGradient id="miniDiyaR" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#F5A344" />
                <stop offset="1" stopColor="#96350E" />
              </linearGradient>
            </defs>
            {/* Clay Bowl */}
            <path d="M4 14 Q14 11 24 14 Q22 22 14 22 Q6 22 4 14 Z" fill="url(#miniDiyaR)" stroke="#FFD778" strokeWidth="0.7" />
            <path d="M5 14 Q14 16 23 14" stroke="#FFE3A1" strokeWidth="0.6" />
            {/* Flame */}
            <motion.path
              d="M14 2 C16.5 6, 16.5 10, 14 13 C11.5 10, 11.5 6, 14 2 Z"
              fill="#FFD35C"
              stroke="#FFF6E8"
              strokeWidth="0.4"
              style={{ transformOrigin: '14px 13px' }}
              animate={
                reduceMotion
                  ? undefined
                  : { scaleY: [1, 1.18, 0.92, 1.1, 1], rotate: [0, -2.5, 2.5, -1, 0] }
              }
              transition={{ duration: 1.7, repeat: Infinity, ease: 'easeInOut', delay: 0.2 }}
            />
          </svg>
        </div>
      </div>
    </div>
  );
};
