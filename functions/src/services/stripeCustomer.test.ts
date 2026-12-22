import { describePayment, getOrCreateStripeCustomer, stripeCustomerKey } from './stripeCustomer';

/** A Firestore stand-in holding stripe_customers docs in memory. */
function fakeDb(initial: Record<string, any> = {}) {
  const docs: Record<string, any> = { ...initial };
  const db: any = {
    collection: (name: string) => ({
      doc: (id: string) => ({
        get: async () => ({ data: () => docs[`${name}/${id}`] }),
        set: async (data: any) => {
          docs[`${name}/${id}`] = { ...(docs[`${name}/${id}`] || {}), ...data };
        },
      }),
    }),
  };
  return { db, docs };
}

function fakeStripe() {
  return {
    customers: {
      create: jest.fn(async (fields: any) => ({ id: 'cus_new', livemode: false, ...fields })),
      update: jest.fn(async (id: string) => ({ id })),
    },
  } as any;
}

describe('stripeCustomerKey', () => {
  it('keys members by uid and guests by email, else phone', () => {
    expect(stripeCustomerKey({ uid: 'u1', email: 'a@b.com' })).toBe('user_u1');
    expect(stripeCustomerKey({ email: ' Gina@Example.com ' })).toBe('guest_gina@example.com');
    expect(stripeCustomerKey({ phone: '+1 (555) 123-4567' })).toBe('guest_phone_15551234567');
    expect(stripeCustomerKey({})).toBeNull();
  });
});

describe('getOrCreateStripeCustomer', () => {
  it('creates a customer with the payer name, email and phone, and remembers it', async () => {
    const stripe = fakeStripe();
    const { db, docs } = fakeDb();
    const id = await getOrCreateStripeCustomer(stripe, db, 'user_u1', { name: 'Priya Shah', email: 'p@example.com', phone: '+15550001111' }, { mfmUserId: 'u1' });
    expect(id).toBe('cus_new');
    expect(stripe.customers.create).toHaveBeenCalledWith({
      name: 'Priya Shah',
      email: 'p@example.com',
      phone: '+15550001111',
      metadata: { source: 'mfm-website', mfmUserId: 'u1' },
    });
    expect(docs['stripe_customers/user_u1']).toMatchObject({ customerId: 'cus_new', name: 'Priya Shah' });
  });

  it('reuses the saved customer and keeps its details current', async () => {
    const stripe = fakeStripe();
    const { db } = fakeDb({ 'stripe_customers/user_u1': { customerId: 'cus_saved' } });
    const id = await getOrCreateStripeCustomer(stripe, db, 'user_u1', { name: 'Priya S', email: 'p@example.com' });
    expect(id).toBe('cus_saved');
    expect(stripe.customers.update).toHaveBeenCalledWith('cus_saved', expect.objectContaining({ name: 'Priya S', email: 'p@example.com' }));
    expect(stripe.customers.create).not.toHaveBeenCalled();
  });

  it('makes a new customer when the saved one no longer exists in this Stripe account or mode', async () => {
    const stripe = fakeStripe();
    stripe.customers.update.mockRejectedValue(Object.assign(new Error('No such customer'), { code: 'resource_missing' }));
    const { db, docs } = fakeDb({ 'stripe_customers/guest_g@example.com': { customerId: 'cus_test_mode' } });
    const id = await getOrCreateStripeCustomer(stripe, db, 'guest_g@example.com', { name: 'Gina Lopez', email: 'g@example.com' });
    expect(id).toBe('cus_new');
    expect(docs['stripe_customers/guest_g@example.com'].customerId).toBe('cus_new');
  });

  it('never blocks the payment: any failure returns undefined', async () => {
    const stripe = fakeStripe();
    stripe.customers.create.mockRejectedValue(new Error('Stripe is down'));
    const { db } = fakeDb();
    await expect(getOrCreateStripeCustomer(stripe, db, 'user_u2', { name: 'X' })).resolves.toBeUndefined();
    await expect(getOrCreateStripeCustomer(stripe, db, null, { name: 'X' })).resolves.toBeUndefined();
  });
});

describe('describePayment', () => {
  it('reads as event · tickets · payer', () => {
    expect(describePayment('MFM Diwali Gala 2026', 3, 'Priya Shah')).toBe('MFM Diwali Gala 2026 · 3 tickets · Priya Shah');
    expect(describePayment('', 1, '')).toBe('MFM event · 1 ticket');
  });
});
