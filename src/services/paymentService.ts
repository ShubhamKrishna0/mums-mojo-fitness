import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  deleteField
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { db } from '../config/firebase';
import { AgeGroup, Attendee } from '../types/attendee';
import {
  AgeGroupPricing,
  EventPricing,
  PaymentMethod,
  PaymentStatus,
  PaymentSummary,
  PaymentTransaction,
  RefundStatus
} from '../types/payment';
import { calculateChargeAmount, calculateNetAmount } from '../utils/stripePricing';
import { normalizeAgeGroup } from '../utils/ageGroupUtils';

export class PaymentService {
  private static readonly TRANSACTIONS_COLLECTION = 'payment_transactions';

  /**
   * Event support owed by each attendee in a checkout. Mirrors allocateEventSupport in
   * functions/src/stripe.ts, which decides what is actually charged; keep the two in sync.
   * - Free tickets for non-adults (infant/child with $0 price) never carry support.
   * - 'per_person' (default, and what events created before this setting use): every other attendee carries it.
   * - 'per_booking': only the first eligible attendee carries it, and nobody does
   *   if the family already has a paid spot for this event.
   */
  static allocateEventSupport(
    items: { ageGroup: AgeGroup | string; ticketPrice: number }[],
    eventPricing: Pick<EventPricing, 'eventSupportAmount' | 'eventSupportMode'>,
    supportAlreadyPaid: boolean
  ): number[] {
    const amount = eventPricing.eventSupportAmount || 0;
    const eligible = items.map((i) => amount > 0 && (i.ticketPrice > 0 || normalizeAgeGroup(i.ageGroup) === 'adult'));
    if ((eventPricing.eventSupportMode || 'per_person') === 'per_person') {
      return eligible.map((e) => (e ? amount : 0));
    }
    const first = supportAlreadyPaid ? -1 : eligible.indexOf(true);
    return items.map((_, i) => (i === first ? amount : 0));
  }

  /**
   * Ask the server to mark the caller's attendees that owe nothing as paid. On paid events members
   * cannot set 'paid' themselves (firestore.rules); returns the ids the server actually settled.
   */
  static async settleFreeAttendees(eventId: string, attendeeIds: string[]): Promise<string[]> {
    if (attendeeIds.length === 0) return [];
    const settle = httpsCallable<{ eventId: string; attendeeIds: string[] }, { settledAttendeeIds: string[] }>(
      getFunctions(undefined, 'us-east1'),
      'settleFreeAttendees'
    );
    const result = await settle({ eventId, attendeeIds });
    return result.data.settledAttendeeIds || [];
  }

  /** True once any of this family's going spots has been paid (so per-booking support is covered). */
  static hasPaidSpot(attendees: Pick<Attendee, 'rsvpStatus' | 'paymentTransactionId'>[]): boolean {
    return attendees.some((a) => a.rsvpStatus === 'going' && Boolean(a.paymentTransactionId));
  }

  /**
   * Calculate payment summary for attendees with Stripe fees applied proportionally
   * For Zelle payments, uses manual amounts without Stripe fee calculations
   */
  static calculatePaymentSummary(
    attendees: Attendee[], 
    eventPricing: EventPricing,
    options: { supportAlreadyPaid?: boolean } = {}
  ): PaymentSummary {
    // Check if event has event support amount even without requiring payment
    const hasEventSupportAmount = eventPricing.eventSupportAmount && eventPricing.eventSupportAmount > 0;
    
    // If no payment required and no event support amount, return free event summary
    if (!eventPricing.requiresPayment && !hasEventSupportAmount) {
      return {
        totalAmount: 0,
        subtotalCents: 0,
        eventSupportCents: 0,
        stripeFeeCents: 0,
        currency: eventPricing.currency,
        breakdown: [],
        status: 'paid' as PaymentStatus,
        canRefund: false
      };
    }

    // Check if this is a Zelle payment (no Stripe fees)
    const isZellePayment = eventPricing.paymentMethod === 'zelle';

    // Build price components for Stripe fee distribution
    // CRITICAL: Calculate Stripe fees ONCE on the total, then distribute proportionally
    // This matches how Stripe actually charges and prevents rounding discrepancies
    const goingAttendees = attendees.filter(attendee => attendee.rsvpStatus === 'going');
    
    // First pass: Calculate NET amounts for all attendees
    const netTicketPrices = goingAttendees.map((attendee) =>
      eventPricing.requiresPayment && !eventPricing.isFree
        ? this.getPriceForAgeGroup(attendee.ageGroup, eventPricing)
        : 0
    );
    const supportPerAttendee = this.allocateEventSupport(
      goingAttendees.map((a, i) => ({ ageGroup: a.ageGroup, ticketPrice: netTicketPrices[i] })),
      eventPricing,
      options.supportAlreadyPaid ?? false
    );
    const attendeeNetPrices = goingAttendees.map((attendee, i) => ({
      attendeeId: attendee.attendeeId,
      attendeeName: attendee.name,
      ageGroup: attendee.ageGroup,
      netTicketPrice: netTicketPrices[i],
      netEventSupport: supportPerAttendee[i],
      netTotal: netTicketPrices[i] + supportPerAttendee[i]
    }));
    
    // For Zelle payments, use NET prices directly (no Stripe fees)
    if (isZellePayment) {
      const breakdown = attendeeNetPrices.map(({ attendeeId, attendeeName, ageGroup, netTicketPrice, netEventSupport, netTotal }) => ({
        attendeeId,
        attendeeName,
        ageGroup,
        price: netTicketPrice,
        quantity: 1,
        subtotal: netTotal,
        ticketPrice: netTicketPrice,
        eventSupport: netEventSupport,
        stripeFee: 0,
        totalPaid: netTotal
      }));
      
      const ticketsSubtotal = attendeeNetPrices.reduce((sum, item) => sum + item.netTicketPrice, 0);
      const eventSupportTotal = attendeeNetPrices.reduce((sum, item) => sum + item.netEventSupport, 0);
      const totalAmount = ticketsSubtotal + eventSupportTotal;
      
      return {
        totalAmount,
        subtotalCents: ticketsSubtotal,
        eventSupportCents: eventSupportTotal,
        stripeFeeCents: 0,
        currency: eventPricing.currency,
        breakdown,
        status: 'unpaid' as PaymentStatus,
        canRefund: eventPricing.allowCancellation !== undefined ? eventPricing.allowCancellation : (eventPricing.refundPolicy?.allowed || false),
        refundDeadline: eventPricing.refundPolicy?.deadline
      };
    }
    
    // For Stripe payments:
    // Individual attendee tickets stay clean at their base NET amounts.
    // The Stripe processing fee is calculated at the transaction level on the total net sum.
    const ticketsSubtotal = attendeeNetPrices.reduce((sum, a) => sum + a.netTicketPrice, 0);
    const eventSupportTotal = attendeeNetPrices.reduce((sum, a) => sum + a.netEventSupport, 0);
    const totalNet = ticketsSubtotal + eventSupportTotal;
    const totalCharge = calculateChargeAmount(totalNet);
    const totalStripeFee = Math.max(0, totalCharge - totalNet);
    
    let runningFee = 0;
    const breakdown = attendeeNetPrices.map((attendee, index) => {
      let attendeeFee = 0;
      if (totalNet > 0 && totalStripeFee > 0) {
        if (index === attendeeNetPrices.length - 1) {
          attendeeFee = Math.max(0, totalStripeFee - runningFee);
        } else {
          attendeeFee = Math.round((attendee.netTotal / totalNet) * totalStripeFee);
          runningFee += attendeeFee;
        }
      }

      return {
        attendeeId: attendee.attendeeId,
        attendeeName: attendee.attendeeName,
        ageGroup: attendee.ageGroup,
        price: attendee.netTicketPrice,
        quantity: 1,
        subtotal: attendee.netTotal,
        ticketPrice: attendee.netTicketPrice,
        eventSupport: attendee.netEventSupport,
        stripeFee: attendeeFee,
        totalPaid: attendee.netTotal + attendeeFee
      };
    });

    return {
      totalAmount: totalCharge, // Final transaction charge amount including Stripe fee
      subtotalCents: ticketsSubtotal,
      eventSupportCents: eventSupportTotal,
      stripeFeeCents: totalStripeFee,
      currency: eventPricing.currency,
      breakdown,
      status: 'unpaid' as PaymentStatus,
      canRefund: eventPricing.allowCancellation !== undefined ? eventPricing.allowCancellation : (eventPricing.refundPolicy?.allowed || false),
      refundDeadline: eventPricing.refundPolicy?.deadline
    };
  }

  /**
   * Get NET price for specific age group (what admin receives after Stripe fees)
   * Correctly maps canonical age groups ('0-2', '3-5', '6-10', '11+', 'adult')
   * and string aliases ('infant', 'toddler', 'child', 'teen').
   * If non-adult has no configured price, defaults to 0 (Free), NOT adultPrice!
   */
  static getPriceForAgeGroup(rawAgeGroup: string | undefined | null, pricing: EventPricing): number {
    // Must match calculateAttendeePrice in functions/src/stripe.ts, which decides what is charged.
    if (!pricing || pricing.isFree || !pricing.requiresPayment) return 0;

    const normalized = normalizeAgeGroup(rawAgeGroup);
    if (normalized === 'adult') return pricing.adultPrice || 0;

    const pAny = pricing as any;

    // 1. ageGroupPricing array (an explicit 0 means that age group is free)
    if (Array.isArray(pricing.ageGroupPricing)) {
      const match = pricing.ageGroupPricing.find((p: any) => {
        if (!p) return false;
        return normalizeAgeGroup(p.ageGroup) === normalized || p.ageGroup === rawAgeGroup;
      });
      if (match && typeof match.price === 'number') return match.price;
    }

    // 2. ageGroupPricing stored as a map
    if (pAny.ageGroupPricing && typeof pAny.ageGroupPricing === 'object' && !Array.isArray(pAny.ageGroupPricing)) {
      const dict = pAny.ageGroupPricing as Record<string, number>;
      if (typeof dict[normalized] === 'number') return dict[normalized];
      if (rawAgeGroup && typeof dict[rawAgeGroup] === 'number') return dict[rawAgeGroup];
    }

    // 3. Legacy direct fields
    if (normalized === '0-2' && typeof pAny.infantPrice === 'number') return pAny.infantPrice;
    if (normalized === '3-5' && typeof pAny.toddlerPrice === 'number') return pAny.toddlerPrice;
    if (normalized === '6-10' && typeof pAny.childPrice === 'number') return pAny.childPrice;
    if (normalized === '11+' && typeof pAny.teenPrice === 'number') return pAny.teenPrice;

    // 4. Infants are free unless priced; other unpriced age groups pay the admission price
    if (normalized === '0-2') return 0;
    return pricing.adultPrice || 0;
  }

  /** Payments whose booking was cancelled (refund requested or already refunded), newest first. Admin only. */
  static async getCancelledEventPayments(eventId: string): Promise<PaymentTransaction[]> {
    const snap = await getDocs(
      query(collection(db, this.TRANSACTIONS_COLLECTION), where('eventId', '==', eventId), where('status', '==', 'cancelled'))
    );
    const txs = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as PaymentTransaction[];
    const millis = (t?: Timestamp) => (t?.toMillis ? t.toMillis() : 0);
    return txs.sort((a, b) => millis(b.cancelledAt) - millis(a.cancelledAt));
  }

  /**
   * Split a recorded charge into ticket, event support and the customer processing fee (cents).
   * Actual provider fees are recorded separately in stripeSettlement.
   * Uses the per-attendee breakdown stored at payment time; older transactions without support data
   * derive support from the charge minus the card fee.
   */
  static summarizeTransaction(tx: PaymentTransaction): {
    chargedCents: number;
    ticketCents: number;
    supportCents: number;
    feeCents: number;
    /** What can be refunded: ticket + event support. The card processing fee is kept by Stripe. */
    refundableCents: number;
    attendeeNames: string[];
  } {
    const lines = tx.metadata?.breakdown || [];
    const ticketCents = lines.reduce((sum, l) => sum + (l.ticketPrice ?? l.price ?? 0), 0);
    const hasSupport = lines.some((l) => typeof l.eventSupport === 'number');
    const netCents = tx.method === 'zelle' || tx.method === 'other' ? tx.amount : calculateNetAmount(tx.amount);
    const supportCents = hasSupport
      ? lines.reduce((sum, l) => sum + (l.eventSupport || 0), 0)
      : Math.max(0, netCents - ticketCents);
    const names = (tx.metadata?.paidAttendees || []).map((a) => a.name).filter(Boolean);
    return {
      chargedCents: tx.amount || 0,
      ticketCents,
      supportCents,
      feeCents: Math.max(0, (tx.amount || 0) - ticketCents - supportCents),
      refundableCents: Math.min(tx.amount || 0, ticketCents + supportCents),
      attendeeNames: names.length ? names : lines.map((l) => l.attendeeName).filter(Boolean),
    };
  }

  /** Label for the support team: what still has to happen to this payment. */
  static refundLabel(tx: PaymentTransaction): 'Refund pending' | 'Refunded' | 'Partially refunded' {
    if (tx.refundStatus === 'full') return 'Refunded';
    if (tx.refundStatus === 'partial') return 'Partially refunded';
    return 'Refund pending';
  }

  /** Admin records that the money was returned (the refund itself is issued in Stripe or by Zelle). */
  static async adminMarkRefunded(transactionId: string, refundedCents: number, adminUserId: string): Promise<void> {
    await updateDoc(doc(db, this.TRANSACTIONS_COLLECTION, transactionId), {
      refundStatus: 'full',
      refundedAmount: refundedCents,
      refundedAt: serverTimestamp(),
      refundedBy: adminUserId,
      updatedAt: serverTimestamp(),
    });
  }

  /**
   * Get existing payments for an event by user
   */
  static async getEventPaymentsByUser(eventId: string, userId: string): Promise<PaymentTransaction[]> {
    try {
      console.log('🔍 PaymentService.getEventPaymentsByUser - START');
      console.log('📊 Input data:', { eventId, userId });

      const transactionsQuery = query(
        collection(db, this.TRANSACTIONS_COLLECTION),
        where('eventId', '==', eventId),
        where('userId', '==', userId),
        where('status', '==', 'paid'),
        orderBy('createdAt', 'desc')
      );

      const snapshot = await getDocs(transactionsQuery);
      const transactions = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as PaymentTransaction[];

      console.log('✅ Found existing payments:', transactions.length);
      return transactions;
    } catch (error) {
      console.error('❌ Error fetching event payments by user:', error);
      throw new Error('Failed to fetch event payments by user');
    }
  }

  /**
   * Create default pricing configuration
   */
  static createDefaultPricing(): EventPricing {
    return {
      isFree: true,
      requiresPayment: false,
      adultPrice: 0,
      ageGroupPricing: [
        { ageGroup: '0-2', price: 0, label: 'Infant (0-2)' },
        { ageGroup: '3-5', price: 0, label: 'Toddler (3-4)' },
        { ageGroup: '6-10', price: 0, label: 'Children (5-10)' },
        { ageGroup: '11+', price: 0, label: 'Teen (11+)' },
        { ageGroup: 'adult', price: 0, label: 'Adults' }
      ],
      currency: 'USD',
      refundPolicy: {
        allowed: false
      }
    };
  }

  /**
   * Create paid event pricing
   * 
   * @param adultPrice - Adult ticket price in CENTS (e.g., 10000 cents = $100.00)
   * @param ageGroupPricing - Custom pricing for specific age groups in CENTS
   * @param currency - Currency code (default: USD)
   * @returns EventPricing configuration with all age group prices calculated
   * 
   * PRICING CALCULATION LOGIC:
   * - All prices are stored in CENTS to avoid floating-point errors
   * - Input: adultPrice is already converted to cents (e.g., $100 -> 10000 cents)
   * - Default percentages: Infant 0%, Toddler 50%, Child 70%, Teen 80%, Adult 100%
   * - Example: Adult $100 (10000¢) -> Toddler $50 (5000¢), Child $70 (7000¢), Teen $80 (8000¢)
   * - Custom prices override defaults if provided
   */
  static createPaidEventPricing(
    adultPrice: number,
    ageGroupPricing: Partial<Record<AgeGroup, number>> = {},
    currency: string = 'USD'
  ): EventPricing {
    // Only include age groups that were explicitly configured by the organizer
    const finalPricing: AgeGroupPricing[] = [
      { ageGroup: 'adult', price: adultPrice, label: 'Adults' }
    ];

    if (ageGroupPricing['0-2'] !== undefined && ageGroupPricing['0-2'] !== null) {
      finalPricing.push({ ageGroup: '0-2', price: ageGroupPricing['0-2'], label: 'Infant (0-2)' });
    }
    if (ageGroupPricing['3-5'] !== undefined && ageGroupPricing['3-5'] !== null) {
      finalPricing.push({ ageGroup: '3-5', price: ageGroupPricing['3-5'], label: 'Toddler (3-4)' });
    }
    if (ageGroupPricing['6-10'] !== undefined && ageGroupPricing['6-10'] !== null) {
      finalPricing.push({ ageGroup: '6-10', price: ageGroupPricing['6-10'], label: 'Children (5-10)' });
    }
    if (ageGroupPricing['11+'] !== undefined && ageGroupPricing['11+'] !== null) {
      finalPricing.push({ ageGroup: '11+', price: ageGroupPricing['11+'], label: 'Teen (11+)' });
    }

    const pricing: EventPricing = {
      isFree: false,
      requiresPayment: true,
      adultPrice,
      ageGroupPricing: finalPricing,
      currency
    };

    if (typeof ageGroupPricing['0-2'] === 'number') pricing.infantPrice = ageGroupPricing['0-2'];
    if (typeof ageGroupPricing['3-5'] === 'number') pricing.toddlerPrice = ageGroupPricing['3-5'];
    if (typeof ageGroupPricing['6-10'] === 'number') pricing.childPrice = ageGroupPricing['6-10'];
    if (typeof ageGroupPricing['11+'] === 'number') pricing.teenPrice = ageGroupPricing['11+'];

    return pricing;
  }

  /**
   * Admin manual payment status update
   * Updates attendee payment status and creates/updates transaction record
   * Used when admin manually marks payment as paid or unpaid
   */
  static async adminUpdatePaymentStatus(
    eventId: string,
    attendeeId: string,
    newStatus: 'paid' | 'unpaid',
    adminUserId: string,
    eventPricing: EventPricing
  ): Promise<void> {
    try {
      console.log('🔧 Admin updating payment status:', {
        eventId,
        attendeeId,
        newStatus,
        adminUserId
      });

      // Get attendee data
      const attendeeRef = doc(db, 'events', eventId, 'attendees', attendeeId);
      const attendeeSnap = await getDoc(attendeeRef);

      if (!attendeeSnap.exists()) {
        throw new Error('Attendee not found');
      }

      const attendeeData = attendeeSnap.data() as Attendee;
      
      const batch = writeBatch(db);

      // Update attendee status
      const attendeeUpdates: Record<string, any> = {
        paymentStatus: newStatus,
        updatedAt: Timestamp.now()
      };
      if (newStatus === 'unpaid') {
        attendeeUpdates.paymentTransactionId = deleteField();
      }
      batch.update(attendeeRef, attendeeUpdates);

      // If marking as paid, create a transaction record for audit trail
      if (newStatus === 'paid') {
        const transactionRef = doc(collection(db, this.TRANSACTIONS_COLLECTION));
        const amount = this.getPriceForAgeGroup(attendeeData.ageGroup, eventPricing);
        
        batch.set(transactionRef, {
          eventId,
          userId: attendeeData.userId,
          attendeeId,
          amount,
          currency: eventPricing.currency,
          status: 'paid' as PaymentStatus,
          method: 'other' as PaymentMethod, // Admin manual marking
          refundStatus: 'none' as RefundStatus,
          metadata: {
            attendeeName: attendeeData.name,
            ageGroup: attendeeData.ageGroup,
            eventTitle: '',
            eventDate: '',
            totalAttendees: 1,
            breakdown: [{
              attendeeId,
              attendeeName: attendeeData.name,
              ageGroup: attendeeData.ageGroup,
              price: amount,
              quantity: 1,
              subtotal: amount
            }],
            paidAttendees: [{
              attendeeId,
              name: attendeeData.name,
              ageGroup: attendeeData.ageGroup,
              amount
            }],
            adminManualUpdate: true,
            adminUserId
          },
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
          paidAt: Timestamp.now()
        });

        console.log('✅ Created transaction record for manual payment');
      }

      await batch.commit();
      console.log(`✅ Admin updated payment status to ${newStatus}`);
    } catch (error) {
      console.error('❌ Error in admin payment status update:', error);
      throw new Error('Failed to update payment status: ' + (error as Error).message);
    }
  }
}
