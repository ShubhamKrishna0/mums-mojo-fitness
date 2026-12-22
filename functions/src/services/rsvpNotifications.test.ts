import { isConfirmedRsvp, isPrimaryRsvp } from './rsvpNotifications';

const pricing = { requiresPayment: true, adultPrice: 7900 };
describe('paid event notification eligibility', () => {
  it.each(['unpaid', 'pending', 'waiting_for_approval', 'failed', 'refunded'])('does not confirm %s even with a transaction ID or zero price', paymentStatus => {
    expect(isConfirmedRsvp(pricing, { rsvpStatus: 'going', paymentStatus, paymentTransactionId: 'legacy', price: 0 })).toBe(false);
  });
  it('confirms paid going attendees and server-settled free tickets', () => {
    expect(isConfirmedRsvp(pricing, { rsvpStatus: 'going', paymentStatus: 'paid' })).toBe(true);
    expect(isConfirmedRsvp(pricing, { rsvpStatus: 'going', settledFree: true })).toBe(true);
  });
  it('does not announce paid canceled or waitlisted attendees', () => {
    for (const rsvpStatus of ['not-going', 'waitlisted']) expect(isConfirmedRsvp(pricing, { rsvpStatus, paymentStatus: 'paid' })).toBe(false);
  });
  it('preserves free-event and pay-at-event RSVP behavior', () => {
    expect(isConfirmedRsvp({ isFree: true }, { rsvpStatus: 'going' })).toBe(true);
    expect(isConfirmedRsvp({ ...pricing, payThere: true }, { rsvpStatus: 'going' })).toBe(true);
  });
  it('rejects family/guest rows, including legacy relationship-only rows', () => {
    expect(isPrimaryRsvp({ attendeeType: 'primary', relationship: 'self' })).toBe(true);
    expect(isPrimaryRsvp({ userId: 'legacy' })).toBe(true);
    expect(isPrimaryRsvp({ attendeeType: 'family_member' })).toBe(false);
    expect(isPrimaryRsvp({ relationship: 'child' })).toBe(false);
  });
});
