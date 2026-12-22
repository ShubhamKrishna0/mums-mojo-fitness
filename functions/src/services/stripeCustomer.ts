import type Stripe from 'stripe';
import type { Firestore } from 'firebase-admin/firestore';

/**
 * Who paid, as Stripe should show it. Without a Customer on the PaymentIntent the Stripe dashboard
 * lists the payment with "—" for the customer, so the organizer cannot tell who paid.
 */
export interface StripePayer {
  name: string;
  email?: string;
  phone?: string;
}

const clean = (value?: string | null) => (typeof value === 'string' ? value.trim() : '');

/** Mapping doc for a payer: members by uid, guests by email (else phone). Server-only collection. */
export function stripeCustomerKey(input: { uid?: string; email?: string; phone?: string }): string | null {
  if (input.uid) return `user_${input.uid}`;
  const email = clean(input.email).toLowerCase();
  if (email) return `guest_${email.replace(/\//g, '_')}`;
  const phone = clean(input.phone).replace(/\D/g, '');
  return phone ? `guest_phone_${phone}` : null;
}

/**
 * The Stripe Customer for a payer, created on their first payment and reused (with name, email and
 * phone kept current) after that. The uid/email → customer id mapping is kept in
 * stripe_customers/{key}; dev and prod are separate Firebase projects, so each keeps its own ids for
 * its own Stripe mode. Never blocks a payment: on any error it returns undefined and the payment is
 * created without a customer, exactly as before.
 */
export async function getOrCreateStripeCustomer(
  stripe: Stripe,
  db: Firestore,
  key: string | null,
  payer: StripePayer,
  metadata: Record<string, string> = {}
): Promise<string | undefined> {
  if (!key) return undefined;
  const name = clean(payer.name);
  const email = clean(payer.email);
  const phone = clean(payer.phone);
  const fields = {
    ...(name ? { name } : {}),
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    metadata: { source: 'mfm-website', ...metadata },
  };
  try {
    const ref = db.collection('stripe_customers').doc(key);
    const saved = (await ref.get()).data()?.customerId as string | undefined;
    if (saved) {
      try {
        // Also confirms the id still exists in this Stripe account and mode before it is used
        await stripe.customers.update(saved, fields);
        return saved;
      } catch (err: any) {
        if (err?.code !== 'resource_missing') throw err;
      }
    }
    const customer = await stripe.customers.create(fields);
    await ref.set({ customerId: customer.id, livemode: customer.livemode, name, email, phone, updatedAt: new Date() }, { merge: true });
    return customer.id;
  } catch (err: any) {
    console.warn('⚠️ [STRIPE CUSTOMER] Could not attach a customer; the payment continues without one:', err?.message || err);
    return undefined;
  }
}

/** One line for the Stripe dashboard, e.g. "MFM Diwali Gala 2026 · 3 tickets · Priya Shah". */
export function describePayment(eventTitle: string | undefined, tickets: number, payerName: string | undefined): string {
  return [clean(eventTitle) || 'MFM event', `${tickets} ${tickets === 1 ? 'ticket' : 'tickets'}`, clean(payerName)]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 1000);
}
