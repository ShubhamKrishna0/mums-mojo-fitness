import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./actions', () => ({ markRefunded: vi.fn(), setAttendeePaid: vi.fn() }));

const { FamilyBookingsTable } = await import('./FamilyBookingsTable');
const { groupFamilies } = await import('./model');

const free = { requiresPayment: false, adultPrice: 0 } as any;
const att = (id: string, userId: string, extra: object = {}) =>
  ({ id, attendeeId: id, userId, eventId: 'e1', name: id, ageGroup: 'adult', attendeeType: 'primary', relationship: 'self', rsvpStatus: 'going', paymentStatus: 'paid', ...extra }) as any;

describe('FamilyBookingsTable waitlist', () => {
  // Hotworx-like: full, with people waiting (one booking has two people waiting)
  const families = groupFamilies(
    'e1',
    [
      att('Aina Rai', 'u1', { createdAt: new Date('2026-09-16T10:00:00') }),
      att('Deepti Gupta', 'u5', { rsvpStatus: 'waitlisted', waitlistPosition: 5, waitlistJoinedAt: new Date('2026-10-03T09:21:00') }),
      att('Khushboo Koutu', 'u2', { rsvpStatus: 'waitlisted', waitlistPosition: 1, createdAt: new Date('2026-09-16T12:32:00') }),
      att('Test LastName', 'u6', { rsvpStatus: 'waitlisted', waitlistJoinedAt: new Date('2026-10-05T06:21:49') }),
      att('Test again', 'u6', { rsvpStatus: 'waitlisted', waitlistJoinedAt: new Date('2026-10-05T06:22:01') }),
    ],
    [],
    free
  );

  it('shows booked families, then a waitlist section in queue order with when each joined', () => {
    render(<FamilyBookingsTable families={families} totalFamilies={families.length} people={{}} pricing={free} onCancel={() => undefined} />);
    const rows = screen.getAllByRole('row').map((r) => r.textContent || '');
    const section = rows.findIndex((t) => t.startsWith('Waitlist'));
    expect(rows[section]).toContain('3 bookings · 4 people, in the order they move up');
    expect(rows.slice(1, section).join()).toContain('Aina Rai');
    expect(rows[1]).toContain("RSVP'd Sep 16, 10:00 AM");
    expect(rows.slice(section + 1).map((t) => t.match(/#\d+\s*[A-Za-z]+ [A-Za-z]+/)?.[0])).toEqual([
      '#1Khushboo Koutu',
      '#2Deepti Gupta',
      '#3Test LastName',
    ]);
    expect(rows[section + 2]).toContain('Joined the waitlist Oct 3, 9:21 AM');
    expect(rows[section + 3]).toMatch(/Test LastName.*2Joined the waitlist Oct 5, 6:21 AM.*Remove/);
  });

  it('a going family with someone waiting shows them next to the people count', () => {
    const mixed = groupFamilies(
      'e1',
      [att('Mom', 'u1'), att('Kid', 'u1', { attendeeType: 'family_member', relationship: 'child', rsvpStatus: 'waitlisted' })],
      [],
      free
    );
    render(<FamilyBookingsTable families={mixed} totalFamilies={1} people={{}} pricing={free} onCancel={() => undefined} />);
    const row = screen.getByRole('button', { name: /Mom/ }).closest('tr')!;
    expect(within(row).getByText('+1 waitlist #1')).toBeTruthy();
    expect(screen.queryByText(/bookings? ·/)).toBeNull();
  });
});
