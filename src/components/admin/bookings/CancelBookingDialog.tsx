import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { AdminConfirmModal } from '../ui';
import { cancelBooking } from './actions';
import { isWaitingOnly, money, type FamilyBooking } from './model';

/**
 * Confirms and runs an admin cancellation. Paid payments become "refund pending" unless the admin
 * ticks that the money was already returned, which records the refund in the same step.
 */
export const CancelBookingDialog: React.FC<{
  family: FamilyBooking | null;
  eventTitle: string;
  onClose: () => void;
}> = ({ family, eventTitle, onClose }) => {
  const [alreadyRefunded, setAlreadyRefunded] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAlreadyRefunded(false);
    setNote('');
  }, [family?.userId]);

  if (!family) return null;
  const paidCents = family.activePayments.reduce((s, t) => s + (t.amount || 0), 0);
  const refundable = family.paidCents;

  const run = async () => {
    setBusy(true);
    try {
      const result = await cancelBooking(family.eventId, family.userId, { alreadyRefunded, note: note.trim() || undefined });
      toast.success(
        result.refundDueCents > 0
          ? `Cancelled. ${money(result.refundDueCents)} refund pending.`
          : result.refundedCents > 0
            ? `Cancelled and ${money(result.refundedCents)} recorded as refunded.`
            : 'Booking cancelled.'
      );
      onClose();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const waitingOnly = isWaitingOnly(family);

  return (
    <AdminConfirmModal
      isOpen
      onClose={() => !busy && onClose()}
      onConfirm={run}
      isLoading={busy}
      isDestructive
      title={waitingOnly ? `Remove ${family.primaryName} from the waitlist?` : `Cancel ${family.primaryName}'s booking?`}
      confirmText={waitingOnly ? 'Remove from waitlist' : alreadyRefunded ? 'Cancel & record refund' : 'Cancel booking'}
      message={
        <span>
          {waitingOnly ? (
            <>
              Takes {family.waitlistedCount === 1 ? 'them' : `all ${family.waitlistedCount}`} off the waitlist (#{family.waitlistPosition}) for{' '}
              <b>{eventTitle}</b>. Everyone behind moves up one place.
            </>
          ) : (
            <>
              Removes {family.goingCount} {family.goingCount === 1 ? 'spot' : 'spots'} from <b>{eventTitle}</b>. The family can book again later.
            </>
          )}
        </span>
      }
      details={
        <div className="space-y-3 text-sm">
          <ul className="space-y-1 text-gray-700">
            {family.members
              .filter((m) => m.attendee.rsvpStatus === (waitingOnly ? 'waitlisted' : 'going'))
              .map((m) => (
                <li key={m.attendee.attendeeId || m.attendee.id} className="flex justify-between gap-3">
                  <span>{m.attendee.name}</span>
                  <span className="tabular-nums text-gray-500">{money(m.ticketCents + m.supportCents)}</span>
                </li>
              ))}
          </ul>
          {paidCents > 0 ? (
            <>
              <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900">
                Refund due: <b className="tabular-nums">{money(refundable)}</b> (ticket + event support). The card processing fee is
                kept by Stripe.
              </p>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  id="already-refunded"
                  type="checkbox"
                  checked={alreadyRefunded}
                  onChange={(e) => setAlreadyRefunded(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand focus:ring-brand"
                />
                <span className="text-gray-700">
                  I've already returned the money in Stripe or by Zelle. Record it as refunded now.
                </span>
              </label>
            </>
          ) : (
            <p className="text-gray-500">Nothing was paid for this booking, so there is nothing to refund.</p>
          )}
          <label className="block">
            <span className="text-xs font-medium text-gray-500">Note for the support team (optional)</span>
            <input
              id="cancel-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder="e.g. Member asked by phone, family emergency"
              className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40"
            />
          </label>
        </div>
      }
    />
  );
};

export default CancelBookingDialog;
