import { PaymentService } from '../../../services/paymentService';
import type { Attendee } from '../../../types/attendee';
import type { EventPricing, PaymentTransaction } from '../../../types/payment';
import { confirmedForAccounting, purchasedAmounts } from '../../../utils/paymentAccounting';
import { waitlistQueue } from '../../../utils/waitlist';

/**
 * Bookings model for the admin dashboard. A "family" is everything one booking user has for one
 * event: their attendees (primary + family/guests), their payments, and cancelled payments that may
 * still need a refund. Amounts are NET (ticket + event support); card processing fees are excluded.
 */

export type PaymentState = 'paid' | 'partial' | 'unpaid' | 'free' | 'awaiting_zelle';
export type RefundState = 'none' | 'pending' | 'refunded';

export interface FamilyMember {
  attendee: Attendee;
  ticketCents: number;
  supportCents: number;
  paid: boolean;
  estimatedPrice: boolean;
}

export interface FamilyBooking {
  userId: string;
  eventId: string;
  primaryName: string;
  isGuest: boolean;
  guestEmail?: string;
  guestPhone?: string;
  /** Going first, primary first */
  members: FamilyMember[];
  goingCount: number;
  totalCents: number;
  paidCents: number;
  outstandingCents: number;
  paymentState: PaymentState;
  activePayments: PaymentTransaction[];
  cancelledPayments: PaymentTransaction[];
  refundState: RefundState;
  refundDueCents: number;
  refundedCents: number;
  /** No attendees left: the booking was cancelled (shown for refund follow-up) */
  cancelled: boolean;
  bookedAt: Date | null;
  /** People of this booking on the waitlist, and the booking's place in the queue (1 = next to move up) */
  waitlistedCount: number;
  waitlistPosition: number | null;
  waitlistJoinedAt: Date | null;
}

/** Nobody of the booking is going yet: they are only waiting for a spot */
export const isWaitingOnly = (f: FamilyBooking) => !f.cancelled && f.goingCount === 0 && f.waitlistPosition !== null;

export interface EventBookingKpis {
  families: number;
  peopleGoing: number;
  collectedCents: number;
  outstandingCents: number;
  refundDueCents: number;
  refundPendingCount: number;
  peopleWaiting: number;
}

const isPrimary = (a: Attendee) => a.attendeeType === 'primary' || a.relationship === 'self';
const toDate = (v: any): Date | null => (v?.toDate ? v.toDate() : v instanceof Date ? v : null);

export function refundInfo(tx: PaymentTransaction) {
  const refundable = PaymentService.summarizeTransaction(tx).refundableCents;
  const refunded = tx.refundStatus === 'full' ? Math.min(tx.refundedAmount ?? refundable, refundable) : tx.refundedAmount || 0;
  const due = tx.refundStatus === 'full' ? 0 : Math.max(0, refundable - refunded);
  return { refundable, refunded, due };
}

export function groupFamilies(
  eventId: string,
  attendees: Attendee[],
  transactions: PaymentTransaction[],
  pricing: Partial<EventPricing> | null | undefined
): FamilyBooking[] {
  const byUser = new Map<string, Attendee[]>();
  attendees.forEach((a) => {
    const uid = a.userId || `unassigned_${a.attendeeId || a.id}`;
    byUser.set(uid, [...(byUser.get(uid) || []), a]);
  });
  // Families whose booking was cancelled still appear while they have cancelled payments
  transactions.forEach((t) => {
    if (t.status === 'cancelled' && t.userId && !byUser.has(t.userId)) byUser.set(t.userId, []);
  });

  const waitlist = new Map(waitlistQueue(attendees).map((p) => [p.userId, p]));
  const families: FamilyBooking[] = [];
  byUser.forEach((list, userId) => {
    const ordered = [...list].sort((x, y) => {
      const goingDiff = Number(y.rsvpStatus === 'going') - Number(x.rsvpStatus === 'going');
      return goingDiff || Number(isPrimary(y)) - Number(isPrimary(x));
    });
    const going = ordered.filter((a) => a.rsvpStatus === 'going');
    const tickets = going.map((a) =>
      pricing?.requiresPayment ? PaymentService.getPriceForAgeGroup(a.ageGroup || 'adult', pricing as EventPricing) : 0
    );
    const support = pricing
      ? PaymentService.allocateEventSupport(
          going.map((a, i) => ({ ageGroup: a.ageGroup || 'adult', ticketPrice: tickets[i] })),
          pricing as EventPricing,
          false
        )
      : going.map(() => 0);

    const members: FamilyMember[] = ordered.map((a) => {
      const i = going.indexOf(a);
      const confirmed = confirmedForAccounting(a, transactions);
      const saved = confirmed ? purchasedAmounts(a, transactions) : undefined;
      const ticketCents = i >= 0 ? saved?.ticketCents ?? tickets[i] : 0;
      const supportCents = i >= 0 ? saved?.supportCents ?? support[i] : 0;
      return { attendee: a, ticketCents, supportCents, paid: confirmed || ticketCents + supportCents === 0,
        estimatedPrice: confirmed && !saved && ticketCents + supportCents > 0 };
    });
    const goingMembers = members.filter((m) => m.attendee.rsvpStatus === 'going');
    const totalCents = goingMembers.reduce((s, m) => s + m.ticketCents + m.supportCents, 0);
    const paidCents = goingMembers.filter((m) => m.paid).reduce((s, m) => s + m.ticketCents + m.supportCents, 0);
    const owesAnything = goingMembers.some((m) => m.ticketCents + m.supportCents > 0);
    const allPaid = goingMembers.every((m) => m.paid);
    const nonePaid = goingMembers.every((m) => !m.paid || m.ticketCents + m.supportCents === 0);
    const awaitingZelle = goingMembers.some((m) => m.attendee.paymentStatus === 'waiting_for_approval');

    const userTx = transactions.filter((t) => t.userId === userId);
    const cancelledPayments = userTx.filter((t) => t.status === 'cancelled');
    const refunds = cancelledPayments.map(refundInfo);
    const refundDueCents = refunds.reduce((s, r) => s + r.due, 0);
    const refundedCents = refunds.reduce((s, r) => s + r.refunded, 0);

    const primary = ordered.find(isPrimary) || ordered[0];
    const primaryName =
      primary?.name || (cancelledPayments[0]?.metadata?.paidAttendees?.[0]?.name as string | undefined) || 'Member';
    const firstGuest = ordered.find((a: any) => a.isGuest) as any;

    families.push({
      userId,
      eventId,
      primaryName,
      isGuest: Boolean(firstGuest),
      guestEmail: firstGuest?.guestEmail,
      guestPhone: firstGuest?.guestPhone,
      members,
      goingCount: goingMembers.length,
      totalCents,
      paidCents,
      outstandingCents: totalCents - paidCents,
      paymentState: awaitingZelle ? 'awaiting_zelle' : !owesAnything ? 'free' : allPaid ? 'paid' : nonePaid ? 'unpaid' : 'partial',
      activePayments: userTx.filter((t) => t.status === 'paid'),
      cancelledPayments,
      refundState: refundDueCents > 0 ? 'pending' : refundedCents > 0 ? 'refunded' : 'none',
      refundDueCents,
      refundedCents,
      cancelled: list.length === 0,
      bookedAt: ordered.map((a) => toDate(a.createdAt)).filter(Boolean).sort((x, y) => +x! - +y!)[0] || null,
      waitlistedCount: waitlist.get(userId)?.attendees.length || 0,
      waitlistPosition: waitlist.get(userId)?.position ?? null,
      waitlistJoinedAt: waitlist.get(userId)?.joinedAt ?? null,
    });
  });

  // Active bookings first (A–Z), then the waitlist in queue order, then cancelled ones with refunds
  // pending, then settled cancellations
  const rank = (f: FamilyBooking) => (f.cancelled ? (f.refundState === 'pending' ? 2 : 3) : isWaitingOnly(f) ? 1 : 0);
  const queueOrder = (a: FamilyBooking, b: FamilyBooking) => (rank(a) === 1 ? (a.waitlistPosition ?? 0) - (b.waitlistPosition ?? 0) : 0);
  return families.sort((a, b) => rank(a) - rank(b) || queueOrder(a, b) || a.primaryName.localeCompare(b.primaryName));
}

export function eventKpis(families: FamilyBooking[]): EventBookingKpis {
  const active = families.filter((f) => !f.cancelled && f.goingCount > 0);
  return {
    families: active.length,
    peopleGoing: active.reduce((s, f) => s + f.goingCount, 0),
    collectedCents: active.reduce((s, f) => s + f.paidCents, 0),
    outstandingCents: active.reduce((s, f) => s + f.outstandingCents, 0),
    refundDueCents: families.reduce((s, f) => s + f.refundDueCents, 0),
    refundPendingCount: families.filter((f) => f.refundState === 'pending').length,
    peopleWaiting: families.reduce((s, f) => s + (f.cancelled ? 0 : f.waitlistedCount), 0),
  };
}

export const money = (cents: number) => `$${(Math.max(0, cents) / 100).toFixed(2)}`;
