import ExcelJS from 'exceljs';
import type { FillPattern } from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildRsvpReport, memberFor } from './rsvpReport';
import { createRsvpWorkbook } from './rsvpReportWorkbook';
import type { EventPricing, PaymentTransaction } from '../types/payment';
import { DIWALI_GALA_EVENT_ID } from './ageGroupUtils';

const pricing = { requiresPayment: true, adultPrice: 2500, eventSupportAmount: 500, ageGroupPricing: [{ ageGroup: '6-10', price: 1500 }], currency: 'usd' } as unknown as EventPricing;
const ts = (iso: string) => ({ toDate: () => new Date(iso) });
const tx = (t: object) => t as unknown as PaymentTransaction;

const sample = () =>
  buildRsvpReport({
    event: { title: 'Mojo Festive Gala', startAt: new Date('2026-10-18T22:00:00Z'), location: 'Short Hills Club', pricing },
    attendees: [
      { id: 'a1', userId: 'u1', name: 'Shubham Krishna', attendeeType: 'primary', relationship: 'self', ageGroup: 'adult', rsvpStatus: 'going', paymentStatus: 'paid', paymentTransactionId: 'tx1', createdAt: new Date('2026-09-20T10:00:00Z') },
      { id: 'a2', userId: 'u1', name: 'sam', attendeeType: 'family_member', relationship: 'child', ageGroup: '6-10', rsvpStatus: 'going', paymentStatus: 'unpaid' },
      { id: 'a4', userId: 'u1', name: 'Neha', attendeeType: 'family_member', relationship: 'spouse', ageGroup: 'adult', rsvpStatus: 'waitlisted', paymentStatus: 'unpaid' },
      { id: 'a3', userId: 'u2', name: 'Priya Shah', attendeeType: 'primary', relationship: 'self', ageGroup: 'adult', rsvpStatus: 'going', paymentStatus: 'paid', paymentTransactionId: 'tx2' },
      { id: 'g1', userId: 'guest_e1_15551234567', name: 'Gina Guest', attendeeType: 'primary', relationship: 'self', ageGroup: 'adult', rsvpStatus: 'going', paymentStatus: 'unpaid', isGuest: true, guestEmail: 'gina@example.com', guestPhone: '+15551234567' },
      { id: 'g2', userId: 'guest_e1_15551234567', name: 'Gus', attendeeType: 'family_member', relationship: 'child', ageGroup: '0-2', rsvpStatus: 'going', paymentStatus: 'unpaid', isGuest: true },
    ],
    payments: [
      tx({
        id: 'tx1', eventId: 'e1', userId: 'u1', attendeeId: 'a1', amount: 3120, currency: 'usd', status: 'paid', method: 'card', refundStatus: 'none',
        stripePaymentIntentId: 'pi_paid1', paidAt: ts('2026-09-21T15:00:00Z'),
        metadata: { breakdown: [{ attendeeId: 'a1', attendeeName: 'Shubham Krishna', ageGroup: 'adult', price: 2500, ticketPrice: 2500, eventSupport: 500, quantity: 1, subtotal: 3000 }], paidAttendees: [{ attendeeId: 'a1', name: 'Shubham Krishna', ageGroup: 'adult', amount: 3120 }] },
      }),
      tx({
        id: 'tx2', eventId: 'e1', userId: 'u2', attendeeId: 'a3', amount: 3000, currency: 'usd', status: 'paid', method: 'other', refundStatus: 'none', paidAt: ts('2026-09-22T15:00:00Z'),
        metadata: { breakdown: [{ attendeeId: 'a3', attendeeName: 'Priya Shah', ageGroup: 'adult', price: 2500, ticketPrice: 2500, eventSupport: 500, quantity: 1, subtotal: 3000 }], paidAttendees: [] },
      }),
      tx({ id: 'tx-abandoned', eventId: 'e1', userId: 'u2', attendeeId: 'a3', amount: 9999, currency: 'usd', status: 'pending', method: 'card', refundStatus: 'none', metadata: { breakdown: [], paidAttendees: [] } }),
      tx({
        id: 'tx9', eventId: 'e1', userId: 'u3', attendeeId: 'a9', amount: 4696, currency: 'usd', status: 'cancelled', method: 'card',
        refundStatus: 'requested', stripePaymentIntentId: 'pi_123', cancelledAt: ts('2026-09-24T12:00:00Z'),
        metadata: {
          breakdown: [
            { attendeeId: 'a9', attendeeName: 'Anita Rao', ageGroup: 'adult', price: 2500, ticketPrice: 2500, eventSupport: 500, quantity: 1, subtotal: 3000 },
            { attendeeId: 'a10', attendeeName: 'Kiran', ageGroup: '3-5', price: 1000, ticketPrice: 1000, eventSupport: 500, quantity: 1, subtotal: 1500 },
          ],
          paidAttendees: [],
        },
      }),
    ],
    unpaidCancellations: [{ userId: 'u4', name: 'Meera', cancelledAt: new Date('2026-09-23T12:00:00Z') }],
    people: new Map([
      ['u1', { name: 'Shubham Krishna', email: 's@example.com', phone: '+19999999999', accountStatus: 'approved', memberSince: new Date('2025-03-02T12:00:00Z') }],
      ['u2', { name: 'Priya Shah', email: 'p@example.com', phone: '', accountStatus: 'pending' }],
      ['u3', { name: 'Anita Rao', email: 'a@example.com', phone: '' }],
      ['guest_e1_15551234567', { name: 'Gina Guest', email: 'gina@example.com', phone: '+15551234567' }],
    ]),
    generatedAt: new Date('2026-09-25T10:00:00Z'),
  });

describe('buildRsvpReport', () => {
  it('groups each family under its primary with members and guests told apart', () => {
    const report = sample();
    expect(report.families.map((f) => f.name)).toEqual(['Gina Guest', 'Priya Shah', 'Shubham Krishna', 'Anita Rao']);

    const shubham = report.families.find((f) => f.userId === 'u1')!;
    expect(shubham.membership).toBe('MFM member');
    // Membership is the booker's: MFM member, since when and for how long
    expect(shubham).toMatchObject({ mfmMember: 'Yes', memberFor: '1 yr 6 mos', onboarding: 'Existing member' });
    expect(shubham.memberSince).toEqual(new Date('2025-03-02T12:00:00Z'));
    expect(shubham.people.map((p) => `${p.name}:${p.role}:${p.rsvp}:${p.payment}`)).toEqual([
      'Shubham Krishna:Primary:Going:Paid',
      'sam:Child:Going:Unpaid',
      'Neha:Spouse / partner:Waitlisted:',
    ]);
    expect(shubham.byAge).toMatchObject({ adult: 1, '6-10': 1 });
    expect(shubham).toMatchObject({ going: 2, dueCents: 5000, paidCents: 3000, outstandingCents: 2000, payment: 'Partly paid', action: 'Collect $20.00 · Waitlist #1' });
    expect(shubham).toMatchObject({ chargedCents: 3120, cardFeeCents: 120, paidVia: 'Card', reference: 'pi_paid1' });
    expect(shubham.people[0]).toMatchObject({ paidVia: 'Card', ticketCents: 2500, supportCents: 500 });

    const guest = report.families.find((f) => f.userId.startsWith('guest_'))!;
    expect(guest).toMatchObject({ membership: 'Guest (no account)', mfmMember: 'No', memberSince: null, memberFor: '', onboarding: 'New – invite to join MFM', email: 'gina@example.com', payment: 'Unpaid' });
    expect(guest.byAge['0-2']).toBe(1);

    const priya = report.families.find((f) => f.userId === 'u2')!;
    expect(priya).toMatchObject({ mfmMember: 'Pending approval', onboarding: 'Account awaiting approval', paidVia: 'Marked paid by admin', action: 'Ready for check-in' });
  });

  it('says how long someone has been a member', () => {
    const now = new Date(2026, 9, 1);
    expect(memberFor(new Date(2024, 6, 15), now)).toBe('2 yrs 2 mos');
    expect(memberFor(new Date(2025, 9, 1), now)).toBe('1 yr');
    expect(memberFor(new Date(2026, 2, 20), now)).toBe('6 mos');
    expect(memberFor(new Date(2026, 8, 20), now)).toBe('Under 1 mo');
  });

  it('refund due is ticket + support only, never the card fee', () => {
    const report = sample();
    const anita = report.families.find((f) => f.userId === 'u3')!;
    expect(anita).toMatchObject({ cancelled: true, payment: 'Cancelled', refundDueCents: 4500, action: 'Refund $45.00' });
    const refund = report.refunds.find((r) => r.reference === 'pi_123')!;
    expect(refund).toMatchObject({ ticketCents: 3500, supportCents: 1000, feeCents: 196, dueCents: 4500, status: 'Refund pending' });
    expect(refund.people.map((p) => p.supportCents)).toEqual([500, 500]);
    expect(report.refunds.find((r) => r.family === 'Meera')).toMatchObject({ status: 'Nothing to refund', dueCents: 0 });
    expect(report.totals.refundDueCents).toBe(4500);
  });

  it('lists only payments that moved money and sums the event', () => {
    const { payments, totals } = sample();
    expect(payments.map((p) => p.reference)).toEqual(['pi_paid1', 'tx2', 'pi_123']);
    expect(totals).toMatchObject({
      families: 3,
      memberFamilies: 2,
      guestFamilies: 1,
      peopleGoing: 5,
      memberPeople: 3,
      guestPeople: 2,
      waitlisted: 1,
      collectedCents: 6000,
      outstandingCents: 2000 + 3000 + 0,
      chargedCents: 6120,
      cardFeeCents: 120,
    });
    expect(totals.byRole).toMatchObject({ Primary: 3, Child: 2 });
    expect(totals.byPayment).toMatchObject({ Paid: 1, 'Partly paid': 1, Unpaid: 1, Cancelled: 1 });
  });
});

describe('waitlist in the report', () => {
  it('lists waiting families in the order they move up, with their place', () => {
    const waiting = (id: string, userId: string, joined: string, extra: object = {}) =>
      ({ id, userId, name: id, attendeeType: 'primary', relationship: 'self', ageGroup: 'adult', rsvpStatus: 'waitlisted', waitlistJoinedAt: new Date(joined), ...extra }) as const;
    const { families } = buildRsvpReport({
      event: { title: 'Hotworx', startAt: new Date('2026-10-17T15:00:00Z'), pricing: { requiresPayment: false, adultPrice: 0 } as unknown as EventPricing },
      attendees: [
        { id: 'Going', userId: 'u0', name: 'Going', attendeeType: 'primary', relationship: 'self', ageGroup: 'adult', rsvpStatus: 'going', paymentStatus: 'paid' },
        waiting('Aaron', 'u1', '2026-10-03T10:00:00Z'),
        waiting('Zara', 'u2', '2026-10-01T10:00:00Z'),
        waiting('Mia', 'u3', '2026-10-04T10:00:00Z', { waitlistPosition: 1 }),
      ],
      payments: [],
      unpaidCancellations: [],
      people: new Map(),
      generatedAt: new Date('2026-10-05T10:00:00Z'),
    });
    expect(families.map((f) => [f.name, f.action])).toEqual([
      ['Going', 'Ready for check-in'],
      ['Mia', 'Waitlist #1'],
      ['Zara', 'Waitlist #2'],
      ['Aaron', 'Waitlist #3'],
    ]);
  });
});

describe('createRsvpWorkbook', () => {
  it('writes a valid styled workbook with one tab per job', async () => {
    const buffer = await createRsvpWorkbook(sample()).xlsx.writeBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Attendees', 'Summary', 'Families', 'Payments', 'Refunds']);

    // Attendees: everyone once; the primary heads the family, the people they added sit under it
    const text = (v: unknown) => ((v as { richText?: { text: string }[] })?.richText || []).map((t) => t.text).join('');
    const attendees = wb.getWorksheet('Attendees')!;
    const head = (attendees.getRow(4).values as unknown[]).slice(1);
    expect(head.slice(0, 5)).toEqual(['Family / person', 'Role', 'MFM member?', 'Member since', 'Member for']);
    const lines: string[] = [];
    attendees.eachRow((r, n) => n > 4 && r.getCell(2).value && lines.push([text(r.getCell(1).value), r.getCell(3).value, r.getCell(5).value].join(' | ')));
    expect(lines.slice(0, 2)).toEqual(['Gina Guest  Primary · Adult | No (guest) | ', '└─ Gus  Child · Infant (0–2 yrs) |  | ']);
    expect(lines).toContain('Shubham Krishna  Primary · Adult | Yes | 1 yr 6 mos');
    expect(lines).toContain('├─ sam  Child · Child (5–10 yrs) |  | ');
    expect(lines).toContain('└─ Neha  Spouse / partner · Adult |  | ');
    expect(lines.filter((l) => l.includes('Shubham Krishna'))).toHaveLength(1);
    // The breakdown is always visible: no grouped rows to expand
    attendees.eachRow((r) => expect(r.outlineLevel || 0).toBe(0));
    wb.getWorksheet('Refunds')!.eachRow((r) => expect(r.outlineLevel || 0).toBe(0));
    const checkCol = head.indexOf('Checked in') + 1;
    expect(attendees.getCell(5, checkCol).dataValidation?.formulae).toEqual(['"Yes,No"']);

    const families = wb.getWorksheet('Families')!;
    const header = families.getRow(4).values as unknown[];
    expect(header).toContain('MFM member?');
    expect(header).toContain('Member for');
    expect(header).toContain('Added to this booking');
    expect(header).toContain('Kids 5–10');
    const row = families.getRow(5);
    expect(row.getCell(1).value).toBe('Gina Guest');
    expect(row.getCell(2).value).toBe('No (guest)');
    expect((row.getCell(2).fill as FillPattern).fgColor?.argb).toBe('FFF3F4F6');
    expect(row.getCell((header as unknown[]).indexOf('Added to this booking')).value).toBe('└─ Gus · Child, Infant 0–2');
    expect(families.autoFilter).toBeTruthy();


    const refunds = wb.getWorksheet('Refunds')!;
    const refundCells: unknown[] = [];
    refunds.eachRow((r) => refundCells.push(text(r.getCell(1).value)));
    expect(refundCells).toContain('Anita Rao  Adult');
    expect(refundCells).toContain('└─ Kiran  Toddler (3–4 yrs)');
    expect(refundCells.filter((c) => String(c).includes('Anita Rao'))).toHaveLength(1);
  });
});

describe('Diwali Gala age labels', () => {
  it('shows the event label without discounting the configured child price', () => {
    const report = buildRsvpReport({
      event: { id: DIWALI_GALA_EVENT_ID, title: 'Diwali', pricing: { requiresPayment: true, adultPrice: 7900, ageGroupPricing: [{ ageGroup: '6-10', price: 4800 }], currency: 'usd' } as unknown as EventPricing },
      attendees: [{ id: 'child', userId: 'family', name: 'Test child', attendeeType: 'primary', relationship: 'self', ageGroup: '6-10', rsvpStatus: 'going', paymentStatus: 'paid' }],
      payments: [],
      unpaidCancellations: [],
      people: new Map(),
      generatedAt: new Date('2026-10-09T12:00:00Z'),
    });
    const child = report.families[0].people[0];
    expect(child.ageGroup).toBe('Kids (5–12)');
    expect(child.ticketCents).toBe(4800);
    expect(report.event.prices.find((p) => p.band === '6-10')).toMatchObject({ label: 'Kids (5–12)', cents: 4800 });
  });
});
