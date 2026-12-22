jest.mock('firebase-admin/firestore', () => ({ getFirestore: () => ({}), Timestamp: class {} }));
jest.mock('firebase-functions/v2/firestore', () => ({ onDocumentWritten: () => () => undefined }));
jest.mock('firebase-functions/v2/https', () => ({ onCall: () => () => undefined, HttpsError: class extends Error {} }));
jest.mock('firebase-admin', () => ({ firestore: () => ({}) }));

import { planPromotions, waitlistHouseholds, waitlistOrder } from './autoPromotionService';

const at = (iso: string) => ({ toMillis: () => Date.parse(iso) });
const going = (id: string, extra: Record<string, any> = {}) => ({ id, userId: id, attendeeType: 'primary', rsvpStatus: 'going', ...extra });
const waiting = (id: string, joined: string, extra: Record<string, any> = {}) => ({
  id, userId: id, attendeeType: 'primary', rsvpStatus: 'waitlisted', createdAt: at(joined), ...extra,
});

describe('planPromotions', () => {
  it('Hotworx: a spot opens with 14 of 15 going; the first person on the waitlist moves up (no waitlistPosition fields)', () => {
    const attendees = [
      ...Array.from({ length: 14 }, (_, i) => going(`g${i}`)),
      going('ruchi', { rsvpStatus: 'not-going' }),
      waiting('ramya', '2026-09-23T02:12:20Z'),
      waiting('khushboo', '2026-09-16T16:32:07Z'),
      waiting('mansi', '2026-09-16T16:37:09Z'),
    ];
    expect(planPromotions({ maxAttendees: 15 }, attendees)).toEqual([['khushboo']]);
  });

  it('promotes nobody when the event is full (17 of 15)', () => {
    const attendees = [...Array.from({ length: 17 }, (_, i) => going(`g${i}`)), waiting('khushboo', '2026-09-16T16:32:07Z')];
    expect(planPromotions({ maxAttendees: 15 }, attendees)).toEqual([]);
  });

  it('moves a household together and only when it fits, without skipping ahead', () => {
    const attendees = [
      ...Array.from({ length: 8 }, (_, i) => going(`g${i}`)),
      waiting('mom', '2026-09-01T00:00:00Z'),
      { id: 'kid', userId: 'mom', attendeeType: 'family_member', rsvpStatus: 'waitlisted' },
      waiting('solo', '2026-09-02T00:00:00Z'),
    ];
    expect(planPromotions({ maxAttendees: 10 }, attendees)).toEqual([['mom', 'kid']]);
    // One spot only: the household of two does not fit, and 'solo' (later) is not moved ahead of it
    expect(planPromotions({ maxAttendees: 9 }, attendees)).toEqual([]);
  });

  it('paid events count only paid spots', () => {
    const pricing = { requiresPayment: true, adultPrice: 2500 };
    const attendees = [going('paid', { paymentStatus: 'paid' }), going('unpaid', { paymentStatus: 'unpaid' }), waiting('w', '2026-09-01T00:00:00Z')];
    expect(planPromotions({ maxAttendees: 2, pricing }, attendees)).toEqual([['w']]);
  });

  it('orders by an explicit position first, then by when they joined', () => {
    const list = [waiting('late', '2026-09-03T00:00:00Z'), waiting('pos2', '2026-09-09T00:00:00Z', { waitlistPosition: 2 }), waiting('pos1', '2026-09-10T00:00:00Z', { waitlistPosition: 1 })];
    expect(list.sort(waitlistOrder).map((a) => a.id)).toEqual(['pos1', 'pos2', 'late']);
  });
});

describe('waitlist households', () => {
  it("promotes a child who is waiting while the parent's own spot is confirmed", () => {
    const attendees = [
      ...Array.from({ length: 9 }, (_, i) => going(`g${i}`)),
      going('mom'),
      { id: 'kid', userId: 'mom', attendeeType: 'family_member', rsvpStatus: 'waitlisted', createdAt: at('2026-09-01T00:00:00Z') },
      waiting('later', '2026-09-02T00:00:00Z'),
    ];
    // 10 going of 11: one spot, and the child joined the waitlist first
    expect(planPromotions({ maxAttendees: 11 }, attendees)).toEqual([['kid']]);
  });

  it('keeps one place per member, primary first, ranked by their earliest entry', () => {
    const attendees = [
      waiting('b', '2026-09-02T00:00:00Z'),
      { id: 'kid', userId: 'a', attendeeType: 'family_member', rsvpStatus: 'waitlisted', createdAt: at('2026-09-01T00:00:00Z') },
      waiting('a', '2026-09-03T00:00:00Z'),
      waiting('c', '2026-09-04T00:00:00Z', { waitlistPosition: 1 }),
    ];
    expect(waitlistHouseholds(attendees)).toEqual([['c'], ['a', 'kid'], ['b']]);
  });
});
