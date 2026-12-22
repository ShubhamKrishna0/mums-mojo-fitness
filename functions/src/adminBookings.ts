import * as admin from 'firebase-admin';
import { CallableRequest, HttpsError, onCall } from 'firebase-functions/v2/https';
import { ensureAdmin } from './utils/admin';

const db = admin.firestore();

/**
 * What can be refunded for a recorded payment: ticket + event support. The card processing fee is
 * kept by Stripe. Mirrors PaymentService.summarizeTransaction in the web app.
 */
export function refundableCents(tx: FirebaseFirestore.DocumentData): number {
  const amount = Number(tx.amount) || 0;
  const lines: any[] = tx.metadata?.breakdown || [];
  const tickets = lines.reduce((sum, l) => sum + (l.ticketPrice ?? l.price ?? 0), 0);
  const hasSupport = lines.some((l) => typeof l.eventSupport === 'number');
  const net = tx.method === 'card' ? Math.round(amount * 0.971 - 30) : amount;
  const support = hasSupport ? lines.reduce((sum, l) => sum + (l.eventSupport || 0), 0) : Math.max(0, net - tickets);
  return Math.min(amount, tickets + support);
}

export interface CancelledBooking {
  removedAttendees: number;
  cancelledPayments: number;
  refundDueCents: number;
  refundedCents: number;
}

/**
 * Admin cancels a family's booking in one step:
 * 1. removes every attendee of that family for the event (triggers recount, mirror and waitlist promotion),
 * 2. marks the Excel tracking record cancelled and keeps the payment history,
 * 3. marks only PAID payments cancelled with a refund pending, or refunded when the admin has already
 *    returned the money in Stripe/Zelle. Failed or abandoned payment attempts are left alone.
 * All writes commit together, so a booking is never left half-cancelled.
 */
export const adminCancelBooking = onCall(
  { region: 'us-east1' },
  async (request: CallableRequest<{ eventId: string; userId: string; alreadyRefunded?: boolean; note?: string }>) => {
    await ensureAdmin(request.auth);
    const { eventId, userId, alreadyRefunded = false, note } = request.data || ({} as any);
    if (!eventId || !userId) {
      throw new HttpsError('invalid-argument', 'eventId and userId are required');
    }
    return cancelFamilyBooking(eventId, userId, request.auth!.uid, { alreadyRefunded, note });
  }
);

/** The cancellation itself; also used when an account is deactivated or deleted (adminAccounts.ts). */
export async function cancelFamilyBooking(
  eventId: string,
  userId: string,
  adminId: string,
  { alreadyRefunded = false, note }: { alreadyRefunded?: boolean; note?: string } = {}
): Promise<CancelledBooking> {
  const eventRef = db.collection('events').doc(eventId);
  const [eventSnap, attendeesSnap, paidTxSnap, rsvpSnap] = await Promise.all([
    eventRef.get(),
    eventRef.collection('attendees').where('userId', '==', userId).get(),
    db.collection('payment_transactions').where('eventId', '==', eventId).where('userId', '==', userId).where('status', '==', 'paid').get(),
    eventRef.collection('rsvps').doc(userId).get(),
  ]);
  if (!eventSnap.exists) {
    throw new HttpsError('not-found', 'Event not found');
  }
  if (attendeesSnap.empty && paidTxSnap.empty) {
    throw new HttpsError('failed-precondition', 'This family has no active booking for the event');
  }

  const now = admin.firestore.FieldValue.serverTimestamp();
  const batch = db.batch();

  attendeesSnap.docs.forEach((d) => batch.delete(d.ref));

  let refundDue = 0;
  let refundedNow = 0;
  const cancelledTxIds: string[] = [];
  paidTxSnap.docs.forEach((d) => {
    const refundable = refundableCents(d.data());
    cancelledTxIds.push(d.id);
    const update: Record<string, unknown> = {
      status: 'cancelled',
      cancelledAt: now,
      cancelledBy: adminId,
      updatedAt: now,
    };
    if (alreadyRefunded) {
      Object.assign(update, { refundStatus: 'full', refundedAmount: refundable, refundedAt: now, refundedBy: adminId });
      refundedNow += refundable;
    } else {
      Object.assign(update, { refundStatus: 'requested', refundRequestedAt: now });
      refundDue += refundable;
    }
    if (note) update.adminNote = String(note).slice(0, 500);
    batch.update(d.ref, update);
  });

  const previous: any[] = rsvpSnap.exists ? rsvpSnap.data()?.previousTransactions || [] : [];
  const cancelledAtIso = new Date().toISOString();
  const history = [
    ...previous,
    ...cancelledTxIds
      .filter((id) => !previous.some((p) => p.transactionId === id))
      .map((transactionId) => ({ transactionId, cancelledAt: cancelledAtIso, cancelledBy: 'admin' })),
  ];
  const primary = attendeesSnap.docs.find((d) => d.data().attendeeType === 'primary' || d.data().relationship === 'self');
  batch.set(
    rsvpSnap.ref,
    {
      eventId,
      userId,
      status: 'cancelled',
      rsvpStatus: 'cancelled',
      currentPaidAmount: 0,
      totalPaidCents: 0,
      cancelledAt: now,
      cancelledBy: adminId,
      updatedAt: now,
      previousTransactions: history,
      ...(primary ? { userName: primary.data().name || 'Member' } : {}),
    },
    { merge: true }
  );

  await batch.commit();
  console.log(`🛑 adminCancelBooking: event ${eventId}, user ${userId} by ${adminId}: ${attendeesSnap.size} attendees, ${cancelledTxIds.length} payments`);

  return {
    removedAttendees: attendeesSnap.size,
    cancelledPayments: cancelledTxIds.length,
    refundDueCents: refundDue,
    refundedCents: refundedNow,
  };
}
