import { Timestamp } from 'firebase/firestore';

// Payment status types
export type PaymentStatus = 'unpaid' | 'paid' | 'refunded' | 'failed' | 'pending' | 'waiting_for_approval' | 'rejected' | 'cancelled';
export type PaymentMethod = 'card' | 'bank_transfer' | 'cash' | 'paypal' | 'venmo' | 'zelle' | 'other';

// Event payment method types (Stripe vs Zelle)
export type EventPaymentMethod = 'stripe' | 'zelle';
export type RefundStatus = 'none' | 'partial' | 'full' | 'requested';

// Age group pricing configuration
export type AgeGroup = '0-2' | '3-5' | '6-10' | '11+' | 'adult';

export interface AgeGroupPricing {
  ageGroup: AgeGroup;
  price: number; // NET price in cents (what admin receives after Stripe fees)
  chargePrice?: number; // CHARGE price in cents (what user pays, includes Stripe fees)
  label: string; // Display label like "Adults", "Children (3-5)", etc.
}

// Event pricing configuration
export type EventSupportMode = 'per_booking' | 'per_person';

export interface EventPricing {
  isFree: boolean;
  requiresPayment: boolean;
  payThere?: boolean; // Payment handled at event or with organization
  paymentMethod?: EventPaymentMethod; // 'stripe' or 'zelle' - determines payment flow
  adultPrice: number; // NET price in cents for adults (what admin receives after Stripe fees)
  adultChargePrice?: number; // CHARGE price in cents for adults (what user pays, includes Stripe fees)
  teenPrice?: number; // NET price in cents for teens (11+)
  childPrice?: number; // NET price in cents for children (6-10)
  toddlerPrice?: number; // NET price in cents for toddlers (3-5)
  infantPrice?: number; // NET price in cents for infants (0-2)
  configuredAgeGroups?: ('0-2' | '3-5' | '6-10' | '11+' | 'adult')[]; // Age categories enabled for this event
  ageGroupPricing: AgeGroupPricing[];
  currency: string; // ISO currency code (e.g., 'USD')
  paymentDeadline?: Timestamp; // Optional deadline for payments
  refundPolicy?: {
    allowed: boolean;
    deadline?: Timestamp; // Refund deadline
    feePercentage?: number; // Refund fee percentage (0-100)
  };
  eventSupportAmount?: number; // Additional event support fee in cents (NET amount, optional)
  /**
   * How event support is charged: once per paying attendee (default; events created before this setting) or once per booking/family.
   * In 'per_booking' mode a family that already has a paid spot is not charged support again.
   */
  eventSupportMode?: EventSupportMode;
  eventSupportChargeAmount?: number; // CHARGE amount for event support (what user pays, includes Stripe fees)

  // Cancellation and non-refundable configuration
  allowCancellation?: boolean; // Whether users can cancel RSVP (default: false = non-refundable)
  cancellationPolicyText?: string; // Custom declaration notice for non-refundable events

  // NEW: Guest payment configuration
  /** Enable/disable guest payment flow (payment without account) */
  allowGuestPayments?: boolean;

  /** Available payment methods for guest users */
  guestPaymentMethods?: ('stripe' | 'zelle')[];

  /** Zelle configuration (if enabled for guests) */
  zelleConfig?: {
    recipientEmail: string;
    recipientPhone: string;
    enabled: boolean;
  };
}

// Payment transaction record
export interface PaymentTransaction {
  id: string;
  eventId: string;
  userId: string;
  attendeeId: string; // Reference to the attendee record
  amount: number; // Amount in cents
  currency: string;
  status: PaymentStatus;
  method: PaymentMethod;
  stripePaymentIntentId?: string; // Stripe payment intent ID
  stripeChargeId?: string; // Stripe charge ID
  stripeSettlement?: {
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
  };
  refundStatus: RefundStatus;
  refundedAmount?: number; // Amount refunded in cents
  refundReason?: string;
  metadata: {
    attendeeName: string;
    ageGroup: string;
    eventTitle: string;
    eventDate: string;
    totalAttendees: number;
    breakdown: {
      attendeeId: string;
      attendeeName: string;
      ageGroup: string;
      price: number;
      quantity: number;
      subtotal: number;
      ticketPrice?: number;
      eventSupport?: number;
      stripeFee?: number;
    }[];
    eventSupportCents?: number;
    paidAttendees: {
      attendeeId: string;
      name: string;
      ageGroup: string;
      amount: number;
    }[];
  };
  createdAt: Timestamp;
  updatedAt: Timestamp;
  paidAt?: Timestamp;
  cancelledAt?: Timestamp; // Member cancelled the booking this payment covered
  refundRequestedAt?: Timestamp; // Set with refundStatus 'requested' on cancellation
  refundedAt?: Timestamp;
  refundedBy?: string; // Admin uid who recorded the refund
}

// Payment summary for RSVP
export interface PaymentSummary {
  totalAmount: number; // Total amount in cents
  subtotalCents?: number; // Base tickets subtotal in cents (net)
  eventSupportCents?: number; // Total event support in cents (net)
  stripeFeeCents?: number; // Total Stripe processing fee in cents
  currency: string;
  breakdown: {
    attendeeId: string;
    attendeeName: string;
    ageGroup: string;
    price: number;
    quantity: number;
    subtotal: number;
    ticketPrice?: number; // Clean base ticket price
    eventSupport?: number; // Event support if applicable
    stripeFee?: number; // Stripe processing fee share in cents
    totalPaid?: number; // Total amount paid or due for this attendee (ticket + support + stripeFee) in cents
  }[];
  status: PaymentStatus;
  canRefund: boolean;
  refundDeadline?: Timestamp;
}

// Stripe webhook event data
export interface StripeWebhookEvent {
  id: string;
  type: string;
  data: {
    object: any; // Stripe event object
  };
  created: number;
}

// Payment configuration for admin
export interface PaymentConfig {
  stripePublishableKey: string;
  stripeSecretKey: string; // Server-side only
  webhookSecret: string;
  defaultCurrency: string;
  enabled: boolean;
}

// Refund request
export interface RefundRequest {
  id: string;
  paymentId: string;
  eventId: string;
  userId: string;
  requestedAmount: number; // Amount to refund in cents
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'processed';
  adminNotes?: string;
  requestedAt: Timestamp;
  processedAt?: Timestamp;
  processedBy?: string;
}

// Payment analytics
export interface PaymentAnalytics {
  eventId: string;
  totalRevenue: number; // Total revenue in cents
  totalTransactions: number;
  paidTransactions: number;
  refundedTransactions: number;
  averageTransactionValue: number;
  paymentMethodBreakdown: {
    method: PaymentMethod;
    count: number;
    totalAmount: number;
  }[];
  ageGroupBreakdown: {
    ageGroup: string;
    count: number;
    totalAmount: number;
  }[];
  lastUpdated: Timestamp;
}
