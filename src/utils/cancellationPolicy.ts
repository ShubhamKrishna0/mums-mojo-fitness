import type { Attendee } from '../types/attendee';
import type { EventPricing } from '../types/payment';

type PricingLike = Pick<EventPricing, 'requiresPayment' | 'eventSupportAmount' | 'payThere' | 'isFree' | 'allowCancellation'>;

/** Money has actually changed hands for this spot (card/admin payment, or Zelle sent and awaiting approval). */
export const isMoneyPaid = (a: Pick<Attendee, 'paymentStatus' | 'paymentTransactionId'> & { settledFree?: boolean }) =>
  Boolean(a.paymentTransactionId) ||
  a.paymentStatus === 'waiting_for_approval' ||
  (a.paymentStatus === 'paid' && !a.settledFree);

/**
 * Whether a member may cancel their whole booking. Mirrors the attendee delete rule in firestore.rules.
 * - Free and pay-at-door events: always.
 * - Nothing paid yet (only a held spot): always.
 * - Something paid: only if the event allows cancellation (allowCancellation !== false).
 * Admins and the event creator are not limited by this.
 */
export function canMemberCancelBooking(
  pricing: Partial<PricingLike> | undefined | null,
  familyAttendees: Array<Pick<Attendee, 'rsvpStatus' | 'paymentStatus' | 'paymentTransactionId'> & { settledFree?: boolean }>
): boolean {
  const chargesOnline =
    !!pricing && !pricing.isFree && !pricing.payThere && (!!pricing.requiresPayment || (pricing.eventSupportAmount || 0) > 0);
  if (!chargesOnline) return true;
  const hasPaid = familyAttendees.some((a) => a.rsvpStatus === 'going' && isMoneyPaid(a));
  if (!hasPaid) return true;
  return pricing!.allowCancellation !== false;
}
