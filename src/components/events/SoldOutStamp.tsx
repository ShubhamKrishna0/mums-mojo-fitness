import { AnimatePresence, motion } from 'framer-motion';
import React from 'react';

/**
 * "SOLD OUT" watermark laid over an event's photo while every spot is taken (seatStatus in
 * src/utils/eventCapacity.ts). It fades out by itself when a spot opens: the event lists listen to the
 * event live. Place it inside the photo's relatively positioned container; badges at z-10 stay on top.
 */
export const SoldOutStamp: React.FC<{ show: boolean; waitlistOpen?: boolean; size?: 'md' | 'sm' }> = ({
  show,
  waitlistOpen = false,
  size = 'md',
}) => (
  <AnimatePresence>
    {show && (
      <motion.div
        key="sold-out"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3 }}
        className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center bg-slate-900/35"
      >
        <div
          role="img"
          aria-label={waitlistOpen ? 'Sold out, waitlist open' : 'Sold out'}
          className={`-rotate-12 rounded-lg border-white/90 bg-rose-600/90 text-center text-white shadow-lg ${
            size === 'sm' ? 'border-2 px-1.5 py-0.5' : 'border-[3px] px-4 py-1.5'
          }`}
        >
          <div className={`font-black uppercase leading-tight ${size === 'sm' ? 'text-[9px] tracking-wider' : 'text-xl sm:text-2xl tracking-[0.2em]'}`}>
            Sold out
          </div>
          {waitlistOpen && size === 'md' && (
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/90">Waitlist open</div>
          )}
        </div>
      </motion.div>
    )}
  </AnimatePresence>
);

export default SoldOutStamp;
