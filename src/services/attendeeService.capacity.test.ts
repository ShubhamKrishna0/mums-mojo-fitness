import { beforeEach, describe, expect, it, vi } from 'vitest';

// A Firestore stand-in: one event document and the writes a booking transaction makes
let eventData: Record<string, any> | null = null;
let writes: { type: 'set' | 'update'; path: string; data: any }[] = [];
let idCounter = 0;

vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, ...path: string[]) => ({ path: path.join('/') }),
  doc: (...args: any[]) => {
    if (args.length === 1) return { path: `${args[0].path}/new${++idCounter}`, id: `new${idCounter}` };
    const path = args.slice(1).join('/');
    return { path, id: args[args.length - 1] };
  },
  runTransaction: async (_db: unknown, fn: (tx: any) => Promise<void>) => {
    const pending: typeof writes = [];
    await fn({
      get: async () => ({ exists: () => eventData !== null, data: () => eventData }),
      set: (ref: any, data: any) => pending.push({ type: 'set', path: ref.path, data }),
      update: (ref: any, data: any) => pending.push({ type: 'update', path: ref.path, data }),
    });
    writes.push(...pending); // committed only when the function did not throw
  },
  serverTimestamp: () => 'NOW',
  deleteDoc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  onSnapshot: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(),
  updateDoc: vi.fn(),
  where: vi.fn(),
}));

const { bulkUpsertAttendees, spotsLeft } = await import('./attendeeService');
const { CapacityError } = await import('../errors');

const person = (name: string, extra: Record<string, unknown> = {}) => ({
  eventId: 'e1',
  userId: 'u1',
  attendeeType: 'primary' as const,
  relationship: 'self' as const,
  name,
  ageGroup: 'adult' as const,
  rsvpStatus: 'going' as const,
  ...extra,
});
const attendeeWrites = () => writes.filter((w) => w.type === 'set');
const countWrite = () => writes.find((w) => w.type === 'update' && w.path === 'events/e1')?.data.attendingCount;

beforeEach(() => {
  writes = [];
  idCounter = 0;
});

describe('booking respects the event limit', () => {
  it('gives the last spot to the first person and waitlists the rest (14 of 15 going)', async () => {
    eventData = { maxAttendees: 15, attendingCount: 14, waitlistEnabled: true };
    const booked = await bulkUpsertAttendees('e1', [person('Gemini'), person('Deepti', { userId: 'u2' })]);
    expect(booked.statuses).toEqual(['going', 'waitlisted']);
    expect(booked.waitlisted).toEqual([booked[1]]);
    expect(attendeeWrites().map((w) => w.data.rsvpStatus)).toEqual(['going', 'waitlisted']);
    expect(attendeeWrites()[1].data).toMatchObject({ waitlistJoinedAt: 'NOW', originalWaitlistJoinedAt: 'NOW' });
    expect(countWrite()).toBe(15);
  });

  it('waitlists everyone when the event is already full and does not move the count', async () => {
    eventData = { maxAttendees: 15, attendingCount: 15, waitlistEnabled: true };
    const booked = await bulkUpsertAttendees('e1', [person('Late')]);
    expect(booked.statuses).toEqual(['waitlisted']);
    expect(countWrite()).toBeUndefined();
  });

  it('refuses a full event without a waitlist and writes nothing', async () => {
    eventData = { maxAttendees: 15, attendingCount: 15, waitlistEnabled: false };
    await expect(bulkUpsertAttendees('e1', [person('Late')])).rejects.toBeInstanceOf(CapacityError);
    expect(writes).toEqual([]);
  });

  it('books everyone when the event has no limit', async () => {
    eventData = { attendingCount: 40 };
    const booked = await bulkUpsertAttendees('e1', [person('A'), person('B')]);
    expect(booked.statuses).toEqual(['going', 'going']);
    expect(countWrite()).toBe(42);
  });

  it('paid events: an unpaid RSVP does not take a spot yet (capacity is checked at payment)', async () => {
    eventData = { maxAttendees: 15, attendingCount: 15, waitlistEnabled: true, pricing: { requiresPayment: true, adultPrice: 2500 } };
    const booked = await bulkUpsertAttendees('e1', [person('Payer', { paymentStatus: 'unpaid' })]);
    expect(booked.statuses).toEqual(['going']);
    expect(countWrite()).toBeUndefined();
  });

  it('spotsLeft', () => {
    expect(spotsLeft({ maxAttendees: 15 }, 17)).toBe(0);
    expect(spotsLeft({ maxAttendees: 15 }, 14)).toBe(1);
    expect(spotsLeft({}, 99)).toBe(Infinity);
  });
});
