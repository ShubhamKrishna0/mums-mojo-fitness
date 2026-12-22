import { describe, expect, it } from 'vitest';
import { eventKpis, groupFamilies, isWaitingOnly } from './model';

const pricing = { requiresPayment: true, adultPrice: 2500, eventSupportAmount: 500, ageGroupPricing: [{ ageGroup: '6-10', price: 1500 }], currency: 'usd' } as any;
const att = (id: string, userId: string, extra: object) =>
  ({ id, attendeeId: id, userId, eventId: 'e1', rsvpStatus: 'going', ageGroup: 'adult', attendeeType: 'family_member', name: id, ...extra }) as any;

describe('groupFamilies', () => {
  const families = groupFamilies(
    'e1',
    [
      att('Shubham', 'u1', { attendeeType: 'primary', relationship: 'self', paymentStatus: 'paid', paymentTransactionId: 'tx1' }),
      att('sam', 'u1', { ageGroup: '6-10', relationship: 'child', paymentStatus: 'unpaid' }),
      att('Priya', 'u2', { attendeeType: 'primary', relationship: 'self', paymentStatus: 'paid', paymentTransactionId: 'tx2' }),
    ],
    [
      { id: 'tx1', eventId: 'e1', userId: 'u1', status: 'paid', amount: 3120, method: 'card' } as any,
      { id: 'tx2', eventId: 'e1', userId: 'u2', status: 'paid', amount: 3120, method: 'card' } as any,
      { id: 'tx8', eventId: 'e1', userId: 'u3', status: 'failed', amount: 3120, method: 'card' } as any,
      {
        id: 'tx9', eventId: 'e1', userId: 'u4', status: 'cancelled', refundStatus: 'requested', amount: 4696, method: 'card',
        metadata: { breakdown: [{ ticketPrice: 2500, eventSupport: 500 }, { ticketPrice: 1000, eventSupport: 500 }], paidAttendees: [{ attendeeId: 'x', name: 'Anita Rao', ageGroup: 'adult', amount: 0 }] },
      } as any,
    ],
    pricing
  );

  it('builds one family per booking user, active first', () => {
    expect(families.map((f) => f.primaryName)).toEqual(['Priya', 'Shubham', 'Anita Rao']);
  });

  it('computes payment state and outstanding per family', () => {
    const shubham = families.find((f) => f.userId === 'u1')!;
    expect(shubham.paymentState).toBe('partial');
    expect(shubham.totalCents).toBe(5000);
    expect(shubham.outstandingCents).toBe(2000);
    expect(shubham.members[0].attendee.name).toBe('Shubham');
  });

  it('keeps cancelled families for refunds, excluding the card fee, and ignores failed attempts', () => {
    const anita = families.find((f) => f.userId === 'u4')!;
    expect(anita.cancelled).toBe(true);
    expect(anita.refundState).toBe('pending');
    expect(anita.refundDueCents).toBe(4500);
    expect(families.some((f) => f.userId === 'u3')).toBe(false);
  });

  it('summarises the event', () => {
    expect(eventKpis(families)).toEqual({
      families: 2,
      peopleGoing: 3,
      collectedCents: 6000,
      outstandingCents: 2000,
      refundDueCents: 4500,
      refundPendingCount: 1,
      peopleWaiting: 0,
    });
  });
});

describe('waitlist on a full event', () => {
  const free = { requiresPayment: false, adultPrice: 0 } as any;
  const families = groupFamilies(
    'e1',
    [
      att('Asha', 'u1', { attendeeType: 'primary', relationship: 'self' }),
      att('Kid', 'u1', { relationship: 'child', ageGroup: '3-5', rsvpStatus: 'waitlisted', waitlistJoinedAt: new Date('2026-10-02T10:00:00Z') }),
      att('Zoe', 'u2', { attendeeType: 'primary', relationship: 'self', rsvpStatus: 'waitlisted', waitlistPosition: 1, createdAt: new Date('2026-10-03T10:00:00Z') }),
      att('Bea', 'u3', { attendeeType: 'primary', relationship: 'self', rsvpStatus: 'waitlisted', waitlistJoinedAt: new Date('2026-10-01T10:00:00Z') }),
      att('Bea2', 'u3', { relationship: 'spouse', rsvpStatus: 'waitlisted', waitlistJoinedAt: new Date('2026-10-01T10:00:00Z') }),
    ],
    [],
    free
  );

  it('lists booked families first, then the waitlist in the order it moves up', () => {
    expect(families.map((f) => [f.primaryName, f.waitlistPosition])).toEqual([['Asha', 3], ['Zoe', 1], ['Bea', 2]]);
    expect(families.map(isWaitingOnly)).toEqual([false, true, true]);
    expect(families[2]).toMatchObject({ goingCount: 0, waitlistedCount: 2, waitlistJoinedAt: new Date('2026-10-01T10:00:00Z') });
  });

  it('counts people waiting but not as going families', () => {
    expect(eventKpis(families)).toMatchObject({ families: 1, peopleGoing: 1, peopleWaiting: 4 });
  });
});
