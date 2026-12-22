import { Hourglass } from 'lucide-react';
import React from 'react';

/**
 * Where a member stands on a full event's waitlist and what happens next. Used on the event page and
 * on the RSVP page; the place comes from useWaitlistQueue (src/utils/waitlist.ts).
 */
export const WaitlistStatus: React.FC<{
  /** 1 = next to move up; null while unknown (the queue could not be read) */
  position: number | null;
  /** This booking's people who are waiting */
  names: string[];
  /** The member's own spot is confirmed and only these people are waiting */
  othersOnly?: boolean;
  /** Paid events: someone who moves up still pays to confirm */
  paid?: boolean;
  /** Buttons under the message (view status, leave the waitlist) */
  children?: React.ReactNode;
}> = ({ position, names, othersOnly = false, paid = false, children }) => {
  const who = othersOnly ? `${names.join(' & ') || 'Your guest'} ${names.length > 1 ? 'are' : 'is'}` : "You're";
  const ahead = position ? position - 1 : null;
  return (
    <div role="status" className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-sky-50 via-indigo-50 to-sky-50 border border-sky-200 space-y-3 text-left">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-xl bg-sky-600 text-white flex flex-col items-center justify-center shadow-sm shrink-0">
          {position ? (
            <>
              <span className="text-[9px] font-bold uppercase tracking-wider leading-none opacity-80">No.</span>
              <span className="text-xl font-extrabold leading-tight">{position}</span>
            </>
          ) : (
            <Hourglass className="w-5 h-5" />
          )}
        </div>
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-extrabold text-sky-950">
            {position ? `${who} #${position} on the waitlist` : `${who} on the waitlist`}
          </h3>
          <p className="text-xs text-sky-800 font-medium">
            {ahead === null
              ? 'The event is full right now.'
              : ahead === 0
                ? 'Next in line for the first spot that opens.'
                : `${ahead} ${ahead === 1 ? 'booking is' : 'bookings are'} ahead of ${othersOnly ? 'them' : 'you'}.`}
          </p>
        </div>
      </div>
      <p className="text-xs text-sky-900/90 leading-relaxed">
        When someone cancels or more spots open, we move people up automatically in the order they joined
        {paid
          ? " and let you know, so you can pay and confirm the spot."
          : ' and let you know. The spot is confirmed for you, nothing else to do.'}
      </p>
      {!othersOnly && names.length > 1 && <p className="text-[11px] font-medium text-sky-700">Waiting together: {names.join(', ')}</p>}
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
};

export default WaitlistStatus;
