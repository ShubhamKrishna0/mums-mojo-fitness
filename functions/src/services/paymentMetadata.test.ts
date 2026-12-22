import { buildPaymentMetadata } from './paymentMetadata';
it('never accepts client replacements for transaction, event, payer or attendee identity', () => {
  const server = { eventId: 'event', userId: 'owner', transactionId: 'transaction', attendeeIds: 'one,two', isGuest: 'false', payerEmail: 'owner@example.com' };
  const attacker = Object.fromEntries(Object.keys(server).map(key => [key, 'forged']));
  expect(buildPaymentMetadata({ ...attacker, campaign: 'invitation' }, server)).toEqual({ campaign: 'invitation', ...server });
});
it('limits malformed or oversized metadata without dropping server fields', () => {
  const client = Object.fromEntries(Array.from({ length: 70 }, (_, i) => [`key${i}`, 'x'.repeat(900)]));
  const result = buildPaymentMetadata(client, { transactionId: 'transaction' });
  expect(Object.keys(result)).toHaveLength(50); expect(result.transactionId).toBe('transaction');
  expect(result.key0).toHaveLength(500);
  expect(buildPaymentMetadata({ nested: {}, 'bad[key]': 'x' }, { eventId: 'event' })).toEqual({ eventId: 'event' });
});
