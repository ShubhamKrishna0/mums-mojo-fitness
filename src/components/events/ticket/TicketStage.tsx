import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, PanInfo } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { TicketTheme } from './ticketThemes';
import { TicketPass } from './TicketPass';
import { TicketReveal } from './TicketReveal';
import { TicketAttendee, TicketEventInfo, firstNameOf, formatAgeGroup, holdsTicket, ticketSerial, useTicketQr } from './ticketUtils';

interface TicketStageProps {
  theme: TicketTheme;
  event: TicketEventInfo;
  party: TicketAttendee[];
  note?: string;
  playKey: number | string;
  instant?: boolean;
  width: number;
  /** Explicit pass number (single-attendee legacy prop) */
  ticketNumber?: string;
  isConfirmed?: boolean;
  onRevealed?: () => void;
}

/**
 * The ticket, its reveal, and the party-pass switcher.
 * Swipe (or use the arrows) to flip through everyone's passes. Only ticket holders get a pass:
 * unpaid guests are left out entirely rather than shown as locked passes.
 */
export const TicketStage: React.FC<TicketStageProps> = ({
  theme,
  event,
  party: fullParty,
  note,
  playKey,
  instant,
  width,
  ticketNumber,
  isConfirmed = true,
  onRevealed,
}) => {
  const party = useMemo(() => fullParty.filter((p) => holdsTicket(p, event.pricing)), [fullParty, event.pricing]);
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(0);
  const safeIndex = index < party.length ? index : 0;
  const attendee = party[safeIndex];
  const multi = party.length > 1;

  const serial = useMemo(() => {
    if (attendee?.ticketNumber) return attendee.ticketNumber;
    if (ticketNumber && !multi) return ticketNumber;
    return ticketSerial(theme.serialPrefix, event.id, attendee?.attendeeId || attendee?.name || 'guest', safeIndex, party.length);
  }, [attendee, ticketNumber, multi, theme.serialPrefix, event.id, safeIndex, party.length]);

  const qrUrl = useTicketQr(event.id, `${event.title || 'Event Check-in'} - ${attendee?.name || ''}`);

  const go = (next: number) => {
    if (next < 0 || next >= party.length || next === safeIndex) return;
    setDirection(next > safeIndex ? 1 : -1);
    setIndex(next);
  };

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -60 || info.velocity.x < -400) go(safeIndex + 1);
    else if (info.offset.x > 60 || info.velocity.x > 400) go(safeIndex - 1);
  };

  if (!attendee) return null;

  return (
    <div className="flex flex-col items-center">
      {multi && (
        <div className="mb-5 max-w-full flex items-center gap-1.5 overflow-x-auto no-scrollbar px-1 py-1">
          {party.map((p, i) => {
            const active = i === safeIndex;
            return (
              <button
                key={p.attendeeId || p.id || i}
                type="button"
                onClick={() => go(i)}
                className={`relative shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors flex items-center gap-1 ${
                  active ? 'text-slate-900' : 'text-white/75 hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="ticket-party-pill"
                    className="absolute inset-0 rounded-full bg-white shadow-md"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <span className="relative flex items-center gap-1">
                  <span>{firstNameOf(p.name)}</span>
                  <span className={`font-normal ${active ? 'text-slate-500' : 'text-white/50'}`}>
                    · {formatAgeGroup(p.ageGroup, event.id)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="relative">
        <TicketReveal
          theme={theme}
          playKey={playKey}
          instant={instant}
          width={width}
          recipientName={firstNameOf(party[0]?.name)}
          onRevealed={onRevealed}
        >
          {(stamped) => (
            <AnimatePresence mode="popLayout" initial={false} custom={direction}>
              <motion.div
                key={safeIndex}
                custom={direction}
                drag={multi ? 'x' : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.35}
                onDragEnd={handleDragEnd}
                variants={{
                  enter: (d: number) => ({ x: d * 120, opacity: 0, rotate: d * 4 }),
                  center: { x: 0, opacity: 1, rotate: 0 },
                  exit: (d: number) => ({ x: d * -120, opacity: 0, rotate: d * -4 }),
                }}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                className={multi ? 'cursor-grab active:cursor-grabbing touch-pan-y' : ''}
              >
                <TicketPass
                  theme={theme}
                  event={event}
                  attendee={attendee}
                  serial={serial}
                  qrUrl={qrUrl}
                  note={note}
                  passIndex={safeIndex}
                  passTotal={party.length}
                  stamped={stamped}
                  width={width}
                  isConfirmed={isConfirmed}
                  isPaid
                />
              </motion.div>
            </AnimatePresence>
          )}
        </TicketReveal>

        {multi && (
          <>
            <button
              type="button"
              aria-label="Previous pass"
              disabled={safeIndex === 0}
              onClick={() => go(safeIndex - 1)}
              className="hidden sm:flex absolute top-1/2 -left-5 sm:-left-6 -translate-y-1/2 w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur border border-[#FFE3A1]/50 text-white items-center justify-center disabled:opacity-0 transition shadow-lg z-30"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Next pass"
              disabled={safeIndex === party.length - 1}
              onClick={() => go(safeIndex + 1)}
              className="hidden sm:flex absolute top-1/2 -right-5 sm:-right-6 -translate-y-1/2 w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur border border-[#FFE3A1]/50 text-white items-center justify-center disabled:opacity-0 transition shadow-lg z-30"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {multi && (
        <div className="mt-4 flex items-center gap-1.5">
          {party.map((_, i) => (
            <motion.span
              key={i}
              animate={{ width: i === safeIndex ? 18 : 6, opacity: i === safeIndex ? 1 : 0.45 }}
              className="h-1.5 rounded-full bg-white"
            />
          ))}
          <span className="sm:hidden ml-2 text-[11px] text-white/60">swipe for the next pass</span>
        </div>
      )}
    </div>
  );
};

export default TicketStage;
