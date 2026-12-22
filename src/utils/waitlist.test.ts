import { describe, expect, it } from 'vitest';
import type { Attendee } from '../types/attendee';
import { waitlistPlaceOf, waitlistQueue } from './waitlist';

const at = (iso: string) => new Date(iso);
const person = (id: string, userId: string, extra: Partial<Attendee> = {}) =>
  ({ attendeeId: id, id, eventId: 'e1', userId, attendeeType: 'primary', relationship: 'self', name: id, ageGroup: 'adult', rsvpStatus: 'waitlisted', ...extra }) as Attendee;

describe('waitlistQueue', () => {
  // The Hotworx waitlist as it is in production: positions 1–5 set, a later join without one
  const hotworx = [
    person('Mansi', 'u2', { waitlistPosition: 2, createdAt: at('2026-09-16T16:37:09Z') }),
    person('Deepti', 'u5', { waitlistPosition: 5, waitlistJoinedAt: at('2026-10-03T13:21:00Z'), createdAt: at('2026-10-03T13:21:00Z') }),
    person('Ramya', 'u3', { waitlistPosition: 3, createdAt: at('2026-09-23T02:12:20Z') }),
    person('Khushboo', 'u1', { waitlistPosition: 1, createdAt: at('2026-09-16T16:32:07Z') }),
    person('Test', 'u6', { waitlistJoinedAt: at('2026-10-05T10:22:01Z'), createdAt: at('2026-10-05T10:22:01Z') }),
    person('Gemini', 'u4', { waitlistPosition: 4, waitlistJoinedAt: at('2026-10-03T13:09:47Z'), createdAt: at('2026-10-03T13:09:47Z') }),
    person('Test again', 'u6', { waitlistJoinedAt: at('2026-10-05T10:21:49Z'), createdAt: at('2026-10-05T10:21:49Z') }),
    person('Going', 'u7', { rsvpStatus: 'going' }),
  ];

  it('orders by the set position, then by when people joined; one place per member', () => {
    const queue = waitlistQueue(hotworx);
    expect(queue.map((p) => p.attendees[0].name)).toEqual(['Khushboo', 'Mansi', 'Ramya', 'Gemini', 'Deepti', 'Test again']);
    expect(queue.map((p) => p.position)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(queue[5].attendees).toHaveLength(2);
    expect(queue[5].joinedAt).toEqual(at('2026-10-05T10:21:49Z'));
  });

  it('closes the gap when someone ahead leaves', () => {
    const queue = waitlistQueue(hotworx.filter((a) => a.name !== 'Mansi'));
    expect(waitlistPlaceOf(queue, 'u3')?.position).toBe(2);
    expect(waitlistPlaceOf(queue, 'u6')?.position).toBe(5);
    expect(waitlistPlaceOf(queue, 'u7')).toBeNull();
  });

  it("counts a family member who is waiting while the member's own spot is confirmed", () => {
    const queue = waitlistQueue([
      person('Mom', 'u1', { rsvpStatus: 'going' }),
      person('Kid', 'u1', { attendeeType: 'family_member', relationship: 'child', waitlistJoinedAt: at('2026-10-01T10:00:00Z') }),
      person('Later', 'u2', { waitlistJoinedAt: at('2026-10-02T10:00:00Z') }),
    ]);
    expect(queue.map((p) => [p.userId, p.attendees.map((a) => a.name)])).toEqual([['u1', ['Kid']], ['u2', ['Later']]]);
  });

  it('puts a join that is still saving (no server time yet) last, and lists the primary first', () => {
    const queue = waitlistQueue([
      person('Kid', 'u1', { attendeeType: 'family_member', relationship: 'child', createdAt: null }),
      person('Mom', 'u1', { createdAt: null }),
      person('Earlier', 'u2', { createdAt: { seconds: 1_790_000_000 } }),
    ]);
    expect(queue.map((p) => p.userId)).toEqual(['u2', 'u1']);
    expect(queue[1].attendees.map((a) => a.name)).toEqual(['Mom', 'Kid']);
    expect(queue[1].joinedAt).toBeNull();
  });
});
