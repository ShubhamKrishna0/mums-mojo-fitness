import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, TargetAndTransition, Transition } from 'framer-motion';
import { TicketTheme } from './ticketThemes';
import { buzz } from './ticketUtils';
import { useMediaQuery } from '../../../hooks/useMediaQuery';

type Phase = 'sealed' | 'opening' | 'revealed';

/** How long the "opening" choreography runs for each reveal style (ms) */
const OPENING_MS: Record<TicketTheme['reveal'], number> = {
  doors: 1550,
  seal: 950,
  print: 1750,
  envelope: 2050,
};

interface TicketRevealProps {
  theme: TicketTheme;
  /** Change this to replay the reveal */
  playKey: number | string;
  /** Skip straight to the revealed ticket (return visits, reduced motion) */
  instant?: boolean;
  recipientName?: string;
  width?: number;
  onRevealed?: () => void;
  children: (stamped: boolean) => React.ReactNode;
}

// ---------------------------------------------------------------------------
// Particles
// ---------------------------------------------------------------------------

function Burst({ colors, seed, count = 26 }: { colors: string[]; seed: string | number; count?: number }) {
  const bits = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        const dist = 120 + Math.random() * 140;
        return {
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist - 40,
          r: Math.random() * 540 - 270,
          w: 5 + Math.random() * 5,
          h: 8 + Math.random() * 8,
          round: Math.random() > 0.6,
          color: colors[i % colors.length],
          delay: Math.random() * 0.12,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seed, count]
  );
  return (
    <div aria-hidden className="absolute inset-0 pointer-events-none z-40 flex items-center justify-center">
      {bits.map((b, i) => (
        <motion.span
          key={i}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.4 }}
          animate={{ x: b.x, y: [0, b.y, b.y + 90], opacity: [1, 1, 0], rotate: b.r, scale: 1 }}
          transition={{ duration: 1.6, delay: b.delay, ease: [0.2, 0.7, 0.3, 1], times: [0, 0.55, 1] }}
          className="absolute"
          style={{ width: b.w, height: b.round ? b.w : b.h, background: b.color, borderRadius: b.round ? 999 : 2 }}
        />
      ))}
    </div>
  );
}

function Embers({ colors }: { colors: string[] }) {
  const embers = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        left: 10 + Math.random() * 80,
        size: 2 + Math.random() * 3,
        dur: 2.6 + Math.random() * 2,
        delay: Math.random() * 2,
        drift: Math.random() * 40 - 20,
        color: colors[i % colors.length],
      })),
    [colors]
  );
  return (
    <div aria-hidden className="absolute inset-0 pointer-events-none overflow-visible z-0">
      {embers.map((e, i) => (
        <motion.span
          key={i}
          className="absolute bottom-0 rounded-full"
          style={{ left: `${e.left}%`, width: e.size, height: e.size, background: e.color, boxShadow: `0 0 8px ${e.color}` }}
          animate={{ y: [0, -420], x: [0, e.drift], opacity: [0, 0.9, 0] }}
          transition={{ duration: e.dur, delay: e.delay, repeat: Infinity, ease: 'easeOut' }}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Template overlays
// ---------------------------------------------------------------------------

function TempleDoors({ phase }: { phase: Phase }) {
  const open = phase !== 'sealed';
  const door = (side: 'left' | 'right') => (
    <motion.div
      initial={false}
      animate={{ rotateY: open ? (side === 'left' ? -106 : 106) : 0 }}
      transition={{ duration: 1.25, ease: [0.7, 0, 0.25, 1], delay: open ? 0.1 : 0 }}
      className={`absolute inset-y-0 ${side === 'left' ? 'left-0 rounded-l-[26px]' : 'right-0 rounded-r-[26px]'} w-1/2 overflow-hidden`}
      style={{
        transformOrigin: `${side} center`,
        backfaceVisibility: 'hidden',
        background:
          side === 'left'
            ? 'linear-gradient(90deg, #B8391A 0%, #E4572E 65%, #F58A4B 100%)'
            : 'linear-gradient(270deg, #B8391A 0%, #E4572E 65%, #F58A4B 100%)',
        boxShadow: 'inset 0 0 40px rgba(110,28,6,0.35)',
      }}
    >
      {/* Carved panels */}
      <div className="absolute inset-3 rounded-[18px] border border-[#FFE3A1]/70" />
      <div className="absolute left-5 right-5 top-8 h-[38%] rounded-t-full border border-[#FFE3A1]/60" />
      <div className="absolute left-5 right-5 bottom-8 h-[34%] rounded-lg border border-[#FFE3A1]/60" />
      <div className="absolute inset-x-0 top-1/2 flex justify-center gap-1.5">
        {[0, 1, 2].map((i) => (
          <span key={i} className="w-1.5 h-1.5 rounded-full bg-[#FFE3A1]/80" />
        ))}
      </div>
      {/* Ring handle */}
      <div
        className={`absolute top-1/2 -translate-y-1/2 ${side === 'left' ? 'right-3' : 'left-3'} w-7 h-7 rounded-full border-[3px] border-[#FFD778] shadow-[0_2px_6px_rgba(110,28,6,0.4)]`}
      />
    </motion.div>
  );

  return (
    <>
      {/* Warm light spilling through the gap */}
      <motion.div
        aria-hidden
        initial={false}
        animate={open ? { opacity: [0, 1, 0], scaleX: [0.02, 1, 1.4] } : { opacity: 0, scaleX: 0.02 }}
        transition={{ duration: 1.4, ease: 'easeOut' }}
        className="absolute inset-0 z-10 rounded-[26px] pointer-events-none"
        style={{ background: 'radial-gradient(ellipse at center, rgba(255,210,120,0.95), rgba(255,140,50,0.4) 45%, transparent 70%)' }}
      />
      <div className="absolute inset-0 z-20" style={{ perspective: 1400 }}>
        {door('left')}
        {door('right')}
      </div>
      {/* Rising diya */}
      <motion.div
        aria-hidden
        initial={false}
        animate={open ? { opacity: [0, 1, 1, 0], y: [70, 0, -8, -60], scale: [0.6, 1.1, 1, 0.8] } : { opacity: 0, y: 70 }}
        transition={{ duration: 1.5, times: [0, 0.35, 0.7, 1], ease: 'easeOut' }}
        className="absolute inset-0 z-30 flex flex-col items-center justify-center pointer-events-none"
      >
        <motion.svg
          viewBox="0 0 24 36"
          className="w-8 h-12 -mb-1"
          animate={{ scaleY: [1, 1.12, 0.95, 1.06, 1], rotate: [0, 2, -2, 1, 0] }}
          transition={{ duration: 1.2, repeat: Infinity }}
          style={{ filter: 'drop-shadow(0 0 14px #ff9800)', transformOrigin: '50% 90%' }}
        >
          <defs>
            <linearGradient id="diya-flame" x1="12" y1="0" x2="12" y2="32" gradientUnits="userSpaceOnUse">
              <stop stopColor="#fff3b0" />
              <stop offset="0.45" stopColor="#ffa726" />
              <stop offset="1" stopColor="#d84315" />
            </linearGradient>
          </defs>
          <path d="M12 0C12 0 4 14 4 24C4 28.4 7.6 32 12 32C16.4 32 20 28.4 20 24C20 14 12 0 12 0Z" fill="url(#diya-flame)" />
          <path d="M12 10C12 10 8 18 8 24C8 26.2 9.8 28 12 28C14.2 28 16 26.2 16 24C16 18 12 10 12 10Z" fill="#fff6c8" />
        </motion.svg>
        <div className="w-20 h-6 rounded-b-full bg-gradient-to-r from-[#7a3306] via-[#d4a037] to-[#7a3306] border-t-2 border-amber-300 shadow-[0_8px_24px_rgba(212,160,55,0.5)]" />
      </motion.div>
    </>
  );
}

function WaxSeal({ phase, recipient, onBreak }: { phase: Phase; recipient?: string; onBreak: () => void }) {
  const open = phase !== 'sealed';
  const half = (side: 'l' | 'r') => (
    <motion.div
      initial={false}
      animate={open ? { x: side === 'l' ? -70 : 70, y: 40, rotate: side === 'l' ? -35 : 35, opacity: 0 } : { x: 0, y: 0, rotate: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: [0.3, 0, 0.3, 1] }}
      className="absolute inset-0 rounded-full"
      style={{
        clipPath: side === 'l' ? 'polygon(0 0, 54% 0, 44% 38%, 56% 62%, 46% 100%, 0 100%)' : 'polygon(54% 0, 100% 0, 100% 100%, 46% 100%, 56% 62%, 44% 38%)',
        background: 'radial-gradient(circle at 35% 30%, #f7dd8f, #c9962e 55%, #8a6112 100%)',
        boxShadow: 'inset 0 -4px 10px rgba(0,0,0,0.35), 0 6px 18px rgba(0,0,0,0.45)',
      }}
    >
      <div className="absolute inset-3 rounded-full border-2 border-[#8a6112]/60 flex items-center justify-center">
        <span className="font-['Playfair_Display',serif] text-2xl font-semibold text-[#5c3f08]">M</span>
      </div>
    </motion.div>
  );

  return (
    <motion.div
      initial={false}
      animate={open ? { opacity: 0, y: 30 } : { opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay: open ? 0.3 : 0 }}
      className="absolute inset-0 z-20 rounded-[26px] overflow-hidden flex flex-col items-center justify-center text-center px-8"
      style={{
        background: 'linear-gradient(160deg, #1f1d19 0%, #0e0d0c 100%)',
        border: '1px solid rgba(217,178,95,0.4)',
        pointerEvents: open ? 'none' : 'auto',
      }}
    >
      <div className="absolute inset-[10px] rounded-[20px] border border-[#d9b25f]/25 pointer-events-none" />
      <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-[#d9b25f]/80">Moms Fitness Mojo</span>
      <p className="mt-3 font-['Playfair_Display',serif] text-2xl text-[#f6ecd4] leading-snug">
        An invitation
        <br />
        <span className="italic text-[#d9b25f]">for {recipient || 'you'}</span>
      </p>
      <button
        type="button"
        onClick={onBreak}
        aria-label="Break the seal to open your ticket"
        className="relative mt-8 w-24 h-24 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d9b25f] rounded-full"
      >
        {!open && (
          <motion.span
            aria-hidden
            className="absolute -inset-3 rounded-full border border-[#d9b25f]/50"
            animate={{ scale: [1, 1.18], opacity: [0.7, 0] }}
            transition={{ duration: 1.6, repeat: Infinity }}
          />
        )}
        {half('l')}
        {half('r')}
      </button>
      <span className="mt-6 font-['Caveat',cursive] text-xl text-[#ecdebe]/80">tap the seal to open</span>
    </motion.div>
  );
}

function PrinterSlot({ phase }: { phase: Phase }) {
  return (
    <AnimatePresence>
      {phase !== 'revealed' && (
        <motion.div
          key="slot"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16, transition: { duration: 0.4, delay: 0.1 } }}
          className="absolute -top-5 -left-4 -right-4 h-8 z-30 rounded-2xl flex items-center px-4 gap-3"
          style={{ background: 'linear-gradient(180deg, #3a2a24, #1e1512)', boxShadow: '0 10px 24px rgba(0,0,0,0.35)' }}
        >
          <motion.span
            className="w-2 h-2 rounded-full bg-emerald-400"
            animate={{ opacity: phase === 'opening' ? [1, 0.2, 1] : 1 }}
            transition={{ duration: 0.35, repeat: Infinity }}
            style={{ boxShadow: '0 0 8px #34d399' }}
          />
          <div className="flex-1 h-1.5 rounded-full bg-black/80 shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)]" />
          <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-white/50">printing</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Envelope({ phase, width }: { phase: Phase; width: number }) {
  const open = phase !== 'sealed';
  const w = width + 28;
  const h = Math.round(w * 0.7);
  return (
    <motion.div
      initial={false}
      animate={open ? { y: [0, 0, h * 0.9], opacity: [1, 1, 0] } : { y: 0, opacity: 1 }}
      transition={{ duration: OPENING_MS.envelope / 1000, times: [0, 0.45, 1], ease: 'easeInOut' }}
      className="absolute left-1/2 z-30 pointer-events-none"
      style={{ width: w, height: h, marginLeft: -w / 2, top: `calc(50% - ${h / 2}px)`, perspective: 1000 }}
    >
      {/* Body */}
      <div
        className="absolute inset-0 rounded-2xl overflow-hidden"
        style={{ background: 'linear-gradient(170deg, #145a3d, #0a3524)', boxShadow: '0 28px 50px rgba(0,0,0,0.5)' }}
      >
        <svg viewBox="0 0 100 70" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
          <path d="M0 70 L50 34 L100 70 Z" fill="rgba(0,0,0,0.18)" />
          <path d="M0 0 L50 40 L0 70 Z" fill="rgba(255,255,255,0.04)" />
          <path d="M100 0 L50 40 L100 70 Z" fill="rgba(0,0,0,0.08)" />
        </svg>
      </div>
      {/* Flap */}
      <motion.div
        initial={false}
        animate={open ? { rotateX: [0, 0, 175], opacity: [1, 1, 0] } : { rotateX: 0, opacity: 1 }}
        transition={{ duration: 0.95, times: [0, 0.3, 1], ease: 'easeInOut' }}
        className="absolute left-0 right-0 top-0"
        style={{ height: h * 0.58, transformOrigin: 'top center', transformStyle: 'preserve-3d' }}
      >
        <svg viewBox="0 0 100 58" preserveAspectRatio="none" className="w-full h-full drop-shadow-[0_6px_8px_rgba(0,0,0,0.35)]">
          <path d="M0 0 L100 0 L50 58 Z" fill="#1a6b4a" />
          <path d="M0 0 L100 0 L50 58 Z" fill="none" stroke="rgba(232,194,106,0.4)" strokeWidth="0.6" />
        </svg>
      </motion.div>
      {/* Ribbon */}
      <motion.div
        initial={false}
        animate={open ? { opacity: 0, scale: 0.6 } : { opacity: 1, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="absolute inset-0"
      >
        <div className="absolute inset-y-0 left-1/2 -ml-2.5 w-5" style={{ background: 'linear-gradient(90deg, #a52a2a, #d9433b, #a52a2a)' }} />
        <div className="absolute inset-x-0 top-[58%] -mt-2.5 h-5" style={{ background: 'linear-gradient(180deg, #a52a2a, #d9433b, #a52a2a)' }} />
        <svg viewBox="0 0 60 40" className="absolute left-1/2 top-[58%] w-16 h-11 -ml-8 -mt-6 drop-shadow-md">
          <path d="M30 20 C18 2, 2 6, 8 18 C12 26, 24 24, 30 20Z" fill="#c0392b" />
          <path d="M30 20 C42 2, 58 6, 52 18 C48 26, 36 24, 30 20Z" fill="#c0392b" />
          <path d="M30 20 L22 38 L27 36 L30 22Z M30 20 L38 38 L33 36 L30 22Z" fill="#9b2c22" />
          <circle cx="30" cy="20" r="5" fill="#e74c3c" />
        </svg>
      </motion.div>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Ticket motion per reveal style
// ---------------------------------------------------------------------------

function ticketMotion(style: TicketTheme['reveal'], phase: Phase): { animate: TargetAndTransition; transition: Transition } {
  const dur = OPENING_MS[style] / 1000;
  switch (style) {
    case 'doors':
      return {
        animate:
          phase === 'sealed'
            ? { scale: 0.94, opacity: 1 }
            : { scale: 1, opacity: 1 },
        transition: { duration: 1.1, delay: 0.35, ease: [0.16, 1, 0.3, 1] },
      };
    case 'seal':
      return {
        animate: phase === 'sealed' ? { y: 24, scale: 0.95, opacity: 0 } : { y: 0, scale: 1, opacity: 1 },
        transition: { duration: 0.7, delay: 0.35, ease: [0.16, 1, 0.3, 1] },
      };
    case 'print': {
      const closed = 'inset(-10% -25% 100% -25%)';
      const done = 'inset(-10% -25% -25% -25%)';
      if (phase === 'sealed') return { animate: { clipPath: closed, y: -18 }, transition: { duration: 0 } };
      if (phase === 'revealed') return { animate: { clipPath: done, y: 0 }, transition: { duration: 0 } };
      return {
        animate: {
          clipPath: [closed, 'inset(-10% -25% 74% -25%)', 'inset(-10% -25% 72% -25%)', 'inset(-10% -25% 44% -25%)', 'inset(-10% -25% 42% -25%)', 'inset(-10% -25% 14% -25%)', done],
          y: [-18, -14, -14, -8, -8, -3, 0],
        },
        transition: { duration: dur, times: [0, 0.2, 0.3, 0.52, 0.62, 0.84, 1], ease: 'linear' },
      };
    }
    case 'envelope': {
      const hidden = 'inset(-10% -25% 72% -25%)';
      const done = 'inset(-10% -25% -25% -25%)';
      if (phase === 'sealed') return { animate: { clipPath: hidden, y: '22%', opacity: 0, scale: 0.9 }, transition: { duration: 0 } };
      if (phase === 'revealed') return { animate: { clipPath: done, y: '0%', opacity: 1, scale: 1 }, transition: { duration: 0 } };
      return {
        animate: {
          clipPath: [hidden, hidden, done],
          y: ['22%', '22%', '0%'],
          opacity: [0, 1, 1],
          scale: [0.9, 0.9, 1],
        },
        transition: { duration: dur, times: [0, 0.45, 1], ease: [0.3, 0, 0.2, 1] },
      };
    }
  }
}

// ---------------------------------------------------------------------------

export const TicketReveal: React.FC<TicketRevealProps> = ({
  theme,
  playKey,
  instant = false,
  recipientName,
  width = 340,
  onRevealed,
  children,
}) => {
  const reduceMotion = useReducedMotion();
  // Only a hovering mouse tilts the pass in 3D (see TicketPass); elsewhere a flat layer avoids iOS flicker
  const finePointer = useMediaQuery('(hover: hover) and (pointer: fine)');
  const skip = instant || Boolean(reduceMotion);
  const [phase, setPhase] = useState<Phase>(skip ? 'revealed' : 'sealed');
  const [stamped, setStamped] = useState(skip);
  const [burstKey, setBurstKey] = useState<number | null>(null);
  const onRevealedRef = useRef(onRevealed);
  onRevealedRef.current = onRevealed;

  // (Re)start the sequence
  useEffect(() => {
    setStamped(skip);
    setBurstKey(null);
    if (skip) {
      setPhase('revealed');
      return;
    }
    setPhase('sealed');
    // The wax seal waits for a tap, but never leaves anyone stuck
    const t = setTimeout(
      () => setPhase((p) => (p === 'sealed' ? 'opening' : p)),
      theme.reveal === 'seal' ? 4500 : 450
    );
    return () => clearTimeout(t);
  }, [playKey, skip, theme.reveal]);

  useEffect(() => {
    if (phase === 'opening') {
      if (theme.reveal === 'seal') buzz(18);
      const t = setTimeout(() => setPhase('revealed'), OPENING_MS[theme.reveal]);
      return () => clearTimeout(t);
    }
    if (phase === 'revealed') {
      onRevealedRef.current?.();
      if (skip) return;
      setBurstKey(Date.now());
      const t = setTimeout(() => {
        setStamped(true);
        buzz([8, 60, 16]);
      }, 260);
      return () => clearTimeout(t);
    }
  }, [phase, theme.reveal, skip]);

  const motionProps: { animate: TargetAndTransition; transition: Transition } = skip
    ? { animate: {}, transition: { duration: 0 } }
    : ticketMotion(theme.reveal, phase);

  return (
    <div className="relative" style={{ width, perspective: 1400 }}>
      {/* Ambient glow */}
      <motion.div
        aria-hidden
        className="absolute -inset-10 rounded-[60px] blur-3xl pointer-events-none"
        style={{ background: theme.glow }}
        initial={false}
        animate={{ opacity: phase === 'revealed' ? 0.75 : 0.3 }}
        transition={{ duration: 0.8 }}
      />
      {theme.reveal === 'doors' && phase !== 'sealed' && !reduceMotion && <Embers colors={theme.particles} />}

      <motion.div
        key={String(playKey)}
        className="relative z-10"
        initial={false}
        animate={motionProps.animate}
        transition={motionProps.transition}
        style={{ transformStyle: finePointer ? 'preserve-3d' : undefined }}
      >
        {children(stamped)}
      </motion.div>

      {!skip && (
        <>
          {theme.reveal === 'doors' && (
            <AnimatePresence>
              {phase !== 'revealed' && (
                <motion.div key="doors" className="absolute inset-0 z-20" exit={{ opacity: 0, transition: { duration: 0.35 } }}>
                  <TempleDoors phase={phase} />
                </motion.div>
              )}
            </AnimatePresence>
          )}
          {theme.reveal === 'seal' && phase !== 'revealed' && (
            <WaxSeal phase={phase} recipient={recipientName} onBreak={() => setPhase((p) => (p === 'sealed' ? 'opening' : p))} />
          )}
          {theme.reveal === 'print' && <PrinterSlot phase={phase} />}
          {theme.reveal === 'envelope' && phase !== 'revealed' && <Envelope phase={phase} width={width} />}
        </>
      )}

      {burstKey && <Burst key={burstKey} seed={burstKey} colors={theme.particles} />}
    </div>
  );
};

export default TicketReveal;
