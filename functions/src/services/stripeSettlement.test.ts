import { loadStripeSettlement, syncStripeSettlementForIntent } from './stripeSettlement';
const record = () => ({ amount: 8167, currency: 'USD', stripePaymentIntentId: 'pi_test', eventId: 'e', userId: 'u' });
const intent = () => ({ id: 'pi_test', amount: 8167, currency: 'usd', status: 'succeeded', metadata: { transactionId: 'tx', eventId: 'e', userId: 'u' },
  latest_charge: { id: 'py_charge', amount: 8167, currency: 'usd', payment_intent: 'pi_test', payment_method_details: { type: 'link' },
    balance_transaction: { id: 'txn_fee', amount: 8167, currency: 'usd', fee: 242, net: 7925, source: 'py_charge' } } });
const client = (i: any) => ({ paymentIntents: { retrieve: jest.fn(async () => i) } });

describe('actual Stripe settlement', () => {
  it('does not turn reporting database failures into payment-webhook failures', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(syncStripeSettlementForIntent({ collection: () => { throw new Error('Firestore unavailable'); } } as any, {}, 'pi_test')).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled(); log.mockRestore();
  });
  it('imports actual Link fees instead of substituting the card estimate', async () => {
    expect(await loadStripeSettlement(client(intent()), 'tx', record())).toMatchObject({ state: 'available', feeCents: 242, netCents: 7925, methodType: 'link' });
  });
  it('waits for asynchronous balance transactions rather than reporting a zero fee as actual', async () => {
    const i: any = intent(); i.latest_charge.balance_transaction = null;
    expect(await loadStripeSettlement(client(i), 'tx', record())).toMatchObject({ state: 'pending', reason: 'balance_transaction_not_ready' });
  });
  it.each(['amount', 'currency', 'transactionId', 'eventId', 'userId'])('fails closed when payment %s is mismatched', async key => {
    const i: any = intent();
    if (key === 'amount') i.amount++; else if (key === 'currency') i.currency = 'eur'; else i.metadata[key] = 'other';
    expect((await loadStripeSettlement(client(i), 'tx', record())).state).toBe('requires_review');
  });
  it.each(['amount', 'currency', 'source', 'net', 'fee'])('rejects invalid balance transaction %s', async key => {
    const i: any = intent(); i.latest_charge.balance_transaction[key] = key === 'currency' ? 'eur' : key === 'source' ? 'ch_other' : -1;
    expect((await loadStripeSettlement(client(i), 'tx', record())).state).toBe('requires_review');
  });
  it('supports unexpanded charge and balance references using read-only API calls', async () => {
    const i: any = intent(); const c: any = i.latest_charge; const b = c.balance_transaction;
    c.balance_transaction = b.id; i.latest_charge = c.id;
    const stripe = { ...client(i), charges: { retrieve: jest.fn(async () => c) }, balanceTransactions: { retrieve: jest.fn(async () => b) } };
    expect((await loadStripeSettlement(stripe, 'tx', record())).state).toBe('available');
    expect(stripe.charges.retrieve).toHaveBeenCalledTimes(1);
    expect(stripe.balanceTransactions.retrieve).toHaveBeenCalledTimes(1);
  });
});
