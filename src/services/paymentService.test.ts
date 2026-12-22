import { describe, expect, it } from 'vitest';
import { PaymentService } from './paymentService';
import { EventPricing } from '../types/payment';
import { Attendee } from '../types/attendee';
import { calculateChargeAmount, calculateStripeFee } from '../utils/stripePricing';

describe('PaymentService - Flawless Testing Suite', () => {
  const baseEventPricing: EventPricing = {
    isFree: false,
    requiresPayment: true,
    adultPrice: 2500, // $25.00
    currency: 'USD',
    eventSupportAmount: 500, // $5.00
    paymentMethod: 'stripe',
    ageGroupPricing: [
      { ageGroup: 'adult', price: 2500, label: 'Adults' },
      { ageGroup: '0-2', price: 0, label: 'Infants (0-2)' },
    ],
  };

  it('calculates attendee ticket prices correctly across age groups', () => {
    // Adult gets base adult price ($25.00)
    expect(PaymentService.getPriceForAgeGroup('adult', baseEventPricing)).toBe(2500);

    // Infant (0-2) defaults to Free ($0)
    expect(PaymentService.getPriceForAgeGroup('0-2', baseEventPricing)).toBe(0);

    // Non-adults with no price configured pay the admission price (same rule the server charges with)
    expect(PaymentService.getPriceForAgeGroup('6-10', baseEventPricing)).toBe(2500);
    expect(PaymentService.getPriceForAgeGroup('11+', baseEventPricing)).toBe(2500);
    expect(PaymentService.getPriceForAgeGroup('3-5', baseEventPricing)).toBe(2500);

    // An age group explicitly priced at $0 is free
    expect(
      PaymentService.getPriceForAgeGroup('3-5', { ...baseEventPricing, ageGroupPricing: [{ ageGroup: '3-5', price: 0 }] } as EventPricing)
    ).toBe(0);

    // Custom pricing overrides take precedence when configured
    const customPricing: EventPricing = {
      ...baseEventPricing,
      teenPrice: 1800,
      childPrice: 1400,
      toddlerPrice: 800,
      infantPrice: 0,
    };
    expect(PaymentService.getPriceForAgeGroup('11+', customPricing)).toBe(1800);
    expect(PaymentService.getPriceForAgeGroup('6-10', customPricing)).toBe(1400);
    expect(PaymentService.getPriceForAgeGroup('3-5', customPricing)).toBe(800);
    expect(PaymentService.getPriceForAgeGroup('0-2', customPricing)).toBe(0);
  });

  it('computes exact Stripe processing fee using formula (net + 30) / 0.971', () => {
    // $30.00 net -> (3000 + 30) / 0.971 = 3030 / 0.971 = 3120.49 -> 3120 cents ($31.20)
    const charge = calculateChargeAmount(3000);
    expect(charge).toBe(3120);

    // Stripe fee for $31.20 charge is 120 cents ($1.20)
    const fee = calculateStripeFee(charge);
    expect(fee).toBe(120);
  });

  it('creates complete and transparent single-attendee breakdown ($25 ticket + $5 support + $1.20 fee = $31.20)', () => {
    const attendees: Attendee[] = [
      {
        id: 'att-1',
        attendeeId: 'att-1',
        name: 'Shubham Krishna',
        ageGroup: 'adult',
        rsvpStatus: 'going',
        paymentStatus: 'unpaid',
      } as Attendee,
    ];

    const summary = PaymentService.calculatePaymentSummary(attendees, baseEventPricing);

    expect(summary.subtotalCents).toBe(2500); // $25.00 ticket
    expect(summary.eventSupportCents).toBe(500); // $5.00 event support
    expect(summary.stripeFeeCents).toBe(120); // $1.20 stripe fee
    expect(summary.totalAmount).toBe(3120); // $31.20 total charge

    expect(summary.breakdown).toHaveLength(1);
    const item = summary.breakdown[0];
    expect(item.attendeeName).toBe('Shubham Krishna');
    expect(item.ticketPrice).toBe(2500);
    expect(item.eventSupport).toBe(500);
    expect(item.stripeFee).toBe(120);
    expect(item.totalPaid).toBe(3120);
    expect(item.subtotal).toBe(3000); // net subtotal
  });

  it('accurately distributes Stripe processing fee across multi-attendee party with zero rounding error', () => {
    const attendees: Attendee[] = [
      {
        id: 'att-1',
        attendeeId: 'att-1',
        name: 'Shubham Krishna',
        ageGroup: 'adult',
        rsvpStatus: 'going',
        paymentStatus: 'unpaid',
      } as Attendee,
      {
        id: 'att-2',
        attendeeId: 'att-2',
        name: 'Family Member',
        ageGroup: 'adult',
        rsvpStatus: 'going',
        paymentStatus: 'unpaid',
      } as Attendee,
      {
        id: 'att-3',
        attendeeId: 'att-3',
        name: 'Baby Sharma',
        ageGroup: '0-2',
        rsvpStatus: 'going',
        paymentStatus: 'unpaid',
      } as Attendee,
    ];

    const summary = PaymentService.calculatePaymentSummary(attendees, baseEventPricing);

    // 2 paying adults ($25 ticket + $5 support each = $60 net total)
    // 1 free baby ($0 ticket + $0 support = $0 net)
    expect(summary.subtotalCents).toBe(5000); // $50.00
    expect(summary.eventSupportCents).toBe(1000); // $10.00
    // Total net = 6000. Charge = (6000 + 30) / 0.971 = 6210. Fee = 210 ($2.10)
    expect(summary.totalAmount).toBe(6210);
    expect(summary.stripeFeeCents).toBe(210);

    expect(summary.breakdown).toHaveLength(3);

    // Check individual items
    const att1 = summary.breakdown[0];
    const att2 = summary.breakdown[1];
    const att3 = summary.breakdown[2];

    expect(att1.ticketPrice).toBe(2500);
    expect(att1.eventSupport).toBe(500);
    expect(att1.stripeFee).toBe(105); // $1.05
    expect(att1.totalPaid).toBe(3105); // $31.05

    expect(att2.ticketPrice).toBe(2500);
    expect(att2.eventSupport).toBe(500);
    expect(att2.stripeFee).toBe(105); // $1.05
    expect(att2.totalPaid).toBe(3105); // $31.05

    expect(att3.ticketPrice).toBe(0);
    expect(att3.eventSupport).toBe(0);
    expect(att3.stripeFee).toBe(0);
    expect(att3.totalPaid).toBe(0);

    // Sum of all attendee totalPaid must equal exact summary.totalAmount
    const sumTotalPaid = summary.breakdown.reduce((sum, b) => sum + (b.totalPaid || 0), 0);
    expect(sumTotalPaid).toBe(summary.totalAmount);
  });

  it('handles Zelle payments with 0 Stripe fee and exact net totals', () => {
    const zellePricing: EventPricing = {
      ...baseEventPricing,
      paymentMethod: 'zelle',
    };

    const attendees: Attendee[] = [
      {
        id: 'att-1',
        attendeeId: 'att-1',
        name: 'Zelle User',
        ageGroup: 'adult',
        rsvpStatus: 'going',
        paymentStatus: 'unpaid',
      } as Attendee,
    ];

    const summary = PaymentService.calculatePaymentSummary(attendees, zellePricing);

    expect(summary.subtotalCents).toBe(2500);
    expect(summary.eventSupportCents).toBe(500);
    expect(summary.stripeFeeCents).toBe(0);
    expect(summary.totalAmount).toBe(3000); // Exact net sum
    expect(summary.breakdown[0].stripeFee).toBe(0);
    expect(summary.breakdown[0].totalPaid).toBe(3000);
  });

  it('handles free events with 0 amount', () => {
    const freePricing: EventPricing = {
      isFree: true,
      requiresPayment: false,
      adultPrice: 0,
      currency: 'USD',
      ageGroupPricing: [],
    };

    const attendees: Attendee[] = [
      {
        id: 'att-1',
        attendeeId: 'att-1',
        name: 'Free Attendee',
        ageGroup: 'adult',
        rsvpStatus: 'going',
        paymentStatus: 'paid',
      } as Attendee,
    ];

    const summary = PaymentService.calculatePaymentSummary(attendees, freePricing);
    expect(summary.totalAmount).toBe(0);
    expect(summary.stripeFeeCents).toBe(0);
  });

  it('correctly calculates incremental payment when adding a member after parent has already paid', () => {
    // Scenario requested by user:
    // Shubham paid for himself initially ($31.20).
    // Now Shubham adds his son (e.g. adult or 6-10).
    // The unpaid attendee must be charged the full ticket + event support + Stripe fee ($31.20).
    const unpaidSon: Attendee[] = [
      {
        id: 'att-son',
        attendeeId: 'att-son',
        name: 'Shubham Jr (Son)',
        ageGroup: 'adult',
        rsvpStatus: 'going',
        paymentStatus: 'unpaid',
      } as Attendee,
    ];

    const sonSummary = PaymentService.calculatePaymentSummary(unpaidSon, baseEventPricing);

    expect(sonSummary.subtotalCents).toBe(2500); // $25.00 ticket
    expect(sonSummary.eventSupportCents).toBe(500); // $5.00 event support
    expect(sonSummary.stripeFeeCents).toBe(120); // $1.20 Stripe fee
    expect(sonSummary.totalAmount).toBe(3120); // Exact $31.20 USD
    expect(sonSummary.breakdown[0].totalPaid).toBe(3120);
    expect(sonSummary.breakdown[0].stripeFee).toBe(120);
  });

  it('guarantees penny-perfect fee allocation across 3 paying attendees with odd cent splits', () => {
    const oddPricing: EventPricing = {
      isFree: false,
      requiresPayment: true,
      adultPrice: 1733, // $17.33
      currency: 'USD',
      eventSupportAmount: 233, // $2.33
      paymentMethod: 'stripe',
      ageGroupPricing: [],
    };

    const attendees: Attendee[] = [
      { id: '1', attendeeId: '1', name: 'Person 1', ageGroup: 'adult', rsvpStatus: 'going', paymentStatus: 'unpaid' } as Attendee,
      { id: '2', attendeeId: '2', name: 'Person 2', ageGroup: 'adult', rsvpStatus: 'going', paymentStatus: 'unpaid' } as Attendee,
      { id: '3', attendeeId: '3', name: 'Person 3', ageGroup: 'adult', rsvpStatus: 'going', paymentStatus: 'unpaid' } as Attendee,
    ];

    const summary = PaymentService.calculatePaymentSummary(attendees, oddPricing);
    const sumIndividualFees = summary.breakdown.reduce((s, b) => s + (b.stripeFee || 0), 0);
    const sumIndividualTotals = summary.breakdown.reduce((s, b) => s + (b.totalPaid || 0), 0);

    expect(sumIndividualFees).toBe(summary.stripeFeeCents);
    expect(sumIndividualTotals).toBe(summary.totalAmount);
  });

  it('handles events with zero event support amount', () => {
    const noSupportPricing: EventPricing = {
      ...baseEventPricing,
      eventSupportAmount: 0,
    };

    const attendees: Attendee[] = [
      { id: '1', attendeeId: '1', name: 'Shubham', ageGroup: 'adult', rsvpStatus: 'going', paymentStatus: 'unpaid' } as Attendee,
    ];

    const summary = PaymentService.calculatePaymentSummary(attendees, noSupportPricing);
    // $25.00 net -> (2500 + 30) / 0.971 = 2605.56 -> 2606 cents ($26.06)
    // Fee = 2606 - 2500 = 106 ($1.06)
    expect(summary.subtotalCents).toBe(2500);
    expect(summary.eventSupportCents).toBe(0);
    expect(summary.totalAmount).toBe(2606);
    expect(summary.stripeFeeCents).toBe(106);
    expect(summary.breakdown[0].eventSupport).toBe(0);
    expect(summary.breakdown[0].totalPaid).toBe(2606);
  });
});

describe('PaymentService.summarizeTransaction (refund breakdown)', () => {
  const base = {
    id: 'tx1', eventId: 'e1', userId: 'u1', attendeeId: 'a1', currency: 'usd',
    status: 'cancelled', method: 'card', refundStatus: 'requested',
  } as any;

  it('uses the stored per-attendee breakdown', () => {
    const tx = {
      ...base,
      amount: 3120,
      metadata: {
        breakdown: [{ attendeeId: 'a1', attendeeName: 'Shubham', ageGroup: 'adult', price: 2500, ticketPrice: 2500, eventSupport: 500, stripeFee: 120, quantity: 1, subtotal: 3000 }],
        paidAttendees: [{ attendeeId: 'a1', name: 'Shubham', ageGroup: 'adult', amount: 3120 }],
      },
    };
    expect(PaymentService.summarizeTransaction(tx)).toEqual({
      chargedCents: 3120, ticketCents: 2500, supportCents: 500, feeCents: 120, refundableCents: 3000, attendeeNames: ['Shubham'],
    });
  });

  it('derives support for older transactions that did not store it', () => {
    const tx = {
      ...base,
      amount: 3120,
      metadata: { breakdown: [{ attendeeId: 'a1', attendeeName: 'Shubham', ageGroup: 'adult', price: 2500, quantity: 1, subtotal: 2500 }], paidAttendees: [] },
    };
    const s = PaymentService.summarizeTransaction(tx);
    expect(s.supportCents).toBe(500);
    expect(s.feeCents).toBe(120);
    expect(s.attendeeNames).toEqual(['Shubham']);
  });

  it('labels refund state for the support team', () => {
    expect(PaymentService.refundLabel({ ...base, refundStatus: 'requested' })).toBe('Refund pending');
    expect(PaymentService.refundLabel({ ...base, refundStatus: 'none' })).toBe('Refund pending');
    expect(PaymentService.refundLabel({ ...base, refundStatus: 'full' })).toBe('Refunded');
  });

  it('creates paid event pricing without inventing automatic default percentages for unconfigured age groups', () => {
    // When only adult price is entered, no teen, child, or toddler prices should be invented
    const pricing = PaymentService.createPaidEventPricing(7900, { adult: 7900 });
    expect(pricing.adultPrice).toBe(7900);
    expect(pricing.teenPrice).toBeUndefined();
    expect(pricing.childPrice).toBeUndefined();
    expect(pricing.toddlerPrice).toBeUndefined();
    expect(pricing.infantPrice).toBeUndefined();
    expect(pricing.ageGroupPricing).toHaveLength(1);
    expect(pricing.ageGroupPricing[0].ageGroup).toBe('adult');

    // When specific prices are entered (including $0 for free groups), only those are saved
    const custom = PaymentService.createPaidEventPricing(7900, {
      adult: 7900,
      '11+': 7900,
      '6-10': 4500,
      '3-5': 0,
      '0-2': 0,
    });
    expect(custom.adultPrice).toBe(7900);
    expect(custom.teenPrice).toBe(7900);
    expect(custom.childPrice).toBe(4500);
    expect(custom.toddlerPrice).toBe(0);
    expect(custom.infantPrice).toBe(0);
    expect(custom.ageGroupPricing).toHaveLength(5);
  });
});
