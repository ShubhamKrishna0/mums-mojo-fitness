import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import type { EventDoc } from '../../../hooks/useEvents';
import { safeFormat } from '../../../utils/dateUtils';
import { AdminConfirmModal } from '../ui';
import { deleteAccount, setAccountActive, upcomingBookingsOf, type UpcomingBooking } from './data';
import type { Member } from './model';

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** What the admin is about to do to which member */
export type AccountDialog = { kind: 'deactivate' | 'reactivate' | 'delete'; member: Member } | null;

export const AccountDialogs: React.FC<{ dialog: AccountDialog; events: EventDoc[]; onClose: () => void; onDone: () => void }> = ({
  dialog,
  events,
  onClose,
  onDone,
}) => {
  if (!dialog) return null;
  const props = { member: dialog.member, onClose, onDone };
  if (dialog.kind === 'deactivate') return <DeactivateDialog {...props} events={events} />;
  if (dialog.kind === 'reactivate') return <ReactivateDialog {...props} />;
  return <DeleteDialog {...props} />;
};

interface DialogProps {
  member: Member;
  onClose: () => void;
  onDone: () => void;
}

const bookingsSummary = (cancelled: Array<{ title: string; refundDueCents: number }>) => {
  const refunds = cancelled.reduce((s, b) => s + b.refundDueCents, 0);
  return cancelled.length
    ? ` ${cancelled.length} upcoming ${cancelled.length === 1 ? 'booking' : 'bookings'} cancelled${refunds ? `; ${money(refunds)} to refund (see Bookings → Refunds)` : ''}.`
    : '';
};

const DeactivateDialog: React.FC<DialogProps & { events: EventDoc[] }> = ({ member, events, onClose, onDone }) => {
  const [reason, setReason] = useState('');
  const [bookings, setBookings] = useState<UpcomingBooking[] | null>(null);
  const [cancelUpcoming, setCancelUpcoming] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    upcomingBookingsOf(member.id, events)
      .then((b) => active && setBookings(b))
      .catch(() => active && setBookings([]));
    return () => {
      active = false;
    };
  }, [member.id, events]);

  const run = async () => {
    setBusy(true);
    try {
      const result = await setAccountActive(member.id, false, { reason, cancelUpcoming: cancelUpcoming && Boolean(bookings?.length) });
      toast.success(`${member.name} moved to the Blocked list.${bookingsSummary(result.cancelledBookings)}`, { duration: 6000 });
      onDone();
      onClose();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminConfirmModal
      isOpen
      onClose={() => !busy && onClose()}
      onConfirm={run}
      isLoading={busy}
      confirmDisabled={bookings === null}
      title={`Block ${member.name}?`}
      confirmText="Block"
      message={
        <div className="space-y-3">
          <p>
            They move to the Blocked list: signed out right away, and they can't sign in or register again with this phone number until
            you unblock them. Their profile and history are kept.
          </p>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-700 mb-1">Reason (only admins see this)</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="e.g. Moved away, asked to leave, duplicate account"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40"
            />
          </label>
          {bookings === null ? (
            <p className="text-xs text-gray-500">Checking their upcoming bookings…</p>
          ) : bookings.length === 0 ? (
            <p className="text-xs text-gray-500">No upcoming bookings.</p>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
              <p className="text-xs font-semibold text-amber-900">Upcoming bookings</p>
              <ul className="space-y-1 text-xs text-amber-900">
                {bookings.map((b) => (
                  <li key={b.eventId} className="flex justify-between gap-3">
                    <span className="truncate">
                      {b.title} · {safeFormat(b.startAt, 'MMM d', '')}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {b.people} {b.people === 1 ? 'person' : 'people'}
                      {b.paid ? ' · paid' : ''}
                    </span>
                  </li>
                ))}
              </ul>
              <label className="flex items-start gap-2 text-xs text-amber-950 cursor-pointer">
                <input type="checkbox" checked={cancelUpcoming} onChange={(e) => setCancelUpcoming(e.target.checked)} className="mt-0.5" />
                <span>
                  Cancel these bookings so the spots go to the waitlist. Paid ones go to Bookings → Refunds. If you leave this unticked,
                  the bookings stay on the attendee list.
                </span>
              </label>
            </div>
          )}
        </div>
      }
    />
  );
};

const ReactivateDialog: React.FC<DialogProps> = ({ member, onClose, onDone }) => {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const result = await setAccountActive(member.id, true);
      toast.success(`${member.name} is back in the Members list${result.status === 'pending' ? ' (still waiting for approval)' : ''} and can sign in again.`);
      onDone();
      onClose();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AdminConfirmModal
      isOpen
      onClose={() => !busy && onClose()}
      onConfirm={run}
      isLoading={busy}
      isDestructive={false}
      title={`Unblock ${member.name}?`}
      confirmText="Unblock"
      message={
        <p>
          They move back to the Members list and can sign in again with the same phone number. Bookings that were cancelled when they
          were blocked are not restored; they can book again.
        </p>
      }
    />
  );
};

const DeleteDialog: React.FC<DialogProps> = ({ member, onClose, onDone }) => {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const norm = (v: string) => v.normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
  const matches = norm(typed) !== '' && norm(typed) === norm(member.name);

  const run = async () => {
    setBusy(true);
    try {
      const result = await deleteAccount(member.id, typed);
      toast.success(`${member.name}'s account is deleted.${bookingsSummary(result.cancelledBookings)}`, { duration: 6000 });
      onDone();
      onClose();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminConfirmModal
      isOpen
      onClose={() => !busy && onClose()}
      onConfirm={run}
      isLoading={busy}
      confirmDisabled={!matches}
      title={`Delete ${member.name}'s account for good?`}
      confirmText="Delete permanently"
      message={
        <div className="space-y-3">
          <p>This cannot be undone. To have them back later, they would register again and be approved like a new member.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5">
              <p className="font-semibold text-rose-900 mb-1">Deleted</p>
              <p className="text-rose-800">Their login, profile, family members, saved events and workout plans.</p>
            </div>
            <div className="rounded-lg bg-gray-50 border border-gray-200 p-2.5">
              <p className="font-semibold text-gray-900 mb-1">Kept</p>
              <p className="text-gray-700">Past event attendance and payment records, and posts or photos they shared.</p>
            </div>
          </div>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-700 mb-1">
              Type <b>{member.name}</b> to confirm
            </span>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-300"
            />
          </label>
        </div>
      }
    />
  );
};

export default AccountDialogs;
