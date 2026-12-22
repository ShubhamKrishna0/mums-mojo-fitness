import { holdsTicket, requiresOnlinePayment, isDiwaliEvent, hasTicketPass } from './ticketUtils';

const paidOnline = { requiresPayment: true, adultPrice: 2500 };

describe('holdsTicket', () => {
  it('gives a ticket only to paid or settled attendees when the event is paid online', () => {
    expect(holdsTicket({ name: 'Paid', paymentStatus: 'paid' }, paidOnline)).toBe(true);
    expect(holdsTicket({ name: 'Charged', paymentTransactionId: 'tx_1' }, paidOnline)).toBe(true);
    expect(holdsTicket({ name: 'Infant', settledFree: true }, paidOnline)).toBe(true);
    expect(holdsTicket({ name: 'Free kid', price: 0 }, paidOnline)).toBe(true);
    expect(holdsTicket({ name: 'Guest', paymentStatus: 'unpaid', price: 2500 }, paidOnline)).toBe(false);
    expect(holdsTicket({ name: 'Pending', paymentStatus: 'pending' }, paidOnline)).toBe(false);
    expect(holdsTicket({ name: 'Zelle', paymentStatus: 'waiting_for_approval' }, paidOnline)).toBe(false);
  });

  it('gives everyone a ticket on free and pay-at-the-door events', () => {
    const guest = { name: 'Guest', paymentStatus: 'unpaid' };
    expect(holdsTicket(guest, undefined)).toBe(true);
    expect(holdsTicket(guest, { isFree: true })).toBe(true);
    expect(holdsTicket(guest, { payThere: true, adultPrice: 1000 })).toBe(true);
  });
});

describe('requiresOnlinePayment', () => {
  it('is true for priced or support-only events and false otherwise', () => {
    expect(requiresOnlinePayment(paidOnline)).toBe(true);
    expect(requiresOnlinePayment({ eventSupportAmount: 500 })).toBe(true);
    expect(requiresOnlinePayment({ requiresPayment: false, adultPrice: 0 })).toBe(false);
    expect(requiresOnlinePayment(null)).toBe(false);
  });
});

describe('isDiwaliEvent', () => {
  it('returns true when ticketTemplate is explicitly diwali_diya', () => {
    expect(isDiwaliEvent({ ticketTemplate: 'diwali_diya' })).toBe(true);
    expect(isDiwaliEvent({ title: 'Community Mixer', ticketTemplate: 'diwali_diya' })).toBe(true);
  });

  it('returns true when event title references Diwali or Deepavali', () => {
    expect(isDiwaliEvent({ title: 'Grand Diwali Gala 2026' })).toBe(true);
    expect(isDiwaliEvent({ title: 'Celebrate Deepavali With Us' })).toBe(true);
    expect(isDiwaliEvent({ title: 'Festival of Lights Celebration' })).toBe(true);
  });

  it('returns false when ticketTemplate is explicitly none even if title references Diwali', () => {
    expect(isDiwaliEvent({ title: 'Grand Diwali Gala 2026', ticketTemplate: 'none' })).toBe(false);
    expect(isDiwaliEvent({ ticketTemplate: 'none' })).toBe(false);
  });

  it('returns false when ticketTemplate is another theme even if title mentions Diwali', () => {
    expect(isDiwaliEvent({ title: 'Diwali Night', ticketTemplate: 'golden_vip' })).toBe(false);
  });

  it('returns false for regular fitness and community events', () => {
    expect(isDiwaliEvent({ title: 'Hotworx Infrared Workout' })).toBe(false);
    expect(isDiwaliEvent({ title: 'Morning Yoga & Meditation' })).toBe(false);
    expect(isDiwaliEvent({ title: 'Moms Running Club 5K' })).toBe(false);
    expect(isDiwaliEvent({ title: 'Mojo Bootcamp', ticketTemplate: 'mojo_coral' })).toBe(false);
    expect(isDiwaliEvent(null)).toBe(false);
    expect(isDiwaliEvent(undefined)).toBe(false);
  });
});

describe('hasTicketPass', () => {
  it('returns false when event has no ticketTemplate or is null/undefined', () => {
    expect(hasTicketPass(null)).toBe(false);
    expect(hasTicketPass(undefined)).toBe(false);
    expect(hasTicketPass({})).toBe(false);
    expect(hasTicketPass({ ticketTemplate: undefined })).toBe(false);
    expect(hasTicketPass({ ticketTemplate: null })).toBe(false);
  });

  it('returns false when ticketTemplate is explicitly marked none', () => {
    expect(hasTicketPass({ ticketTemplate: 'none' })).toBe(false);
    expect(hasTicketPass({ title: 'VIP Gala', ticketTemplate: 'none' })).toBe(false);
  });

  it('returns true when an active ticketTemplate is selected', () => {
    expect(hasTicketPass({ ticketTemplate: 'mojo_coral' })).toBe(true);
    expect(hasTicketPass({ ticketTemplate: 'diwali_diya' })).toBe(true);
    expect(hasTicketPass({ ticketTemplate: 'golden_vip' })).toBe(true);
    expect(hasTicketPass({ ticketTemplate: 'holiday_envelope' })).toBe(true);
  });
});
