import { countConfirmedAttendees, fullEventMessage, seatsLeft } from './seatRules';

describe('seatRules', () => {
  const going = (n: number, extra: Record<string, unknown> = {}) => Array.from({ length: n }, () => ({ rsvpStatus: 'going', ...extra }));

  it('free events: everyone going takes a seat; Hotworx 17 going of 15 leaves none', () => {
    expect(seatsLeft({ maxAttendees: 15 }, [...going(17), { rsvpStatus: 'waitlisted' }])).toBe(0);
    expect(seatsLeft({ maxAttendees: 15 }, going(14))).toBe(1);
  });

  it('paid events: only paid (or settled-free) spots count', () => {
    const pricing = { requiresPayment: true, adultPrice: 2500 };
    const list = [...going(3, { paymentStatus: 'paid' }), ...going(2, { paymentStatus: 'unpaid' }), { rsvpStatus: 'going', settledFree: true }];
    expect(countConfirmedAttendees(pricing, list)).toBe(4);
    expect(seatsLeft({ maxAttendees: 5, pricing }, list)).toBe(1);
  });

  it('no limit', () => {
    expect(seatsLeft({}, going(500))).toBe(Number.POSITIVE_INFINITY);
  });

  it('messages', () => {
    expect(fullEventMessage(0)).toBe('This event is full.');
    expect(fullEventMessage(1)).toBe('Only 1 spot is left for this event.');
    expect(fullEventMessage(3)).toBe('Only 3 spots are left for this event.');
  });
});
