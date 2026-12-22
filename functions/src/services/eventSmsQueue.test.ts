import { FieldValue, Timestamp } from 'firebase-admin/firestore';
jest.mock('../utils/notificationSettings', () => ({ getNotificationSettings: jest.fn() }));
jest.mock('./eventSmsTransport', () => ({ sendEventSms: jest.fn(), getEventSmsDelivery: jest.fn() }));
import { getNotificationSettings } from '../utils/notificationSettings';
import { getEventSmsDelivery, sendEventSms } from './eventSmsTransport';
import { dispatchEventSms, enqueueEventAnnouncement, enqueueEventSms, eventSmsId, EVENT_SMS_POLL_LIMIT, EVENT_SMS_RUN_LIMIT,
  expandEventSmsCampaign, isCommunityEvent, quietHoursDelay, shouldAnnouncePublication, smsEligible, smsPhone } from './eventSmsQueue';

// Serialize transactions like Firestore, including conditional creates and lease ownership.
function memoryDb() {
  const records = new Map<string, any>();
  let tail: Promise<any> = Promise.resolve();
  const patch = (key: string, data: any) => {
    const current = { ...records.get(key) };
    for (const [field, value] of Object.entries(data)) {
      if ((value as any)?.isEqual?.(FieldValue.delete())) delete current[field]; else current[field] = value;
    }
    records.set(key, current);
  };
  const snapshot = (ref: any) => ({ id: ref.id, ref, exists: records.has(ref.path), data: () => records.get(ref.path) });
  const reference = (path: string): any => ({ path, id: path.split('/').pop(),
    get: async () => snapshot(reference(path)),
    set: async (data: any, options?: any) => options?.merge ? patch(path, data) : records.set(path, data),
    collection: (name: string) => query(`${path}/${name}`),
  });
  const query = (path: string, filters: any[] = [], count = Infinity, sort?: string, cursor?: string): any => ({
    doc: (id: string) => reference(`${path}/${id}`),
    where: (field: string, op: string, value: any) => query(path, [...filters, { field, op, value }], count, sort, cursor),
    orderBy: (field: string) => query(path, filters, count, field, cursor),
    limit: (n: number) => query(path, filters, n, sort, cursor),
    startAfter: (doc: any) => query(path, filters, count, sort, typeof doc === 'string' ? doc : doc.id),
    get: async () => {
      const valueOf = (v: any) => v?.toMillis ? v.toMillis() : v;
      let rows = [...records.entries()].filter(([key, row]) => key.startsWith(`${path}/`) && key.split('/').length === path.split('/').length + 1
        && (!cursor || key.split('/').pop()! > cursor)
        && filters.every(f => f.op === '==' ? row[f.field] === f.value : f.op === 'in' ? f.value.includes(row[f.field]) : row[f.field] && valueOf(row[f.field]) <= valueOf(f.value)));
      if (sort) rows.sort((a, b) => sort === '__name__' ? a[0].localeCompare(b[0]) : valueOf(a[1][sort]) - valueOf(b[1][sort]));
      const docs = rows.slice(0, count).map(([key]) => snapshot(reference(key)));
      return { docs, size: docs.length, empty: !docs.length };
    },
  });
  const db: any = { collection: query, runTransaction: (callback: any) => {
    const work = tail.then(() => callback({ get: (ref: any) => ref.get(),
      create: (ref: any, data: any) => { if (records.has(ref.path)) throw new Error('already_exists'); records.set(ref.path, data); },
      update: (ref: any, data: any) => patch(ref.path, data),
    }));
    tail = work.catch(() => {}); return work;
  } };
  return { db, records };
}

const future = () => Timestamp.fromMillis(Date.now() + 4 * 864e5);
const member = () => ({ status: 'approved', phoneNumber: '+12025550123' });
const event = () => ({ title: 'Any community event', visibility: 'public', status: 'scheduled', startAt: future(), createdBy: 'organizer' });
const settings = () => ({ eventCreatedSms: true, eventReminders: true, eventReminderSms: true, eventRsvp: true, eventRsvpSms: true });
const queueRows = (records: Map<string, any>) => [...records.entries()].filter(([key]) => key.startsWith('event_sms_queue/')).map(([, value]) => value);

// Noon in New York, so sends are outside quiet hours unless a test moves the clock.
const NOON_NEW_YORK = Date.parse('2026-10-14T16:00:00Z');

afterAll(() => jest.restoreAllMocks());

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Date, 'now').mockReturnValue(NOON_NEW_YORK);
  jest.mocked(getNotificationSettings).mockResolvedValue(settings() as any);
  jest.mocked(sendEventSms).mockResolvedValue({ outcome: 'accepted', provider: 'telnyx', id: 'provider-id' });
  jest.mocked(getEventSmsDelivery).mockResolvedValue('delivered');
});

it('separates event, recipient, category and reminder date in deterministic IDs', () => {
  expect(eventSmsId('e', 'u', 'reminder', '1')).not.toBe(eventSmsId('e', 'u', 'reminder', '2'));
  expect(eventSmsId('e', 'u', 'announcement')).not.toBe(eventSmsId('other', 'u', 'announcement'));
});

it('handles publication without broadcasting ordinary edits, deletions or trigger overlap', () => {
  expect(shouldAnnouncePublication({ visibility: 'private' }, event())).toBe(true);
  expect(shouldAnnouncePublication({ ...event(), status: 'draft' }, event())).toBe(true);
  expect(shouldAnnouncePublication(event(), { ...event(), title: 'Edited' })).toBe(false);
  expect(shouldAnnouncePublication(undefined, event())).toBe(false);
  expect(shouldAnnouncePublication(event(), undefined)).toBe(false);
});

it.each([false, 'false', 0, '0'])('respects SMS opt-out value %s', value => {
  expect(smsEligible({ ...member(), notificationPreferences: { smsEnabled: value } })).toBe(false);
});

it('rejects inactive users and invalid destinations and normalizes existing US phone fields', () => {
  expect(smsEligible({ ...member(), status: 'deactivated' })).toBe(false);
  expect(smsEligible({ ...member(), disabled: true })).toBe(false);
  expect(smsEligible({ ...member(), status: 'pending' })).toBe(false);
  expect(smsPhone({ phone: '(202) 555-0123' })).toBe('+12025550123');
  expect(smsPhone({ phoneNumber: 'bad' })).toBeNull();
});

it('deduplicates retried triggers and concurrent worker claims before provider calls', async () => {
  const { db, records } = memoryDb(); records.set('users/u', member()); records.set('events/e', event());
  await Promise.all([1, 2, 3].map(() => enqueueEventSms(db, { eventId: 'e', userId: 'u', kind: 'announcement' })));
  expect(queueRows(records)).toHaveLength(1);
  await Promise.all([dispatchEventSms(db), dispatchEventSms(db)]);
  expect(sendEventSms).toHaveBeenCalledTimes(1);
  expect(queueRows(records)[0].status).toBe('accepted');
});

it('does not replay an accepted legacy event broadcast when republished', async () => {
  const { db, records } = memoryDb(); records.set('users/u', member());
  records.set('sms_broadcasts/old', { eventId: 'e', sentCount: 171 });
  await enqueueEventAnnouncement(db, 'e', event());
  await dispatchEventSms(db);
  expect(queueRows(records)).toHaveLength(0);
});

it('enqueues an announcement once for eligible members only and never sends from the trigger', async () => {
  const { db, records } = memoryDb(); records.set('users/u', member());
  records.set('users/blocked', { ...member(), status: 'rejected' });
  records.set('events/e', event());
  await enqueueEventAnnouncement(db, 'e', event()); await enqueueEventAnnouncement(db, 'e', event());
  expect(sendEventSms).not.toHaveBeenCalled();
  await dispatchEventSms(db);
  expect(queueRows(records)).toHaveLength(1);
});

it('rechecks preferences at send time instead of using an outdated recipient snapshot', async () => {
  const { db, records } = memoryDb(); records.set('events/e', event()); records.set('users/u', member());
  await enqueueEventSms(db, { eventId: 'e', userId: 'u', kind: 'announcement' });
  records.set('users/u', { ...member(), notificationPreferences: { smsEnabled: false } });
  await dispatchEventSms(db); expect(sendEventSms).not.toHaveBeenCalled(); expect(queueRows(records)[0].status).toBe('skipped');
});

it('does not queue optional organizer messages when disabled', async () => {
  jest.mocked(getNotificationSettings).mockResolvedValue({ ...settings(), eventRsvpSms: false } as any);
  const { db, records } = memoryDb();
  await enqueueEventSms(db, { eventId: 'e', userId: 'u', kind: 'organizer_rsvp' });
  expect(queueRows(records)).toHaveLength(0);
});

it.each(['unpaid', 'waiting_for_approval', 'failed', 'refunded'])('suppresses organizer texts for a queued %s booking even with a legacy transaction ID', async paymentStatus => {
  const { db, records } = memoryDb();
  records.set('users/organizer', member());
  records.set('events/e', { ...event(), pricing: { requiresPayment: true, adultPrice: 7900 } });
  records.set('events/e/attendees/primary', { userId: 'booker', attendeeType: 'primary', rsvpStatus: 'going', paymentStatus, paymentTransactionId: 'legacy' });
  await enqueueEventSms(db, { eventId: 'e', userId: 'organizer', kind: 'organizer_rsvp', version: 'primary' });
  await dispatchEventSms(db);
  expect(sendEventSms).not.toHaveBeenCalled();
  expect(queueRows(records)[0].status).toBe('skipped');
});

it('allows organizer texts only for a still-confirmed paid primary booking', async () => {
  const { db, records } = memoryDb();
  records.set('users/organizer', member());
  records.set('events/e', { ...event(), pricing: { requiresPayment: true, adultPrice: 7900 } });
  records.set('events/e/attendees/primary', { userId: 'booker', attendeeType: 'primary', rsvpStatus: 'going', paymentStatus: 'paid' });
  await enqueueEventSms(db, { eventId: 'e', userId: 'organizer', kind: 'organizer_rsvp', version: 'primary' });
  await dispatchEventSms(db);
  expect(sendEventSms).toHaveBeenCalledTimes(1);
});

it.each([
  ['announcement', 'eventCreatedSms'], ['reminder', 'eventReminders'], ['reminder', 'eventReminderSms'],
  ['organizer_rsvp', 'eventRsvp'], ['organizer_rsvp', 'eventRsvpSms'],
] as const)('pauses queued %s sends while the %s switch is off and resumes when it is back on', async (kind, setting) => {
  const { db, records } = memoryDb(); const e = event();
  records.set('users/organizer', member()); records.set('events/e', e);
  records.set('events/e/attendees/one', { userId: 'organizer', rsvpStatus: 'going' });
  records.set('events/e/attendees/booker', { userId: 'member', rsvpStatus: 'going', attendeeType: 'primary' });
  await enqueueEventSms(db, { eventId: 'e', userId: 'organizer', kind, version: kind === 'organizer_rsvp' ? 'booker' : String(e.startAt.toMillis()) });
  expect(queueRows(records)).toHaveLength(1);
  jest.mocked(getNotificationSettings).mockResolvedValue({ ...settings(), [setting]: false } as any);
  await dispatchEventSms(db);
  expect(sendEventSms).not.toHaveBeenCalled();
  expect(queueRows(records)[0]).toMatchObject({ status: 'pending', heldReason: 'paused_by_admin_switch' });
  jest.mocked(getNotificationSettings).mockResolvedValue(settings() as any);
  queueRows(records)[0].workAt = Timestamp.fromMillis(0);
  await dispatchEventSms(db);
  expect(sendEventSms).toHaveBeenCalledTimes(1); expect(queueRows(records)[0].status).toBe('accepted');
});

it('pauses announcement fan-out while switched off and resumes it afterwards', async () => {
  const { db, records } = memoryDb(); records.set('events/e', event()); records.set('users/u', member());
  await enqueueEventAnnouncement(db, 'e', event());
  const campaignPath = [...records.keys()].find(key => key.startsWith('event_sms_campaigns/'))!;
  jest.mocked(getNotificationSettings).mockResolvedValue({ ...settings(), eventCreatedSms: false } as any);
  await expandEventSmsCampaign(db);
  expect(records.get(campaignPath).status).toBe('pending'); expect(queueRows(records)).toHaveLength(0);
  jest.mocked(getNotificationSettings).mockResolvedValue(settings() as any);
  records.get(campaignPath).workAt = Timestamp.fromMillis(0);
  await expandEventSmsCampaign(db);
  expect(queueRows(records)).toHaveLength(1); expect(records.get(campaignPath).status).toBe('queued');
});

it('holds texts during quiet hours until 8 AM in the event time zone', async () => {
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-15T03:00:00Z')); // 11 PM in New York
  const { db, records } = memoryDb(); records.set('users/u', member()); records.set('events/e', event());
  await enqueueEventSms(db, { eventId: 'e', userId: 'u', kind: 'announcement' });
  await dispatchEventSms(db);
  expect(sendEventSms).not.toHaveBeenCalled();
  const row = queueRows(records)[0];
  expect(row).toMatchObject({ status: 'pending', heldReason: 'quiet_hours' });
  expect(new Date(row.workAt.toMillis()).toISOString()).toBe('2026-10-15T12:00:00.000Z'); // 8 AM in New York
});

it('allows texts only between 8 AM and 9 PM', () => {
  expect(quietHoursDelay(NOON_NEW_YORK)).toBe(0);
  expect(quietHoursDelay(Date.parse('2026-10-15T01:00:00Z'))).toBe(11 * 3600e3); // 9 PM -> 8 AM
  expect(quietHoursDelay(Date.parse('2026-10-14T11:30:00Z'))).toBe(30 * 60e3); // 7:30 AM -> 8 AM
  expect(quietHoursDelay(NOON_NEW_YORK, 'America/Los_Angeles')).toBe(0); // 9 AM in Los Angeles
});

it('resumes at local 8 AM across both daylight saving clock changes', () => {
  const spring = Date.parse('2026-03-08T02:00:00Z'); // 9 PM before the spring change
  const fall = Date.parse('2026-11-01T01:00:00Z'); // 9 PM before the autumn change
  expect(new Date(spring + quietHoursDelay(spring)).toISOString()).toBe('2026-03-08T12:00:00.000Z');
  expect(new Date(fall + quietHoursDelay(fall)).toISOString()).toBe('2026-11-01T13:00:00.000Z');
});

it('treats visibility case-insensitively when deciding community announcements', () => {
  expect(isCommunityEvent({ visibility: 'Public' })).toBe(true);
  expect(isCommunityEvent({ visibility: 'MEMBERS' })).toBe(true);
  expect(isCommunityEvent({ visibility: 'private' })).toBe(false);
  expect(isCommunityEvent({ public: true })).toBe(true);
  expect(isCommunityEvent({ public: 'false' })).toBe(false);
  expect(isCommunityEvent({ public: 'true' })).toBe(false);
});

it('keeps new sends moving when many delivery lookups are due', async () => {
  const { db, records } = memoryDb(); records.set('users/u', member()); records.set('events/e', event());
  jest.mocked(getEventSmsDelivery).mockResolvedValue('pending');
  for (let i = 0; i < 250; i++) records.set(`event_sms_queue/p${i}`, {
    status: 'accepted', provider: 'telnyx', providerId: 'id', workAt: Timestamp.fromMillis(0),
  });
  await enqueueEventSms(db, { eventId: 'e', userId: 'u', kind: 'announcement' });
  await dispatchEventSms(db);
  expect(getEventSmsDelivery).toHaveBeenCalledTimes(EVENT_SMS_POLL_LIMIT);
  expect(sendEventSms).toHaveBeenCalledTimes(1);
});

it('yields slow event work to the existing account-notification queue without claiming remaining messages', async () => {
  const { db, records } = memoryDb(); records.set('events/e', event());
  for (const userId of ['a', 'b']) {
    records.set(`users/${userId}`, member());
    await enqueueEventSms(db, { eventId: 'e', userId, kind: 'announcement' });
  }
  jest.mocked(sendEventSms).mockImplementationOnce(async () => {
    jest.spyOn(Date, 'now').mockReturnValue(NOON_NEW_YORK + 21_000);
    return { outcome: 'accepted', provider: 'telnyx', id: 'slow-message' };
  });
  await dispatchEventSms(db);
  expect(sendEventSms).toHaveBeenCalledTimes(1);
  expect(queueRows(records).filter(row => row.status === 'pending')).toHaveLength(1);
});

it('sends one reminder for a family and checks current cancellation and event date', async () => {
  const { db, records } = memoryDb(); const e = event(); records.set('events/e', e); records.set('users/u', member());
  records.set('events/e/attendees/one', { userId: 'u', rsvpStatus: 'going' });
  records.set('events/e/attendees/two', { userId: 'u', rsvpStatus: 'going' });
  const input = { eventId: 'e', userId: 'u', kind: 'reminder' as const, version: String(e.startAt.toMillis()) };
  await enqueueEventSms(db, input); await enqueueEventSms(db, input); await dispatchEventSms(db);
  expect(sendEventSms).toHaveBeenCalledTimes(1);
  expect(jest.mocked(sendEventSms).mock.calls[0][1]).toContain('View your booking and payment status');
});

it.each(['cancelled', 'rescheduled', 'ended'])('skips a %s reminder rather than sending stale information', async reason => {
  const { db, records } = memoryDb(); const e = event(); records.set('events/e', e); records.set('users/u', member());
  await enqueueEventSms(db, { eventId: 'e', userId: 'u', kind: 'reminder', version: String(e.startAt.toMillis()) });
  records.set('events/e/attendees/one', { userId: 'u', rsvpStatus: reason === 'cancelled' ? 'not-going' : 'going' });
  if (reason === 'rescheduled') records.set('events/e', { ...e, startAt: Timestamp.fromMillis(Date.now() + 5 * 864e5) });
  if (reason === 'ended') records.set('events/e', { ...e, startAt: Timestamp.fromMillis(Date.now() - 1) });
  await dispatchEventSms(db); expect(sendEventSms).not.toHaveBeenCalled();
});

it('stops at three explicitly rejected throttling attempts, with no infinite retry', async () => {
  const { db, records } = memoryDb(); records.set('users/u', member()); records.set('events/e', event());
  await enqueueEventSms(db, { eventId: 'e', userId: 'u', kind: 'announcement' });
  jest.mocked(sendEventSms).mockResolvedValue({ outcome: 'retry', error: 'provider_rate_limited' });
  for (let i = 0; i < 4; i++) {
    for (const row of queueRows(records)) if (row.workAt) row.workAt = Timestamp.fromMillis(0);
    await dispatchEventSms(db);
  }
  expect(sendEventSms).toHaveBeenCalledTimes(3); expect(queueRows(records)[0].status).toBe('failed');
});

it.each(['unknown', 'failed'] as const)('never automatically retries a %s provider outcome', async outcome => {
  const { db, records } = memoryDb(); records.set('users/u', member()); records.set('events/e', event());
  await enqueueEventSms(db, { eventId: 'e', userId: 'u', kind: 'announcement' });
  jest.mocked(sendEventSms).mockResolvedValue({ outcome, error: 'test_error' });
  await dispatchEventSms(db); await dispatchEventSms(db);
  expect(sendEventSms).toHaveBeenCalledTimes(1); expect(queueRows(records)[0].status).toBe(outcome);
});

it('holds an interrupted send for review, preventing a second provider call', async () => {
  const { db, records } = memoryDb();
  records.set('event_sms_queue/one', { status: 'sending', workAt: Timestamp.fromMillis(0) });
  await dispatchEventSms(db); expect(sendEventSms).not.toHaveBeenCalled();
  expect(records.get('event_sms_queue/one').status).toBe('unknown');
});

it('records delivery separately without resending the accepted message', async () => {
  const { db, records } = memoryDb();
  records.set('event_sms_queue/one', { status: 'accepted', provider: 'telnyx', providerId: 'id', workAt: Timestamp.fromMillis(0) });
  await dispatchEventSms(db); expect(sendEventSms).not.toHaveBeenCalled();
  expect(records.get('event_sms_queue/one').status).toBe('delivered');
});

it('bounds delivery polling and provider calls per scheduled pass', async () => {
  const { db, records } = memoryDb();
  jest.mocked(getEventSmsDelivery).mockResolvedValue('pending');
  for (let i = 0; i < EVENT_SMS_RUN_LIMIT + 10; i++) records.set(`event_sms_queue/${i}`, {
    status: 'accepted', deliveryChecks: 11, provider: 'telnyx', providerId: 'id', workAt: Timestamp.fromMillis(0),
  });
  await dispatchEventSms(db); expect(getEventSmsDelivery).toHaveBeenCalledTimes(EVENT_SMS_RUN_LIMIT);
  expect(queueRows(records).filter(row => row.status === 'unknown')).toHaveLength(EVENT_SMS_RUN_LIMIT);
});

it('resumes paginated fan-out and never duplicates recipients when a leased page is replayed', async () => {
  const { db, records } = memoryDb(); records.set('events/e', event());
  for (let i = 0; i < 105; i++) records.set(`users/u${String(i).padStart(3, '0')}`, member());
  await enqueueEventAnnouncement(db, 'e', event());
  await expandEventSmsCampaign(db); expect(queueRows(records)).toHaveLength(100);
  const campaignPath = [...records.keys()].find(key => key.startsWith('event_sms_campaigns/'))!;
  // Simulate a checkpoint failure after all the first page's recipient writes succeeded.
  records.get(campaignPath).cursor = ''; records.get(campaignPath).workAt = Timestamp.fromMillis(0);
  await expandEventSmsCampaign(db); expect(queueRows(records)).toHaveLength(100);
  records.get(campaignPath).workAt = Timestamp.fromMillis(0);
  await expandEventSmsCampaign(db); expect(queueRows(records)).toHaveLength(105);
  expect(records.get(campaignPath).status).toBe('queued');
});

it('expires interrupted campaigns and messages instead of retrying forever', async () => {
  const { db, records } = memoryDb(); records.set('events/e', event()); records.set('users/u', member());
  await enqueueEventAnnouncement(db, 'e', event());
  const campaign = [...records.entries()].find(([key]) => key.startsWith('event_sms_campaigns/'))![1];
  campaign.createdAt = Timestamp.fromMillis(Date.now() - 2 * 864e5);
  await expandEventSmsCampaign(db);
  expect([...records.entries()].find(([key]) => key.startsWith('event_sms_campaigns/'))![1].status).toBe('failed');
  await enqueueEventSms(db, { eventId: 'e', userId: 'u', kind: 'announcement' });
  queueRows(records)[0].createdAt = Timestamp.fromMillis(Date.now() - 2 * 864e5);
  await dispatchEventSms(db); expect(sendEventSms).not.toHaveBeenCalled();
  expect(queueRows(records)[0].status).toBe('failed');
});
