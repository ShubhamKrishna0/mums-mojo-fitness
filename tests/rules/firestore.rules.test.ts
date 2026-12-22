import { afterAll, beforeEach, describe, it } from 'vitest';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { adminDb, allowed, clearFirestore, client, closeClients, denied } from './emulator';

const member = (name: string, extra: Record<string, unknown> = {}) => ({
  displayName: name,
  firstName: name,
  lastName: 'Test',
  email: `${name.toLowerCase()}@example.com`,
  role: 'member',
  status: 'approved',
  ...extra,
});

const freePricing = { isFree: true, requiresPayment: false, adultPrice: 0 };
const paidPricing = { isFree: false, requiresPayment: true, adultPrice: 2500, allowCancellation: false, currency: 'USD' };
const event = (visibility: string, extra: Record<string, unknown> = {}) => ({
  title: `Event ${visibility}`,
  description: 'Test event',
  visibility,
  createdBy: 'organizer',
  startAt: new Date(Date.now() + 7 * 864e5),
  pricing: paidPricing,
  ...extra,
});
const attendee = (userId: string, extra: Record<string, unknown> = {}) => ({
  eventId: 'paid',
  userId,
  attendeeType: 'primary',
  relationship: 'self',
  name: 'Some Body',
  ageGroup: 'adult',
  rsvpStatus: 'going',
  paymentStatus: 'unpaid',
  ...extra,
});

beforeEach(async () => {
  await clearFirestore();
  await Promise.all([
    adminDb.doc('users/admin').set(member('Admin', { role: 'admin' })),
    adminDb.doc('users/organizer').set(member('Organizer')),
    adminDb.doc('users/member').set(member('Member')),
    adminDb.doc('users/blocked').set(member('Blocked', { blockedFromRsvp: true })),
    // A member who wrote isAdmin: true onto their own profile must NOT be treated as an admin
    adminDb.doc('users/sneaky').set(member('Sneaky', { isAdmin: true, isTrainer: true })),
    adminDb.doc('users/gone').set(member('Gone', { status: 'deactivated', statusBeforeDeactivation: 'approved' })),
    adminDb.doc('users/applicant').set(member('Applicant', { status: 'pending' })),
    adminDb.doc('account_actions/a1').set({ userId: 'gone', action: 'deactivated', byId: 'admin' }),
    adminDb.doc('events/paid').set(event('public')),
    adminDb.doc('events/free').set(event('public', { pricing: { isFree: true, requiresPayment: false, adultPrice: 0 } })),
    adminDb.doc('events/refundable').set(event('public', { pricing: { ...paidPricing, allowCancellation: true } })),
    adminDb.doc('events/guests').set(event('truly_public')),
    adminDb.doc('events/membersOnly').set(event('members')),
    adminDb.doc('events/private').set(event('private', { invitedUserIds: ['member'] })),
    // Seat limits: 2 seats, full / one left; a paid event that is full; an event without a limit
    adminDb.doc('events/fullFree').set(event('public', { pricing: freePricing, maxAttendees: 2, attendingCount: 2, waitlistEnabled: true })),
    adminDb.doc('events/openFree').set(event('public', { pricing: freePricing, maxAttendees: 2, attendingCount: 1, waitlistEnabled: true })),
    adminDb.doc('events/fullPaid').set(event('public', { maxAttendees: 1, attendingCount: 1 })),
    adminDb.doc('events/noLimit').set(event('public', { pricing: freePricing, attendingCount: 500 })),
  ]);
  await Promise.all([
    adminDb.doc('events/paid/attendees/m-unpaid').set(attendee('member')),
    adminDb.doc('events/paid/attendees/m-paid').set(attendee('member', { paymentStatus: 'paid', paymentTransactionId: 'tx_1' })),
    adminDb.doc('events/refundable/attendees/m-paid').set(attendee('member', { eventId: 'refundable', paymentStatus: 'paid', paymentTransactionId: 'tx_2' })),
    adminDb.doc('events/guests/attendees/g1').set(attendee('guest_123', { eventId: 'guests', guestEmail: 'g@example.com' })),
    adminDb.doc('events/membersOnly/attendees/o1').set(attendee('organizer', { eventId: 'membersOnly' })),
    adminDb.doc('events/private/attendees/o1').set(attendee('organizer', { eventId: 'private' })),
    adminDb.doc('events/fullFree/attendees/waiting').set(attendee('member', { eventId: 'fullFree', rsvpStatus: 'waitlisted', paymentStatus: 'paid' })),
    adminDb.doc('events/fullFree/attendees/declined').set(attendee('member', { eventId: 'fullFree', rsvpStatus: 'not-going', paymentStatus: 'paid' })),
    adminDb.doc('events/openFree/attendees/waiting').set(attendee('member', { eventId: 'openFree', rsvpStatus: 'waitlisted', paymentStatus: 'paid' })),
  ]);
});

afterAll(closeClients);

describe('Stripe settlement facts are server-written', () => {
  it('prevents members and admin browsers from forging/importing actual fees while preserving admin refunds', async () => {
    await adminDb.doc('payment_transactions/fees').set({ userId: 'member', status: 'paid', amount: 8167, refundStatus: 'none' });
    for (const uid of ['member', 'admin']) {
      await denied(updateDoc(doc(client(uid).db, 'payment_transactions/fees'), { stripeSettlement: { state: 'available', feeCents: 0 } }));
      await denied(setDoc(doc(client(uid).db, 'payment_transactions/forged-fees'), { userId: uid, stripeSettlement: { state: 'available' } }));
    }
    await allowed(updateDoc(doc(client('admin').db, 'payment_transactions/fees'), { refundStatus: 'partial', refundedAmount: 100 }));
  });
});

describe('server-confirmed RSVP notification integrity', () => {
  it('denies forged RSVP confirmations and reserved IDs, including writes from admin clients', async () => {
    for (const uid of ['member', 'admin']) {
      for (const type of ['rsvp', 'rsvp_confirmation']) {
        await denied(setDoc(doc(client(uid).db, 'notifications/forged'), { userId: 'admin', type, message: 'False paid RSVP' }));
      }
      await denied(setDoc(doc(client(uid).db, 'notifications/rsvp_confirmed_forged'), { userId: uid, type: 'general' }));
      await denied(setDoc(doc(client(uid).db, 'notifications/forged'), { userId: uid, confirmationVersion: 'payment_confirmed_v1' }));
      await allowed(setDoc(doc(client(uid).db, `notifications/general-${uid}`), { userId: uid, type: 'general', read: false }));
    }
  });
  it('allows mark-as-read but prevents adding confirmation fields through an update', async () => {
    await adminDb.doc('notifications/owned').set({ userId: 'member', read: false });
    await allowed(updateDoc(doc(client('member').db, 'notifications/owned'), { read: true }));
    await denied(updateDoc(doc(client('member').db, 'notifications/owned'), { type: 'rsvp', confirmationVersion: 'payment_confirmed_v1' }));
  });
});

describe('checkout reservation access', () => {
  it('allows only admins to read reservations and denies every client write', async () => {
    await adminDb.doc('seat_reservations/hold').set({ eventId: 'paid', userId: 'member', status: 'active' });
    await allowed(getDoc(doc(client('admin').db, 'seat_reservations/hold')));
    for (const uid of [null, 'member', 'sneaky']) {
      await denied(getDoc(doc(client(uid).db, 'seat_reservations/hold')));
    }
    for (const uid of ['admin', 'member']) {
      await denied(updateDoc(doc(client(uid).db, 'seat_reservations/hold'), { status: 'settled' }));
      await denied(setDoc(doc(client(uid).db, 'seat_reservations/forged'), { status: 'active' }));
    }
  });
});

describe('event SMS queue is server-written and admin-readable', () => {
  it('prevents clients from forging or retrying SMS while allowing admin status reads', async () => {
    await adminDb.doc('event_sms_queue/test-sms').set({ eventId: 'paid', status: 'pending', userId: 'member' });
    await allowed(getDoc(doc(client('admin').db, 'event_sms_queue/test-sms')));
    await denied(getDoc(doc(client('member').db, 'event_sms_queue/test-sms')));
    await denied(setDoc(doc(client('member').db, 'event_sms_queue/new'), { status: 'pending' }));
    await denied(updateDoc(doc(client('admin').db, 'event_sms_queue/test-sms'), { status: 'pending' }));
  });
});

describe('admin rights come only from the role or a token claim', () => {
  it('lets a real admin block a member from RSVPs', async () => {
    await allowed(updateDoc(doc(client('admin').db, 'users/member'), { blockedFromRsvp: true }));
  });

  it('ignores an isAdmin field a member wrote on their own profile', async () => {
    await denied(updateDoc(doc(client('sneaky').db, 'users/member'), { blockedFromRsvp: true }));
    await denied(updateDoc(doc(client('sneaky').db, 'events/paid/attendees/m-unpaid'), { paymentStatus: 'paid' }));
  });

  it('stops members from granting themselves privileges', async () => {
    const me = client('member').db;
    await denied(updateDoc(doc(me, 'users/member'), { isAdmin: true }));
    await denied(updateDoc(doc(me, 'users/member'), { isTrainer: true }));
    await denied(updateDoc(doc(me, 'users/member'), { role: 'admin' }));
    await allowed(updateDoc(doc(me, 'users/member'), { displayName: 'New Name' }));
  });

  it('stops a blocked member from unblocking themselves', async () => {
    await denied(updateDoc(doc(client('blocked').db, 'users/blocked'), { blockedFromRsvp: false }));
  });

  it('lets a new user sign up the way the app does, but not as an admin', async () => {
    const signup = { email: 'new@example.com', firstName: 'New', lastName: 'User', displayName: 'New User', role: 'member', status: 'pending', blockedFromRsvp: false };
    await allowed(setDoc(doc(client('newbie').db, 'users/newbie'), signup));
    await denied(setDoc(doc(client('newbie2').db, 'users/newbie2'), { ...signup, isAdmin: true }));
  });
});

describe('who can read attendee records', () => {
  it('lets anyone read attendees of public events (guests look up their own booking signed out)', async () => {
    await allowed(getDocs(collection(client(null).db, 'events/guests/attendees')));
    await allowed(getDocs(collection(client(null).db, 'events/paid/attendees')));
  });

  it('keeps members-only event attendees away from signed-out visitors', async () => {
    await denied(getDocs(collection(client(null).db, 'events/membersOnly/attendees')));
    await allowed(getDocs(collection(client('member').db, 'events/membersOnly/attendees')));
  });

  it('shows private event attendees only to invitees, the organizer and admins', async () => {
    await denied(getDoc(doc(client(null).db, 'events/private/attendees/o1')));
    await denied(getDoc(doc(client('sneaky').db, 'events/private/attendees/o1')));
    await allowed(getDoc(doc(client('member').db, 'events/private/attendees/o1')));
    await allowed(getDoc(doc(client('admin').db, 'events/private/attendees/o1')));
  });
});

describe('members cannot forge payment on paid events', () => {
  it('allows booking an unpaid spot', async () => {
    await allowed(setDoc(doc(client('member').db, 'events/paid/attendees/new'), attendee('member')));
  });

  it('refuses a spot created as paid, with payment proof, as settled-free or with a price', async () => {
    const me = client('member').db;
    await denied(setDoc(doc(me, 'events/paid/attendees/a1'), attendee('member', { paymentStatus: 'paid' })));
    await denied(setDoc(doc(me, 'events/paid/attendees/a2'), attendee('member', { paymentTransactionId: 'fake' })));
    await denied(setDoc(doc(me, 'events/paid/attendees/a3'), attendee('member', { settledFree: true })));
    await denied(setDoc(doc(me, 'events/paid/attendees/a4'), attendee('member', { price: 0 })));
  });

  it('refuses flipping an unpaid spot to paid or adding payment proof later', async () => {
    const ref = doc(client('member').db, 'events/paid/attendees/m-unpaid');
    await denied(updateDoc(ref, { paymentStatus: 'paid' }));
    await denied(updateDoc(ref, { paymentTransactionId: 'fake' }));
    await denied(updateDoc(ref, { settledFree: true }));
    await denied(updateDoc(ref, { price: 0 }));
  });

  it('still allows the real member flows: Zelle submission and changing RSVP', async () => {
    const ref = doc(client('member').db, 'events/paid/attendees/m-unpaid');
    await allowed(updateDoc(ref, { paymentStatus: 'waiting_for_approval' }));
    await allowed(updateDoc(ref, { rsvpStatus: 'not-going' }));
  });

  it('lets members mark their own spot paid on free events', async () => {
    await allowed(setDoc(doc(client('member').db, 'events/free/attendees/f1'), attendee('member', { eventId: 'free', paymentStatus: 'paid' })));
  });

  it('lets the organizer and admins record payments', async () => {
    await allowed(updateDoc(doc(client('organizer').db, 'events/paid/attendees/m-unpaid'), { paymentStatus: 'paid' }));
    await allowed(updateDoc(doc(client('admin').db, 'events/paid/attendees/m-unpaid'), { price: 2500 }));
  });
});

describe('cancelling a spot follows the cancellation policy', () => {
  it('always allows removing an unpaid spot', async () => {
    await allowed(deleteDoc(doc(client('member').db, 'events/paid/attendees/m-unpaid')));
  });

  it('keeps a paid spot on a non-refundable event, but allows it where cancellation is allowed', async () => {
    await denied(deleteDoc(doc(client('member').db, 'events/paid/attendees/m-paid')));
    await allowed(deleteDoc(doc(client('member').db, 'events/refundable/attendees/m-paid')));
  });
});

// What the app writes when someone joins the waitlist (waitlistJoinFields in src/services/attendeeService.ts)
const joinedNow = () => ({ waitlistJoinedAt: serverTimestamp(), originalWaitlistJoinedAt: serverTimestamp(), waitlistPosition: null });

describe('nobody takes a seat the event does not have', () => {
  const free = (eventId: string, extra: Record<string, unknown> = {}) => attendee('member', { eventId, paymentStatus: 'paid', ...extra });

  it('refuses a member booking themselves or a family member as going on a full event', async () => {
    const me = client('member').db;
    await denied(setDoc(doc(me, 'events/fullFree/attendees/a1'), free('fullFree')));
    await denied(setDoc(doc(me, 'events/fullFree/attendees/a2'), free('fullFree', { attendeeType: 'family_member', relationship: 'child' })));
  });

  it('lets them join the waitlist of a full event, and book when a seat is free', async () => {
    const me = client('member').db;
    await allowed(setDoc(doc(me, 'events/fullFree/attendees/w1'), free('fullFree', { rsvpStatus: 'waitlisted', ...joinedNow() })));
    await allowed(setDoc(doc(me, 'events/openFree/attendees/g1'), free('openFree')));
  });

  it('stops moving yourself off the waitlist or back to going on a full event', async () => {
    const me = client('member').db;
    await denied(updateDoc(doc(me, 'events/fullFree/attendees/waiting'), { rsvpStatus: 'going' }));
    await denied(updateDoc(doc(me, 'events/fullFree/attendees/declined'), { rsvpStatus: 'going' }));
    await allowed(updateDoc(doc(me, 'events/openFree/attendees/waiting'), { rsvpStatus: 'going' }));
  });

  it('lets the organizer and admins overbook on purpose', async () => {
    await allowed(setDoc(doc(client('organizer').db, 'events/fullFree/attendees/o1'), attendee('organizer', { eventId: 'fullFree', paymentStatus: 'paid' })));
    await allowed(updateDoc(doc(client('admin').db, 'events/fullFree/attendees/waiting'), { rsvpStatus: 'going' }));
  });

  it('paid events: an unpaid spot is still allowed (the seat is checked when paying)', async () => {
    await allowed(setDoc(doc(client('member').db, 'events/fullPaid/attendees/u1'), attendee('member', { eventId: 'fullPaid' })));
  });

  it('events without a limit are never full', async () => {
    await allowed(setDoc(doc(client('member').db, 'events/noLimit/attendees/n1'), free('noLimit')));
  });
});

describe('nobody jumps the waitlist', () => {
  const waiting = (extra: Record<string, unknown> = {}) =>
    attendee('member', { eventId: 'fullFree', paymentStatus: 'paid', rsvpStatus: 'waitlisted', ...extra });

  it('joining records the time of the write; a backdated or missing join time is refused', async () => {
    const me = client('member').db;
    await denied(setDoc(doc(me, 'events/fullFree/attendees/early'), waiting({ waitlistJoinedAt: new Date('2026-01-01'), originalWaitlistJoinedAt: new Date('2026-01-01') })));
    await denied(setDoc(doc(me, 'events/fullFree/attendees/notime'), waiting()));
    await allowed(setDoc(doc(me, 'events/fullFree/attendees/fair'), waiting(joinedNow())));
  });

  it('members cannot set their own place in the queue, but can edit the rest of their booking', async () => {
    const me = client('member').db;
    await denied(updateDoc(doc(me, 'events/fullFree/attendees/waiting'), { waitlistPosition: 1 }));
    await denied(setDoc(doc(me, 'events/fullFree/attendees/first'), waiting({ ...joinedNow(), waitlistPosition: 1 })));
    await denied(updateDoc(doc(me, 'events/fullFree/attendees/waiting'), { originalWaitlistJoinedAt: new Date('2026-01-01') }));
    await allowed(updateDoc(doc(me, 'events/fullFree/attendees/waiting'), { name: 'Member Renamed' }));
  });

  it('rejoining starts at the back: an old place from an earlier stay must be cleared', async () => {
    const me = client('member').db;
    await adminDb.doc('events/fullFree/attendees/declined').update({ waitlistPosition: 1 });
    const { waitlistPosition: _drop, ...times } = joinedNow();
    await denied(updateDoc(doc(me, 'events/fullFree/attendees/declined'), { rsvpStatus: 'waitlisted', ...times }));
    await allowed(updateDoc(doc(me, 'events/fullFree/attendees/declined'), { rsvpStatus: 'waitlisted', ...joinedNow() }));
  });

  it('admins order the queue', async () => {
    await allowed(updateDoc(doc(client('admin').db, 'events/fullFree/attendees/waiting'), { waitlistPosition: 1 }));
  });
});

describe('deactivated accounts (Admin → Members)', () => {
  it('only the server deactivates or reactivates: not the member, and not an admin from the browser', async () => {
    await denied(updateDoc(doc(client('member').db, 'users/member'), { deactivatedAt: new Date() }));
    await denied(updateDoc(doc(client('gone').db, 'users/gone'), { status: 'approved' }));
    await denied(updateDoc(doc(client('admin').db, 'users/member'), { status: 'deactivated', updatedAt: new Date() }));
    await denied(updateDoc(doc(client('admin').db, 'users/gone'), { status: 'approved', approvedAt: new Date(), approvedBy: 'admin' }));
    await allowed(updateDoc(doc(client('admin').db, 'users/applicant'), { status: 'approved', approvedAt: new Date(), approvedBy: 'admin' }));
  });

  it('a deactivated member cannot delete their own profile (it is kept so they can be reactivated)', async () => {
    await denied(deleteDoc(doc(client('gone').db, 'users/gone')));
    await allowed(deleteDoc(doc(client('member').db, 'users/member')));
  });

  it('a deactivated member no longer counts as a member', async () => {
    await denied(getDoc(doc(client('gone').db, 'events/membersOnly/attendees/o1')));
    await allowed(getDoc(doc(client('member').db, 'events/membersOnly/attendees/o1')));
  });

  it('the account history is for admins to read, and only the server writes it', async () => {
    await allowed(getDoc(doc(client('admin').db, 'account_actions/a1')));
    await denied(getDoc(doc(client('member').db, 'account_actions/a1')));
    await denied(setDoc(doc(client('admin').db, 'account_actions/a2'), { userId: 'member', action: 'deleted' }));
  });
});

describe('members an admin blocked from RSVPs', () => {
  const going = (extra: Record<string, unknown> = {}) => attendee('blocked', { eventId: 'openFree', paymentStatus: 'paid', ...extra });

  it('cannot book or join a waitlist, but can still cancel', async () => {
    const me = client('blocked').db;
    await denied(setDoc(doc(me, 'events/openFree/attendees/b1'), going()));
    await denied(setDoc(doc(me, 'events/fullFree/attendees/b2'), going({ eventId: 'fullFree', rsvpStatus: 'waitlisted', ...joinedNow() })));
    await adminDb.doc('events/openFree/attendees/b3').set(going());
    await allowed(updateDoc(doc(me, 'events/openFree/attendees/b3'), { rsvpStatus: 'not-going' }));
    await allowed(setDoc(doc(client('member').db, 'events/openFree/attendees/m1'), attendee('member', { eventId: 'openFree', paymentStatus: 'paid' })));
  });

  it("admins can set a member's post approval setting", async () => {
    await allowed(updateDoc(doc(client('admin').db, 'users/member'), { moderationSettings: { requireApproval: true }, updatedAt: new Date() }));
    await denied(updateDoc(doc(client('member').db, 'users/organizer'), { moderationSettings: { requireApproval: false } }));
  });
});
