import { describe, expect, it } from 'vitest';
import { confirmedForAccounting, purchasedAmounts, stripeAccountingTotals } from './paymentAccounting';
import { groupFamilies, eventKpis } from '../components/admin/bookings/model';
import { buildRsvpReport } from './rsvpReport';
import { createRsvpWorkbook } from './rsvpReportWorkbook';
const child = { id: 'child', attendeeId: 'child', eventId: 'e', userId: 'u', name: 'Child', ageGroup: '6-10', rsvpStatus: 'going', paymentStatus: 'paid', paymentTransactionId: 'tx' } as any;
const pricing = { requiresPayment: true, currency: 'usd', adultPrice: 7900, ageGroupPricing: [{ ageGroup: '6-10', price: 4800 }] } as any;
const tx = () => ({ id: 'tx', eventId: 'e', userId: 'u', status: 'paid', amount: 4665, currency: 'usd', method: 'card', stripePaymentIntentId: 'pi_test',
  metadata: { breakdown: [{ attendeeId: 'child', ageGroup: '6-10', price: 4500, ticketPrice: 4500, eventSupport: 0 }], paidAttendees: [] } }) as any;

describe('purchase-time accounting', () => {
  it('keeps a $45 child ticket at $45 after the current price changes to $48, in dashboard and Excel', () => {
    const t = tx();
    expect(eventKpis(groupFamilies('e', [child], [t], pricing)).collectedCents).toBe(4500);
    const report = buildRsvpReport({ event: { id: 'e', title: 'Event', pricing }, attendees: [child], payments: [t], people: new Map(), unpaidCancellations: [], generatedAt: new Date() });
    expect(report.totals.collectedCents).toBe(4500);
    expect(report.totals.outstandingCents).toBe(0);
  });
  it('supports guest receipts with no explicit event-support fields when the whole receipt balances', () => {
    const t = tx(); delete t.metadata.breakdown[0].eventSupport;
    expect(purchasedAmounts(child, [t])).toEqual({ ticketCents: 4500, supportCents: 0 });
  });
  it('does not trust gross attendee prices, other users, pending transfers or ambiguous receipts', () => {
    expect(purchasedAmounts({ ...child, price: 4665 }, [])).toBeUndefined();
    expect(purchasedAmounts(child, [{ ...tx(), userId: 'other' }])).toBeUndefined();
    expect(confirmedForAccounting({ ...child, paymentStatus: 'waiting_for_approval' }, [{ ...tx(), status: 'pending' }])).toBe(false);
    const t = tx(); delete t.metadata.breakdown[0].eventSupport; t.amount += 500;
    expect(purchasedAmounts(child, [t])).toBeUndefined();
  });
  it('preserves server-settled free tickets after a pricing change', () => {
    expect(purchasedAmounts({ ...child, settledFree: true }, [])).toEqual({ ticketCents: 0, supportCents: 0 });
  });
  it('does not count an unverified Zelle transfer as collected in any report or Excel person row', () => {
    const a = { ...child, paymentStatus: 'waiting_for_approval' };
    const t = { ...tx(), method: 'zelle', status: 'pending', amount: 4800 };
    expect(eventKpis(groupFamilies('e', [a], [t], pricing)).collectedCents).toBe(0);
    const report = buildRsvpReport({ event: { id: 'e', title: 'Event', pricing }, attendees: [a], payments: [t], people: new Map(), unpaidCancellations: [], generatedAt: new Date() });
    expect(report.totals.collectedCents).toBe(0);
    expect(report.totals.outstandingCents).toBe(4800);
    const sheet = createRsvpWorkbook(report).getWorksheet('Attendees')!;
    const headers = sheet.getRow(4).values as any[];
    expect(sheet.getCell(5, headers.indexOf('Paid')).value).toBe(0);
    expect(sheet.getCell(5, headers.indexOf('Outstanding')).value).toBe(48);
  });
  it('leaves unverified actual fees blank in Excel instead of substituting an estimate', () => {
    const report = buildRsvpReport({ event: { id: 'e', title: 'Event', pricing }, attendees: [child], payments: [tx()], people: new Map(), unpaidCancellations: [], generatedAt: new Date() });
    const sheet = createRsvpWorkbook(report).getWorksheet('Payments')!;
    const headers = sheet.getRow(3).values as any[];
    expect(sheet.getCell(4, headers.indexOf('Actual Stripe fee')).value).toBeNull();
    expect(sheet.getCell(4, headers.indexOf('Stripe fee status')).value).toBe('Pending');
  });
  it('keeps actual Stripe fees/net separate from customer processing fees and unverified payments', () => {
    const t = tx();
    t.stripeSettlement = { state: 'available', paymentIntentId: 'pi_test', chargeId: 'ch_x', balanceTransactionId: 'txn_x', grossCents: 4665, feeCents: 150, netCents: 4515, currency: 'usd' };
    expect(stripeAccountingTotals([t], 'usd')).toMatchObject({ verified: 1, actualFeeCents: 150, processingFeeChargedCents: 165, netCents: 4515, feeDifferenceCents: 15 });
    t.stripeSettlement.state = 'pending';
    expect(stripeAccountingTotals([t], 'usd')).toMatchObject({ pending: 1, verified: 0, actualFeeCents: 0, netCents: 0 });
    t.stripeSettlement.state = 'available'; t.stripeSettlement.grossCents++;
    expect(stripeAccountingTotals([t], 'usd').verified).toBe(0);
  });
});
