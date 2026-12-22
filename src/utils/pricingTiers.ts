import { AgeGroup, EventPricing, EventSupportMode } from '../types/payment';
import { PaymentService } from '../services/paymentService';
import { eventAgeGroupLabel, normalizeAgeGroup } from './ageGroupUtils';

export interface PricingTier {
  /** Age group, or the groups joined with '+' when free youngest groups are shown as one line */
  key: string;
  label: string;
  /** Admission per person in cents, before event support and card fees (what the organizer set) */
  priceCents: number;
  priceLabel: string;
  isFree: boolean;
}

export interface EventPricingTiers {
  /** Empty when the event has one admission price for everyone */
  tiers: PricingTier[];
  supportCents: number;
  supportMode: EventSupportMode;
  /** One line for tight spaces, e.g. "Adult $30 · Teen 11+ $10 · Kid 5–10 $5 · Under 5 free" */
  summary: string;
}

// Oldest to youngest, the order tiers are listed in. `under` is the age at which the group ends.
const AGE_TIERS: { ageGroup: AgeGroup; label: string; under?: number }[] = [
  { ageGroup: 'adult', label: 'Adult' },
  { ageGroup: '11+', label: 'Teen 11+' },
  { ageGroup: '6-10', label: 'Kid 5–10', under: 11 },
  { ageGroup: '3-5', label: 'Toddler 3–4', under: 5 },
  { ageGroup: '0-2', label: 'Infant 0–2', under: 3 },
];

// A line that is only a price heading, e.g. "Ticket Prices:", "🎟️ Pricing", "**Admission fees -**"
const PRICE_HEADING = /^[^A-Za-z0-9]*(?:ticket|admission|entry)?\s*(?:prices?|pricing|fees?|costs?)\s*[:\-–]?[\s*_]*$/i;
const PRICE_LINE = /\$\s?\d|\bfree\b/i;

/**
 * Removes a price list typed into an event description ("Ticket Prices:" followed by lines such as
 * "Adults = $25"). Organizers wrote these before the page could show per-age prices; where it now
 * does, the typed list only repeats them and can disagree with what checkout charges. Only lines
 * under a price heading that look like prices are removed; everything else is kept as written.
 */
export function removeTypedPriceList(text: string): string {
  const lines = text.split('\n');
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (PRICE_HEADING.test(lines[i]) && PRICE_LINE.test(lines[i + 1] ?? '')) {
      let end = i + 1;
      while (end < lines.length && lines[end].trim() !== '' && PRICE_LINE.test(lines[end])) end++;
      i = end - 1;
      continue;
    }
    kept.push(lines[i]);
  }
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** "$30", "$12.50" or "Free" */
export function formatPriceCents(cents: number): string {
  if (cents <= 0) return 'Free';
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

/**
 * Admission per age group for events whose organizer set family pricing when creating them
 * (pricing.configuredAgeGroups lists a group besides adults). Every other event gets no tiers
 * and keeps its single price. Prices come from PaymentService.getPriceForAgeGroup, the same
 * lookup checkout uses, and only the configured groups are listed because those are the only
 * ones the RSVP page lets members add.
 */
export function getEventPricingTiers(pricing?: Partial<EventPricing> | null, eventId?: string): EventPricingTiers {
  const supportCents = pricing?.eventSupportAmount || 0;
  const supportMode: EventSupportMode = pricing?.eventSupportMode || 'per_person';
  const none: EventPricingTiers = { tiers: [], supportCents, supportMode, summary: '' };
  if (!pricing || pricing.isFree || !pricing.requiresPayment || pricing.payThere) return none;

  // createPaidEventPricing fills in a default price for every age group, so the stored prices
  // cannot tell us what the organizer chose; configuredAgeGroups can.
  const configured = new Set((pricing.configuredAgeGroups || []).map((g) => normalizeAgeGroup(g)));
  if (![...configured].some((g) => g !== 'adult')) return none;

  const listed = AGE_TIERS.filter((t) => configured.has(t.ageGroup));
  const tiers: PricingTier[] = listed.map((t) => {
    const priceCents = PaymentService.getPriceForAgeGroup(t.ageGroup, pricing as EventPricing);
    return { key: t.ageGroup, label: eventAgeGroupLabel(t.ageGroup, eventId) || t.label, priceCents, priceLabel: formatPriceCents(priceCents), isFree: priceCents === 0 };
  });

  // Two or more free youngest groups that sit next to each other read as one line: "Under 5 · Free"
  let start = tiers.length;
  while (start > 0 && tiers[start - 1].isFree && tiers[start - 1].key !== 'adult') start--;
  const freeRun = listed.slice(start);
  const contiguous = freeRun.every(
    (t, i) => i === 0 || AGE_TIERS.indexOf(t) === AGE_TIERS.indexOf(freeRun[i - 1]) + 1
  );
  if (freeRun.length >= 2 && contiguous) {
    const under = freeRun[0].under;
    tiers.splice(start, freeRun.length, {
      key: freeRun.map((t) => t.ageGroup).join('+'),
      label: under ? `Under ${under}` : 'Kids & teens',
      priceCents: 0,
      priceLabel: 'Free',
      isFree: true,
    });
  }

  const summary = tiers.map((t) => `${t.label} ${t.isFree ? 'free' : t.priceLabel}`).join(' · ');
  return { tiers, supportCents, supportMode, summary };
}
