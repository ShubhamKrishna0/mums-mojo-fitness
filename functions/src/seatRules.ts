/**
 * Who takes a seat at an event, shared by the seat count trigger, waitlist promotion, guest RSVPs and
 * payments (and scripts/maintenance/events.mjs through attendeeCounts). No Firebase imports.
 */

/** Whether this event takes payment online (so only paid spots count toward capacity) */
export function isEventPaidOnline(pricing: any): boolean {
  const totalNetCents = (pricing?.adultPrice || 0) + (pricing?.eventSupportAmount || 0);
  const isFree = !pricing || pricing.isFree || (!pricing.requiresPayment && !pricing.payThere && totalNetCents === 0);
  const isCashOnArrival = Boolean(pricing?.payThere);
  return !isFree && !isCashOnArrival;
}

/**
 * Attendees that take a seat: 'going', and on events paid online also paid (or settled as free).
 * Shared by the count trigger and the maintenance recount (scripts/maintenance/events.mjs).
 */
export function countConfirmedAttendees(pricing: any, attendees: any[]): number {
  const paidOnline = isEventPaidOnline(pricing);
  return attendees.filter((data) => {
    if (data?.rsvpStatus !== 'going') return false;
    if (!paidOnline) return true;
    return (
      data.paymentStatus === 'paid' ||
      Boolean(data.paymentTransactionId) ||
      data.settledFree === true ||
      data.price === 0
    );
  }).length;
}

/** Seats left for confirmed attendees, or Infinity when the event has no limit (maxAttendees 0). */
export function seatsLeft(eventData: any, attendees: any[]): number {
  const max = Number(eventData?.maxAttendees || 0);
  return max > 0 ? Math.max(0, max - countConfirmedAttendees(eventData?.pricing, attendees)) : Number.POSITIVE_INFINITY;
}

/** What to tell someone asking for more spots than are left. */
export const fullEventMessage = (left: number) =>
  left > 0 ? `Only ${left} ${left === 1 ? 'spot is' : 'spots are'} left for this event.` : 'This event is full.';
