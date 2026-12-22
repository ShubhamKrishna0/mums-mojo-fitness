import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminDb, clearFirestore, closeClients, PROJECT_ID } from './emulator';
import { reserveCheckoutSeats, releaseCheckoutSeats, resumeCheckout, reconcileSeatReservations, reservedSeats } from '../../functions/src/services/seatReservations';
import { triggerAutomaticPromotions } from '../../functions/src/autoPromotionService';

const checkout = (userId: string, attendeeId: string, transactionId: string) => ({
  eventId: 'paid', userId, attendeeIds: [attendeeId], transactionId, paymentIntentId: `pi_${transactionId}`,
});
beforeEach(async () => {
  if (!PROJECT_ID.startsWith('demo-') || !process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Emulator required');
  await clearFirestore();
  await adminDb.doc('events/paid').set({ title: 'Test', maxAttendees: 1, status: 'scheduled',
    startAt: new Date(Date.now() + 864e5), pricing: { requiresPayment: true, adultPrice: 7900 } });
  for (const user of ['a', 'b']) {
    await adminDb.doc(`events/paid/attendees/${user}`).set({ userId: user, rsvpStatus: 'going', paymentStatus: 'unpaid' });
    await adminDb.doc(`payment_transactions/${user}`).set({ userId: user, eventId: 'paid', status: 'pending', amount: 7900, currency: 'usd' });
  }
});
afterAll(closeClients);

describe('server seat reservations', () => {
  it('refuses to resume an intent whose provider amount differs from the stored checkout', async () => {
    await reserveCheckoutSeats(adminDb, checkout('a', 'a', 'a'));
    await expect(resumeCheckout(adminDb, { paymentIntents: { retrieve: async () => ({
      id: 'pi_a', amount: 1, currency: 'usd', status: 'requires_payment_method',
    }) } }, { eventId: 'paid', userId: 'a', attendeeIds: ['a'], amount: 7900, currency: 'usd' })).rejects.toThrow('details changed');
    expect((await adminDb.doc('seat_reservations/a').get()).data().status).toBe('active');
  });
  it('allows only one simultaneous buyer to reserve the last seat', async () => {
    const results = await Promise.allSettled([reserveCheckoutSeats(adminDb, checkout('a', 'a', 'a')),
      reserveCheckoutSeats(adminDb, checkout('b', 'b', 'b'))]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect((await adminDb.collection('seat_reservations').get()).size).toBe(1);
    expect((await adminDb.doc('events/paid').get()).data().reservedSeatCount).toBe(1);
  });

  it('rejects somebody else’s attendee and duplicate IDs without creating reservations', async () => {
    await expect(reserveCheckoutSeats(adminDb, checkout('a', 'b', 'a'))).rejects.toThrow('Booking changed');
    await expect(reserveCheckoutSeats(adminDb, { ...checkout('a', 'a', 'a'), attendeeIds: ['a', 'a'] })).rejects.toThrow('Invalid');
    expect((await adminDb.collection('seat_reservations').get()).size).toBe(0);
  });

  it('returns the existing intent on refresh rather than creating another checkout', async () => {
    await reserveCheckoutSeats(adminDb, checkout('a', 'a', 'a'));
    const stripe = { paymentIntents: { retrieve: vi.fn(async () => ({ id: 'pi_a', client_secret: 'fake_secret', amount: 7900, currency: 'usd', status: 'requires_payment_method' })) } };
    const resumed = await resumeCheckout(adminDb, stripe, { eventId: 'paid', userId: 'a', attendeeIds: ['a'], amount: 7900, currency: 'usd' });
    expect(resumed).toMatchObject({ transactionId: 'a', paymentIntentId: 'pi_a' });
    expect(stripe.paymentIntents.retrieve).toHaveBeenCalledTimes(1);
  });

  it('refuses a second overlapping checkout and different pricing on refresh', async () => {
    await reserveCheckoutSeats(adminDb, checkout('a', 'a', 'a'));
    await adminDb.doc('payment_transactions/other').set({ amount: 7900 });
    await expect(reserveCheckoutSeats(adminDb, checkout('a', 'a', 'other'))).rejects.toThrow('already in progress');
    await expect(resumeCheckout(adminDb, {}, { eventId: 'paid', userId: 'a', attendeeIds: ['a'], amount: 8000, currency: 'usd' })).rejects.toThrow('different pricing');
  });

  it('transfers a paid waitlist offer to its own checkout without taking two seats', async () => {
    await adminDb.doc('seat_reservations/offer').set({ eventId: 'paid', userId: 'a', attendeeIds: ['a'], source: 'promotion', status: 'active' });
    await expect(reserveCheckoutSeats(adminDb, checkout('b', 'b', 'b'))).rejects.toThrow('full');
    await reserveCheckoutSeats(adminDb, checkout('a', 'a', 'a'));
    expect((await adminDb.doc('seat_reservations/offer').get()).data().status).toBe('transferred');
    expect((await adminDb.doc('events/paid').get()).data().reservedSeatCount).toBe(1);
  });

  it('counts paid seats once while the webhook and reservation reconciliation overlap', async () => {
    await reserveCheckoutSeats(adminDb, checkout('a', 'a', 'a'));
    await adminDb.doc('events/paid/attendees/a').update({ paymentStatus: 'paid', paymentTransactionId: 'a' });
    const attendees = (await adminDb.collection('events/paid/attendees').get()).docs.map((d: any) => ({ id: d.id, ...d.data() }));
    const reservations = (await adminDb.collection('seat_reservations').get()).docs.map((d: any) => ({ id: d.id, ...d.data() }));
    expect(reservedSeats(attendees, reservations)).toBe(0);
    await expect(reserveCheckoutSeats(adminDb, checkout('b', 'b', 'b'))).rejects.toThrow('full');
    await releaseCheckoutSeats(adminDb, 'a', 'settled');
    expect((await adminDb.doc('events/paid').get()).data().reservedSeatCount).toBe(0);
  });

  it('cancels an abandoned unconfirmed intent before releasing its seat', async () => {
    await reserveCheckoutSeats(adminDb, checkout('a', 'a', 'a'));
    await adminDb.doc('seat_reservations/a').update({ expiresAt: new Date(0) });
    const stripe = { paymentIntents: { retrieve: vi.fn(async () => ({ id: 'pi_a', status: 'requires_payment_method' })),
      cancel: vi.fn(async () => ({ id: 'pi_a', status: 'canceled' })) } };
    await reconcileSeatReservations(adminDb, stripe);
    expect(stripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_a');
    expect((await adminDb.doc('seat_reservations/a').get()).data().status).toBe('canceled');
    await reserveCheckoutSeats(adminDb, checkout('b', 'b', 'b'));
  });

  it.each(['processing', 'requires_capture'])('retains a %s payment reservation rather than reselling the seat', async status => {
    await reserveCheckoutSeats(adminDb, checkout('a', 'a', 'a'));
    await adminDb.doc('seat_reservations/a').update({ expiresAt: new Date(0) });
    const stripe = { paymentIntents: { retrieve: vi.fn(async () => ({ id: 'pi_a', status })), cancel: vi.fn() } };
    await reconcileSeatReservations(adminDb, stripe);
    expect(stripe.paymentIntents.cancel).not.toHaveBeenCalled();
    expect((await adminDb.doc('seat_reservations/a').get()).data().status).toBe('active');
    await expect(reserveCheckoutSeats(adminDb, checkout('b', 'b', 'b'))).rejects.toThrow('full');
  });

  it('keeps seats held when provider cancellation is ambiguous', async () => {
    await reserveCheckoutSeats(adminDb, checkout('a', 'a', 'a'));
    await adminDb.doc('seat_reservations/a').update({ expiresAt: new Date(0) });
    await reconcileSeatReservations(adminDb, { paymentIntents: { retrieve: async () => ({ id: 'pi_a', status: 'requires_payment_method' }),
      cancel: async () => { throw new Error('network interruption'); } } });
    expect((await adminDb.doc('seat_reservations/a').get()).data().status).toBe('active');
  });

  it('retains a successful intent until webhook settlement and bounds unresolved reconciliation', async () => {
    await reserveCheckoutSeats(adminDb, checkout('a', 'a', 'a'));
    await adminDb.doc('seat_reservations/a').update({ expiresAt: new Date(0), reconcileChecks: 119 });
    await reconcileSeatReservations(adminDb, { paymentIntents: { retrieve: async () => ({ id: 'pi_a', status: 'succeeded' }) } });
    const record = (await adminDb.doc('seat_reservations/a').get()).data();
    expect(record.status).toBe('active'); expect(record.requiresReview).toBe(true); expect(record.expiresAt).toBeUndefined();
  });

  it('does not release external Zelle transfers automatically', async () => {
    const { paymentIntentId, ...zelle } = checkout('a', 'a', 'a');
    await reserveCheckoutSeats(adminDb, zelle);
    await adminDb.doc('seat_reservations/a').update({ expiresAt: new Date(0) });
    const stripe = { paymentIntents: { retrieve: vi.fn() } };
    await reconcileSeatReservations(adminDb, stripe);
    expect(stripe.paymentIntents.retrieve).not.toHaveBeenCalled();
    expect((await adminDb.doc('seat_reservations/a').get()).data().requiresReview).toBe(true);
  });

  it('does not offer a seat already held by a checkout to a waitlisted household', async () => {
    await reserveCheckoutSeats(adminDb, checkout('a', 'a', 'a'));
    await adminDb.doc('events/paid/attendees/b').update({ rsvpStatus: 'waitlisted', name: 'B' });
    const result = await triggerAutomaticPromotions('paid');
    expect(result.promotionsCount).toBe(0);
    expect((await adminDb.doc('events/paid/attendees/b').get()).data().rsvpStatus).toBe('waitlisted');
  });

  it('reserves only one paid waitlist offer across simultaneous promotion triggers', async () => {
    for (const user of ['a', 'b']) await adminDb.doc(`events/paid/attendees/${user}`).update({
      rsvpStatus: 'waitlisted', name: user, waitlistPosition: user === 'a' ? 1 : 2,
    });
    const results = await Promise.all([triggerAutomaticPromotions('paid'), triggerAutomaticPromotions('paid')]);
    expect(results.reduce((n, r) => n + r.promotionsCount, 0)).toBe(1);
    expect((await adminDb.collection('seat_reservations').get()).size).toBe(1);
    expect((await adminDb.doc('events/paid/attendees/b').get()).data().rsvpStatus).toBe('waitlisted');
  });
});
