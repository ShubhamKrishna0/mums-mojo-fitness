import { createHash } from 'node:crypto';
import { FieldValue, Firestore } from 'firebase-admin/firestore';
import { isEventPaidOnline } from '../seatRules';

export function isPrimaryRsvp(attendee: any): boolean {
  return !!attendee && (!attendee.attendeeType || attendee.attendeeType === 'primary')
    && (!attendee.relationship || attendee.relationship === 'self');
}

/** A pending transfer, transaction ID, price or checkout reservation is not proof of payment. */
export function isConfirmedRsvp(pricing: any, attendee: any): boolean {
  return attendee?.rsvpStatus === 'going' && (!isEventPaidOnline(pricing)
    || attendee.paymentStatus === 'paid' || attendee.settledFree === true);
}

export const rsvpNotificationId = (eventId: string, attendeeId: string) => 'rsvp_confirmed_' +
  createHash('sha256').update(JSON.stringify([eventId, attendeeId])).digest('hex');

/** Both deployed trigger names and Firestore retries share this atomic, once-per-booking record. */
export async function recordConfirmedRsvp(db: Firestore, eventId: string, attendeeId: string, before: any, after: any) {
  if (!isPrimaryRsvp(after) || after.rsvpStatus !== 'going') return undefined;
  return db.runTransaction(async tx => {
    const eventRef = db.collection('events').doc(eventId);
    const event = (await tx.get(eventRef)).data();
    if (!event?.createdBy || !isConfirmedRsvp(event.pricing, after) || isConfirmedRsvp(event.pricing, before)) return undefined;
    // A delayed trigger must not announce a booking that was canceled/refunded in the meantime.
    const current = (await tx.get(eventRef.collection('attendees').doc(attendeeId))).data();
    if (!isPrimaryRsvp(current) || !isConfirmedRsvp(event.pricing, current) || !current?.userId) return undefined;
    const ref = db.collection('notifications').doc(rsvpNotificationId(eventId, attendeeId));
    const existing = await tx.get(ref);
    const user = (await tx.get(db.collection('users').doc(current.userId))).data();
    const attendeeName = current.name || user?.displayName || user?.firstName || user?.lastName || 'Member';
    const isEventCreator = event.createdBy === current.userId;
    const message = isEventCreator ? `You RSVP'd for ${event.title}!` : `${attendeeName} is going to ${event.title}!`;
    const notification = { userId: event.createdBy, message, eventId, read: false, type: 'rsvp',
      rsvpUserId: current.userId, rsvpStatus: 'going', attendeeId, attendeeName, isEventCreator,
      confirmationVersion: 'payment_confirmed_v1',
    };
    if (!existing.exists) tx.create(ref, { ...notification, createdAt: FieldValue.serverTimestamp() });
    return { created: !existing.exists, notification };
  });
}
