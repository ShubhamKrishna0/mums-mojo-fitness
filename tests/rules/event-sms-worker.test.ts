import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminDb, clearFirestore, closeClients, PROJECT_ID } from './emulator';
vi.mock('../../functions/src/utils/notificationSettings', () => ({ getNotificationSettings: vi.fn(async () => ({
  eventCreatedSms: true, eventReminderSms: true, eventReminders: true, eventRsvpSms: false, eventRsvp: true,
})) }));
vi.mock('../../functions/src/services/eventSmsTransport', () => ({
  sendEventSms: vi.fn(async () => ({ outcome: 'accepted', provider: 'telnyx', id: 'mock-message' })),
  getEventSmsDelivery: vi.fn(async () => 'delivered'),
}));
import { dispatchEventSms, enqueueEventAnnouncement, enqueueEventSms, eventSmsId } from '../../functions/src/services/eventSmsQueue';
import { getEventSmsDelivery, sendEventSms } from '../../functions/src/services/eventSmsTransport';

beforeEach(async () => {
  if (!PROJECT_ID.startsWith('demo-') || !process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Emulator-only tests');
  vi.clearAllMocks();
  await clearFirestore();
  await adminDb.doc('events/test').set({ title: 'Test event', visibility: 'public', status: 'scheduled',
    startAt: new Date(Date.now() + 4 * 864e5), timezone: 'UTC' });
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-14T12:00:00Z'));
  await adminDb.doc('users/test').set({ status: 'approved', phoneNumber: '+12025550123' });
});
afterAll(async () => { vi.restoreAllMocks(); await closeClients(); });

describe('event SMS real Firestore transactions', () => {
  it('sends new work despite a delivery backlog larger than the old shared query limit', async () => {
    const batch = adminDb.batch();
    for (let i = 0; i < 250; i++) batch.set(adminDb.doc(`event_sms_queue/poll-${i}`), {
      status: 'accepted', provider: 'telnyx', providerId: 'mock-message', workAt: new Date(0),
    });
    await batch.commit();
    await enqueueEventSms(adminDb, { eventId: 'test', userId: 'test', kind: 'announcement' });
    await dispatchEventSms(adminDb);
    expect(sendEventSms).toHaveBeenCalledTimes(1);
    expect(getEventSmsDelivery).toHaveBeenCalledTimes(25);
  });
  it('allows only one concurrent worker to send a retried trigger message', async () => {
    const item = { eventId: 'test', userId: 'test', kind: 'announcement' as const };
    await Promise.all([enqueueEventSms(adminDb, item), enqueueEventSms(adminDb, item)]);
    await Promise.all([dispatchEventSms(adminDb), dispatchEventSms(adminDb), dispatchEventSms(adminDb)]);
    expect(sendEventSms).toHaveBeenCalledTimes(1);
    const ref = adminDb.doc(`event_sms_queue/${eventSmsId('test', 'test', 'announcement')}`);
    const accepted = (await ref.get()).data();
    expect(accepted.status).toBe('accepted');
    await ref.update({ workAt: new Date(0) });
    await dispatchEventSms(adminDb);
    const delivered = (await ref.get()).data();
    expect(delivered.status).toBe('delivered');
    expect(delivered.workAt).toBeUndefined();
    expect(sendEventSms).toHaveBeenCalledTimes(1);
  });

  it('expands a durable campaign using the real document-ID cursor without duplicate recipients', async () => {
    await enqueueEventAnnouncement(adminDb, 'test', { visibility: 'public', startAt: new Date(Date.now() + 4 * 864e5) });
    await dispatchEventSms(adminDb);
    expect(sendEventSms).toHaveBeenCalledTimes(1);
    expect((await adminDb.collection('event_sms_campaigns').get()).docs[0].data().status).toBe('queued');
    await dispatchEventSms(adminDb);
    expect(sendEventSms).toHaveBeenCalledTimes(1);
  });
});
