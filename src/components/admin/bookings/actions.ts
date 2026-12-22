import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { auth, db } from '../../../config/firebase';
import type { EventDoc } from '../../../hooks/useEvents';
import { PaymentService } from '../../../services/paymentService';
import type { Attendee } from '../../../types/attendee';
import type { EventPricing, PaymentTransaction } from '../../../types/payment';
import { safeISODate } from '../../../utils/dateUtils';
import { buildRsvpReport, isGuestUserId, type ReportAttendee, type ReportPerson } from '../../../utils/rsvpReport';
import type { Person } from './hooks';
import { refundInfo } from './model';

/** Admin actions for the bookings dashboard. Each throws a readable Error on failure. */

const adminId = () => {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Your admin session has expired. Sign in again.');
  return uid;
};

export interface CancelBookingResult {
  removedAttendees: number;
  cancelledPayments: number;
  refundDueCents: number;
  refundedCents: number;
}

/**
 * Cancel a family's booking on the server (one atomic step): removes their spots, marks the record
 * cancelled and marks paid payments refund-pending, or refunded when the money was already returned.
 */
export async function cancelBooking(eventId: string, userId: string, opts: { alreadyRefunded: boolean; note?: string }) {
  const call = httpsCallable<
    { eventId: string; userId: string; alreadyRefunded: boolean; note?: string },
    CancelBookingResult
  >(getFunctions(undefined, 'us-east1'), 'adminCancelBooking');
  try {
    return (await call({ eventId, userId, ...opts })).data;
  } catch (err: any) {
    throw new Error(err?.message?.replace(/^.*?:\s*/, '') || 'The booking could not be cancelled.');
  }
}

/** Record that a cancelled payment was returned (ticket + support; the card fee is kept by Stripe). */
export async function markRefunded(tx: PaymentTransaction) {
  await PaymentService.adminMarkRefunded(tx.id, refundInfo(tx).refundable, adminId());
}

/** Mark one attendee paid or unpaid (manual or Zelle payments). */
export async function setAttendeePaid(eventId: string, attendee: Attendee, paid: boolean, pricing: EventPricing) {
  const attendeeId = attendee.attendeeId || attendee.id;
  if (!attendeeId) throw new Error('This attendee record has no id.');
  await PaymentService.adminUpdatePaymentStatus(eventId, attendeeId, paid ? 'paid' : 'unpaid', adminId(), pricing);
}

const toDate = (v: unknown): Date | null =>
  v instanceof Date ? v : typeof (v as { toDate?: unknown })?.toDate === 'function' ? (v as { toDate: () => Date }).toDate() : null;

/** Contact and membership details for everyone who booked: members from users/{uid}, guests from their booking. */
async function loadReportPeople(userIds: string[], attendees: ReportAttendee[], people: Record<string, Person>) {
  const result = new Map<string, ReportPerson>();
  Object.entries(people).forEach(([id, p]) => result.set(id, { ...p }));
  attendees.forEach((a) => {
    if (a.isGuest && a.userId && !result.get(a.userId)?.email) {
      result.set(a.userId, { name: a.name || 'Guest', email: a.guestEmail || '', phone: a.guestPhone || '' });
    }
  });
  const members = [...new Set(userIds)].filter((id) => id && !isGuestUserId(id) && !id.startsWith('unassigned_'));
  await Promise.all(
    members.map(async (id) => {
      try {
        const snap = await getDoc(doc(db, 'users', id));
        if (!snap.exists()) return;
        const u = snap.data() as {
          displayName?: string;
          firstName?: string;
          lastName?: string;
          email?: string;
          phoneNumber?: string;
          phone?: string;
          status?: string;
          createdAt?: unknown;
          joinDate?: unknown;
        };
        const known = result.get(id);
        result.set(id, {
          name: known?.name || u.displayName || `${u.firstName || ''} ${u.lastName || ''}`.trim(),
          email: known?.email || u.email || '',
          phone: known?.phone || u.phoneNumber || u.phone || '',
          accountStatus: u.status || 'approved',
          memberSince: toDate(u.createdAt) || toDate(u.joinDate),
        });
      } catch {
        /* keep what the dashboard already has for this person */
      }
    })
  );
  return result;
}

/**
 * Download the RSVP report as a styled Excel workbook: attendees (one row per person: role, MFM member
 * or not, money, check-in), summary, families, payments and refunds. exceljs is loaded only on export.
 */
export async function exportEventReport(
  event: EventDoc,
  attendees: Attendee[],
  payments: PaymentTransaction[],
  people: Record<string, Person>
) {
  const cancelledPayments = payments.filter((t) => t.status === 'cancelled');
  const unpaidCancellations: { userId: string; name: string; cancelledAt: Date | null }[] = [];
  const [rsvps, workbookModule] = await Promise.all([
    getDocs(collection(db, 'events', event.id, 'rsvps')),
    import('../../../utils/rsvpReportWorkbook'),
  ]);
  rsvps.forEach((d) => {
    const data = d.data();
    const userId = data.userId || d.id;
    const cancelled = data.status === 'cancelled' || data.rsvpStatus === 'cancelled';
    if (cancelled && !attendees.some((a) => a.userId === userId) && !cancelledPayments.some((t) => t.userId === userId)) {
      unpaidCancellations.push({ userId, name: data.userName || 'Member', cancelledAt: data.cancelledAt?.toDate?.() || null });
    }
  });

  const reportPeople = await loadReportPeople(
    [...attendees.map((a) => a.userId), ...payments.map((t) => t.userId), ...unpaidCancellations.map((c) => c.userId)],
    attendees,
    people
  );
  const report = buildRsvpReport({
    event: {
      id: event.id,
      title: event.title,
      startAt: event.startAt,
      location: [event.venueName, event.venueAddress].filter(Boolean).join(', ') || event.location || '',
      pricing: event.pricing,
    },
    attendees,
    payments,
    unpaidCancellations,
    people: reportPeople,
    generatedAt: new Date(),
  });
  const buffer = await workbookModule.createRsvpWorkbook(report).xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `${event.title.replace(/[^a-z0-9]+/gi, '_')}_RSVP_report_${safeISODate(new Date())}.xlsx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
