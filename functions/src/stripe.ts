import { buildPaymentMetadata } from './services/paymentMetadata';
import { syncStripeSettlementForIntent, reconcilePendingStripeFees } from './services/stripeSettlement';
import { reserveCheckoutSeats, releaseCheckoutSeats, resumeCheckout, reconcileSeatReservations } from './services/seatReservations';
import { onSchedule } from 'firebase-functions/v2/scheduler';
/**
 * Stripe Payment Integration for RSVP System
 * 
 * This module provides secure server-side Stripe integration with:
 * - Payment Intent creation for attendee payments
 * - Incremental charging for newly added attendees
 * - Webhook handling for payment confirmations
 * - Idempotent operations to prevent duplicate charges
 */

import * as admin from 'firebase-admin';
import { CallableRequest, HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import Stripe from 'stripe';
import { describePayment, getOrCreateStripeCustomer, stripeCustomerKey } from './services/stripeCustomer';
import { fullEventMessage, seatsLeft } from './seatRules';

const db = admin.firestore();

/**
 * Stripe fee configuration
 */
const STRIPE_FEE_PERCENTAGE = 0.029; // 2.9%
const STRIPE_FEE_FIXED_CENTS = 30; // $0.30
const STRIPE_FEE_MULTIPLIER = 1 - STRIPE_FEE_PERCENTAGE; // 0.971

// Stripe secrets (configured in Firebase)
const stripeSecret = defineSecret('STRIPE_SECRET_KEY');
const stripeWebhookSecret = defineSecret('STRIPE_WEBHOOK_SECRET');

/**
 * Calculate the total charge amount that includes Stripe fees
 * 
 * CRITICAL: This is the GOLDEN RULE for Stripe fee calculation.
 * Stripe fees are applied ONCE at the transaction level, NEVER per item.
 * 
 * @param netTotalCents - The net amount the admin wants to receive (in cents)
 * @returns The amount to charge the user (in cents)
 */
export function calculateChargeAmount(netTotalCents: number): number {
  if (netTotalCents <= 0) return 0;

  // Formula: chargeAmount = (netTotal + 0.30) / 0.971
  const chargeAmount = (netTotalCents + STRIPE_FEE_FIXED_CENTS) / STRIPE_FEE_MULTIPLIER;

  // Round to nearest cent
  return Math.round(chargeAmount);
}

// Lazy initialization of Stripe to avoid errors during deployment analysis
let stripe: Stripe | null = null;
function getStripe(): Stripe {
  if (!stripe) {
    const stripeSecretKey = stripeSecret.value() || process.env.STRIPE_SECRET_KEY;

    console.log('🔑 Stripe Key Check:', {
      hasEnvVar: !!stripeSecretKey,
      keyPrefix: stripeSecretKey ? stripeSecretKey.substring(0, 7) + '...' : 'MISSING'
    });

    if (!stripeSecretKey) {
      console.error('❌ STRIPE_SECRET_KEY not found in environment variables');
      console.error('Available env vars:', Object.keys(process.env).filter(k => !k.includes('SECRET')));
      throw new Error('STRIPE_SECRET_KEY is required. Add it to functions/.env file');
    }

    stripe = new Stripe(stripeSecretKey, {
      apiVersion: '2025-12-15.clover',
      typescript: true,
    });

    console.log('✅ Stripe initialized successfully');
  }
  return stripe;
}

/**
 * Interface for Payment Intent creation request
 */
interface CreatePaymentIntentRequest {
  eventId: string;
  userId: string;
  attendeeIds: string[]; // IDs of attendees to pay for
  metadata?: Record<string, string>;
}

/**
 * Interface for Payment Intent response
 */
interface CreatePaymentIntentResponse {
  clientSecret: string;
  paymentIntentId: string;
  amount: number;
  currency: string;
  transactionId: string;
}

/**
 * Event support owed by each attendee being charged. Mirrors PaymentService.allocateEventSupport
 * in the web app (which only displays it); keep the two in sync.
 * - Free tickets for non-adults never carry support.
 * - 'per_person' (default, and what events created before this setting use): every other attendee carries it.
 * - 'per_booking': only the first eligible attendee carries it, and nobody does if the
 *   family already has a paid spot for this event.
 */
export function allocateEventSupport(
  items: Array<{ ageGroup: string; price: number }>,
  pricing: { eventSupportAmount?: number; eventSupportMode?: 'per_booking' | 'per_person' },
  supportAlreadyPaid: boolean
): number[] {
  const amount = pricing.eventSupportAmount || 0;
  const eligible = items.map((i) => amount > 0 && (i.price > 0 || normalizeAgeGroup(i.ageGroup) === 'adult'));
  if ((pricing.eventSupportMode || 'per_person') === 'per_person') {
    return eligible.map((e) => (e ? amount : 0));
  }
  const first = supportAlreadyPaid ? -1 : eligible.indexOf(true);
  return items.map((_, i) => (i === first ? amount : 0));
}

/**
 * Calculate the incremental amount to charge for new attendees
 * 
 * This function:
 * 1. Gets all attendees for the event and user
 * 2. Identifies which attendees have already been paid for
 * 3. Calculates the price only for unpaid attendees
 * 4. Returns the incremental amount to charge
 */
export async function calculateIncrementalAmount(
  eventId: string,
  userId: string,
  attendeeIds: string[]
): Promise<{
  totalAmount: number;
  currency: string;
  unpaidAttendees: Array<{
    attendeeId: string;
    name: string;
    ageGroup: string;
    price: number;
    support: number;
  }>;
  alreadyPaidAttendees: Array<{
    attendeeId: string;
    name: string;
  }>;
  netTotal: number;
  pricing: any;
}> {
  console.log('📊 Calculating incremental amount', {
    eventId,
    userId,
    attendeeIds,
  });

  // Get event pricing information
  const eventDoc = await db.collection('events').doc(eventId).get();
  if (!eventDoc.exists) {
    throw new HttpsError('not-found', 'Event not found');
  }

  const eventData = eventDoc.data();
  const pricing = eventData?.pricing;

  if (!pricing || (!pricing.requiresPayment && !pricing.eventSupportAmount)) {
    throw new HttpsError(
      'failed-precondition',
      'Event does not require payment'
    );
  }

  const currency = pricing.currency || 'usd';

  // Get all attendees for this user and event from the subcollection
  console.log('🔍 Querying attendees with:', { eventId, userId, rsvpStatus: 'going' });

  const attendeesSnapshot = await db
    .collection('events')
    .doc(eventId)
    .collection('attendees')
    .where('userId', '==', userId)
    .where('rsvpStatus', '==', 'going')
    .get();

  console.log('📋 Raw query returned:', attendeesSnapshot.docs.length, 'documents');

  // Also check if ANY attendees exist for this event with requested IDs
  const requestedAttendeesSnapshot = await db
    .collection('events')
    .doc(eventId)
    .collection('attendees')
    .get();

  console.log('📋 Total attendees for event:', requestedAttendeesSnapshot.docs.length);
  requestedAttendeesSnapshot.docs.forEach(doc => {
    const data = doc.data();
    if (attendeeIds.includes(doc.id)) {
      console.log('🎯 Found requested attendee:', doc.id, {
        userId: data.userId,
        rsvpStatus: data.rsvpStatus,
        paymentStatus: data.paymentStatus,
        name: data.name
      });
    }
  });

  const allAttendees = attendeesSnapshot.docs.map((doc) => {
    const data = doc.data();
    return {
      attendeeId: doc.id,
      name: data.name || '',
      ageGroup: data.ageGroup || 'adult',
      paymentStatus: data.paymentStatus || 'unpaid',
      paymentTransactionId: data.paymentTransactionId || null,
      rsvpStatus: data.rsvpStatus || 'going',
      userId: data.userId || '',
      eventId: data.eventId || '',
    };
  });

  console.log('👥 All attendees found:', allAttendees.length);

  const unpaidAttendees: Array<{
    attendeeId: string;
    name: string;
    ageGroup: string;
    price: number;
    support: number;
  }> = [];
  const alreadyPaidAttendees: Array<{
    attendeeId: string;
    name: string;
  }> = [];

  // Categorize attendees into paid and unpaid
  for (const attendee of allAttendees) {
    // Only process attendees that were requested
    if (!attendeeIds.includes(attendee.attendeeId)) {
      continue;
    }

    // Check if attendee has already been paid for
    if (attendee.paymentStatus === 'paid') {
      console.log(`✅ Attendee ${attendee.name} already paid - skipping`);
      alreadyPaidAttendees.push({
        attendeeId: attendee.attendeeId,
        name: attendee.name,
      });
      continue;
    }

    // Calculate price for this attendee
    const price = calculateAttendeePrice(attendee.ageGroup, pricing);
    console.log(`💰 Attendee ${attendee.name} price: $${(price / 100).toFixed(2)}`);

    unpaidAttendees.push({
      attendeeId: attendee.attendeeId,
      name: attendee.name,
      ageGroup: attendee.ageGroup,
      price,
      support: 0,
    });
  }

  // Event support: per booking (once per family, skipped if the family already has a paid spot) or per person
  const supportAlreadyPaid = allAttendees.some((a) => Boolean(a.paymentTransactionId));
  const supportShares = allocateEventSupport(unpaidAttendees, pricing, supportAlreadyPaid);
  unpaidAttendees.forEach((att, i) => { att.support = supportShares[i]; });
  const eventSupportTotal = supportShares.reduce((sum, s) => sum + s, 0);
  console.log(`🎗️ Event support (${pricing.eventSupportMode || 'per_person'}, alreadyPaid=${supportAlreadyPaid}): $${(eventSupportTotal / 100).toFixed(2)}`);

  // NET total (admin receives): tickets + event support
  const netTotal = unpaidAttendees.reduce((sum, att) => sum + att.price + att.support, 0);

  console.log(`📊 Net total (admin receives): $${(netTotal / 100).toFixed(2)}`);

  // Check if this is a Zelle payment (no Stripe fees)
  const isZellePayment = pricing.paymentMethod === 'zelle';

  let totalAmount: number;
  if (isZellePayment) {
    // For Zelle payments, charge the exact NET amount (no Stripe fees)
    totalAmount = netTotal;
    console.log(`💵 Zelle payment - using NET amount: $${(totalAmount / 100).toFixed(2)}`);
  } else {
    // For Stripe payments, apply Stripe fees
    totalAmount = calculateChargeAmount(netTotal);
    console.log(`💳 Stripe payment - charge total (includes fees): $${(totalAmount / 100).toFixed(2)}`);
    console.log(`📊 Stripe fee: $${((totalAmount - netTotal) / 100).toFixed(2)}`);
  }
  return {
    totalAmount,
    currency,
    unpaidAttendees,
    alreadyPaidAttendees,
    netTotal,
    pricing,
  };
}

/**
 * Calculate price for a specific attendee based on age group
 * 
 * NOTE: This returns the NET price (what admin receives).
 * The frontend PaymentService applies Stripe fees proportionally
 * and sends the CHARGE amount to this function.
 */
export function normalizeAgeGroup(ag?: string | null): string {
  if (!ag) return 'adult';
  const clean = String(ag).trim().toLowerCase();
  if (clean === '0-2' || clean === 'infant' || clean === 'baby') return '0-2';
  if (clean === '3-5' || clean === '3-4' || clean === 'toddler' || clean === 'under 5' || clean === 'under 4') return '3-5';
  if (clean === '6-10' || clean === '5-10' || clean === 'child' || clean === 'kid' || clean === 'children') return '6-10';
  if (clean === '11+' || clean === 'teen' || clean === 'youth') return '11+';
  return 'adult';
}

/**
 * Calculate price for a specific attendee based on age group
 * 
 * NOTE: This returns the NET price (what admin receives).
 * The frontend PaymentService applies Stripe fees proportionally
 * and sends the CHARGE amount to this function.
 */
export function calculateAttendeePrice(
  ageGroup: string,
  pricing: any
): number {
  if (!pricing || pricing.isFree || !pricing.requiresPayment) {
    return 0;
  }

  const normalized = normalizeAgeGroup(ageGroup);

  if (normalized === 'adult') {
    return pricing.adultPrice || 0;
  }

  // 1. Find in ageGroupPricing array
  if (Array.isArray(pricing.ageGroupPricing)) {
    const match = pricing.ageGroupPricing.find((p: any) => {
      if (!p) return false;
      const pNorm = normalizeAgeGroup(p.ageGroup);
      return pNorm === normalized || p.ageGroup === ageGroup;
    });
    if (match && typeof match.price === 'number') {
      return match.price;
    }
  }

  // 2. Find in ageGroupPricing map/object
  if (pricing.ageGroupPricing && typeof pricing.ageGroupPricing === 'object' && !Array.isArray(pricing.ageGroupPricing)) {
    if (pricing.ageGroupPricing[normalized] !== undefined && typeof pricing.ageGroupPricing[normalized] === 'number') {
      return pricing.ageGroupPricing[normalized];
    }
    if (ageGroup && pricing.ageGroupPricing[ageGroup] !== undefined && typeof pricing.ageGroupPricing[ageGroup] === 'number') {
      return pricing.ageGroupPricing[ageGroup];
    }
  }

  // 3. Legacy direct fields
  if (normalized === '0-2' && typeof pricing.infantPrice === 'number') return pricing.infantPrice;
  if (normalized === '3-5' && typeof pricing.toddlerPrice === 'number') return pricing.toddlerPrice;
  if (normalized === '6-10' && typeof pricing.childPrice === 'number') return pricing.childPrice;
  if (normalized === '11+' && typeof pricing.teenPrice === 'number') return pricing.teenPrice;

  // 4. Default: If infant (0-2) has no price set, infants default to Free (0).
  if (normalized === '0-2') {
    return 0;
  }

  // 5. For other non-adults (toddler, child, teen) where no custom discount price was configured,
  // fallback to the base ticket admission price (adultPrice) so tickets and Stripe fees are properly charged.
  return pricing.adultPrice || 0;
}

/**
 * The unpaid attendees of one family that owe nothing: a free age tier and no event support due.
 * Uses the same pricing rules createPaymentIntent charges with. Shared by settleFreeAttendees and the
 * maintenance backfill (scripts/maintenance/events.mjs) so both settle exactly the same tickets.
 */
export function attendeesOwingNothing<T extends { ageGroup?: string }>(
  unpaidFamily: T[],
  pricing: any,
  supportAlreadyPaid: boolean
): T[] {
  const items = unpaidFamily.map((c) => ({
    ageGroup: c.ageGroup || 'adult',
    price: calculateAttendeePrice(c.ageGroup || 'adult', pricing),
  }));
  const support = allocateEventSupport(items, pricing, supportAlreadyPaid);
  return unpaidFamily.filter((_, i) => items[i].price + support[i] === 0);
}

/**
 * Mark the caller's attendees that owe nothing (free age tier, no event support due) as paid.
 * Members cannot set paymentStatus 'paid' themselves on paid events (firestore.rules), so free
 * tickets are settled here with the same pricing rules createPaymentIntent charges with.
 */
export const settleFreeAttendees = onCall(
  { region: 'us-east1' },
  async (request: CallableRequest<{ eventId: string; attendeeIds: string[] }>) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in to update your RSVP');
    }
    const userId = request.auth.uid;
    const { eventId, attendeeIds } = request.data || ({} as any);
    if (!eventId || !Array.isArray(attendeeIds) || attendeeIds.length === 0) {
      throw new HttpsError('invalid-argument', 'eventId and attendeeIds are required');
    }

    const eventDoc = await db.collection('events').doc(eventId).get();
    if (!eventDoc.exists) {
      throw new HttpsError('not-found', 'Event not found');
    }
    const pricing = eventDoc.data()?.pricing || {};

    const familySnap = await db
      .collection('events')
      .doc(eventId)
      .collection('attendees')
      .where('userId', '==', userId)
      .where('rsvpStatus', '==', 'going')
      .get();
    const supportAlreadyPaid = familySnap.docs.some((d) => Boolean(d.data().paymentTransactionId));

    const requested = new Set(attendeeIds);
    const candidates = familySnap.docs
      .filter((d) => requested.has(d.id) && d.data().paymentStatus !== 'paid' && !d.data().paymentTransactionId)
      .map((d) => ({ ref: d.ref, id: d.id, ageGroup: d.data().ageGroup || 'adult' }));

    const batch = db.batch();
    const settled: string[] = [];
    for (const c of attendeesOwingNothing(candidates, pricing, supportAlreadyPaid)) {
      batch.update(c.ref, {
        paymentStatus: 'paid',
        settledFree: true,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      settled.push(c.id);
    }
    if (settled.length > 0) await batch.commit();

    console.log(`🎟️ settleFreeAttendees: event ${eventId}, user ${userId}, settled ${settled.length}/${candidates.length}`);
    return { settledAttendeeIds: settled };
  }
);

/**
 * Create a Stripe Payment Intent for RSVP payment
 * 
 * This function implements the incremental payment logic:
 * 1. Checks which attendees have already been paid for
 * 2. Calculates the amount only for new/unpaid attendees
 * 3. Creates a Payment Intent with Stripe
 * 4. Creates a transaction record in Firestore
 * 
 * The function is idempotent - if called multiple times with the same
 * attendees, it will only charge for unpaid attendees.
 */
export const createPaymentIntent = onCall(
  { region: 'us-east1', secrets: [stripeSecret] },
  async (
    request: CallableRequest<CreatePaymentIntentRequest>
  ): Promise<CreatePaymentIntentResponse> => {
    console.log('🎫 createPaymentIntent called');
    console.log('🔧 Auth:', request.auth ? 'authenticated' : 'NOT authenticated');
    console.log('Payment request received');

    try {
      // Verify authentication
      if (!request.auth) {
        console.error('❌ No auth token');
        throw new HttpsError(
          'unauthenticated',
          'User must be authenticated'
        );
      }

      const { eventId, userId, attendeeIds, metadata = {} } = request.data;

      console.log('🔧 Request params:', { eventId, userId, attendeeIds });

      // Verify the user is authorized to pay for these attendees
      if (request.auth.uid !== userId) {
        console.error('❌ User ID mismatch:', { authUid: request.auth.uid, userId });
        throw new HttpsError(
          'permission-denied',
          'User can only create payment intents for their own attendees'
        );
      }

      console.log('🎫 Creating Payment Intent', {
        eventId,
        userId,
        attendeeIds,
      });

      console.log('🔧 Initializing Stripe...');
      const stripeInstance = getStripe();
      console.log('✅ Stripe initialized');

      // Calculate incremental amount
      const {
        totalAmount,
        currency,
        unpaidAttendees,
        alreadyPaidAttendees,
        netTotal,
      } = await calculateIncrementalAmount(eventId, userId, attendeeIds);

      // If no unpaid attendees, return error
      if (unpaidAttendees.length === 0) {
        console.log('⚠️ No unpaid attendees found');
        throw new HttpsError(
          'failed-precondition',
          'All attendees have already been paid for. Please refresh the page.',
          {
            alreadyPaid: alreadyPaidAttendees.map((a) => a.name),
          }
        );
      }

      // If amount is zero or negative, don't create payment intent
      if (totalAmount <= 0) {
        console.log('⚠️ Invalid payment amount:', totalAmount);
        throw new HttpsError(
          'failed-precondition',
          'Payment amount must be greater than zero. Minimum payment is $0.50.',
          {
            amount: totalAmount,
            currency
          }
        );
      }

      // Stripe minimum is 50 cents for USD
      const minimumAmount = currency.toLowerCase() === 'usd' ? 50 : 100;
      if (totalAmount < minimumAmount) {
        console.log('⚠️ Payment amount below minimum:', { totalAmount, minimumAmount, currency });
        throw new HttpsError(
          'failed-precondition',
          `Payment amount must be at least $${(minimumAmount / 100).toFixed(2)} ${currency.toUpperCase()}.`,
          {
            amount: totalAmount,
            minimum: minimumAmount,
            currency
          }
        );
      }

      const resumed = await resumeCheckout(db, getStripe(), { eventId, userId,
        attendeeIds: unpaidAttendees.map(a => a.attendeeId), amount: totalAmount, currency });
      if (resumed) return resumed;

      // Split the transaction-level Stripe fee across attendees in proportion to their net amount
      const totalStripeFee = Math.max(0, totalAmount - netTotal);
      let feeAssigned = 0;
      const attendeeCharges = unpaidAttendees.map((att, idx) => {
        const net = att.price + att.support;
        let fee = 0;
        if (netTotal > 0 && totalStripeFee > 0) {
          fee = idx === unpaidAttendees.length - 1
            ? Math.max(0, totalStripeFee - feeAssigned)
            : Math.round((net / netTotal) * totalStripeFee);
          feeAssigned += fee;
        }
        return { att, net, fee };
      });

      // Create transaction record first (for idempotency tracking)
      const transactionRef = db.collection('payment_transactions').doc();
      const transactionData = {
        eventId,
        userId,
        attendeeId: unpaidAttendees[0].attendeeId,
        amount: totalAmount,
        currency,
        status: 'pending',
        method: 'card',
        refundStatus: 'none',
        metadata: {
          attendeeName: unpaidAttendees[0].name,
          ageGroup: unpaidAttendees[0].ageGroup,
          eventTitle: '',
          eventDate: '',
          totalAttendees: unpaidAttendees.length,
          breakdown: attendeeCharges.map((c) => ({
            attendeeId: c.att.attendeeId,
            attendeeName: c.att.name,
            ageGroup: c.att.ageGroup,
            price: c.att.price,
            ticketPrice: c.att.price,
            eventSupport: c.att.support,
            stripeFee: c.fee,
            quantity: 1,
            subtotal: c.net,
            totalAmount: c.net + c.fee,
          })),
          paidAttendees: attendeeCharges.map((c) => ({
            attendeeId: c.att.attendeeId,
            name: c.att.name,
            ageGroup: c.att.ageGroup,
            amount: c.net + c.fee,
          })),
          eventSupportCents: attendeeCharges.reduce((sum, c) => sum + c.att.support, 0),
        },
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };

      await transactionRef.set(transactionData);
      console.log('💾 Transaction record created:', transactionRef.id);

      // Create Stripe Payment Intent with unique idempotency key per transaction
      // Using transaction ID ensures each payment attempt is unique
      const idempotencyKey = `payment-${transactionRef.id}-${totalAmount}`;
      console.log('🔑 Using idempotency key:', idempotencyKey);

      // Who is paying, so the Stripe dashboard shows the member's name and email instead of "—"
      const [userSnap, eventSnap] = await Promise.all([db.collection('users').doc(userId).get(), db.collection('events').doc(eventId).get()]);
      const profile = userSnap.data() || {};
      const token = request.auth.token || {};
      const payerName =
        profile.displayName || `${profile.firstName || ''} ${profile.lastName || ''}`.trim() || token.name || unpaidAttendees[0]?.name || '';
      const payerEmail = profile.email || token.email || '';
      const eventTitle = eventSnap.data()?.title || '';
      const customerId = await getOrCreateStripeCustomer(
        getStripe(),
        db,
        stripeCustomerKey({ uid: userId }),
        { name: payerName, email: payerEmail, phone: profile.phoneNumber || profile.phone || token.phone_number },
        { mfmUserId: userId, mfmMember: 'true' }
      );

      const paymentIntent = await getStripe().paymentIntents.create(
        {
          amount: totalAmount,
          currency,
          ...(customerId ? { customer: customerId } : {}),
          automatic_payment_methods: {
            enabled: true,
            // Card / wallets only: no redirect-based methods, so confirmations never require a return_url
            allow_redirects: 'never',
          },
          metadata: buildPaymentMetadata(metadata, {
            isGuest: 'false',
            eventId,
            userId,
            transactionId: transactionRef.id,
            attendeeIds: attendeeIds.join(','),
            attendeeNames: unpaidAttendees.map(a => a.name).join(', '),
            payerName: payerName.slice(0, 500),
            payerEmail: payerEmail.slice(0, 500),
            eventTitle: eventTitle.slice(0, 500),
          }),
          description: describePayment(eventTitle, unpaidAttendees.length, payerName),
        },
        {
          // Unique idempotency key per transaction to prevent parameter mismatch errors
          idempotencyKey,
        }
      );

      console.log('✅ Payment Intent created:', paymentIntent.id);

      try {
        await reserveCheckoutSeats(db, { eventId, userId, attendeeIds: unpaidAttendees.map(a => a.attendeeId),
          transactionId: transactionRef.id, paymentIntentId: paymentIntent.id });
      } catch (reservationError) {
        // The secret has not been returned: cancel the losing intent before it can be confirmed.
        try { await getStripe().paymentIntents.cancel(paymentIntent.id); } catch {
          console.error('Unexposed PaymentIntent needs cleanup', { paymentIntentId: paymentIntent.id });
        }
        await transactionRef.update({ status: 'failed', stripePaymentIntentId: paymentIntent.id });
        throw reservationError;
      }

      // Update transaction with Payment Intent ID
      await transactionRef.update({
        stripePaymentIntentId: paymentIntent.id,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return {
        clientSecret: paymentIntent.client_secret!,
        paymentIntentId: paymentIntent.id,
        amount: totalAmount,
        currency,
        transactionId: transactionRef.id,
      };
    } catch (error: any) {
      console.error('❌ Error creating payment intent:', error);
      console.error('Error details:', {
        type: typeof error,
        constructor: error?.constructor?.name,
        message: error?.message,
        code: error?.code,
        stripeType: error?.type,
      });

      // Re-throw HttpsError as-is
      if (error instanceof HttpsError) {
        throw error;
      }

      // Stripe-specific errors with user-friendly messages
      if (error.type && error.type.startsWith('Stripe')) {
        let userMessage = 'Payment processing error. Please try again.';

        // Provide specific guidance for common errors
        if (error.code === 'idempotency_key_in_use') {
          userMessage = 'A payment request is already being processed. Please wait a moment and refresh the page.';
        } else if (error.code === 'amount_too_small') {
          userMessage = 'Payment amount is too small. Minimum is $0.50.';
        } else if (error.message) {
          userMessage = error.message;
        }

        throw new HttpsError(
          'internal',
          userMessage,
          { stripeError: error.type, code: error.code }
        );
      }

      // Wrap other errors with user-friendly message
      throw new HttpsError(
        'internal',
        'Unable to process payment. Please try again or contact support if the issue persists.',
        {
          errorType: error?.constructor?.name,
          originalMessage: error?.message
        }
      );
    }
  }
);

/**
 * Handle Stripe webhook events
 * 
 * This endpoint receives webhook notifications from Stripe and:
 * 1. Verifies the webhook signature for security
 * 2. Handles payment success events
 * 3. Updates transaction and attendee records
 * 4. Handles payment failures
 */
export const stripeWebhook = onRequest(
  { region: 'us-east1', secrets: [stripeSecret, stripeWebhookSecret] },
  async (req, res) => {
    const requestId = req.get('x-request-id') || req.get('x-cloud-trace-context') || 'unknown';

    if (req.method !== 'POST') {
      console.warn('⚠️ stripeWebhook: Invalid method', { method: req.method, requestId });
      res.status(405).send('Method Not Allowed');
      return;
    }

    const sig = req.headers['stripe-signature'];

    if (!sig) {
      console.error('❌ No stripe-signature header found', { requestId });
      res.status(400).send('Missing stripe-signature header');
      return;
    }

    const webhookSecret = stripeWebhookSecret.value() || process.env.STRIPE_WEBHOOK_SECRET;
    if (!webhookSecret) {
      console.error('❌ STRIPE_WEBHOOK_SECRET not configured', { requestId });
      res.status(500).send('Webhook secret not configured');
      return;
    }

    let event: Stripe.Event;

    try {
      if (!req.rawBody || (req.rawBody as Buffer).length === 0) {
        console.error('❌ Missing rawBody for webhook signature verification', { requestId });
        res.status(400).send('Missing rawBody');
        return;
      }
      // Verify webhook signature
      event = getStripe().webhooks.constructEvent(
        req.rawBody,
        sig,
        webhookSecret
      );
      console.log('✅ Webhook signature verified:', { type: event.type, requestId });
    } catch (err: any) {
      console.error('❌ Webhook signature verification failed:', {
        message: err?.message,
        requestId,
      });
      res.status(400).send(`Webhook Error: ${err.message}`);
      return;
    }

    try {
      // Handle different event types
      switch (event.type) {
        case 'payment_intent.succeeded':
          await handlePaymentSuccess(event.data.object as Stripe.PaymentIntent);
          await syncStripeSettlementForIntent(db, getStripe(), (event.data.object as Stripe.PaymentIntent).id);
          break;

        case 'charge.updated': {
          const charge = event.data.object as Stripe.Charge;
          const intentId = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
          if (intentId) await syncStripeSettlementForIntent(db, getStripe(), intentId);
          break;
        }

        case 'payment_intent.payment_failed':
          await handlePaymentFailure(event.data.object as Stripe.PaymentIntent);
          break;

        case 'payment_intent.canceled':
          await handlePaymentCanceled(event.data.object as Stripe.PaymentIntent);
          break;

        default:
          console.log(`ℹ️ Unhandled event type: ${event.type}`, { requestId });
      }

      res.status(200).json({ received: true });
    } catch (error: any) {
      console.error('❌ Error processing webhook:', {
        message: error?.message,
        stack: error?.stack,
        requestId,
      });
      res.status(500).send(`Webhook processing error: ${error?.message || 'unknown'}`);
    }
  });

/**
 * Handle successful payment
 */
async function handlePaymentSuccess(paymentIntent: Stripe.PaymentIntent) {
  console.log('✅ Payment succeeded:', paymentIntent.id);

  const transactionId = paymentIntent.metadata.transactionId;
  if (!transactionId) {
    console.error('❌ No transaction ID in payment intent metadata');
    return;
  }

  // Get transaction to check if already processed (idempotency)
  const transactionRef = db.collection('payment_transactions').doc(transactionId);
  const transactionDoc = await transactionRef.get();

  if (!transactionDoc.exists) {
    console.error('❌ Transaction not found:', transactionId);
    return;
  }

  const transactionData = transactionDoc.data();
  const transactionWithId = {
    ...(transactionData || {}),
    id: transactionId
  } as any;

  if (transactionData?.stripePaymentIntentId !== paymentIntent.id || transactionData?.amount !== paymentIntent.amount
    || String(transactionData?.currency).toLowerCase() !== paymentIntent.currency.toLowerCase()) {
    await transactionRef.update({ requiresReview: true, settlementError: 'payment_intent_binding_mismatch' });
    console.error('Payment settlement binding mismatch', { transactionId, paymentIntentId: paymentIntent.id });
    return;
  }
  if (transactionData?.status === 'paid' && transactionData.seatReservationId) await releaseCheckoutSeats(db, transactionId, 'settled');

  // Idempotency check - if already paid, skip processing
  if (transactionData?.status === 'paid') {
    console.log('⚠️ Transaction', transactionId, 'already marked as paid. Skipping duplicate processing.');
    return;
  }

  // Check if this is a guest payment
  const isGuestPayment = transactionData?.isGuestPayment === true;

  if (isGuestPayment) {
    console.log('👤 Processing guest payment');
    await handleGuestPaymentSuccess(paymentIntent, transactionWithId, transactionRef);
    return;
  }

  const batch = db.batch();

  // Update transaction status
  batch.update(transactionRef, {
    status: 'paid',
    stripePaymentIntentId: paymentIntent.id,
    stripeChargeId: paymentIntent.latest_charge,
    stripeFeeWorkAt: admin.firestore.FieldValue.serverTimestamp(),
    paidAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  // Get transaction data to update attendees
  if (transactionData?.metadata?.paidAttendees && transactionData?.eventId) {
    const eventId = transactionData.eventId;
    const userId = transactionData.userId;
    console.log(`💳 Processing payment for ${transactionData.metadata.paidAttendees.length} attendee(s) in event ${eventId}`);

    // Update each attendee's payment status in the CORRECT subcollection.
    // Attendees cancelled while the payment was in flight no longer exist; updating them would fail the
    // whole batch, so the transaction would never be marked paid and Stripe would retry forever.
    const paidAttendees = transactionData.metadata.paidAttendees as Array<{ attendeeId: string; name: string; amount: number }>;
    const attendeeRefs = paidAttendees.map((a) =>
      db.collection('events').doc(eventId).collection('attendees').doc(a.attendeeId)
    );
    const attendeeSnaps = attendeeRefs.length ? await db.getAll(...attendeeRefs) : [];
    for (const [i, attendee] of paidAttendees.entries()) {
      const attendeeRef = attendeeRefs[i];
      if (!attendeeSnaps[i].exists) {
        console.warn(`⚠️ Attendee ${attendee.attendeeId} no longer exists (cancelled?) - skipping payment update`, { userId });
        continue;
      }
      batch.update(attendeeRef, {
        paymentStatus: 'paid',
        paymentTransactionId: transactionId,
        price: attendee.amount,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      console.log(`✅ Marking attendee ${attendee.name} (${attendee.attendeeId}) as paid`);
    }
  } else {
    console.warn('⚠️ No attendee data found in transaction metadata');
  }

  await batch.commit();
  if (transactionData?.seatReservationId) await releaseCheckoutSeats(db, transactionId, 'settled');
  console.log('✅ Payment success processing completed for transaction:', transactionId);

  // Send confirmation email (non-guest)
  try {
    const { EmailNotificationService } = await import('./services/emailNotificationService');
    const emailService = new EmailNotificationService(db);
    await emailService.sendStripeConfirmation(
      transactionWithId,
      undefined
    );
    console.log('✅ Confirmation email sent to user');
  } catch (error) {
    console.error('⚠️ Error sending confirmation email:', error);
    // Do not fail the webhook
  }
}

/**
 * Handle successful guest payment
 * Separate handler for guest payments with OTP verification
 */
export async function handleGuestPaymentSuccess(
  paymentIntent: Stripe.PaymentIntent,
  transactionData: any,
  transactionRef: admin.firestore.DocumentReference
) {
  console.log('👤 Processing guest payment success');

  try {
    // Commit payment and ticket settlement together: a failed commit must remain retryable.
    const batch = db.batch();
    batch.update(transactionRef, {
      status: 'paid',
      stripePaymentIntentId: paymentIntent.id,
      stripeChargeId: paymentIntent.latest_charge,
      stripeFeeWorkAt: admin.firestore.FieldValue.serverTimestamp(),
      paidAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    // Update guest attendees payment status
    if (transactionData?.metadata?.paidAttendees && transactionData?.eventId) {
      const eventId = transactionData.eventId;

      const paidAttendees = transactionData.metadata.paidAttendees as Array<{ attendeeId: string; name: string; amount: number }>;
      const attendeeRefs = paidAttendees.map((a) =>
        db.collection('events').doc(eventId).collection('attendees').doc(a.attendeeId)
      );
      const attendeeSnaps = attendeeRefs.length ? await db.getAll(...attendeeRefs) : [];
      for (const [i, attendee] of paidAttendees.entries()) {
        const attendeeRef = attendeeRefs[i];
        if (!attendeeSnaps[i].exists) {
          console.warn(`⚠️ [GUEST] Attendee ${attendee.attendeeId} no longer exists - skipping payment update`);
          continue;
        }
        batch.update(attendeeRef, {
          paymentStatus: 'paid',
          paymentTransactionId: transactionRef.id,
          price: attendee.amount,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log(`✅ [GUEST] Marking attendee ${attendee.name} (${attendee.attendeeId}) as paid`);
      }

    } else {
      console.warn('⚠️ [GUEST] Missing eventId or paidAttendees in transaction metadata');
    }

    await batch.commit();
    if (transactionData?.seatReservationId) await releaseCheckoutSeats(db, transactionRef.id, 'settled');

    // Invalidate guest session
    if (transactionData.guestSessionToken) {
      try {
        const { GuestSessionService } = await import('./services/guestSessionService');
        const sessionService = new GuestSessionService(db);
        await sessionService.invalidateSession(
          transactionData.guestSessionToken,
          'payment_complete'
        );
        console.log('✅ Guest session invalidated');
      } catch (error) {
        console.error('⚠️ Error invalidating guest session:', error);
        // Don't fail the whole operation
      }
    }

    // Send confirmation email
    try {
      const { EmailNotificationService } = await import('./services/emailNotificationService');
      const emailService = new EmailNotificationService(db);

      // Note: Receipt URL would need to be fetched separately from Stripe API
      // For now, we'll send the email without the receipt URL
      await emailService.sendStripeConfirmation(
        transactionData,
        undefined
      );
      console.log('✅ Confirmation email sent to guest');
    } catch (error) {
      console.error('⚠️ Error sending confirmation email:', error);
      // Don't fail the whole operation
    }

    console.log('✅ Guest payment success processing completed');
  } catch (error) {
    console.error('❌ Error processing guest payment success:', error);
    throw error;
  }
}

/**
 * Handle failed payment
 */
async function handlePaymentFailure(paymentIntent: Stripe.PaymentIntent) {
  console.log('❌ Payment failed:', paymentIntent.id);

  const transactionId = paymentIntent.metadata.transactionId;
  if (!transactionId) {
    console.error('❌ No transaction ID in payment intent metadata');
    return;
  }

  const currentIntent = await getStripe().paymentIntents.retrieve(paymentIntent.id);
  if (['succeeded', 'processing'].includes(currentIntent.status)) return;
  const ref = db.collection('payment_transactions').doc(transactionId);
  await db.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    if (!record || record.status === 'paid' || record.stripePaymentIntentId !== paymentIntent.id) return;
    tx.update(ref, { status: 'failed', updatedAt: admin.firestore.FieldValue.serverTimestamp() });
  });
  // A failed attempt may still be retried on this intent: keep its seat until confirmed cancellation.

  console.log('✅ Payment failure processing completed');
}

/**
 * Handle canceled payment
 */
async function handlePaymentCanceled(paymentIntent: Stripe.PaymentIntent) {
  console.log('🚫 Payment canceled:', paymentIntent.id);

  const transactionId = paymentIntent.metadata.transactionId;
  if (!transactionId) {
    console.error('❌ No transaction ID in payment intent metadata');
    return;
  }

  const ref = db.collection('payment_transactions').doc(transactionId);
  const currentIntent = await getStripe().paymentIntents.retrieve(paymentIntent.id);
  if (currentIntent.status !== 'canceled') return;
  const record = (await ref.get()).data();
  if (record?.status === 'paid' || record?.stripePaymentIntentId !== paymentIntent.id) return;
  await ref.update({ status: 'failed', updatedAt: admin.firestore.FieldValue.serverTimestamp() });
  if (record.seatReservationId) await releaseCheckoutSeats(db, transactionId, 'canceled');

  console.log('✅ Payment cancellation processing completed');
}

// Holds expire only after provider-confirmed cancellation; processing bank payments stay reserved.
export const reconcileStripeFeeSnapshots = onSchedule({ schedule: 'every 60 minutes', region: 'us-east1',
  secrets: [stripeSecret], maxInstances: 1, concurrency: 1 }, async () => {
  await reconcilePendingStripeFees(db, getStripe());
});

export const reconcileEventSeatReservations = onSchedule({ schedule: 'every 5 minutes',
  region: 'us-east1', secrets: [stripeSecret], maxInstances: 1 }, async () => {
  await reconcileSeatReservations(db, getStripe());
});

export const cancelPendingCheckout = onCall({ region: 'us-east1', secrets: [stripeSecret] }, async request => {
  const { transactionId, sessionToken } = request.data || {};
  if (typeof transactionId !== 'string' || !transactionId || transactionId.includes('/')) throw new HttpsError('invalid-argument', 'Transaction required');
  const ref = db.collection('payment_transactions').doc(transactionId);
  const record = (await ref.get()).data();
  if (!record) throw new HttpsError('not-found', 'Checkout not found');
  const memberOwns = Boolean(request.auth && request.auth.uid === record.userId);
  let guestOwns = false;
  if (record.isGuestPayment && typeof sessionToken === 'string' && sessionToken === record.guestSessionToken) {
    const { GuestSessionService } = await import('./services/guestSessionService');
    guestOwns = (await new GuestSessionService(db).validateSession(sessionToken)).valid;
  }
  if (!memberOwns && !guestOwns) throw new HttpsError('permission-denied', 'Checkout ownership required');
  if (record.status === 'paid' || !record.stripePaymentIntentId) throw new HttpsError('failed-precondition', 'This payment cannot be canceled here');
  let intent = await getStripe().paymentIntents.retrieve(record.stripePaymentIntentId);
  if (['requires_payment_method', 'requires_confirmation', 'requires_action'].includes(intent.status)) intent = await getStripe().paymentIntents.cancel(intent.id);
  if (intent.status !== 'canceled') throw new HttpsError('failed-precondition', 'Payment is already processing or complete. Its seat remains reserved.');
  await ref.update({ status: 'failed', updatedAt: admin.firestore.FieldValue.serverTimestamp() });
  if (record.seatReservationId) await releaseCheckoutSeats(db, transactionId, 'canceled');
  return { success: true };
});

export const createMemberZelleCheckout = onCall({ region: 'us-east1' }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in required');
  const { eventId, attendeeIds } = request.data || {};
  const userId = request.auth.uid;
  if (typeof eventId !== 'string' || !Array.isArray(attendeeIds) || !attendeeIds.length || attendeeIds.length > 100) throw new HttpsError('invalid-argument', 'Booking selection required');
  const { unpaidAttendees, netTotal, currency } = await calculateIncrementalAmount(eventId, userId, attendeeIds);
  if (!unpaidAttendees.length || netTotal <= 0) throw new HttpsError('failed-precondition', 'No unpaid tickets');
  const event = (await db.collection('events').doc(eventId).get()).data();
  if (event?.pricing?.paymentMethod !== 'zelle') throw new HttpsError('failed-precondition', 'Zelle is not enabled for this event');
  const selected = unpaidAttendees.map(a => a.attendeeId);
  const resumed = await resumeCheckout(db, null, { eventId, userId, attendeeIds: selected, amount: netTotal, currency, method: 'zelle' });
  if (resumed) return resumed;
  const ref = db.collection('payment_transactions').doc();
  await ref.set({ eventId, userId, attendeeId: selected[0], amount: netTotal, currency, status: 'pending', method: 'zelle', refundStatus: 'none',
    createdAt: admin.firestore.FieldValue.serverTimestamp(), metadata: { eventTitle: event?.title || 'Event', totalAttendees: selected.length,
      paidAttendees: unpaidAttendees.map(a => ({ attendeeId: a.attendeeId, name: a.name, amount: a.price + a.support })),
      breakdown: unpaidAttendees.map(a => ({ attendeeId: a.attendeeId, attendeeName: a.name, ageGroup: a.ageGroup,
        ticketPrice: a.price, eventSupport: a.support, stripeFee: 0, quantity: 1, subtotal: a.price + a.support, totalAmount: a.price + a.support })),
    } });
  try { await reserveCheckoutSeats(db, { eventId, userId, attendeeIds: selected, transactionId: ref.id }); }
  catch (error) { await ref.update({ status: 'failed' }); throw error; }
  return { transactionId: ref.id, amount: netTotal, currency };
});

export const acknowledgeZelleCheckout = onCall({ region: 'us-east1' }, async request => {
  const { transactionId, sessionToken } = request.data || {};
  if (typeof transactionId !== 'string' || transactionId.includes('/')) throw new HttpsError('invalid-argument', 'Checkout required');
  const ref = db.collection('payment_transactions').doc(transactionId);
  const record = (await ref.get()).data();
  if (!record || record.method !== 'zelle' || record.status !== 'pending') throw new HttpsError('failed-precondition', 'Pending Zelle checkout required');
  let owns = Boolean(request.auth && request.auth.uid === record.userId);
  if (!owns && record.isGuestPayment && typeof sessionToken === 'string' && sessionToken === record.guestSessionToken) {
    const { GuestSessionService } = await import('./services/guestSessionService');
    owns = (await new GuestSessionService(db).validateSession(sessionToken)).valid;
  }
  if (!owns) throw new HttpsError('permission-denied', 'Checkout ownership required');
  await db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    const hold = (await tx.get(db.collection('seat_reservations').doc(transactionId))).data();
    if (current?.status !== 'pending' || hold?.status !== 'active' || hold.source !== 'zelle') {
      throw new HttpsError('failed-precondition', 'Active pending Zelle checkout required');
    }
    const refs = (current.metadata?.paidAttendees || []).map((a: any) => db.collection('events').doc(current.eventId).collection('attendees').doc(a.attendeeId));
    const attendees = refs.length ? await tx.getAll(...refs) : [];
    if (attendees.some(a => !a.exists || (a.data() as any)?.rsvpStatus !== 'going')) throw new HttpsError('failed-precondition', 'Booking changed. Contact the organizer.');
    for (const attendee of attendees) if ((attendee.data() as any)?.paymentStatus !== 'paid') tx.update(attendee.ref, {
      paymentStatus: 'waiting_for_approval', updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    tx.update(ref, { transferReportedAt: admin.firestore.FieldValue.serverTimestamp() });
  });
  return { success: true };
});

export const releaseUnpaidZelleReservation = onCall({ region: 'us-east1' }, async request => {
  if (!request.auth || (await db.collection('users').doc(request.auth.uid).get()).data()?.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Admin required');
  }
  const { transactionId, confirmedNoTransfer } = request.data || {};
  if (typeof transactionId !== 'string' || transactionId.includes('/') || confirmedNoTransfer !== true) {
    throw new HttpsError('invalid-argument', 'Confirm that no transfer was received');
  }
  const ref = db.collection('payment_transactions').doc(transactionId);
  const reservation = db.collection('seat_reservations').doc(transactionId);
  await db.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    const hold = (await tx.get(reservation)).data();
    const unpaid = record?.status === 'pending' || (record?.status === 'failed' && record.releaseReason === 'admin_verified_no_transfer');
    if (!unpaid || record?.method !== 'zelle' || hold?.source !== 'zelle' || !['active', 'canceled'].includes(hold.status)) {
      throw new HttpsError('failed-precondition', 'Active unpaid Zelle reservation required');
    }
    tx.update(ref, { status: 'failed', releasedBy: request.auth!.uid, releaseReason: 'admin_verified_no_transfer',
      updatedAt: admin.firestore.FieldValue.serverTimestamp() });
  });
  await releaseCheckoutSeats(db, transactionId, 'canceled');
  return { success: true };
});
