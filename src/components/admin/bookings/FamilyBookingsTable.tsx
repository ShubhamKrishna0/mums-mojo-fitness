import { ChevronDown, ChevronRight, Copy, Hourglass } from 'lucide-react';
import React, { useState } from 'react';
import toast from 'react-hot-toast';
import type { EventPricing, PaymentTransaction } from '../../../types/payment';
import { getAgeGroupDisplayLabel } from '../../../utils/ageGroupUtils';
import { safeFormat } from '../../../utils/dateUtils';
import { AdminBadge, AdminEmptyState, AdminTable, Td, Th, type BadgeVariant } from '../ui';
import { markRefunded, setAttendeePaid } from './actions';
import type { Person } from './hooks';
import { isWaitingOnly, money, refundInfo, type FamilyBooking, type PaymentState } from './model';

const PAYMENT_BADGE: Record<PaymentState, { label: string; variant: BadgeVariant }> = {
  paid: { label: 'Paid', variant: 'success' },
  partial: { label: 'Part paid', variant: 'warning' },
  unpaid: { label: 'Unpaid', variant: 'danger' },
  free: { label: 'Free', variant: 'neutral' },
  awaiting_zelle: { label: 'Zelle to approve', variant: 'info' },
};

const roleOf = (a: any) =>
  a.attendeeType === 'primary' || a.relationship === 'self' ? 'Primary' : a.relationship === 'guest' ? 'Guest' : 'Family';

const when = (d: Date | null) => (d ? safeFormat(d, 'MMM d, h:mm a', '') : '');

const copy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Copied');
  } catch {
    toast.error('Copy failed; select the text instead');
  }
};

export const FamilyBookingsTable: React.FC<{
  eventId?: string;
  families: FamilyBooking[];
  totalFamilies: number;
  people: Record<string, Person>;
  pricing: EventPricing | null;
  onCancel: (family: FamilyBooking) => void;
}> = ({ eventId, families, totalFamilies, people, pricing, onCancel }) => {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<void>, done: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(done);
    } catch (err: any) {
      toast.error(err?.message || 'That did not work. Try again.');
    } finally {
      setBusy(null);
    }
  };

  if (families.length === 0) {
    return <AdminEmptyState title="No bookings match" description="Try another event, or clear the search and filters." />;
  }

  // Families with someone going (and cancelled ones), then the waitlist in the order it moves up
  const booked = families.filter((f) => !isWaitingOnly(f));
  const waiting = families.filter(isWaitingOnly).sort((a, b) => (a.waitlistPosition ?? 0) - (b.waitlistPosition ?? 0));
  const peopleWaiting = waiting.reduce((s, f) => s + f.waitlistedCount, 0);

  const renderFamily = (f: FamilyBooking) => {
    const expanded = !!open[f.userId];
    const waitingOnly = isWaitingOnly(f);
    const contact = people[f.userId] || { name: '', email: f.guestEmail || '', phone: f.guestPhone || '' };
    const pendingTx = f.cancelledPayments.filter((t) => t.refundStatus !== 'full');
    return (
      <React.Fragment key={f.userId}>
        <tr className={`hover:bg-gray-50 ${f.cancelled ? 'bg-gray-50/60 text-gray-500' : ''}`}>
          <Td>
            <button
              type="button"
              onClick={() => setOpen((o) => ({ ...o, [f.userId]: !expanded }))}
              className="flex items-center gap-1.5 font-semibold text-gray-900 hover:text-brand"
              aria-expanded={expanded}
            >
              {expanded ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
              {waitingOnly && (
                <span className="inline-flex min-w-[2rem] justify-center rounded-md bg-sky-600 px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
                  #{f.waitlistPosition}
                </span>
              )}
              {f.primaryName}
              {f.isGuest && <AdminBadge variant="info" size="sm">Guest</AdminBadge>}
              {f.cancelled && <AdminBadge variant="neutral" size="sm">Cancelled</AdminBadge>}
            </button>
            {!waitingOnly && f.bookedAt && <div className="pl-[22px] text-[11px] text-gray-400">RSVP'd {when(f.bookedAt)}</div>}
          </Td>
          <Td className="text-xs text-gray-600">
            <div className="truncate max-w-[200px]">{contact.email || '—'}</div>
            <div className="text-gray-400">{contact.phone}</div>
          </Td>
          {waitingOnly ? (
            <>
              <Td numeric>{f.waitlistedCount}</Td>
              <Td colSpan={4} className="text-xs text-gray-600">
                Joined the waitlist {when(f.waitlistJoinedAt) || '(time not recorded)'}
              </Td>
            </>
          ) : (
            <>
              <Td numeric>
                {f.goingCount}
                {f.waitlistedCount > 0 && (
                  <div className="text-[11px] font-medium text-sky-700 whitespace-nowrap">
                    +{f.waitlistedCount} waitlist #{f.waitlistPosition}
                  </div>
                )}
              </Td>
              <Td>{f.cancelled ? '—' : <AdminBadge variant={PAYMENT_BADGE[f.paymentState].variant} size="sm">{PAYMENT_BADGE[f.paymentState].label}</AdminBadge>}</Td>
              <Td numeric>{f.cancelled ? '—' : money(f.totalCents)}</Td>
              <Td numeric className={f.outstandingCents > 0 ? 'text-rose-600 font-semibold' : 'text-gray-400'}>
                {f.cancelled ? '—' : money(f.outstandingCents)}
              </Td>
              <Td>
                {f.refundState === 'pending' && <AdminBadge variant="warning" size="sm">{money(f.refundDueCents)} due</AdminBadge>}
                {f.refundState === 'refunded' && <AdminBadge variant="success" size="sm">Refunded {money(f.refundedCents)}</AdminBadge>}
                {f.refundState === 'none' && <span className="text-gray-300">—</span>}
              </Td>
            </>
          )}
          <Td className="text-right whitespace-nowrap">
            {!f.cancelled && (
              <button
                type="button"
                onClick={() => onCancel(f)}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-700 border border-rose-200 hover:bg-rose-50"
              >
                {waitingOnly ? 'Remove' : 'Cancel booking'}
              </button>
            )}
          </Td>
        </tr>

        {expanded &&
          f.members.map((m, i) => {
            const a = m.attendee;
            const id = a.attendeeId || a.id || `${f.userId}_${i}`;
            const going = a.rsvpStatus === 'going';
            const owes = m.ticketCents + m.supportCents;
            const manual = pricing?.paymentMethod === 'zelle' || a.paymentStatus === 'waiting_for_approval';
            return (
              <tr key={id} className="bg-gray-50/40 text-[13px]">
                <Td>
                  <span className="pl-6 text-gray-400 font-mono">{i === f.members.length - 1 ? '└─' : '├─'}</span>{' '}
                  <span className="text-gray-800">{a.name}</span>{' '}
                  <span className="text-xs text-gray-400">
                    {roleOf(a)} · {getAgeGroupDisplayLabel(a.ageGroup, eventId)}
                  </span>
                </Td>
                <Td className={`text-xs ${a.rsvpStatus === 'waitlisted' ? 'text-sky-700 font-medium' : 'text-gray-500'}`}>
                  {going ? 'Going' : a.rsvpStatus === 'waitlisted' ? `Waitlist #${f.waitlistPosition}` : 'Not going'}
                </Td>
                <Td />
                <Td>
                  {going && (
                    <AdminBadge variant={m.paid ? (owes === 0 ? 'neutral' : 'success') : a.paymentStatus === 'waiting_for_approval' ? 'info' : 'danger'} size="sm">
                      {owes === 0 ? 'Free' : m.paid ? 'Paid' : a.paymentStatus === 'waiting_for_approval' ? 'Zelle to approve' : 'Unpaid'}
                    </AdminBadge>
                  )}
                </Td>
                <Td numeric className="text-gray-600">
                  {going ? money(owes) : '—'}
                  {going && m.supportCents > 0 && <div className="text-[11px] text-gray-400">incl. {money(m.supportCents)} support</div>}
                </Td>
                <Td />
                <Td />
                <Td className="text-right whitespace-nowrap">
                  {going && owes > 0 && pricing && (manual || !m.paid) && (
                    <button
                      type="button"
                      disabled={busy === id}
                      onClick={() =>
                        run(id, () => setAttendeePaid(f.eventId, a, !m.paid, pricing), m.paid ? `${a.name} marked unpaid` : `${a.name} marked paid`)
                      }
                      className="px-2 py-0.5 rounded-md text-xs font-medium text-gray-600 border border-gray-200 hover:bg-white disabled:opacity-50"
                    >
                      {busy === id ? 'Saving…' : m.paid ? 'Mark unpaid' : 'Mark paid'}
                    </button>
                  )}
                </Td>
              </tr>
            );
          })}

        {expanded &&
          pendingTx.map((tx: PaymentTransaction) => (
            <tr key={tx.id} className="bg-amber-50/40 text-[13px]">
              <Td colSpan={6}>
                <span className="pl-6 text-amber-800">
                  Refund due {money(refundInfo(tx).due)} · {tx.method === 'card' ? 'Card' : tx.method === 'zelle' ? 'Zelle' : 'Manual'} payment
                </span>
                <button
                  type="button"
                  onClick={() => copy(tx.stripePaymentIntentId || tx.id)}
                  className="ml-2 inline-flex items-center gap-1 font-mono text-[11px] text-gray-500 hover:text-gray-900"
                  title="Copy the reference to search in Stripe"
                >
                  <Copy className="w-3 h-3" />
                  {tx.stripePaymentIntentId || tx.id}
                </button>
              </Td>
              <Td />
              <Td className="text-right">
                <button
                  type="button"
                  disabled={busy === tx.id}
                  onClick={() => run(tx.id, () => markRefunded(tx), `${money(refundInfo(tx).due)} recorded as refunded`)}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-white bg-brand hover:bg-brand-dark disabled:opacity-50"
                >
                  {busy === tx.id ? 'Saving…' : 'Mark refunded'}
                </button>
              </Td>
            </tr>
          ))}
      </React.Fragment>
    );
  };

  return (
    <AdminTable footer={`Showing ${families.length} of ${totalFamilies} families`}>
      <thead>
        <tr>
          <Th>Family</Th>
          <Th>Contact</Th>
          <Th numeric>People</Th>
          <Th>Payment</Th>
          <Th numeric>Total</Th>
          <Th numeric>Outstanding</Th>
          <Th>Refund</Th>
          <Th className="text-right">Actions</Th>
        </tr>
      </thead>
      <tbody>
        {booked.map(renderFamily)}
        {waiting.length > 0 && (
          <tr>
            <td colSpan={8} className="border-y border-sky-100 bg-sky-50/80 px-4 py-2.5 text-xs text-sky-900">
              <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider">
                <Hourglass className="h-3.5 w-3.5" />
                Waitlist
              </span>
              <span className="ml-2">
                {waiting.length} {waiting.length === 1 ? 'booking' : 'bookings'} · {peopleWaiting} {peopleWaiting === 1 ? 'person' : 'people'}, in
                the order they move up when a spot opens
              </span>
            </td>
          </tr>
        )}
        {waiting.map(renderFamily)}
      </tbody>
    </AdminTable>
  );
};

export default FamilyBookingsTable;
