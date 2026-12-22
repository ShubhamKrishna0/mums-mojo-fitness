import { describe, expect, it } from 'vitest';
import { seatStatus } from './eventCapacity';

const now = new Date('2026-10-05T12:00:00Z').getTime();
const upcoming = { startAt: new Date('2026-10-17T15:00:00Z'), endAt: new Date('2026-10-17T16:00:00Z') };

describe('seatStatus', () => {
  it('removes reserved seats from availability without calling them paid attendees', () => {
    expect(seatStatus({ ...upcoming, maxAttendees: 15, attendingCount: 12, reservedSeatCount: 3 }, now))
      .toMatchObject({ taken: 12, reserved: 3, left: 0, soldOut: true });
    expect(seatStatus({ ...upcoming, maxAttendees: 15, attendingCount: 12, reservedSeatCount: 2 }, now).left).toBe(1);
  });
  it('Hotworx: 15 of 15 is sold out, with the waitlist open', () => {
    expect(seatStatus({ ...upcoming, maxAttendees: 15, attendingCount: 15, waitlistEnabled: true }, now)).toEqual({
      max: 15,
      taken: 15,
      reserved: 0,
      left: 0,
      soldOut: true,
      waitlistOpen: true,
    });
  });

  it('clears as soon as a spot opens, and counts an overbooked event as sold out', () => {
    expect(seatStatus({ ...upcoming, maxAttendees: 15, attendingCount: 14 }, now)).toMatchObject({ soldOut: false, left: 1 });
    expect(seatStatus({ ...upcoming, maxAttendees: 15, attendingCount: 17 }, now)).toMatchObject({ soldOut: true, left: 0, waitlistOpen: false });
  });

  it('never for events without a limit or that are over', () => {
    expect(seatStatus({ ...upcoming, maxAttendees: 0, attendingCount: 80 }, now)).toMatchObject({ soldOut: false, left: null });
    expect(seatStatus({ ...upcoming, attendingCount: 80 }, now).soldOut).toBe(false);
    expect(seatStatus({ maxAttendees: 10, attendingCount: 10, startAt: new Date('2026-10-01T15:00:00Z') }, now).soldOut).toBe(false);
    expect(seatStatus(null, now)).toMatchObject({ soldOut: false, max: 0, taken: 0 });
  });
});
