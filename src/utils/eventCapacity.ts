import { safeToDate } from './dateUtils';

export interface SeatStatus {
  /** 0 = no limit */
  max: number;
  taken: number;
  reserved: number;
  /** null when the event has no limit */
  left: number | null;
  /** Every spot is taken and the event has not ended yet */
  soldOut: boolean;
  /** Sold out, but people can still join the waitlist */
  waitlistOpen: boolean;
}

/**
 * Seats of an event, from the event document. attendingCount is recounted by the server on every
 * attendee change (onAttendeeChange) and is the count the booking limit checks (on paid events only
 * paid spots count), and event lists listen to the event live, so "sold out" appears and clears by
 * itself as people book, cancel or are moved up from the waitlist.
 */
export function seatStatus(
  event: { maxAttendees?: number | null; attendingCount?: number | null; reservedSeatCount?: number | null; waitlistEnabled?: boolean; startAt?: unknown; endAt?: unknown } | null | undefined,
  now: number = Date.now()
): SeatStatus {
  const max = Number(event?.maxAttendees) > 0 ? Number(event?.maxAttendees) : 0;
  const taken = Math.max(0, Number(event?.attendingCount) || 0);
  const reserved = Math.max(0, Number(event?.reservedSeatCount) || 0);
  const ends = safeToDate(event?.endAt) || safeToDate(event?.startAt);
  const ended = ends ? ends.getTime() < now : false;
  const soldOut = max > 0 && taken + reserved >= max && !ended;
  return {
    max,
    taken,
    reserved,
    left: max > 0 ? Math.max(0, max - taken - reserved) : null,
    soldOut,
    waitlistOpen: soldOut && Boolean(event?.waitlistEnabled),
  };
}
