jest.mock('firebase-admin', () => ({
  firestore: Object.assign(() => ({}), { FieldValue: {} }),
}));
jest.mock('./utils/admin', () => ({ ensureAdmin: jest.fn() }));

import { refundableCents } from './adminBookings';

describe('refundableCents', () => {
  it('refunds ticket + support from the stored breakdown, never the card fee', () => {
    expect(
      refundableCents({
        amount: 4696,
        method: 'card',
        metadata: { breakdown: [{ ticketPrice: 2500, eventSupport: 500 }, { ticketPrice: 1000, eventSupport: 500 }] },
      })
    ).toBe(4500);
  });

  it('derives support for card payments that did not store it', () => {
    expect(refundableCents({ amount: 3120, method: 'card', metadata: { breakdown: [{ price: 2500 }] } })).toBe(3000);
  });

  it('refunds the full amount of fee-free Zelle and manual payments', () => {
    expect(refundableCents({ amount: 3000, method: 'zelle', metadata: { breakdown: [{ price: 2500 }] } })).toBe(3000);
    expect(refundableCents({ amount: 2500, method: 'other', metadata: {} })).toBe(2500);
  });
});
