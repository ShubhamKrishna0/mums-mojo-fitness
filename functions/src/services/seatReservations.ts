import { createHash } from 'node:crypto';
import { FieldValue, Firestore, Timestamp } from 'firebase-admin/firestore';
import { countConfirmedAttendees, isEventPaidOnline } from '../seatRules';

export const CHECKOUT_HOLD_MS = 30 * 60_000;
export const PROMOTION_HOLD_MS = 24 * 60 * 60_000;
export const promotionReservationId = (eventId: string, ids: string[]) => 'promotion_' + createHash('sha256')
  .update(JSON.stringify([eventId, [...ids].sort()])).digest('hex');

export function reservedSeats(attendees: any[], reservations: any[], excludeId?: string): number {
  const confirmed = new Set(attendees.filter(a => a.rsvpStatus === 'going' &&
    (a.paymentStatus === 'paid' || a.paymentTransactionId || a.settledFree === true || a.price === 0)).map(a => a.id));
  const held = new Set<string>();
  for (const r of reservations) if (r.status === 'active' && r.id !== excludeId) {
    for (const id of r.attendeeIds || []) if (!confirmed.has(id)) held.add(id);
  }
  return held.size;
}

export async function reserveCheckoutSeats(db: Firestore, input: {
  eventId: string; userId: string; attendeeIds: string[]; transactionId: string; paymentIntentId?: string;
}): Promise<void> {
  if (!input.attendeeIds.length || input.attendeeIds.length > 100 || new Set(input.attendeeIds).size !== input.attendeeIds.length) {
    throw new Error('Invalid checkout attendee selection');
  }
  const eventRef = db.collection('events').doc(input.eventId);
  const holdRef = db.collection('seat_reservations').doc(input.transactionId);
  await db.runTransaction(async tx => {
    const eventSnap = await tx.get(eventRef);
    const attendeesSnap = await tx.get(eventRef.collection('attendees'));
    const reservationsSnap = await tx.get(db.collection('seat_reservations').where('eventId', '==', input.eventId));
    if (!eventSnap.exists) throw new Error('Event not found');
    const event = eventSnap.data()!;
    if (event.status && event.status !== 'scheduled') throw new Error('Event is not accepting bookings');
    if (!isEventPaidOnline(event.pricing)) return;
    const attendees = attendeesSnap.docs.map(d => ({ id: d.id, ...d.data() } as any));
    const selected = attendees.filter(a => input.attendeeIds.includes(a.id));
    if (selected.length !== input.attendeeIds.length || selected.some(a => a.userId !== input.userId || a.rsvpStatus !== 'going'
      || a.paymentStatus === 'paid' || a.paymentTransactionId)) throw new Error('Booking changed. Refresh before paying.');
    const reservations = reservationsSnap.docs.map(d => ({ id: d.id, ...d.data() } as any));
    const overlaps = reservations.filter(r => r.status === 'active' && r.id !== input.transactionId
      && r.attendeeIds.some((id: string) => input.attendeeIds.includes(id)));
    if (overlaps.some(r => r.source !== 'promotion' || r.userId !== input.userId)) {
      throw new Error('A checkout is already in progress. Finish or cancel it before starting another.');
    }
    // Promotion offers for these attendees transfer into checkout; no second reservation is charged.
    const remaining = reservations.filter(r => r.id !== input.transactionId).map(r => ({ ...r,
      attendeeIds: overlaps.includes(r) ? r.attendeeIds.filter((id: string) => !input.attendeeIds.includes(id)) : r.attendeeIds,
    }));
    const held = reservedSeats(attendees, remaining);
    const max = Number(event.maxAttendees || 0);
    const available = max > 0 ? Math.max(0, max - countConfirmedAttendees(event.pricing, attendees) - held) : Infinity;
    const needsSeat = selected.filter(a => !a.settledFree && a.price !== 0).length;
    if (needsSeat > available) throw new Error('This event is full or the remaining seats are reserved in another checkout.');
    for (const r of overlaps) {
      const ids = r.attendeeIds.filter((id: string) => !input.attendeeIds.includes(id));
      tx.update(db.collection('seat_reservations').doc(r.id), { attendeeIds: ids,
        ...(ids.length ? {} : { status: 'transferred', expiresAt: FieldValue.delete() }) });
    }
    tx.set(holdRef, { ...input, source: input.paymentIntentId ? 'checkout' : 'zelle', status: 'active',
      createdAt: Timestamp.now(), expiresAt: Timestamp.fromMillis(Date.now() + (input.paymentIntentId ? CHECKOUT_HOLD_MS : PROMOTION_HOLD_MS)),
    });
    tx.update(db.collection('payment_transactions').doc(input.transactionId), { seatReservationId: input.transactionId,
      ...(input.paymentIntentId ? { stripePaymentIntentId: input.paymentIntentId } : {}) });
    tx.update(eventRef, { reservedSeatCount: held + needsSeat, seatReservationUpdatedAt: Timestamp.now() });
  });
}

/** Releasing is safe only after settlement, or provider-confirmed cancellation. */
export async function releaseCheckoutSeats(db: Firestore, transactionId: string, outcome: 'settled' | 'canceled'): Promise<void> {
  const ref = db.collection('seat_reservations').doc(transactionId);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const hold = snap.data();
    if (!hold || hold.status !== 'active') return;
    const eventRef = db.collection('events').doc(hold.eventId);
    const event = await tx.get(eventRef);
    const attendees = await tx.get(eventRef.collection('attendees'));
    const allHolds = await tx.get(db.collection('seat_reservations').where('eventId', '==', hold.eventId));
    tx.update(ref, { status: outcome, expiresAt: FieldValue.delete(), completedAt: Timestamp.now() });
    if (event.exists) tx.update(eventRef, { reservedSeatCount: reservedSeats(
      attendees.docs.map(d => ({ id: d.id, ...d.data() })), allHolds.docs.map(d => ({ id: d.id, ...d.data() })), transactionId),
      seatReservationUpdatedAt: Timestamp.now() });
  });
}

/** Refreshes reuse the same live intent; a second intent is never exposed for a reserved party. */
export async function resumeCheckout(db: Firestore, stripe: any, input: {
  eventId: string; userId: string; attendeeIds: string[]; amount: number; currency: string; method?: 'zelle';
}): Promise<any | undefined> {
  const holds = await db.collection('seat_reservations').where('eventId', '==', input.eventId).get();
  const hold = holds.docs.map(d => ({ id: d.id, ...d.data() } as any)).find(r => r.status === 'active'
    && r.source === (input.method === 'zelle' ? 'zelle' : 'checkout') && r.userId === input.userId && r.attendeeIds.length === input.attendeeIds.length
    && r.attendeeIds.every((id: string) => input.attendeeIds.includes(id)));
  if (!hold) return undefined;
  const transaction = (await db.collection('payment_transactions').doc(hold.transactionId).get()).data();
  if (!transaction || transaction.amount !== input.amount || transaction.currency.toLowerCase() !== input.currency.toLowerCase()) {
    throw new Error('An earlier checkout has different pricing. Cancel it before starting another.');
  }
  if (input.method === 'zelle') return { transactionId: hold.transactionId, amount: transaction.amount,
    currency: transaction.currency, instructions: transaction.zelleInstructions };
  const intent = await stripe.paymentIntents.retrieve(hold.paymentIntentId);
  if (intent.id !== hold.paymentIntentId || intent.amount !== transaction.amount || intent.currency.toLowerCase() !== transaction.currency.toLowerCase()) {
    throw new Error('Payment details changed. Contact the organizer before retrying.');
  }
  if (intent.status === 'canceled') { await releaseCheckoutSeats(db, hold.transactionId, 'canceled'); return undefined; }
  if (intent.status === 'succeeded') throw new Error('Payment has completed. Refresh to view your booking.');
  return { clientSecret: intent.client_secret, paymentIntentId: intent.id, amount: intent.amount,
    currency: intent.currency, transactionId: hold.transactionId };
}

/** Bounded reconciliation: never release an intent that could still succeed (including bank payments). */
export async function reconcileSeatReservations(db: Firestore, stripe: any): Promise<void> {
  const due = await db.collection('seat_reservations').where('expiresAt', '<=', Timestamp.now()).limit(25).get();
  for (const doc of due.docs) {
    const hold = doc.data();
    if (hold.status !== 'active') continue;
    const updateActive = (data: Record<string, any>) => db.runTransaction(async tx => {
      const current = (await tx.get(doc.ref)).data();
      if (current?.status === 'active' && current.source === hold.source && current.paymentIntentId === hold.paymentIntentId) tx.update(doc.ref, data);
    });
    try {
      if (hold.source === 'promotion') {
        await db.runTransaction(async tx => {
          const current = (await tx.get(doc.ref)).data();
          const refs = (current?.attendeeIds || []).map((id: string) => db.collection('events').doc(hold.eventId).collection('attendees').doc(id));
          const attendees = refs.length ? await tx.getAll(...refs) : [];
          if (current?.status !== 'active' || current.source !== 'promotion' || current.expiresAt?.toMillis() > Date.now()) return;
          for (const a of attendees) if (a.exists && (a.data() as any)?.paymentStatus !== 'paid' && !(a.data() as any)?.paymentTransactionId) {
            tx.update(a.ref, { rsvpStatus: 'not-going', status: 'not-going', promotionExpiredAt: Timestamp.now() });
          }
          tx.update(doc.ref, { status: 'canceled', expiresAt: FieldValue.delete() });
        });
        continue;
      }
      if (hold.source === 'zelle') {
        await updateActive({ requiresReview: true, expiresAt: FieldValue.delete() });
        console.error('Zelle seat reservation requires organizer review', { reservationId: doc.id }); continue;
      }
      let intent = await stripe.paymentIntents.retrieve(hold.paymentIntentId);
      if (['requires_payment_method', 'requires_confirmation', 'requires_action'].includes(intent.status)) {
        intent = await stripe.paymentIntents.cancel(intent.id);
      }
      if (intent.status === 'canceled') {
        await releaseCheckoutSeats(db, doc.id, 'canceled');
      } else if (intent.status === 'succeeded') {
        // Preserve reservation until the webhook atomically confirms the attendees.
        const transaction = (await db.collection('payment_transactions').doc(doc.id).get()).data();
        if (transaction?.status === 'paid') await releaseCheckoutSeats(db, doc.id, 'settled');
        else await updateActive({ requiresReview: true, expiresAt: FieldValue.delete() });
      } else {
        const checks = (hold.reconcileChecks || 0) + 1;
        await updateActive({ reconcileChecks: checks,
          ...(checks >= 120 ? { requiresReview: true, expiresAt: FieldValue.delete() }
            : { expiresAt: Timestamp.fromMillis(Date.now() + 6 * 60 * 60_000) }) });
      }
    } catch {
      const checks = (hold.reconcileChecks || 0) + 1;
      await updateActive({ reconcileChecks: checks,
        ...(checks >= 120 ? { requiresReview: true, expiresAt: FieldValue.delete() }
          : { expiresAt: Timestamp.fromMillis(Date.now() + 6 * 60 * 60_000) }) });
      console.error('Seat reservation reconciliation requires attention', { reservationId: doc.id });
    }
  }
}
