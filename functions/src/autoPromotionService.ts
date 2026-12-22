import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { countConfirmedAttendees } from './seatRules';
import { isEventPaidOnline } from './seatRules';
import { reservedSeats, promotionReservationId, PROMOTION_HOLD_MS } from './services/seatReservations';

const db = getFirestore();

// Cloud Function version of auto-promotion service
const toMillis = (v: any): number =>
  v?.toMillis ? v.toMillis() : v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Number.POSITIVE_INFINITY;

const compare = (x: number | string, y: number | string) => (x === y ? 0 : x < y ? -1 : 1);

/** Waitlist order: an explicit position first, then when they joined (older records only have createdAt). */
export function waitlistOrder(a: any, b: any): number {
  const pos = (d: any) => (typeof d.waitlistPosition === 'number' && d.waitlistPosition > 0 ? d.waitlistPosition : Number.POSITIVE_INFINITY);
  const joined = (d: any) => toMillis(d.originalWaitlistJoinedAt ?? d.waitlistJoinedAt ?? d.createdAt);
  return compare(pos(a), pos(b)) || compare(joined(a), joined(b)) || compare(String(a.id ?? ''), String(b.id ?? ''));
}

/**
 * The waitlist as households in the order they move up: everyone one member has waiting (themselves,
 * family, guests) is one place, ranked by its earliest entry. A child waitlisted after the parent's own
 * spot was confirmed is a household of one. The site shows members the same order
 * (src/utils/waitlist.ts), so the place they see is the order they are promoted in.
 */
export function waitlistHouseholds(attendees: Array<{ id: string } & Record<string, any>>): string[][] {
  const byUser = new Map<string, any[]>();
  attendees
    .filter((a) => a.rsvpStatus === 'waitlisted')
    .forEach((a) => {
      const key = a.userId || a.id;
      byUser.set(key, [...(byUser.get(key) || []), a]);
    });
  const isPrimary = (a: any) => a.attendeeType === 'primary' || a.relationship === 'self';
  return [...byUser.values()]
    .map((list) => ({ first: [...list].sort(waitlistOrder)[0], list }))
    .sort((x, y) => waitlistOrder(x.first, y.first))
    .map(({ list }) => [...list].sort((x, y) => Number(isPrimary(y)) - Number(isPrimary(x)) || waitlistOrder(x, y)).map((a) => a.id));
}

/**
 * Who moves up when spots open: households in waitlist order, each only if all of it fits in the
 * spots left; it stops at the first one that does not fit so nobody is skipped. Spots use the same
 * rule as the seat count (countConfirmedAttendees). No limit (maxAttendees 0) promotes everyone.
 */
export function planPromotions(eventData: any, attendees: Array<{ id: string } & Record<string, any>>, reservations: any[] = []): string[][] {
  const max = Number(eventData?.maxAttendees || 0);
  let open = max > 0 ? max - countConfirmedAttendees(eventData?.pricing, attendees) - reservedSeats(attendees, reservations) : Number.POSITIVE_INFINITY;
  const households: string[][] = [];
  for (const household of waitlistHouseholds(attendees)) {
    if (household.length > open) break;
    households.push(household);
    open -= household.length;
  }
  return households;
}

export const triggerAutomaticPromotions = async (eventId: string): Promise<{
  success: boolean;
  promotionsCount: number;
  promotedUsers: Array<{
    userId: string;
    attendeeId: string;
    name: string;
    promotedFromPosition: number;
    message: string;
  }>;
  errors: string[];
}> => {
  try {
    console.log(`🚀 Starting auto-promotion for event: ${eventId}`);
    const eventRef = db.collection('events').doc(eventId);
    return await db.runTransaction(async (batch) => {
      const eventDoc = await batch.get(eventRef);
      const attendeesSnap = await batch.get(eventRef.collection('attendees'));
      if (!eventDoc.exists) throw new Error('Event not found');

      // One read of every attendee: no orderBy on waitlistPosition, which would leave out anyone
      // without that field (it hid the whole waitlist when Hotworx had a spot free).
      const attendees = attendeesSnap.docs.map((d) => ({ id: d.id, ref: d.ref, ...(d.data() as any) }));
      const byId = new Map(attendees.map((a) => [a.id, a]));
      const paidOnline = isEventPaidOnline(eventDoc.data()?.pricing);
      const holdsSnap = paidOnline ? await batch.get(db.collection('seat_reservations').where('eventId', '==', eventId)) : null;
      const holds = holdsSnap?.docs.map(d => ({ id: d.id, ...d.data() })) || [];
      const households = planPromotions(eventDoc.data(), attendees, holds);

      if (households.length === 0) {
        const waiting = attendees.some((a) => a.rsvpStatus === 'waitlisted');
        return { success: true, promotionsCount: 0, promotedUsers: [], errors: [waiting ? 'No spots available for promotion' : 'No waitlisted users to promote'] };
      }


      const promotions: Array<{ userId: string; attendeeId: string; name: string; promotedFromPosition: number; message: string }> = [];
      let promotionNumber = 1;
      const promotedIds = new Set<string>();
      for (const household of households) {
        const unpaid = household.filter(id => {
          const a = byId.get(id)!;
          return a.paymentStatus !== 'paid' && !a.paymentTransactionId && !a.settledFree && a.price !== 0;
        });
        if (paidOnline && unpaid.length) batch.set(db.collection('seat_reservations').doc(promotionReservationId(eventId, unpaid)), {
          eventId, userId: byId.get(unpaid[0])!.userId, attendeeIds: unpaid, source: 'promotion', status: 'active',
          createdAt: Timestamp.now(), expiresAt: Timestamp.fromMillis(Date.now() + PROMOTION_HOLD_MS),
        });
        household.forEach((id, i) => {
          const a = byId.get(id)!;
          promotedIds.add(id);
          batch.update(a.ref, {
            rsvpStatus: 'going',
            status: 'going',
            waitlistPosition: null,
            promotedFromWaitlist: true,
            promotedAt: new Date(),
            promotionNumber: promotionNumber++,
            updatedAt: new Date(),
          });
          promotions.push({
            userId: a.userId,
            attendeeId: id,
            name: a.name,
            promotedFromPosition: a.waitlistPosition || 0,
            message: i === 0 ? `✅ ${a.name} promoted from the waitlist` : `👨‍👩‍👧‍👦 ${a.name} (family member) promoted`,
          });
        });
      }

      // Number the households still waiting, in the same order (everyone in a household shares its number)
      waitlistHouseholds(attendees.filter((a) => !promotedIds.has(a.id))).forEach((household, index) =>
        household.forEach((id) => batch.update(byId.get(id)!.ref, { waitlistPosition: index + 1, updatedAt: new Date() }))
      );

      const afterPromotion = attendees.map(a => promotedIds.has(a.id) ? { ...a, rsvpStatus: 'going' } : a);
      const promotedUnpaid = afterPromotion.filter(a => promotedIds.has(a.id) && a.paymentStatus !== 'paid' && !a.paymentTransactionId && !a.settledFree && a.price !== 0);
      batch.update(eventRef, { attendingCount: countConfirmedAttendees(eventDoc.data()?.pricing, afterPromotion),
        reservedSeatCount: paidOnline ? reservedSeats(attendees, holds) + promotedUnpaid.length : 0 });


      console.log(`✅ Auto-promotion completed: ${promotions.length} users promoted`);
      return { success: true, promotionsCount: promotions.length, promotedUsers: promotions, errors: [] };
    });
  } catch (error) {
    console.error('🚨 Auto-promotion failed:', error);
    return {
      success: false,
      promotionsCount: 0,
      promotedUsers: [],
      errors: [error instanceof Error ? error.message : 'Unknown error in auto-promotion']
    };
  }
};

// Manual recalculation for admin tools
export const manualRecalculateWaitlistPositions = async (eventId: string): Promise<void> => {
  try {
    const snap = await db
      .collection('events')
      .doc(eventId)
      .collection('attendees')
      .where('rsvpStatus', '==', 'waitlisted')
      .get();

    // Sort with fallbacks when timestamp fields are missing
    const ordered = snap.docs.slice().sort((a, b) => {
      const ad = a.data() as any;
      const bd = b.data() as any;
      const aTime: Timestamp | null = ad.originalWaitlistJoinedAt || ad.waitlistJoinedAt || null;
      const bTime: Timestamp | null = bd.originalWaitlistJoinedAt || bd.waitlistJoinedAt || null;
      const aMs = aTime ? aTime.toMillis() : a.createTime.toMillis();
      const bMs = bTime ? bTime.toMillis() : b.createTime.toMillis();
      return aMs - bMs;
    });


    const batch = db.batch();
    ordered.forEach((doc, index) => {
      batch.update(doc.ref, {
        waitlistPosition: index + 1,
        updatedAt: new Date(),
      });
    });

    await batch.commit();
    console.log('Manual recalculation:', ordered.length, 'waitlisted attendees');
  } catch (error) {
    console.error('Error in manual recalculation:', error);
    throw error;
  }
};
