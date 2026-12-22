import { FieldValue, Firestore, Timestamp } from 'firebase-admin/firestore';

export interface StripeSettlement {
  state: 'pending' | 'available' | 'requires_review';
  paymentIntentId: string;
  chargeId?: string;
  balanceTransactionId?: string;
  grossCents: number;
  feeCents: number;
  netCents: number;
  currency: string;
  methodType?: string;
  reason?: string;
}

/** Read-only provider lookup. Never changes a charge, refund, booking or purchase price. */
export async function loadStripeSettlement(stripe: any, transactionId: string, record: any): Promise<StripeSettlement> {
  const base: StripeSettlement = { state: 'pending', paymentIntentId: record.stripePaymentIntentId,
    grossCents: record.amount, currency: record.currency, feeCents: 0, netCents: 0 };
  const review = (reason: string): StripeSettlement => ({ ...base, state: 'requires_review', reason });
  const options = { timeout: 10_000, maxNetworkRetries: 0 };
  const intent = await stripe.paymentIntents.retrieve(record.stripePaymentIntentId, { expand: ['latest_charge.balance_transaction'] }, options);
  if (intent.id !== record.stripePaymentIntentId || intent.amount !== record.amount
    || intent.currency.toLowerCase() !== String(record.currency).toLowerCase()
    || (intent.metadata?.transactionId && intent.metadata.transactionId !== transactionId)
    || (intent.metadata?.eventId && intent.metadata.eventId !== record.eventId)
    || (intent.metadata?.userId && intent.metadata.userId !== record.userId)) return review('payment_binding_mismatch');
  if (intent.status !== 'succeeded') return review('payment_not_captured');
  if (!intent.latest_charge) return { ...base, reason: 'balance_transaction_not_ready' };
  const charge = typeof intent.latest_charge === 'string'
    ? await stripe.charges.retrieve(intent.latest_charge, { expand: ['balance_transaction'] }, options) : intent.latest_charge;
  if ((typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id) !== intent.id
    || charge.amount !== record.amount || charge.currency !== intent.currency) return review('charge_binding_mismatch');
  if (!charge.balance_transaction) return { ...base, chargeId: charge.id, reason: 'balance_transaction_not_ready' };
  const balance = typeof charge.balance_transaction === 'string'
    ? await stripe.balanceTransactions.retrieve(charge.balance_transaction, {}, options) : charge.balance_transaction;
  if (!balance.id || balance.currency !== intent.currency || balance.amount !== record.amount
    || (typeof balance.source === 'string' ? balance.source : balance.source?.id) !== charge.id
    || !Number.isSafeInteger(balance.fee) || balance.fee < 0 || balance.net !== balance.amount - balance.fee) return review('balance_binding_mismatch');
  return { state: 'available', paymentIntentId: intent.id, chargeId: charge.id, balanceTransactionId: balance.id,
    grossCents: balance.amount, feeCents: balance.fee, netCents: balance.net, currency: balance.currency,
    methodType: charge.payment_method_details?.type || 'unknown' };
}

/** Optimistic provider reads, transactional writes: stale/pending lookups never erase verified facts. */
export async function syncStripeSettlement(db: Firestore, stripe: any, transactionId: string) {
  const ref = db.collection('payment_transactions').doc(transactionId);
  const record = (await ref.get()).data();
  if (!record?.stripePaymentIntentId || !['paid', 'cancelled'].includes(record.status)) {
    if (record?.stripeFeeWorkAt) await db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data();
      if (current && (!current.stripePaymentIntentId || !['paid', 'cancelled'].includes(current.status))) {
        tx.update(ref, { stripeFeeWorkAt: FieldValue.delete() });
      }
    });
    return;
  }
  let result: StripeSettlement;
  try { result = await loadStripeSettlement(stripe, transactionId, record); }
  catch { result = { state: 'pending', paymentIntentId: record.stripePaymentIntentId, grossCents: record.amount,
    feeCents: 0, netCents: 0, currency: record.currency, reason: 'provider_lookup_failed' }; }
  return db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (!current || current.stripePaymentIntentId !== record.stripePaymentIntentId || current.amount !== record.amount
      || current.currency !== record.currency || current.userId !== record.userId || current.eventId !== record.eventId
      || !['paid', 'cancelled'].includes(current.status)) return;
    if (current.stripeSettlement?.state === 'available') {
      const saved = current.stripeSettlement;
      const valid = saved.paymentIntentId === current.stripePaymentIntentId && saved.grossCents === current.amount
        && String(saved.currency).toLowerCase() === String(current.currency).toLowerCase();
      if (result.state === 'pending' && valid) return current.stripeSettlement;
      if (valid && result.state === 'available' && current.stripeSettlement.balanceTransactionId === result.balanceTransactionId
        && current.stripeSettlement.feeCents === result.feeCents && current.stripeSettlement.netCents === result.netCents) return current.stripeSettlement;
    }
    const attempts = (Number.isSafeInteger(current.stripeFeeAttempts) ? current.stripeFeeAttempts : 0) + 1;
    if (result.state === 'pending' && attempts >= 8) result = { ...result, state: 'requires_review', reason: 'lookup_limit_reached' };
    tx.update(ref, { stripeSettlement: result, stripeFeeAttempts: attempts,
      stripeFeeCheckedAt: Timestamp.now(), stripeFeeWorkAt: result.state === 'pending'
        ? Timestamp.fromMillis(Date.now() + 4 * 3600_000) : FieldValue.delete() });
    return result;
  });
}

export async function syncStripeSettlementForIntent(db: Firestore, stripe: any, intentId: string) {
  try {
    const records = await db.collection('payment_transactions').where('stripePaymentIntentId', '==', intentId).limit(2).get();
    if (records.size === 1) await syncStripeSettlement(db, stripe, records.docs[0].id);
  } catch {
    // Receipt settlement already succeeded. Durable fee work remains for the hourly worker.
    console.error('Stripe fee reporting deferred; payment confirmation is unaffected', { paymentIntentId: intentId });
  }
}

export async function reconcilePendingStripeFees(db: Firestore, stripe: any) {
  const due = await db.collection('payment_transactions').where('stripeFeeWorkAt', '<=', Timestamp.now()).limit(25).get();
  for (const record of due.docs) {
    try { await syncStripeSettlement(db, stripe, record.id); }
    catch { console.error('Stripe fee reporting record needs attention', { transactionId: record.id }); }
  }
}
