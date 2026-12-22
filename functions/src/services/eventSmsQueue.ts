import { appOrigin } from '../utils/webConfig';
import { createHash, randomUUID } from 'node:crypto';
import { FieldValue, Firestore, Timestamp } from 'firebase-admin/firestore';
import { getNotificationSettings } from '../utils/notificationSettings';
import { isConfirmedRsvp, isPrimaryRsvp } from './rsvpNotifications';
import { getEventSmsDelivery, sendEventSms } from './eventSmsTransport';

export type EventSmsKind = 'announcement' | 'reminder' | 'organizer_rsvp';
const MINUTE = 60_000;
const MAX_ATTEMPTS = 3;
const MAX_DELIVERY_CHECKS = 12;
export const EVENT_SMS_RUN_LIMIT = 25;
// Delivery lookups get their own budget so they never crowd out new sends.
export const EVENT_SMS_POLL_LIMIT = 25;
// Rescheduled work must be due by the next five-minute pass, not just after it.
const NEXT_PASS = 4 * MINUTE;
// A switched-off category is paused, not cancelled: it is rechecked until it expires.
const PAUSE_RECHECK = 15 * MINUTE;
const QUIET_END_HOUR = 8;
const QUIET_START_HOUR = 21;
const DEFAULT_TIMEZONE = 'America/New_York';

export function eventSmsId(eventId: string, userId: string, kind: EventSmsKind, version = ''): string {
  return createHash('sha256').update(JSON.stringify([eventId, userId, kind, version])).digest('hex');
}

export function isCommunityEvent(event: any): boolean {
  const visibility = String(event?.visibility || '').trim().toLowerCase();
  return !!event && (['public', 'truly_public', 'members'].includes(visibility) || (!visibility && event.public === true));
}

function eventTimezone(event: any): string {
  const zone = event?.timezone || DEFAULT_TIMEZONE;
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return zone; } catch { return DEFAULT_TIMEZONE; }
}

/** Milliseconds until texting is allowed again (8 AM-9 PM in the event's time zone), or 0 if allowed now. */
export function quietHoursDelay(nowMs: number, timeZone = DEFAULT_TIMEZONE): number {
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
  const parts = formatter.formatToParts(new Date(nowMs));
  const hour = Number(parts.find(part => part.type === 'hour')?.value);
  const minute = Number(parts.find(part => part.type === 'minute')?.value);
  if (hour >= QUIET_END_HOUR && hour < QUIET_START_HOUR) return 0;
  let candidate = nowMs + Math.max(((QUIET_END_HOUR - hour + 24) % 24) * 60 - minute, 1) * MINUTE;
  // Correct elapsed-time arithmetic for a clock change between now and the next local morning.
  for (let i = 0; i < 4; i++) {
    const local = formatter.formatToParts(new Date(candidate));
    const h = Number(local.find(p => p.type === 'hour')?.value);
    const m = Number(local.find(p => p.type === 'minute')?.value);
    if (h === QUIET_END_HOUR && m === 0) return candidate - nowMs;
    candidate += ((QUIET_END_HOUR - h) * 60 - m) * MINUTE;
  }
  return Math.max(candidate - nowMs, MINUTE);
}

export function shouldAnnouncePublication(before: any, after: any): boolean {
  const published = (event: any) => isCommunityEvent(event) && (!event.status || event.status === 'scheduled');
  return !!before && !!after && !published(before) && published(after);
}

export function smsPhone(user: any): string | null {
  const raw = String(user?.phoneNumber || user?.phone || '').trim();
  const digits = raw.replace(/[^\d+]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(digits)) return digits;
  if (/^\d{10}$/.test(digits)) return `+1${digits}`;
  if (/^1\d{10}$/.test(digits)) return `+${digits}`;
  return null;
}

export function smsEligible(user: any): boolean {
  const status = String(user?.status || '').trim().toLowerCase();
  const optOut = [false, 'false', 0, '0'].includes(user?.notificationPreferences?.smsEnabled);
  return !!user && (!status || status === 'approved') && user.disabled !== true
    && user.isActive !== false && !user.deactivatedAt && !optOut && !!smsPhone(user);
}

export function eventStart(event: any): number {
  const value = event?.startAt;
  return value?.toMillis ? value.toMillis() : new Date(value).getTime();
}

export async function enqueueEventSms(db: Firestore, input: {
  eventId: string; userId: string; kind: EventSmsKind; version?: string; message?: string;
}): Promise<boolean> {
  const settings = await getNotificationSettings();
  if (input.kind === 'reminder' && (!settings.eventReminders || !settings.eventReminderSms)) return false;
  if (input.kind === 'organizer_rsvp' && (!settings.eventRsvp || !settings.eventRsvpSms)) return false;
  const ref = db.collection('event_sms_queue').doc(eventSmsId(input.eventId, input.userId, input.kind, input.version));
  return db.runTransaction(async tx => {
    if ((await tx.get(ref)).exists) return false;
    tx.create(ref, { ...input, status: 'pending', attempts: 0, deliveryChecks: 0,
      createdAt: Timestamp.now(), workAt: Timestamp.now() });
    return true;
  });
}

/** Enqueue, never send, from an event trigger. Deterministic recipient IDs survive trigger retries. */
export async function enqueueEventAnnouncement(db: Firestore, eventId: string, event: any) {
  if (!isCommunityEvent(event) || eventStart(event) <= Date.now() || !Number.isFinite(eventStart(event))
    || (event.status && event.status !== 'scheduled')) return;
  const settings = await getNotificationSettings();
  if (!settings.eventCreatedSms) return;
  // Republishing an older event must not replay a previously accepted legacy broadcast.
  const previous = await db.collection('sms_broadcasts').where('eventId', '==', eventId).get();
  if (previous.docs.some(doc => Number(doc.data().sentCount) > 0)) return;
  const ref = db.collection('event_sms_campaigns').doc(eventSmsId(eventId, 'community', 'announcement'));
  await db.runTransaction(async tx => {
    if ((await tx.get(ref)).exists) return;
    tx.create(ref, { eventId, status: 'pending', pages: 0, createdAt: Timestamp.now(), workAt: Timestamp.now() });
  });
}

/** Persist fan-out progress: one 100-user page per pass, surviving partial writes and outages. */
export async function expandEventSmsCampaign(db: Firestore): Promise<void> {
  const now = Date.now();
  const campaigns = await db.collection('event_sms_campaigns').where('workAt', '<=', Timestamp.fromMillis(now))
    .orderBy('workAt').limit(1).get();
  for (const doc of campaigns.docs) {
    const owner = randomUUID();
    const campaign: any = await db.runTransaction(async tx => {
      const current = (await tx.get(doc.ref)).data();
      if (!current?.workAt || current.workAt.toMillis() > now) return null;
      tx.update(doc.ref, { owner, workAt: Timestamp.fromMillis(now + 15 * MINUTE) });
      return current;
    });
    if (!campaign) continue;
    const finish = (data: Record<string, any>) => db.runTransaction(async tx => {
      if ((await tx.get(doc.ref)).data()?.owner === owner) tx.update(doc.ref, data);
    });
    try {
      const event = (await db.collection('events').doc(campaign.eventId).get()).data();
      if (!isCommunityEvent(event) || !Number.isFinite(eventStart(event)) || eventStart(event) <= now
        || (event?.status && event.status !== 'scheduled')) {
        await finish({ status: 'skipped', workAt: FieldValue.delete() }); continue;
      }
      if (now - campaign.createdAt.toMillis() >= 24 * 60 * MINUTE || campaign.pages >= 100) {
        await finish({ status: 'failed', error: 'campaign_expired_or_limit', workAt: FieldValue.delete() });
        console.error('Event SMS campaign needs attention', { campaignId: doc.id }); continue;
      }
      if (!(await getNotificationSettings()).eventCreatedSms) {
        await finish({ workAt: Timestamp.fromMillis(now + PAUSE_RECHECK) }); continue;
      }
      let query = db.collection('users').orderBy('__name__').limit(100);
      if (campaign.cursor) query = query.startAfter(campaign.cursor);
      const page = await query.get();
      for (const user of page.docs) if (smsEligible(user.data())) {
        await enqueueEventSms(db, { eventId: campaign.eventId, userId: user.id, kind: 'announcement' });
      }
      const more = page.size === 100;
      await finish({ cursor: page.docs[page.docs.length - 1]?.id || campaign.cursor || '', pages: campaign.pages + 1,
        status: more ? 'pending' : 'queued', workAt: more ? Timestamp.fromMillis(now + NEXT_PASS) : FieldValue.delete() });
      await db.collection('sms_broadcasts').doc(`event_${campaign.eventId}`).set({
        eventId: campaign.eventId, eventTitle: event?.title || 'Event', type: 'event_created',
        status: more ? 'queueing' : 'queued', createdAt: campaign.createdAt, updatedAt: Timestamp.now(),
      }, { merge: true });
    } catch (error: any) {
      console.error('Event SMS campaign interrupted; leased page will retry', { campaignId: doc.id, error: error?.message || String(error) });
    }
  }
}

async function buildMessage(db: Firestore, item: any, event: any): Promise<string | null> {
  const title = String(event.title || 'Event').slice(0, 120);
  const when = new Date(eventStart(event)).toLocaleString('en-US', {
    timeZone: eventTimezone(event), dateStyle: 'medium', timeStyle: 'short',
  });

  const link = `${appOrigin}/events/${encodeURIComponent(item.eventId)}`;
  if (item.kind === 'announcement') return `Moms Fitness Mojo: ${title} on ${when}. Details: ${link}`;
  if (item.kind === 'organizer_rsvp') {
    if (event.createdBy !== item.userId) return null;
    if (typeof item.version !== 'string' || !item.version || item.version.includes('/')) return null;
    const attendee = (await db.collection('events').doc(item.eventId).collection('attendees').doc(item.version).get()).data();
    if (!isPrimaryRsvp(attendee) || !isConfirmedRsvp(event.pricing, attendee) || attendee?.userId === item.userId) return null;
    return `Moms Fitness Mojo: New RSVP for ${title}. View bookings: ${link}`;
  }
  // Recheck attendance at dispatch, so cancellations never receive stale reminders.
  const attendees = await db.collection('events').doc(item.eventId).collection('attendees')
    .where('userId', '==', item.userId).get();
  if (!attendees.docs.some(doc => doc.data().rsvpStatus === 'going')) return null;
  return `Moms Fitness Mojo reminder: ${title} on ${when}. View your booking and payment status: ${link}`;
}

/** One bounded scheduled pass. Ambiguous sends are held for review, never automatically resent. */
export async function dispatchEventSms(db: Firestore): Promise<void> {
  const deadline = Date.now() + 20_000; // Leave execution time for the existing account-notification queue.
  try {
    await expandEventSmsCampaign(db);
  } catch (error: any) {
    console.error('Event SMS campaign expansion failed; will retry next pass', { error: error?.message || String(error) });
  }
  const now = Date.now();
  // Separate indexed queries: an arbitrary delivery backlog cannot hide new work beyond a shared limit.
  const queue = db.collection('event_sms_queue');
  const [sendDocs, pollDocs] = await Promise.all([
    queue.where('status', 'in', ['pending', 'sending']).where('workAt', '<=', Timestamp.fromMillis(now))
      .orderBy('workAt').limit(EVENT_SMS_RUN_LIMIT).get(),
    queue.where('status', '==', 'accepted').where('workAt', '<=', Timestamp.fromMillis(now))
      .orderBy('workAt').limit(EVENT_SMS_POLL_LIMIT).get(),
  ]);
  const settings = await getNotificationSettings();
  let sends = 0;
  let polls = 0;
  for (const doc of [...sendDocs.docs, ...pollDocs.docs]) {
    if (Date.now() >= deadline) break;
    const isPoll = doc.data()?.status === 'accepted';
    if (isPoll ? polls >= EVENT_SMS_POLL_LIMIT : sends >= EVENT_SMS_RUN_LIMIT) continue;
    const owner = randomUUID();
    const finish = (data: Record<string, any>) => db.runTransaction(async tx => {
      const current = (await tx.get(doc.ref)).data();
      if (current?.owner !== owner) return;
      tx.update(doc.ref, { workAt: FieldValue.delete(), updatedAt: Timestamp.now(), ...data });
    });
    try {
      const item: any = await db.runTransaction(async tx => {
        const current = (await tx.get(doc.ref)).data();
        if (!current?.workAt || current.workAt.toMillis() > now) return null;
        // A worker that may have called the provider cannot safely be retried after a crash.
        if (current.status === 'sending') {
          tx.update(doc.ref, { status: 'unknown', error: 'worker_interrupted_during_send', workAt: FieldValue.delete() });
          return null;
        }
        if (!['pending', 'accepted'].includes(current.status)) {
          tx.update(doc.ref, { workAt: FieldValue.delete() }); return null;
        }
        tx.update(doc.ref, { owner, workAt: Timestamp.fromMillis(now + 15 * MINUTE) });
        return current;
      });
      if (!item) continue;
      if (item.status === 'accepted') {
        polls++;
        const checks = (item.deliveryChecks || 0) + 1;
        let delivery: string = 'pending';
        try {
          delivery = await getEventSmsDelivery(item.provider, item.providerId);
        } catch (error: any) {
          console.warn('Event SMS delivery lookup failed', { queueId: doc.id, error: error?.message || String(error) });
        }
        await finish({ deliveryChecks: checks, status: delivery === 'pending' ? (checks >= MAX_DELIVERY_CHECKS ? 'unknown' : 'accepted') : delivery,
          ...(delivery === 'pending' && checks < MAX_DELIVERY_CHECKS ? { workAt: Timestamp.fromMillis(Date.now() + NEXT_PASS) } : {}),
          ...(delivery === 'failed' ? { error: 'carrier_delivery_failed' } : {}) });
        if (delivery === 'failed') console.error('Event SMS carrier delivery failed', { queueId: doc.id });
        continue;
      }
      sends++;
      const [userSnap, eventSnap] = await Promise.all([
        db.collection('users').doc(item.userId).get(), db.collection('events').doc(item.eventId).get(),
      ]);
      const event = eventSnap.data();
      if (!smsEligible(userSnap.data()) || !event || !Number.isFinite(eventStart(event))
        || eventStart(event) <= Date.now() || (event.status && event.status !== 'scheduled')
        || (item.kind === 'announcement' && !isCommunityEvent(event))) {
        await finish({ status: 'skipped', error: 'ineligible_or_disabled' }); continue;
      }
      if (item.kind === 'reminder' && item.version !== String(eventStart(event))) {
        await finish({ status: 'skipped', error: 'event_rescheduled' }); continue;
      }
      if (Date.now() - item.createdAt.toMillis() >= 24 * 60 * MINUTE || item.attempts >= MAX_ATTEMPTS) {
        await finish({ status: 'failed', error: 'expired_or_attempt_limit' }); continue;
      }
      const kindEnabled = item.kind === 'announcement' ? settings.eventCreatedSms
        : item.kind === 'reminder' ? settings.eventReminders && settings.eventReminderSms
          : item.kind === 'organizer_rsvp' ? settings.eventRsvp && settings.eventRsvpSms : false;
      if (!kindEnabled) {
        await finish({ heldReason: 'paused_by_admin_switch', workAt: Timestamp.fromMillis(Date.now() + PAUSE_RECHECK) }); continue;
      }
      const quietFor = quietHoursDelay(Date.now(), eventTimezone(event));
      if (quietFor) {
        await finish({ heldReason: 'quiet_hours', workAt: Timestamp.fromMillis(Date.now() + quietFor) }); continue;
      }
      const message = await buildMessage(db, item, event);
      if (!message) { await finish({ status: 'skipped', error: 'no_longer_relevant' }); continue; }
      // Persist the irreversible-send boundary before contacting the provider.
      const canSend = await db.runTransaction(async tx => {
        const current = (await tx.get(doc.ref)).data();
        if (current?.owner !== owner) return false;
        tx.update(doc.ref, { status: 'sending', attempts: item.attempts + 1, heldReason: FieldValue.delete() }); return true;
      });
      if (!canSend) continue;
      const result = await sendEventSms(smsPhone(userSnap.data())!, message);
      if (result.outcome === 'accepted') {
        await finish({ status: 'accepted', provider: result.provider, providerId: result.id,
          acceptedAt: Timestamp.now(), workAt: Timestamp.fromMillis(Date.now() + NEXT_PASS) });
      } else {
        const retry = result.outcome === 'retry' && item.attempts + 1 < MAX_ATTEMPTS;
        await finish({ status: retry ? 'pending' : result.outcome === 'unknown' ? 'unknown' : 'failed', error: result.error,
          ...(retry ? { workAt: Timestamp.fromMillis(Date.now() + (item.attempts + 1) * 10 * MINUTE) } : {}) });
        if (!retry) console.error('Event SMS needs attention', { queueId: doc.id, outcome: result.outcome, error: result.error });
      }
    } catch (error: any) {
      // Leave the leased work for recovery. 'sending' will be held as unknown, never resent.
      console.error('Event SMS worker interrupted', { queueId: doc.id, error: error?.message || String(error) });
    }
  }
}
