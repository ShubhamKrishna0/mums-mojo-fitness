import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { adminDb, clearFirestore, closeClients, PROJECT_ID } from './emulator';
import { recordConfirmedRsvp } from '../../functions/src/services/rsvpNotifications';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const unpaid = { userId: 'member', name: 'Test Member', attendeeType: 'primary', relationship: 'self', rsvpStatus: 'going', paymentStatus: 'unpaid' };
const paid = { ...unpaid, paymentStatus: 'paid', paymentTransactionId: 'tx' };
beforeEach(async () => {
  if (!PROJECT_ID.startsWith('demo-') || !process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Emulator required');
  await clearFirestore();
  await adminDb.doc('events/e').set({ title: 'Paid event', createdBy: 'organizer', pricing: { requiresPayment: true, adultPrice: 7900 } });
  await adminDb.doc('events/e/attendees/primary').set(unpaid);
});
afterAll(closeClients);

describe('confirmed RSVP notification transactions', () => {
  it('dry-runs cleanup without writes, then archives only linked legacy unconfirmed notifications', async () => {
    await adminDb.doc('events/e/attendees/paid').set(paid);
    await adminDb.doc('notifications/unpaid').set({ eventId: 'e', type: 'rsvp', rsvpStatus: 'going', attendeeId: 'primary', message: 'Premature RSVP' });
    await adminDb.doc('notifications/paid').set({ eventId: 'e', type: 'rsvp', rsvpStatus: 'going', attendeeId: 'paid' });
    await adminDb.doc('notifications/ambiguous').set({ eventId: 'e', type: 'rsvp', rsvpStatus: 'going', attendeeId: 'missing' });
    const args = [resolve('scripts/maintenance/repair-rsvp-notifications.mjs'), '--project', PROJECT_ID, '--event', 'e'];
    expect(execFileSync(process.execPath, args, { encoding: 'utf8', timeout: 15000 })).toContain('Would archive and remove unpaid');
    expect((await adminDb.collection('notifications').get()).size).toBe(3);
    expect((await adminDb.collection('notification_corrections').get()).empty).toBe(true);
    expect(execFileSync(process.execPath, [...args, '--apply'], { encoding: 'utf8', timeout: 15000 })).toContain('Archived and removed unpaid');
    expect((await adminDb.doc('notifications/unpaid').get()).exists).toBe(false);
    expect((await adminDb.collection('notifications').get()).size).toBe(2);
    expect((await adminDb.doc('notification_corrections/unpaid').get()).data().original.message).toBe('Premature RSVP');
    expect((await adminDb.doc('events/e/attendees/primary').get()).data().paymentStatus).toBe('unpaid');
  });
  it('does not announce an unpaid RSVP, but announces its later payment without another RSVP change', async () => {
    expect(await recordConfirmedRsvp(adminDb, 'e', 'primary', null, unpaid)).toBeUndefined();
    expect((await adminDb.collection('notifications').get()).empty).toBe(true);
    await adminDb.doc('events/e/attendees/primary').set(paid);
    const result = await recordConfirmedRsvp(adminDb, 'e', 'primary', unpaid, paid);
    expect(result?.created).toBe(true);
    expect(result?.notification.message).toBe('Test Member is going to Paid event!');
    expect((await adminDb.collection('notifications').get()).size).toBe(1);
    expect(await recordConfirmedRsvp(adminDb, 'e', 'primary', paid, { ...paid, updatedAt: new Date() })).toBeUndefined();
  });

  it('creates exactly one notification across simultaneous aliases and provider retries', async () => {
    await adminDb.doc('events/e/attendees/primary').set(paid);
    const results = await Promise.all([1, 2, 3].map(() => recordConfirmedRsvp(adminDb, 'e', 'primary', unpaid, paid)));
    expect(results.filter(result => result?.created)).toHaveLength(1);
    expect((await adminDb.collection('notifications').get()).size).toBe(1);
  });

  it('suppresses delayed payment triggers after cancellation or a payment reversal', async () => {
    await adminDb.doc('events/e/attendees/primary').set({ ...paid, rsvpStatus: 'not-going' });
    expect(await recordConfirmedRsvp(adminDb, 'e', 'primary', unpaid, paid)).toBeUndefined();
    await adminDb.doc('events/e/attendees/primary').set(unpaid);
    expect(await recordConfirmedRsvp(adminDb, 'e', 'primary', unpaid, paid)).toBeUndefined();
    expect((await adminDb.collection('notifications').get()).empty).toBe(true);
  });

  it('preserves free event RSVPs and sends no extra notification for family rows', async () => {
    await adminDb.doc('events/e').update({ pricing: { isFree: true } });
    expect((await recordConfirmedRsvp(adminDb, 'e', 'primary', null, unpaid))?.created).toBe(true);
    const child = { ...paid, attendeeType: 'family_member', relationship: 'child' };
    await adminDb.doc('events/e/attendees/child').set(child);
    expect(await recordConfirmedRsvp(adminDb, 'e', 'child', unpaid, child)).toBeUndefined();
    expect((await adminDb.collection('notifications').get()).size).toBe(1);
  });
});
