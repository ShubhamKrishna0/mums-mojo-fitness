import type { PaymentTransaction } from '../types/payment';
import { PaymentService } from '../services/paymentService';

type Person = { id?: string; attendeeId?: string; userId?: string; eventId?: string; paymentTransactionId?: string; paymentStatus?: string; settledFree?: boolean };
const completed = (t: PaymentTransaction) => t.status === 'paid' || t.status === 'cancelled';
export function paymentForAttendee(a: Person, transactions: PaymentTransaction[]): PaymentTransaction | undefined {
  const own = transactions.filter(t => (!a.userId || t.userId === a.userId) && (!a.eventId || t.eventId === a.eventId) && completed(t));
  if (a.paymentTransactionId) return own.find(t => t.id === a.paymentTransactionId);
  const matches = own.filter(t => t.metadata?.breakdown?.some(l => l.attendeeId === (a.attendeeId || a.id)));
  return matches.length === 1 ? matches[0] : undefined;
}

/** Reporting uses confirmed receipts; transfer reports/checkout IDs do not establish collection. */
export function confirmedForAccounting(a: Person, transactions: PaymentTransaction[]): boolean {
  return a.settledFree === true || a.paymentStatus === 'paid' || paymentForAttendee(a, transactions)?.status === 'paid';
}

/** Never infer net ticket price from attendee.price: legacy records can contain the gross charge. */
export function purchasedAmounts(a: Person, transactions: PaymentTransaction[]): { ticketCents: number; supportCents: number } | undefined {
  if (a.settledFree) return { ticketCents: 0, supportCents: 0 };
  const t = paymentForAttendee(a, transactions);
  if (!t) return undefined;
  const lines = t.metadata?.breakdown || [];
  const line = lines.find(l => l.attendeeId === (a.attendeeId || a.id));
  const price = line?.ticketPrice ?? line?.price;
  if (!line || !Number.isSafeInteger(price) || price! < 0) return undefined;
  let support = line.eventSupport;
  if (support === undefined) {
    // Old guest receipts stored only ticket prices. Accept zero support only if the entire receipt balances.
    const total = lines.reduce((sum, l) => sum + (l.ticketPrice ?? l.price ?? 0), 0);
    const expected = t.method === 'card' ? Math.round((total + 30) / 0.971) : total;
    if (expected !== t.amount) return undefined;
    support = 0;
  }
  if (!Number.isSafeInteger(support) || support < 0) return undefined;
  return { ticketCents: price!, supportCents: support };
}

export function verifiedStripeSettlement(t: PaymentTransaction) {
  const s = t.stripeSettlement;
  return s?.state === 'available' && s.paymentIntentId === t.stripePaymentIntentId
    && s.grossCents === t.amount && typeof s.currency === 'string' && typeof t.currency === 'string' && s.currency.toLowerCase() === t.currency.toLowerCase()
    && Number.isSafeInteger(s.feeCents) && s.feeCents >= 0 && s.netCents === s.grossCents - s.feeCents ? s : undefined;
}

export function stripeAccountingTotals(transactions: PaymentTransaction[], currency: string) {
  const stripe = transactions.filter(t => t.stripePaymentIntentId && completed(t));
  const own = stripe.filter(t => String(t.currency || '').toLowerCase() === currency.toLowerCase());
  const verified = own.filter(t => verifiedStripeSettlement(t));
  const review = (t: PaymentTransaction) => t.stripeSettlement?.state === 'requires_review'
    || (t.stripeSettlement?.state === 'available' && !verifiedStripeSettlement(t));
  return {
    currency, otherCurrencyCount: stripe.length - own.length, total: own.length, verified: verified.length,
    pending: own.filter(t => !verifiedStripeSettlement(t) && !review(t)).length,
    review: own.filter(review).length,
    chargedCents: own.reduce((n, t) => n + t.amount, 0),
    processingFeeChargedCents: own.reduce((n, t) => n + PaymentService.summarizeTransaction(t).feeCents, 0),
    actualFeeCents: verified.reduce((n, t) => n + verifiedStripeSettlement(t)!.feeCents, 0),
    netCents: verified.reduce((n, t) => n + verifiedStripeSettlement(t)!.netCents, 0),
    feeDifferenceCents: verified.reduce((n, t) => n + PaymentService.summarizeTransaction(t).feeCents - verifiedStripeSettlement(t)!.feeCents, 0),
  };
}
