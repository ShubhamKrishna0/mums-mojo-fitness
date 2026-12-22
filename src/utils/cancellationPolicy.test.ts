import { describe, expect, it } from 'vitest';
import { canMemberCancelBooking } from './cancellationPolicy';

const paidEvent = { requiresPayment: true, adultPrice: 2500 };
const noCancel = { ...paidEvent, allowCancellation: false };
const going = (extra: object) => ({ rsvpStatus: 'going' as const, ...extra });

describe('canMemberCancelBooking', () => {
  it('always allows free and pay-at-door events', () => {
    expect(canMemberCancelBooking({ isFree: true, allowCancellation: false }, [going({ paymentStatus: 'paid' })])).toBe(true);
    expect(canMemberCancelBooking({ ...noCancel, payThere: true }, [going({ paymentStatus: 'paid' })])).toBe(true);
  });

  it('allows cancelling a held booking with nothing paid, even on non-refundable events', () => {
    expect(canMemberCancelBooking(noCancel, [going({ paymentStatus: 'unpaid' })])).toBe(true);
  });

  it('blocks a paid booking on a non-refundable event, even when an unpaid guest was added', () => {
    expect(
      canMemberCancelBooking(noCancel, [
        going({ paymentStatus: 'paid', paymentTransactionId: 'tx1' }),
        going({ paymentStatus: 'unpaid' }),
      ])
    ).toBe(false);
  });

  it('treats a Zelle payment awaiting approval as paid', () => {
    expect(canMemberCancelBooking(noCancel, [going({ paymentStatus: 'waiting_for_approval' })])).toBe(false);
  });

  it('does not count free-settled tickets as money paid', () => {
    expect(canMemberCancelBooking(noCancel, [going({ paymentStatus: 'paid', settledFree: true })])).toBe(true);
  });

  it('allows paid bookings when the event allows cancellation', () => {
    expect(canMemberCancelBooking(paidEvent, [going({ paymentStatus: 'paid', paymentTransactionId: 'tx1' })])).toBe(true);
  });
});
