import type { Attendee } from '../types/attendee';

/**
 * The waitlist in the order people move up. One place per booking: everyone a member has waiting
 * (themselves, family, guests) moves up together. Order: a position the organizer set first, then
 * when they joined. This mirrors planPromotions in functions/src/autoPromotionService.ts, which
 * does the promoting, so the number a member sees is the order they will be promoted in.
 * The place is counted from this list rather than read from waitlistPosition: that field is only
 * renumbered when someone is promoted, so it has gaps after people leave and is missing on new joins.
 */
export interface WaitlistPlace {
  userId: string;
  /** 1 = next to move up */
  position: number;
  /** This booking's waitlisted people, primary first */
  attendees: Attendee[];
  joinedAt: Date | null;
}

const toMillis = (v: any): number => {
  if (v?.toMillis) return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  if (typeof v?.seconds === 'number') return v.seconds * 1000;
  return Number.POSITIVE_INFINITY; // not saved yet (pending server time): the newest
};
const joinedMillis = (a: Partial<Attendee>) => toMillis(a.originalWaitlistJoinedAt ?? a.waitlistJoinedAt ?? a.createdAt);
const setPosition = (a: Partial<Attendee>) =>
  typeof a.waitlistPosition === 'number' && a.waitlistPosition > 0 ? a.waitlistPosition : Number.POSITIVE_INFINITY;
const compare = (x: number | string, y: number | string) => (x === y ? 0 : x < y ? -1 : 1);
const isPrimary = (a: Partial<Attendee>) => a.attendeeType === 'primary' || a.relationship === 'self';

export function waitlistOrder(a: Partial<Attendee>, b: Partial<Attendee>): number {
  return (
    compare(setPosition(a), setPosition(b)) ||
    compare(joinedMillis(a), joinedMillis(b)) ||
    compare(a.attendeeId || a.id || '', b.attendeeId || b.id || '')
  );
}

export function waitlistQueue(attendees: Attendee[]): WaitlistPlace[] {
  const byUser = new Map<string, Attendee[]>();
  attendees
    .filter((a) => a.rsvpStatus === 'waitlisted')
    .forEach((a) => {
      const key = a.userId || a.attendeeId;
      byUser.set(key, [...(byUser.get(key) || []), a]);
    });
  return [...byUser.entries()]
    .map(([userId, list]) => ({ userId, first: [...list].sort(waitlistOrder)[0], list }))
    .sort((x, y) => waitlistOrder(x.first, y.first))
    .map(({ userId, first, list }, i) => {
      const joined = joinedMillis(first);
      return {
        userId,
        position: i + 1,
        attendees: [...list].sort((x, y) => Number(isPrimary(y)) - Number(isPrimary(x)) || waitlistOrder(x, y)),
        joinedAt: Number.isFinite(joined) ? new Date(joined) : null,
      };
    });
}

/** A member's place in the queue, or null when they have nobody waiting */
export const waitlistPlaceOf = (queue: WaitlistPlace[], userId: string | null | undefined) =>
  (userId && queue.find((p) => p.userId === userId)) || null;
