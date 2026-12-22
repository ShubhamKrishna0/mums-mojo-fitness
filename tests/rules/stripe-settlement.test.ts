import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminDb, clearFirestore, closeClients, PROJECT_ID } from './emulator';
import { reconcilePendingStripeFees, syncStripeSettlement } from '../../functions/src/services/stripeSettlement';

const receipt = () => ({ amount: 8167, currency: 'usd', status: 'paid', stripePaymentIntentId: 'pi_test', eventId: 'e', userId: 'u',
  metadata: { breakdown: [{ attendeeId: 'a', price: 7900, eventSupport: 0 }] } });
const provider = () => ({ id: 'pi_test', amount: 8167, currency: 'usd', status: 'succeeded', metadata: { transactionId: 'tx', eventId: 'e', userId: 'u' },
  latest_charge: { id: 'ch_test', amount: 8167, currency: 'usd', payment_intent: 'pi_test', payment_method_details: { type: 'link' },
    balance_transaction: { id: 'txn_fee', amount: 8167, currency: 'usd', fee: 242, net: 7925, source: 'ch_test' } } });
beforeEach(async () => {
  if (!PROJECT_ID.startsWith('demo-') || !process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Emulator required');
  await clearFirestore(); await adminDb.doc('payment_transactions/tx').set(receipt());
});
afterAll(closeClients);

describe('Stripe reporting metadata transactions', () => {
  it('imports verified provider facts idempotently without changing the charge or ticket snapshot', async () => {
    const stripe = { paymentIntents: { retrieve: vi.fn(async () => provider()) } };
    await syncStripeSettlement(adminDb, stripe, 'tx');
    const first = await adminDb.doc('payment_transactions/tx').get();
    expect(first.data()).toMatchObject({ ...receipt(), stripeSettlement: { state: 'available', feeCents: 242, netCents: 7925 } });
    await syncStripeSettlement(adminDb, stripe, 'tx');
    expect((await adminDb.doc('payment_transactions/tx').get()).updateTime.isEqual(first.updateTime)).toBe(true);
  });
  it('retries an asynchronous balance through bounded scheduled work', async () => {
    const p: any = provider(); p.latest_charge.balance_transaction = null;
    const stripe = { paymentIntents: { retrieve: vi.fn(async () => p) } };
    await syncStripeSettlement(adminDb, stripe, 'tx');
    expect((await adminDb.doc('payment_transactions/tx').get()).data().stripeSettlement.state).toBe('pending');
    await adminDb.doc('payment_transactions/tx').update({ stripeFeeWorkAt: new Date(0) });
    p.latest_charge.balance_transaction = provider().latest_charge.balance_transaction;
    await reconcilePendingStripeFees(adminDb, stripe);
    const done = (await adminDb.doc('payment_transactions/tx').get()).data();
    expect(done.stripeSettlement.state).toBe('available'); expect(done.stripeFeeWorkAt).toBeUndefined();
  });
  it('does not let a slow pending lookup erase a concurrent verified result', async () => {
    let release: (p: any) => void = () => {};
    let started: () => void = () => {};
    const began = new Promise<void>(resolve => { started = resolve; });
    const pending = new Promise<any>(resolve => { release = resolve; });
    const slow = syncStripeSettlement(adminDb, { paymentIntents: { retrieve: () => { started(); return pending; } } }, 'tx');
    await began;
    await syncStripeSettlement(adminDb, { paymentIntents: { retrieve: async () => provider() } }, 'tx');
    const p: any = provider(); p.latest_charge.balance_transaction = null; release(p); await slow;
    expect((await adminDb.doc('payment_transactions/tx').get()).data().stripeSettlement.state).toBe('available');
  });
  it('caps provider failures and never treats them as zero actual fees', async () => {
    await adminDb.doc('payment_transactions/tx').update({ stripeFeeAttempts: 7 });
    await syncStripeSettlement(adminDb, { paymentIntents: { retrieve: async () => { throw new Error('provider timeout'); } } }, 'tx');
    const data = (await adminDb.doc('payment_transactions/tx').get()).data();
    expect(data.stripeSettlement.state).toBe('requires_review'); expect(data.stripeFeeWorkAt).toBeUndefined();
    expect(data.status).toBe('paid'); expect(data.amount).toBe(8167);
  });
  it('rejects a stale lookup if the underlying payment changed', async () => {
    await syncStripeSettlement(adminDb, { paymentIntents: { retrieve: async () => {
      await adminDb.doc('payment_transactions/tx').update({ amount: 1 }); return provider();
    } } }, 'tx');
    expect((await adminDb.doc('payment_transactions/tx').get()).data().stripeSettlement).toBeUndefined();
  });
  it('flags an existing fee snapshot if the stored payment no longer matches the provider', async () => {
    const stripe = { paymentIntents: { retrieve: async () => provider() } };
    await syncStripeSettlement(adminDb, stripe, 'tx');
    await adminDb.doc('payment_transactions/tx').update({ amount: 1 });
    await syncStripeSettlement(adminDb, stripe, 'tx');
    expect((await adminDb.doc('payment_transactions/tx').get()).data().stripeSettlement.state).toBe('requires_review');
  });
});
