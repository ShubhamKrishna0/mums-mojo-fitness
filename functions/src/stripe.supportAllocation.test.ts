jest.mock('firebase-admin', () => ({
  firestore: Object.assign(() => ({}), { FieldValue: {} }),
}));

import { allocateEventSupport } from './stripe';

describe('allocateEventSupport', () => {
  const adult = { ageGroup: 'adult', price: 3000 };
  const toddler = { ageGroup: '3-5', price: 1000 };
  const freeInfant = { ageGroup: '0-2', price: 0 };

  const perBooking = { eventSupportAmount: 500, eventSupportMode: 'per_booking' as const };

  it('per_booking: charges support once per family', () => {
    expect(allocateEventSupport([adult, toddler], perBooking, false)).toEqual([500, 0]);
  });

  it('per_booking: no support when the family already has a paid spot', () => {
    expect(allocateEventSupport([toddler], perBooking, true)).toEqual([0]);
  });

  it('per_booking: a first-time booking of only a paying child still carries support', () => {
    expect(allocateEventSupport([toddler], perBooking, false)).toEqual([500]);
  });

  it('defaults to per_person (existing events): every paying attendee carries support', () => {
    expect(allocateEventSupport([adult, toddler], { eventSupportAmount: 500 }, true)).toEqual([500, 500]);
  });

  it('never charges support on free non-adult tickets', () => {
    expect(allocateEventSupport([freeInfant, adult], perBooking, false)).toEqual([0, 500]);
    expect(
      allocateEventSupport([freeInfant], { eventSupportAmount: 500, eventSupportMode: 'per_person' }, false)
    ).toEqual([0]);
  });
});
