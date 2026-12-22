// Dry-run by default. Requires ADC access and a Functions build; never changes payments or bookings.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const require = createRequire(resolve('functions/package.json'));
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue, FieldPath } = require('firebase-admin/firestore');
const { isEventPaidOnline } = require('./lib/seatRules.js');
const args = process.argv.slice(2);
const value = flag => args[args.indexOf(flag) + 1];
const project = args.includes('--project') ? value('--project') : '';
const eventId = args.includes('--event') ? value('--event') : '';
const apply = args.includes('--apply');
const allowedProject = (Boolean(project) && project === process.env.RSVP_REPAIR_PROJECT_ID)
  || (Boolean(process.env.FIRESTORE_EMULATOR_HOST) && project.startsWith('demo-'));
if (!allowedProject || !eventId || eventId.includes('/')) {
  throw new Error('Required: --project PROJECT_ID --event EVENT_ID [--apply]. Set RSVP_REPAIR_PROJECT_ID for a hosted project.');
}
initializeApp({ projectId: project });
const db = getFirestore();
const eventRef = db.collection('events').doc(eventId);
let cursor;
let corrected = 0;
do {
  let query = db.collection('notifications').where('eventId', '==', eventId).orderBy(FieldPath.documentId()).limit(100);
  if (cursor) query = query.startAfter(cursor);
  const page = await query.get();
  if (page.empty) break;
  for (const snapshot of page.docs) {
    const result = await db.runTransaction(async tx => {
      const notification = (await tx.get(snapshot.ref)).data();
      const event = (await tx.get(eventRef)).data();
      if (!notification || notification.type !== 'rsvp' || notification.rsvpStatus !== 'going' || notification.confirmationVersion || !isEventPaidOnline(event?.pricing)
        || typeof notification.attendeeId !== 'string' || !notification.attendeeId || notification.attendeeId.includes('/')) return false;
      const attendee = (await tx.get(eventRef.collection('attendees').doc(notification.attendeeId))).data();
      if (!attendee || attendee.settledFree === true || attendee.paidAt
        || !['unpaid', 'pending', 'waiting_for_approval', 'failed'].includes(attendee.paymentStatus || 'unpaid')) return false;
      if (apply) {
        tx.set(db.collection('notification_corrections').doc(snapshot.id), { original: notification,
          reason: 'legacy_paid_event_rsvp_without_confirmed_payment', correctedAt: FieldValue.serverTimestamp() });
        tx.delete(snapshot.ref);
      }
      return true;
    });
    if (result) { corrected++; console.log(`${apply ? 'Archived and removed' : 'Would archive and remove'} ${snapshot.id}`); }
  }
  cursor = page.docs.at(-1);
} while (cursor);
console.log(`${apply ? 'Applied' : 'Dry run'}: ${corrected} unconfirmed legacy RSVP notifications for ${eventId}.`);
await db.terminate();
