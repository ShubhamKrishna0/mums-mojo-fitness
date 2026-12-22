import React, { useCallback, useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { TicketTheme } from './ticketThemes';
import { buzz } from './ticketUtils';

interface DailyEventRevealProps {
  playKey: number | string;
  startOpen?: boolean;
  reduceMotion?: boolean;
  orientation?: 'landscape' | 'portrait';
  onOpened?: () => void;
  theme?: TicketTheme;
  children: React.ReactNode;
}

/**
 * MicroParticleBurst:
 * Lightweight, elegant micro-burst of particles using theme-specific palette.
 * Adds a modern, celebratory pop on event pass reveal without overwhelming the screen.
 */
function MicroParticleBurst({
  particles,
  triggerKey,
}: {
  particles: string[];
  triggerKey: number | string;
}) {
  const count = 18;
  const dots = React.useMemo(() => {
    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + (Math.random() * 0.4 - 0.2);
      const distance = 90 + Math.random() * 100;
      return {
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance - 20,
        color: particles[i % particles.length] || '#FFD166',
        size: 3 + Math.random() * 4,
        delay: Math.random() * 0.08,
      };
    });
  }, [particles, triggerKey]);

  return (
    <div aria-hidden className="absolute inset-0 pointer-events-none z-30 flex items-center justify-center overflow-visible">
      {dots.map((d, i) => (
        <motion.span
          key={`${triggerKey}-${i}`}
          initial={{ x: 0, y: 0, scale: 0.2, opacity: 1 }}
          animate={{
            x: d.x,
            y: [0, d.y, d.y + 40],
            scale: [0.2, 1, 0.4],
            opacity: [1, 1, 0],
          }}
          transition={{
            duration: 1.1,
            delay: d.delay,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="absolute rounded-full shadow-xs"
          style={{
            width: d.size,
            height: d.size,
            backgroundColor: d.color,
          }}
        />
      ))}
    </div>
  );
}

/**
 * DailyEventReveal:
 * Modern, modular event presentation designed for everyday & community fitness events.
 * Replaces the ancient royal scroll rollers with a sleek, responsive pass reveal:
 * - Fluid spring entrance with refined perspective tilt.
 * - Dynamic diagonal sheen/foil beam sweeping smoothly across the card surface.
 * - Elegant theme-tailored micro-particle accent.
 * - Full theme modularity (Black & Gold, Mojo Coral, Holiday Envelope).
 */
export const DailyEventReveal: React.FC<DailyEventRevealProps> = ({
  playKey,
  startOpen = false,
  reduceMotion = false,
  onOpened,
  theme,
  children,
}) => {
  const shouldReduceMotion = useReducedMotion() || reduceMotion;
  const skip = startOpen || shouldReduceMotion;
  const onOpenedRef = useRef(onOpened);
  onOpenedRef.current = onOpened;

  const triggerReveal = useCallback(() => {
    buzz([15, 30]);
    onOpenedRef.current?.();
  }, []);

  useEffect(() => {
    if (skip) return;
    const timer = window.setTimeout(triggerReveal, 80);
    return () => clearTimeout(timer);
  }, [playKey, skip, triggerReveal]);

  return (
    <div className="relative w-full flex items-center justify-center">
      {/* Micro particle celebration pop on reveal */}
      {!shouldReduceMotion && (
        <MicroParticleBurst
          particles={theme?.particles && theme.particles.length > 0 ? theme.particles : ['#FFD166', '#F25129', '#FFFFFF']}
          triggerKey={playKey}
        />
      )}

      {/* Main Event Card Presentation */}
      <motion.div
        key={`daily-reveal-${playKey}`}
        initial={
          shouldReduceMotion
            ? { opacity: 1 }
            : {
                opacity: 0,
                y: 22,
                scale: 0.95,
                rotateX: 4,
              }
        }
        animate={{
          opacity: 1,
          y: 0,
          scale: 1,
          rotateX: 0,
        }}
        transition={{
          type: 'spring',
          damping: 24,
          stiffness: 260,
          mass: 0.9,
        }}
        className="relative w-full rounded-3xl overflow-hidden shadow-2xl"
        style={{
          transformOrigin: 'center top',
        }}
      >
        {children}

        {/* Dynamic Light Sheen / Shimmer Sweep on entrance */}
        {!shouldReduceMotion && (
          <motion.div
            aria-hidden
            initial={{ x: '-120%', opacity: 0 }}
            animate={{ x: '180%', opacity: [0, 0.45, 0] }}
            transition={{
              duration: 1.2,
              delay: 0.15,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="absolute inset-y-0 w-1/2 pointer-events-none z-20"
            style={{
              background:
                'linear-gradient(115deg, transparent 0%, rgba(255,255,255,0.05) 30%, rgba(255,255,255,0.35) 50%, rgba(255,255,255,0.05) 70%, transparent 100%)',
              transform: 'skewX(-20deg)',
            }}
          />
        )}
      </motion.div>
    </div>
  );
};

export default DailyEventReveal;
