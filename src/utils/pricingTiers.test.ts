import { describe, expect, it } from 'vitest';
import { PaymentService } from '../services/paymentService';
import { EventPricing } from '../types/payment';
import { formatPriceCents, getEventPricingTiers, removeTypedPriceList } from './pricingTiers';
import { DIWALI_GALA_EVENT_ID, getAgeGroupDisplayLabel } from './ageGroupUtils';

type KidGroup = '0-2' | '3-5' | '6-10' | '11+';

// Built the way CreateEventModal saves a paid event: every age group gets a default price,
// and configuredAgeGroups lists only the groups the organizer filled in.
function paidPricing(adult: number, ages: Partial<Record<KidGroup, number>> = {}): EventPricing {
  const pricing = PaymentService.createPaidEventPricing(adult, { adult, ...ages });
  pricing.configuredAgeGroups = ['adult', ...(Object.keys(ages) as KidGroup[])];
  return pricing;
}

describe('getEventPricingTiers', () => {
  it('uses the Diwali labels without changing category IDs or configured $79/$48/free prices', () => {
    const pricing = paidPricing(7900, { '11+': 7900, '6-10': 4800, '3-5': 0, '0-2': 0 });
    const saved = JSON.stringify(pricing);
    const result = getEventPricingTiers(pricing, DIWALI_GALA_EVENT_ID);
    expect(result.tiers.map(t => [t.key, t.label, t.priceCents])).toEqual([
      ['adult', 'Adult (18+)', 7900], ['11+', 'Teen (13+)', 7900],
      ['6-10', 'Kids (5–12)', 4800], ['3-5+0-2', 'Under 5', 0],
    ]);
    for (const tier of result.tiers.filter(t => !t.isFree)) {
      expect(PaymentService.getPriceForAgeGroup(tier.key, pricing)).toBe(tier.priceCents);
      expect(getAgeGroupDisplayLabel(tier.key, DIWALI_GALA_EVENT_ID)).toBe(tier.label);
    }
    expect(JSON.stringify(pricing)).toBe(saved);
    expect(PaymentService.getPriceForAgeGroup('6-10', pricing)).not.toBe(7900 / 2);
  });

  it('keeps other events and legacy category aliases unchanged', () => {
    const pricing = paidPricing(7900, { '11+': 7900, '6-10': 4800 });
    expect(getEventPricingTiers(pricing, 'another-event').tiers.map(t => t.label))
      .toEqual(['Adult', 'Teen 11+', 'Kid 5–10']);
    expect(getAgeGroupDisplayLabel('5-10', DIWALI_GALA_EVENT_ID)).toBe('Kids (5–12)');
    expect(getAgeGroupDisplayLabel('11+')).toBe('Teen (11+ yrs)');
  });
  it('keeps a single price when only adults were priced', () => {
    const pricing = paidPricing(2500);
    expect(pricing.teenPrice).toBeUndefined(); // no auto-generated fake default prices
    expect(getEventPricingTiers(pricing).tiers).toEqual([]); // ...single price, no tiers
  });

  it('keeps a single price for older events saved without configuredAgeGroups', () => {
    const pricing = PaymentService.createPaidEventPricing(2500, { adult: 2500, '6-10': 500 });
    expect(getEventPricingTiers(pricing).tiers).toEqual([]);
  });

  it('lists family pricing oldest first and folds free youngest groups into one line', () => {
    const result = getEventPricingTiers(paidPricing(3000, { '11+': 1000, '6-10': 500, '3-5': 0, '0-2': 0 }));
    expect(result.tiers.map((t) => [t.label, t.priceLabel])).toEqual([
      ['Adult', '$30'],
      ['Teen 11+', '$10'],
      ['Kid 5–10', '$5'],
      ['Under 5', 'Free'],
    ]);
    expect(result.summary).toBe('Adult $30 · Teen 11+ $10 · Kid 5–10 $5 · Under 5 free');
  });

  it('keeps a lone free group under its own name', () => {
    const labels = getEventPricingTiers(paidPricing(3000, { '6-10': 1250, '0-2': 0 })).tiers.map((t) => t.label);
    expect(labels).toEqual(['Adult', 'Kid 5–10', 'Infant 0–2']);
  });

  it('does not fold free groups that have an unpriced group between them', () => {
    const labels = getEventPricingTiers(paidPricing(3000, { '6-10': 0, '0-2': 0 })).tiers.map((t) => t.label);
    expect(labels).toEqual(['Adult', 'Kid 5–10', 'Infant 0–2']);
  });

  it('uses the same per-group prices as checkout', () => {
    const pricing = paidPricing(3000, { '11+': 1800, '3-5': 800 });
    for (const tier of getEventPricingTiers(pricing).tiers) {
      expect(tier.priceCents).toBe(PaymentService.getPriceForAgeGroup(tier.key, pricing));
    }
  });

  it('reports event support separately with its charging mode', () => {
    const pricing = { ...paidPricing(3000, { '6-10': 500 }), eventSupportAmount: 500, eventSupportMode: 'per_booking' as const };
    const result = getEventPricingTiers(pricing);
    expect(result.tiers[0].priceCents).toBe(3000); // admission only
    expect(result.supportCents).toBe(500);
    expect(result.supportMode).toBe('per_booking');
  });

  it('returns no tiers for free, pay-at-venue or missing pricing', () => {
    const family = paidPricing(3000, { '6-10': 500 });
    expect(getEventPricingTiers(undefined).tiers).toEqual([]);
    expect(getEventPricingTiers({ ...family, isFree: true }).tiers).toEqual([]);
    expect(getEventPricingTiers({ ...family, requiresPayment: false, payThere: true }).tiers).toEqual([]);
  });
});

describe('removeTypedPriceList', () => {
  const intro = 'Celebrate the festival of lights! ✨\nBring your family and friends! 🎉';

  it('removes a typed price list and the blank line before it', () => {
    const text = `${intro}\n\nTicket Prices:\nAdults = $25 \nTeenagers (11+) = $25\nKids (5-10) = $10\nKids under 4 = Free`;
    expect(removeTypedPriceList(text)).toBe(intro);
  });

  it('keeps text that follows the list', () => {
    const text = `${intro}\n\n🎟️ Pricing:\nAdults $30\nKids free\n\nParking is available on site.`;
    expect(removeTypedPriceList(text)).toBe(`${intro}\n\nParking is available on site.`);
  });

  it('leaves prices mentioned without a heading, and headings not followed by prices', () => {
    const inline = 'Entry is $10 at the door and free for members.';
    const heading = 'Pricing:\nSee the RSVP page.';
    expect(removeTypedPriceList(inline)).toBe(inline);
    expect(removeTypedPriceList(heading)).toBe(heading);
  });
});

describe('formatPriceCents', () => {
  it('drops cents on whole dollars and says Free for zero', () => {
    expect(formatPriceCents(3000)).toBe('$30');
    expect(formatPriceCents(1250)).toBe('$12.50');
    expect(formatPriceCents(0)).toBe('Free');
  });
});
