import { AnimatePresence, MotionValue, animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { Flame } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';

/**
 * A royal scroll (farman) that unrolls to reveal the invitation: carved rollers tied with a silk
 * ribbon and a wax seal; the seal pops, then the rollers roll apart and reveal the card between them.
 * One motion value drives both the reveal and the rollers, so they always stay in step.
 *
 * - landscape (desktop): the rollers stand upright in the middle and roll out to the left and right.
 * - portrait (phones, where the card is one tall column): the scroll sits rolled up at the top and
 *   the lower roller rolls down the screen, the way a hanging farman is read. The closed scroll and
 *   seal are in view straight away instead of in the middle of a card taller than the screen.
 */

const TIMING = {
  landscape: { seconds: 1.8, ease: [0.65, 0, 0.35, 1] as const },
  portrait: { seconds: 1.8, ease: [0.45, 0, 0.2, 1] as const },
};
const AUTO_START_MS = 150;

// Silk brocade wrapped around the rollers (same cloth as the invitation); `deg` follows the roller axis
const cloth = (deg: number) =>
  `repeating-linear-gradient(${deg}deg, rgba(255,215,120,0.55) 0 2px, transparent 2px 9px), linear-gradient(${deg}deg, #7A1F0C 0%, #C23B1B 30%, #F58A4B 50%, #C23B1B 70%, #7A1F0C 100%)`;
const wood = (deg: number) => `linear-gradient(${deg}deg, #3B1C08 0%, #7A4A1C 30%, #B98547 50%, #7A4A1C 70%, #3B1C08 100%)`;
const zari = (deg: number) => `linear-gradient(${deg}deg, #8A5A12, #FFE3A1, #8A5A12)`;
const shading = (deg: number) =>
  `linear-gradient(${deg}deg, rgba(40,10,2,0.55) 0%, rgba(255,240,210,0.22) 45%, rgba(255,255,255,0.05) 55%, rgba(40,10,2,0.55) 100%)`;
const KNOB = 'radial-gradient(circle at 35% 30%, #FFF3C4 0%, #F4C35A 40%, #9C6A1B 100%)';

type Orientation = 'landscape' | 'portrait';

/** Carved end cap. Upright rollers have caps above and below; lying rollers have them left and right. */
function Finial({ flip = false, lying = false }: { flip?: boolean; lying?: boolean }) {
  const deg = lying ? 180 : 90;
  const dir = lying ? (flip ? 'flex-row-reverse' : 'flex-row') : flip ? 'flex-col-reverse' : 'flex-col';
  return (
    <div className={`flex items-center shrink-0 ${dir}`} aria-hidden>
      <span className="w-4 h-4 rounded-full shadow" style={{ background: KNOB }} />
      <span className={lying ? 'w-3 h-2.5' : 'w-2.5 h-3'} style={{ background: wood(deg) }} />
      <span className={`rounded-sm ${lying ? 'w-2 h-6' : 'w-6 h-2'}`} style={{ background: zari(deg) }} />
    </div>
  );
}

function Roller({
  orientation,
  position,
  thickness,
  roll,
}: {
  orientation: Orientation;
  position: MotionValue<string>;
  thickness: MotionValue<number>;
  roll: MotionValue<string>;
}) {
  const lying = orientation === 'portrait';
  const deg = lying ? 180 : 90;
  return (
    <motion.div
      className={`absolute z-30 flex items-center pointer-events-none ${
        lying ? '-left-2 -right-2 flex-row' : '-top-5 -bottom-5 flex-col'
      }`}
      style={lying ? { top: position, y: '-50%' } : { left: position, x: '-50%' }}
      aria-hidden
    >
      <Finial lying={lying} />
      <motion.div
        className="relative flex-1 rounded-[3px] shadow-[0_10px_24px_rgba(74,22,6,0.45)]"
        style={{
          [lying ? 'height' : 'width']: thickness,
          background: cloth(deg),
          backgroundPosition: roll,
        }}
      >
        {/* Cylinder shading so the cloth reads as rolled around a dowel */}
        <div className="absolute inset-0 rounded-[3px]" style={{ background: shading(deg) }} />
        {/* Gold zari bands near both ends */}
        <div className={`absolute ${lying ? 'inset-y-0 left-3 w-1.5' : 'inset-x-0 top-3 h-1.5'}`} style={{ background: zari(deg) }} />
        <div className={`absolute ${lying ? 'inset-y-0 right-3 w-1.5' : 'inset-x-0 bottom-3 h-1.5'}`} style={{ background: zari(deg) }} />
      </motion.div>
      <Finial lying={lying} flip />
    </motion.div>
  );
}

export const RoyalScroll: React.FC<{
  playKey: number;
  /** Show it already unrolled (inline use) */
  startOpen?: boolean;
  reduceMotion?: boolean;
  /** 'portrait' for phones, where the card is a single tall column */
  orientation?: Orientation;
  onOpened?: () => void;
  children: React.ReactNode;
}> = ({ playKey, startOpen = false, reduceMotion = false, orientation = 'landscape', onOpened, children }) => {
  const skip = startOpen || reduceMotion;
  const portrait = orientation === 'portrait';
  const progress = useMotionValue(skip ? 1 : 0);
  const [state, setState] = useState<'closed' | 'unrolling' | 'open'>(skip ? 'open' : 'closed');
  const onOpenedRef = useRef(onOpened);
  onOpenedRef.current = onOpened;
  const orientationRef = useRef(orientation);
  orientationRef.current = orientation;

  // Reveal the card between the rollers: from the middle outwards (landscape) or top down (portrait)
  const clip = useTransform(progress, (p) => {
    if (portrait) return `inset(0% 0% ${Math.max(0, 100 - 100 * p)}% 0% round 14px)`;
    const side = Math.max(0, 50 - 50 * p);
    return `inset(0% ${side}% 0% ${side}% round 14px)`;
  });
  const firstPos = useTransform(progress, (p) => (portrait ? '0%' : `${50 - 50 * p}%`));
  const secondPos = useTransform(progress, (p) => (portrait ? `${100 * p}%` : `${50 + 50 * p}%`));
  // Rollers carry most of the cloth when closed and thin out as it unrolls
  const thickness = useTransform(progress, [0, 1], [30, 14]);
  const rollFirst = useTransform(progress, (p) => (portrait ? `0 ${-p * 520}px` : `${-p * 520}px 0`));
  const rollSecond = useTransform(progress, (p) => (portrait ? `0 ${p * 520}px` : `${p * 520}px 0`));

  const controlsRef = useRef<ReturnType<typeof animate> | null>(null);

  const unroll = useCallback(() => {
    if (state !== 'closed') return;
    setState('unrolling');
    const { seconds, ease } = TIMING[orientationRef.current];
    controlsRef.current?.stop();
    const ctrl = animate(progress, 1, { duration: seconds, ease });
    controlsRef.current = ctrl;
    ctrl.then(() => {
      setState('open');
      onOpenedRef.current?.();
    });
  }, [progress, state]);

  // (Re)play: roll it back up, then unroll after a short pause
  useEffect(() => {
    controlsRef.current?.stop();
    if (skip) {
      progress.set(1);
      setState('open');
      return;
    }
    progress.set(0);
    setState('closed');
    return () => {
      controlsRef.current?.stop();
    };
  }, [playKey, skip, progress]);

  useEffect(() => {
    if (state !== 'closed') return;
    const t = window.setTimeout(unroll, AUTO_START_MS);
    return () => {
      window.clearTimeout(t);
    };
  }, [state, unroll]);

  return (
    <div className="relative">
      <motion.div
        style={{
          clipPath: state === 'open' ? 'none' : clip,
          WebkitClipPath: state === 'open' ? 'none' : clip,
          willChange: state !== 'open' ? 'clip-path, transform' : undefined,
          transform: 'translateZ(0)',
        }}
      >
        {children}
      </motion.div>

      {state !== 'open' && (
        <>
          <Roller orientation={orientation} position={firstPos} thickness={thickness} roll={rollFirst} />
          <Roller orientation={orientation} position={secondPos} thickness={thickness} roll={rollSecond} />
        </>
      )}

      {/* Silk ribbon and wax seal holding the scroll closed; tap to break it early */}
      <AnimatePresence>
        {state === 'closed' && (
          <motion.button
            key="seal"
            type="button"
            onClick={unroll}
            // Centered with motion x/y: the scale/rotate animation writes the transform, which would
            // override Tailwind translate classes
            className={`absolute left-1/2 z-40 flex flex-col items-center focus:outline-none ${portrait ? 'top-2' : 'top-1/2'}`}
            style={{ x: '-50%', y: portrait ? 0 : '-50%' }}
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.5, opacity: 0, rotate: 12 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            aria-label="Unroll the invitation"
          >
            {/* Ribbon wrapped around the rolled scroll */}
            <span
              className={`absolute rounded-sm shadow-md ${
                portrait ? '-top-5 left-1/2 -translate-x-1/2 w-5 h-20' : 'top-1/2 -translate-y-1/2 h-5 w-28'
              }`}
              style={{ background: `linear-gradient(${portrait ? 90 : 180}deg, #B3121F 0%, #E0303A 45%, #8C0B16 100%)` }}
            />
            <span
              className="relative w-16 h-16 rounded-full flex flex-col items-center justify-center shadow-[0_8px_24px_rgba(74,22,6,0.5)] border-2 border-[#FFE3A1]/80"
              style={{ background: 'radial-gradient(circle at 35% 30%, #FFE08A 0%, #D4A437 55%, #8B6B1B 100%)' }}
            >
              <Flame className="w-5 h-5 text-[#5A2A06] fill-[#5A2A06]" />
              <span className="text-[9px] font-black tracking-widest text-[#5A2A06]">MOJO</span>
            </span>
            <span className="relative mt-2 rounded-full bg-[#4A1606]/75 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#FFE3A1] shadow">
              Tap to unroll
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
};

export default RoyalScroll;
