import { describe, expect, it } from 'vitest';
import { getPerSpotPrice } from './stripePricing';

describe('getPerSpotPrice', () => {
  it('shows admission + event support as the per-spot price', () => {
    expect(getPerSpotPrice({ requiresPayment: true, adultPrice: 3000, eventSupportAmount: 500 })).toEqual({
      admissionCents: 3000,
      supportCents: 500,
      perSpotCents: 3500,
      label: '$35.00',
    });
  });

  it('handles support-only events', () => {
    expect(getPerSpotPrice({ eventSupportAmount: 500 }).label).toBe('$5.00');
  });

  it('labels free events', () => {
    expect(getPerSpotPrice(undefined).label).toBe('FREE');
    expect(getPerSpotPrice({ isFree: true, adultPrice: 0 }).label).toBe('FREE');
  });

  it('labels pay-at-door events without a set price', () => {
    expect(getPerSpotPrice({ payThere: true }).label).toBe('Pay at Door');
  });
});
