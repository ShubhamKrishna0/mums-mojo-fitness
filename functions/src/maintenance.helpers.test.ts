jest.mock('firebase-admin', () => ({
  firestore: Object.assign(() => ({}), { FieldValue: {} }),
}));

import { attendeesOwingNothing } from './stripe';
import { countConfirmedAttendees, isEventPaidOnline } from './attendeeCounts';

// Saved the way event creation stores a paid event with free infants and a priced kid tier
const pricing = {
  isFree: false,
  requiresPayment: true,
  adultPrice: 2500,
  eventSupportAmount: 500,
  ageGroupPricing: [
    { ageGroup: '0-2', price: 0 },
    { ageGroup: '3-5', price: 0 },
    { ageGroup: '6-10', price: 1500 },
    { ageGroup: 'adult', price: 2500 },
  ],
};

describe('attendeesOwingNothing (settleFreeAttendees and the maintenance backfill)', () => {
  it('settles free age tiers only, never adults or priced kids', () => {
    const family = [{ ageGroup: 'adult' }, { ageGroup: '0-2' }, { ageGroup: '3-5' }, { ageGroup: '6-10' }];
    expect(attendeesOwingNothing(family, pricing, false).map((a) => a.ageGroup)).toEqual(['0-2', '3-5']);
  });

  it('reads legacy age names the same way checkout does', () => {
    expect(attendeesOwingNothing([{ ageGroup: 'infant' }, { ageGroup: 'child' }], pricing, true).map((a) => a.ageGroup)).toEqual(['infant']);
  });

  it('does not settle an adult on a support-only event (support is still due)', () => {
    const supportOnly = { requiresPayment: true, adultPrice: 0, eventSupportAmount: 500 };
    expect(attendeesOwingNothing([{ ageGroup: 'adult' }], supportOnly, false)).toEqual([]);
  });
});

describe('countConfirmedAttendees (count trigger and the maintenance recount)', () => {
  const going = (extra: Record<string, unknown>) => ({ rsvpStatus: 'going', ...extra });

  it('counts only paid or settled spots on events paid online', () => {
    const attendees = [
      going({ paymentStatus: 'paid' }),
      going({ paymentTransactionId: 'tx' }),
      going({ paymentStatus: 'paid', settledFree: true }),
      going({ paymentStatus: 'unpaid' }),
      going({ paymentStatus: 'waiting_for_approval' }),
      { rsvpStatus: 'not-going', paymentStatus: 'paid' },
    ];
    expect(countConfirmedAttendees(pricing, attendees)).toBe(3);
  });

  it('counts every going attendee on free and pay-at-the-door events', () => {
    const attendees = [going({ paymentStatus: 'unpaid' }), going({})];
    expect(isEventPaidOnline({ isFree: true })).toBe(false);
    expect(countConfirmedAttendees({ isFree: true }, attendees)).toBe(2);
    expect(countConfirmedAttendees({ payThere: true, adultPrice: 1000 }, attendees)).toBe(2);
  });
});
