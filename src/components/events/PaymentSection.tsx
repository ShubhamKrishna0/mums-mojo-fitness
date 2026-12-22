import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { addDoc, collection, deleteDoc, doc, getDoc, getDocFromServer, serverTimestamp, updateDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { AlertTriangle, CheckCircle, ChevronDown, CreditCard, DollarSign, Loader2, Ticket, Trash2, Users, XCircle } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { db } from '../../config/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { EventDoc } from '../../hooks/useEvents';
import { logAnalyticsEvent } from '../../services/analyticsService';
import { PaymentService } from '../../services/paymentService';
import { Attendee } from '../../types/attendee';
import { PaymentStatusAnimation } from './PaymentStatusAnimation';
import { ZelleQRModal } from './ZelleQRModal';
import { getAgeGroupDisplayLabel } from '../../utils/ageGroupUtils';

const stripeKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
const stripePromise = stripeKey ? loadStripe(stripeKey) : Promise.resolve(null);
/**
 * Poll Firestore to check if payment status has been updated by webhook
 * This ensures we wait for the webhook to process before showing success
 */
const pollPaymentStatus = async (
  eventId: string,
  attendeeIds: string[],
  maxAttempts = 10,
  delayMs = 500
): Promise<boolean> => {
  console.log('🔍 [POLL] Starting payment status polling');

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    console.log(`📊 [POLL] Attempt ${attempt}/${maxAttempts}`);

    try {
      // Check all attendees
      const statusChecks = await Promise.all(
        attendeeIds.map(async (attendeeId) => {
          const attendeeRef = doc(db, 'events', eventId, 'attendees', attendeeId);
          const attendeeDoc = await getDoc(attendeeRef);

          if (!attendeeDoc.exists()) {
            console.warn(`  ⚠️ [POLL] Attendee ${attendeeId} does NOT exist in Firestore!`);
            return { attendeeId, status: 'NOT_FOUND', isPaid: false };
          }

          const data = attendeeDoc.data();
          const paymentStatus = data?.paymentStatus;
          console.log(`  📋 [POLL] Attendee ${attendeeId} status:`, paymentStatus);
          return { attendeeId, status: paymentStatus, isPaid: paymentStatus === 'paid' };
        })
      );

      console.log('📊 [POLL] Status check results:', statusChecks);

      if (statusChecks.every(check => check.isPaid)) {
        console.log('✅ [POLL] SUCCESS! All attendees marked as paid in Firestore!');
        return true;
      }

      const unpaidCount = statusChecks.filter(check => !check.isPaid).length;
      console.log(`⏳ [POLL] Still waiting: ${unpaidCount} attendees not paid yet`);

      // Wait before next poll
      if (attempt < maxAttempts) {
        console.log(`⏳ [POLL] Waiting ${delayMs}ms before next attempt...`);
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    } catch (error) {
      console.error('❌ [POLL] Error polling payment status:', error);
      console.error('❌ [POLL] Error details:', error);
    }
  }

  console.warn('⚠️ [POLL] TIMEOUT! Payment status polling timed out after', maxAttempts, 'attempts');
  console.warn('⚠️ [POLL] Webhook may still be processing or there may be an issue');
  return false;
};

interface PaymentSectionProps {
  event: EventDoc;
  attendees: Attendee[];
  onPaymentComplete?: () => void;
  onPaymentError?: (error: string) => void;
  isGuest?: boolean;
  guestUserId?: string;
  guestEmail?: string;
  sessionToken?: string; // OTP session token for guest payments
  onDeleteGuestAttendee?: (attendeeId: string) => Promise<void>;
  /** Host page already shows the attendee list and price breakdown: render only the payment action */
  compact?: boolean;
  /** Family already has a paid spot, so per-booking event support is covered. Defaults to checking `attendees`. */
  supportAlreadyPaid?: boolean;
  onViewTickets?: () => void;
}

interface PaymentIntentResponse {
  clientSecret: string;
  paymentIntentId: string;
  amount: number;
  currency: string;
  transactionId: string;
}

/**
 * Payment Form Component using Stripe Elements
 * This component handles the actual payment processing
 */
const PaymentForm: React.FC<{
  amount: number;
  currency: string;
  unpaidAttendees: Attendee[];
  payerName?: string;
  payerEmail?: string;
  onSuccess: () => Promise<void>;
  onError: (error: string) => void;
  onCancel: () => void;
  showAmountSummary?: boolean;
}> = ({ amount, currency, unpaidAttendees, payerName, payerEmail, onSuccess, onError, onCancel, showAmountSummary = true }) => {
  const stripe = useStripe();
  const elements = useElements();
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingMessage, setProcessingMessage] = useState('Processing payment...');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!stripe || !elements) {
      onError('Payment system not initialized. Please refresh the page.');
      return;
    }

    if (amount <= 0) {
      onError('Invalid payment amount. Please refresh the page.');
      return;
    }

    setIsProcessing(true);
    setProcessingMessage('Securely processing your payment...');

    try {
      console.log('💳 Confirming payment with Stripe...');

      setProcessingMessage('Verifying payment details...');

      // Confirm the payment with Stripe
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: window.location.href, // Redirect back to current page
        },
        redirect: 'if_required', // Only redirect if 3D Secure is required
      });

      if (error) {
        console.error('❌ Payment error:', error);

        // Provide user-friendly error messages
        let errorMessage = 'Payment failed. Please try again.';
        if (error.type === 'card_error') {
          errorMessage = error.message || 'Your card was declined. Please try a different card.';
        } else if (error.type === 'validation_error') {
          errorMessage = 'Please check your card details and try again.';
        } else if (error.message) {
          errorMessage = error.message;
        }

        onError(errorMessage);
      } else if (paymentIntent && paymentIntent.status === 'succeeded') {
        console.log('✅ Payment succeeded:', paymentIntent.id);
        setProcessingMessage('Payment successful! 🎉');
        // Small delay to show success message before closing
        await new Promise(resolve => setTimeout(resolve, 500));
        await onSuccess();
      } else if (paymentIntent && paymentIntent.status === 'processing') {
        console.log('⏳ Payment is processing:', paymentIntent.id);
        onError('Payment is being processed. Please wait a moment and check back.');
      } else if (paymentIntent && paymentIntent.status === 'requires_payment_method') {
        console.log('⚠️ Payment requires payment method:', paymentIntent.id);
        onError('Payment failed. Please try a different payment method.');
      } else {
        console.log('⚠️ Unexpected payment status:', paymentIntent?.status);
        onError('Payment not completed. Please try again or contact support at momsfitnessmojo@gmail.com.');
      }
    } catch (err: any) {
      console.error('❌ Payment processing error:', err);
      onError(err.message || 'An unexpected error occurred. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Processing Overlay */}
      {isProcessing && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center">
          <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-sm mx-4 text-center">
            <div className="relative mb-4">
              <div className="w-20 h-20 mx-auto">
                <svg className="animate-spin" viewBox="0 0 50 50">
                  <circle
                    className="stroke-gray-200"
                    cx="25"
                    cy="25"
                    r="20"
                    fill="none"
                    strokeWidth="4"
                  />
                  <circle
                    className="stroke-green-600"
                    cx="25"
                    cy="25"
                    r="20"
                    fill="none"
                    strokeWidth="4"
                    strokeDasharray="80, 200"
                    strokeDashoffset="0"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            </div>
            <h3 className="text-xl font-bold text-gray-900 mb-2">Processing Payment</h3>
            <p className="text-gray-600 animate-pulse">{processingMessage}</p>
            <div className="mt-4 flex justify-center gap-1">
              <div className="w-2 h-2 bg-green-600 rounded-full animate-bounce" style={{ animationDelay: '0s' }} />
              <div className="w-2 h-2 bg-green-600 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }} />
              <div className="w-2 h-2 bg-green-600 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }} />
            </div>
          </div>
        </div>
      )}

      {showAmountSummary && (
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-semibold text-blue-900">Amount to Pay</span>
          <span className="text-lg font-bold text-blue-600">
            ${(amount / 100).toFixed(2)} {currency.toUpperCase()}
          </span>
        </div>
        <p className="text-xs text-blue-700">
          Payment for {unpaidAttendees.length} attendee{unpaidAttendees.length !== 1 ? 's' : ''}
        </p>
      </div>
      )}

      <PaymentElement />

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={isProcessing}
          className="flex-1 px-4 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!stripe || isProcessing}
          className="flex-1 px-4 py-3 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {isProcessing ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Processing...
            </>
          ) : (
            <>
              <CreditCard className="w-5 h-5" />
              Pay ${(amount / 100).toFixed(2)}
            </>
          )}
        </button>
      </div>

      <p className="text-xs text-gray-500 text-center">
        Your payment is secured by Stripe. We never store your card details.
      </p>
    </form>
  );
};

/**
 * Main Payment Section Component
 * Handles payment summary display and payment flow orchestration
 */
export const PaymentSection: React.FC<PaymentSectionProps> = ({
  event,
  attendees,
  onPaymentComplete,
  onPaymentError,
  isGuest = false,
  guestUserId,
  guestEmail,
  sessionToken,
  onDeleteGuestAttendee,
  compact = false,
  supportAlreadyPaid,
  onViewTickets,
}) => {
  const { currentUser } = useAuth();
  const payerName = currentUser?.displayName || `${currentUser?.firstName || ''} ${currentUser?.lastName || ''}`.trim() || 'Attendee';
  const payerEmail = currentUser?.email || guestEmail || '';
  const [isExpanded, setIsExpanded] = useState(true); // Default to expanded
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [activeCheckoutId, setActiveCheckoutId] = useState<string | null>(null);
  const [isCancellingCheckout, setIsCancellingCheckout] = useState(false);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [isCreatingIntent, setIsCreatingIntent] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentWarning, setPaymentWarning] = useState<string | null>(null);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [lastPaymentAttempt, setLastPaymentAttempt] = useState<number>(0);
  const [showSuccessAnimation, setShowSuccessAnimation] = useState(false);
  const [showErrorAnimation, setShowErrorAnimation] = useState(false);
  const [animationAmount, setAnimationAmount] = useState<number>(0);
  const [guestServerAmount, setGuestServerAmount] = useState<number | null>(null);
  const [guestServerCurrency, setGuestServerCurrency] = useState<string | null>(null);
  const [locallyPaidAttendeeIds, setLocallyPaidAttendeeIds] = useState<Set<string>>(new Set());
  const [deletingAttendeeIds, setDeletingAttendeeIds] = useState<Set<string>>(new Set());
  const [isZelleLocked, setIsZelleLocked] = useState(false);

  // Zelle payment state
  const [showZelleModal, setShowZelleModal] = useState(false);
  const isZellePayment = event.pricing?.paymentMethod === 'zelle';

  // Non-refundable policy declaration state
  const [showNonRefundableModal, setShowNonRefundableModal] = useState(false);
  const [agreedNonRefundable, setAgreedNonRefundable] = useState(false);
  const [pendingPaymentMethod, setPendingPaymentMethod] = useState<'stripe' | 'zelle' | null>(null);
  const isCancellationAllowed = event.pricing?.allowCancellation === true;

  const paidStorageKey = useMemo(() => {
    const userKey = currentUser?.id || guestUserId || 'guest';
    return `mojo_paid_attendees_${event.id}_${userKey}`;
  }, [event.id, currentUser?.id, guestUserId]);


  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.sessionStorage.getItem(paidStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setLocallyPaidAttendeeIds(new Set(parsed.filter(id => id && typeof id === 'string' && !id.startsWith('temp_'))));
      }
    } catch {
      // ignore storage errors
    }
  }, [paidStorageKey]);


  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const arr = Array.from(locallyPaidAttendeeIds).filter(id => id && !id.startsWith('temp_'));
      if (arr.length === 0) {
        window.sessionStorage.removeItem(paidStorageKey);
      } else {
        window.sessionStorage.setItem(paidStorageKey, JSON.stringify(arr));
      }
    } catch {
      // ignore storage errors
    }
  }, [locallyPaidAttendeeIds, paidStorageKey]);

  // Keep local paid overrides trimmed to current attendees and purge explicitly unpaid/temp items
  useEffect(() => {
    setLocallyPaidAttendeeIds(prev => {
      if (prev.size === 0) return prev;
      const currentIds = new Set(attendees.map(a => a.attendeeId || a.id));
      const explicitlyUnpaidIds = new Set(
        attendees
          .filter(a => a.paymentStatus === 'unpaid' && !a.paymentTransactionId)
          .map(a => a.attendeeId || a.id)
      );
      const next = new Set<string>();
      prev.forEach(id => {
        if (currentIds.has(id) && !explicitlyUnpaidIds.has(id) && !id.startsWith('temp_')) {
          next.add(id);
        }
      });
      return next;
    });
  }, [attendees]);

  const isLocallyPaid = (attendeeId: string) => Boolean(attendeeId && !attendeeId.startsWith('temp_') && locallyPaidAttendeeIds.has(attendeeId));
  const isPaidServerSide = (attendee: Attendee) =>
    (attendee.paymentStatus === 'paid' || Boolean(attendee.paymentTransactionId)) &&
    !attendee.id?.startsWith('temp_') &&
    !attendee.attendeeId?.startsWith('temp_');

  // Deduplicate and canonicalize going attendees by unique identity:
  // If multiple records exist for the same attendee, paid status takes precedence.
  const goingAttendees = useMemo(() => {
    const rawGoing = attendees.filter(attendee => attendee.rsvpStatus === 'going');
    if (rawGoing.length === 0) return [];

    const map = new Map<string, Attendee>();

    const getIdentityKey = (a: Attendee) => {
      const isPrimary = a.attendeeType === 'primary' || a.relationship === 'self';
      if (isPrimary && a.userId) {
        return `primary_${a.userId}`;
      }
      const cleanName = (a.name || '').trim().toLowerCase();
      const age = a.ageGroup || 'adult';
      if (cleanName) {
        return `named_${a.userId || 'guest'}_${cleanName}_${age}`;
      }
      return `id_${a.attendeeId || a.id}`;
    };

    // First pass: add all paid attendees (paid status wins)
    for (const a of rawGoing) {
      const isPaid = isPaidServerSide(a) || isLocallyPaid(a.attendeeId || a.id);
      if (isPaid) {
        map.set(getIdentityKey(a), a);
      }
    }

    // Second pass: add unpaid attendees only if that identity isn't already paid
    for (const a of rawGoing) {
      const isPaid = isPaidServerSide(a) || isLocallyPaid(a.attendeeId || a.id);
      if (!isPaid) {
        const key = getIdentityKey(a);
        if (!map.has(key)) {
          map.set(key, a);
        }
      }
    }

    return Array.from(map.values());
  }, [attendees, locallyPaidAttendeeIds]);

  const unpaidAttendees = useMemo(() =>
    goingAttendees.filter(attendee =>
      !isPaidServerSide(attendee) &&
      !isLocallyPaid(attendee.attendeeId || attendee.id) &&
      attendee.paymentStatus !== 'waiting_for_approval'
    ),
    [goingAttendees, locallyPaidAttendeeIds]
  );

  const paidAttendees = useMemo(() =>
    goingAttendees.filter(attendee =>
      isPaidServerSide(attendee) || isLocallyPaid(attendee.attendeeId || attendee.id)
    ),
    [goingAttendees, locallyPaidAttendeeIds]
  );

  const familySupportPaid = supportAlreadyPaid ?? PaymentService.hasPaidSpot(attendees);

  // Calculate payment summary strictly for unpaid attendees
  const paymentSummary = useMemo(() => {
    if (!event.pricing) return null;

    if (unpaidAttendees.length === 0) {
      return {
        totalAmount: 0,
        currency: event.pricing.currency || 'USD',
        breakdown: [],
        status: 'unpaid' as const,
        canRefund: false
      };
    }

    return PaymentService.calculatePaymentSummary(unpaidAttendees, event.pricing, { supportAlreadyPaid: familySupportPaid });
  }, [unpaidAttendees, event.pricing, familySupportPaid]);

  // Update payment success state when attendees change
  useEffect(() => {
    const allPaid = goingAttendees.length > 0 && unpaidAttendees.length === 0;

    if (allPaid) {
      setPaymentSuccess(true);
      setPaymentError(null);
      setShowPaymentForm(false);
      setClientSecret(null);
      setGuestServerAmount(null);
      setGuestServerCurrency(null);
    } else {
      setPaymentSuccess(false);
    }
  }, [goingAttendees.length, unpaidAttendees.length]);

  // Ensure success state is cleared if any unpaid attendees appear
  useEffect(() => {
    if (unpaidAttendees.length > 0) {
      setPaymentSuccess(false);
      setShowSuccessAnimation(false);
      setShowPaymentForm(false);
      setClientSecret(null);
    }
  }, [unpaidAttendees.length]);

  // Attendees waiting for admin approval (Zelle payments)
  const waitingAttendees = useMemo(() =>
    goingAttendees.filter(attendee =>
      attendee.paymentStatus === 'waiting_for_approval' && !isLocallyPaid(attendee.attendeeId)
    ),
    [goingAttendees, locallyPaidAttendeeIds]
  );

  // If new unpaid attendees appear (new RSVP), re-enable Zelle button
  useEffect(() => {
    if (unpaidAttendees.length > 0) {
      setIsZelleLocked(false);
    }
  }, [unpaidAttendees.length]);

  // Calculate summary for paid attendees to show their amounts
  const paidSummary = useMemo(() => {
    if (!event.pricing || paidAttendees.length === 0) return null;
    return PaymentService.calculatePaymentSummary(paidAttendees, event.pricing);
  }, [paidAttendees, event.pricing]);

  // Calculate summary for waiting attendees
  const waitingSummary = useMemo(() => {
    if (!event.pricing || waitingAttendees.length === 0) return null;
    return PaymentService.calculatePaymentSummary(waitingAttendees, event.pricing, { supportAlreadyPaid: familySupportPaid });
  }, [waitingAttendees, event.pricing, familySupportPaid]);

  const hasPaymentRequired = useMemo(() => {
    const hasEventSupportAmount = event.pricing?.eventSupportAmount && event.pricing.eventSupportAmount > 0;
    const hasTicketPrice = event.pricing?.requiresPayment && !event.pricing?.isFree;
    return hasTicketPrice || hasEventSupportAmount;
  }, [event.pricing]);

  const hasUnpaidAmount = useMemo(() => {
    if (!paymentSummary) return false;
    return (paymentSummary.totalAmount || 0) > 0 && unpaidAttendees.length > 0;
  }, [paymentSummary, unpaidAttendees.length]);

  const getPaymentAmountCents = () => {
    if (isGuest && typeof guestServerAmount === 'number') {
      return guestServerAmount;
    }
    if (!paymentSummary) return 0;
    // totalAmount reflects the full charge amount including Stripe processing fees and event support
    return paymentSummary.totalAmount;
  };

  const buildPaymentMetadata = () => ({
    eventTitle: event.title,
    paymentMethod: isZellePayment ? 'zelle' : 'stripe',
    attendeeCount: unpaidAttendees.length,
    amountCents: getPaymentAmountCents(),
    currency: guestServerCurrency || paymentSummary?.currency,
    source: 'payment_section',
  });

  /**
   * Handle Zelle payment flow
   * Shows QR modal only. Do NOT update payment status here.
   */
  const executeZelleCheckout = async () => {
    if (isCreatingIntent || isZelleLocked) return;
    if (!import.meta.env.VITE_ZELLE_QR_URL || !import.meta.env.VITE_ZELLE_RECEIPT_EMAIL) {
      setPaymentError('Zelle is unavailable. Contact the event organizer for payment options.');
      return;
    }
    setIsCreatingIntent(true);
    try {
      const functions = getFunctions(undefined, 'us-east1');
      const ids = unpaidAttendees.map(a => a.attendeeId || a.id).filter(Boolean);
      const create = httpsCallable(functions, isGuest ? 'createGuestPaymentIntent' : 'createMemberZelleCheckout');
      const response = await create({ eventId: event.id, attendeeIds: ids,
        ...(isGuest ? { sessionToken, paymentMethod: 'zelle' } : {}) });
      const result = response.data as PaymentIntentResponse;
      setActiveCheckoutId(result.transactionId);
      setGuestServerAmount(result.amount);
      setGuestServerCurrency(result.currency);
      setShowZelleModal(true);
    } catch (error: unknown) {
      setPaymentError(error instanceof Error ? error.message : 'Could not reserve seats. Please try again.');
    } finally { setIsCreatingIntent(false); }
  };

  const handleZellePayment = () => {
    if (!isCancellationAllowed && !agreedNonRefundable) {
      setPendingPaymentMethod('zelle'); setShowNonRefundableModal(true); return;
    }
    void executeZelleCheckout();
  };

  const handleZellePaymentConfirmed = async () => {
    if (!activeCheckoutId || isZelleLocked) return;
    setIsZelleLocked(true);
    try {
      await httpsCallable(getFunctions(undefined, 'us-east1'), 'acknowledgeZelleCheckout')({
        transactionId: activeCheckoutId, ...(isGuest ? { sessionToken } : {}),
      });
      await onPaymentComplete?.();
    } catch (error: unknown) {
      setPaymentError(error instanceof Error ? error.message : 'Could not record the transfer.');
      setIsZelleLocked(false);
    }
  };

  const handlePayNow = async () => {
    if (!isCancellationAllowed && !agreedNonRefundable) {
      setPendingPaymentMethod('stripe');
      setShowNonRefundableModal(true);
      return;
    }
    await executeStripePayNow();
  };

  const executeStripePayNow = async () => {
    console.log('💳 [FRONTEND] Pay Now clicked');
    console.log('💳 [FRONTEND] Session token:', sessionToken ? 'EXISTS' : 'NULL/UNDEFINED');
    console.log('💳 [FRONTEND] Is guest:', isGuest);
    console.log('💳 [FRONTEND] Unpaid attendees:', unpaidAttendees.length);

    logAnalyticsEvent({
      eventType: 'payment_click',
      eventId: event.id,
      page: window.location.pathname,
      userId: currentUser?.id,
      guestEmail,
      userType: currentUser?.role || (isGuest ? 'guest' : 'anonymous'),
      metadata: buildPaymentMetadata(),
    });

    // For guest users (not authenticated), we need to collect contact info and verify OTP first
    // For now, show an error message directing them to sign in
    // TODO: Implement inline OTP verification modal
    if (!currentUser && !isGuest) {
      setPaymentError('Please sign in to make a payment, or contact us at momsfitnessmojo@gmail.com for guest payment options.');
      return;
    }

    if (unpaidAttendees.length === 0) {
      setPaymentError('All attendees have already been paid for');
      return;
    }

    // Guest preflight: refresh attendee payment status from Firestore to avoid stale local data
    if (isGuest && event?.id) {
      try {
        const latestSnapshots = await Promise.all(
          unpaidAttendees.map(attendee =>
            getDocFromServer(doc(db, 'events', event.id, 'attendees', attendee.attendeeId))
          )
        );

        const latestUnpaid = latestSnapshots
          .filter(snap => snap.exists())
          .map(snap => ({ id: snap.id, data: snap.data() as any }))
          .filter(item => item.data?.rsvpStatus === 'going' && item.data?.paymentStatus !== 'paid');

        if (latestUnpaid.length === 0) {
          setPaymentWarning('All attendees are already paid. Refreshing...');
          if (onPaymentComplete) {
            await onPaymentComplete();
          }
          return;
        }

        if (latestUnpaid.length !== unpaidAttendees.length) {
          setPaymentWarning('Some attendees are already paid. Please pay only the remaining attendees.');
          if (onPaymentComplete) {
            await onPaymentComplete();
          }
          return;
        }
      } catch (error) {
        console.error('❌ [GUEST] Error refreshing attendee status before payment:', error);
      }
    }

    // Check if this is a Zelle payment
    if (isZellePayment) {
      handleZellePayment();
      return;
    }

    // Prevent rapid successive payment attempts (debounce)
    const now = Date.now();
    if (now - lastPaymentAttempt < 2000) {
      console.log('⚠️ Payment attempt too soon, ignoring');
      return;
    }
    setLastPaymentAttempt(now);

    setIsCreatingIntent(true);
    setPaymentError(null);
    setPaymentWarning(null);
    setPaymentSuccess(false); // Reset success state

    try {
      const functions = getFunctions(undefined, 'us-east1');

      // Use different function for guest vs authenticated users
      if (isGuest) {
        // Validate session token for guest payments
        if (!sessionToken) {
          setPaymentError('Session expired. Please verify your phone number again.');
          onPaymentError?.('Session expired. Please verify your phone number again.');
          return;
        }

        const createGuestPaymentIntentFn = httpsCallable<
          { sessionToken: string; eventId: string; paymentMethod: 'stripe' | 'zelle'; attendeeIds: string[] },
          PaymentIntentResponse
        >(functions, 'createGuestPaymentIntent');

        console.log('🔄 Creating guest payment intent for', unpaidAttendees.length, 'attendee(s)');

        // Determine payment method from event pricing
        const paymentMethod = event.pricing?.paymentMethod === 'zelle' ? 'zelle' : 'stripe';

        const result = await createGuestPaymentIntentFn({
          sessionToken,
          eventId: event.id,
          paymentMethod,
          attendeeIds: unpaidAttendees.map(a => a.attendeeId || a.id).filter(Boolean) as string[],
        });

        console.log('✅ Guest payment intent created successfully');
        if (typeof result.data.amount === 'number') {
          setGuestServerAmount(result.data.amount);
        }
        if (typeof result.data.currency === 'string') {
          setGuestServerCurrency(result.data.currency);
        }
        setActiveCheckoutId(result.data.transactionId);
        setClientSecret(result.data.clientSecret);
        setShowPaymentForm(true);
        setIsExpanded(true);

        logAnalyticsEvent({
          eventType: 'payment_start',
          eventId: event.id,
          page: window.location.pathname,
          userId: currentUser?.id,
          guestEmail,
          userType: currentUser?.role || (isGuest ? 'guest' : 'anonymous'),
          metadata: buildPaymentMetadata(),
        });
      } else {
        // Persist any unpersisted in-memory attendees right as checkout starts
        const preparedAttendeeIds: string[] = [];
        for (const a of unpaidAttendees) {
          const rawId = a.attendeeId || a.id;
          if (rawId && !rawId.startsWith('temp_')) {
            preparedAttendeeIds.push(rawId);
          } else {
            const newDoc = await addDoc(collection(db, 'events', event.id, 'attendees'), {
              eventId: event.id,
              userId: currentUser!.id,
              attendeeType: a.attendeeType || 'primary',
              relationship: a.relationship || 'self',
              name: a.name || 'Member',
              ageGroup: a.ageGroup || 'adult',
              rsvpStatus: 'going',
              paymentStatus: 'unpaid',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            preparedAttendeeIds.push(newDoc.id);
          }
        }

        const createPaymentIntentFn = httpsCallable<
          { eventId: string; userId: string; attendeeIds: string[] },
          PaymentIntentResponse
        >(functions, 'createPaymentIntent');

        console.log('🔄 Creating payment intent for', preparedAttendeeIds.length, 'attendee(s)');

        const result = await createPaymentIntentFn({
          eventId: event.id,
          userId: currentUser!.id,
          attendeeIds: preparedAttendeeIds,
        });

        console.log('✅ Payment intent created successfully');
        setActiveCheckoutId(result.data.transactionId);
        setClientSecret(result.data.clientSecret);
        setShowPaymentForm(true);
        setIsExpanded(true);

        logAnalyticsEvent({
          eventType: 'payment_start',
          eventId: event.id,
          page: window.location.pathname,
          userId: currentUser?.id,
          guestEmail,
          userType: currentUser?.role || (isGuest ? 'guest' : 'anonymous'),
          metadata: buildPaymentMetadata(),
        });
      }
    } catch (error: any) {
      console.error('❌ Error creating payment intent:', error);

      // Extract user-friendly error message
      let errorMessage = 'Unable to process payment. Please try again.';

      if (error.code === 'failed-precondition' && error.message.includes('already been paid')) {
        errorMessage = 'All selected attendees have already been paid for. Please refresh the page.';
      } else if (error.message && typeof error.message === 'string') {
        // Use the error message from the backend if available
        errorMessage = error.message;
      } else if (error.details?.message) {
        errorMessage = error.details.message;
      }

      console.error('📝 User-facing error:', errorMessage);
      setPaymentError(errorMessage);
      onPaymentError?.(errorMessage);
    } finally {
      setIsCreatingIntent(false);
    }
  };

  const handlePaymentSuccess = async () => {
    console.log('✅ ========== PAYMENT SUCCESS HANDLER STARTED ==========');
    console.log('✅ [SUCCESS] Payment successful - updating UI state');
    console.log('✅ [SUCCESS] Event ID:', event.id);
    console.log('✅ [SUCCESS] Unpaid attendees:', unpaidAttendees.map(a => ({ id: a.attendeeId, name: a.name })));

    // Calculate the total amount paid for animation (including Stripe fee)
    const totalPaid = isGuest && guestServerAmount !== null
      ? guestServerAmount
      : (paymentSummary?.totalAmount || 0);

    console.log('✅ [SUCCESS] Total amount paid:', totalPaid);

    logAnalyticsEvent({
      eventType: 'payment_success',
      eventId: event.id,
      page: window.location.pathname,
      userId: currentUser?.id,
      guestEmail,
      userType: currentUser?.role || (isGuest ? 'guest' : 'anonymous'),
      metadata: {
        ...buildPaymentMetadata(),
        amountCents: totalPaid,
      },
    });

    setAnimationAmount(totalPaid);
      setPaymentError(null); // Clear any previous errors
      setPaymentWarning(null);

    // Poll Firestore to wait for webhook to update payment status (only for real, persisted attendees)
    const realAttendeeIds = unpaidAttendees
      .map(a => a.attendeeId || a.id)
      .filter(id => id && !id.startsWith('temp_'));

    if (realAttendeeIds.length > 0) {
      console.log('⏳ [SUCCESS] Will poll for these real attendee IDs:', realAttendeeIds);
      const statusUpdated = await pollPaymentStatus(event.id, realAttendeeIds, 8, 400);
      if (statusUpdated) {
        console.log('✅ [SUCCESS] Payment status confirmed in database');
      } else {
        console.warn('⚠️ [SUCCESS] Proceeding without confirmation - status may update shortly');
      }
    }

    // Update local state
    setPaymentSuccess(true);
    setShowPaymentForm(false);
    setClientSecret(null);
    setLocallyPaidAttendeeIds(prev => {
      const next = new Set(prev);
      unpaidAttendees.forEach(att => {
        const id = att.attendeeId || att.id;
        if (id && !id.startsWith('temp_')) {
          next.add(id);
        }
      });
      return next;
    });

    if (onPaymentComplete) {
      // When onPaymentComplete is provided, the parent page (e.g. RSVPPage) manages
      // the celebratory ticket pass reveal (AnimatedTicketModal).
      // We do NOT show PaymentStatusAnimation to prevent double-modal collision and screen flashing.
      console.log('🔄 [SUCCESS] Invoking onPaymentComplete callback');
      try {
        await onPaymentComplete();
        console.log('✅ [SUCCESS] onPaymentComplete callback completed successfully');
      } catch (error) {
        console.error('❌ [SUCCESS] Error in onPaymentComplete callback:', error);
      }
    } else {
      // Standalone mode: show standard PaymentStatusAnimation modal
      console.log('🎉 [SUCCESS] Showing standalone success animation');
      setShowSuccessAnimation(true);
    }

    console.log('✅ ========== PAYMENT SUCCESS HANDLER COMPLETED ==========');
  };

  const handlePaymentError = (error: string) => {
    console.error('❌ Payment error:', error);

    // Calculate the attempted amount for animation (including Stripe fee)
    const attemptedAmount = isGuest && guestServerAmount !== null
      ? guestServerAmount
      : (paymentSummary?.totalAmount || 0);

    setAnimationAmount(attemptedAmount);
    setShowErrorAnimation(true);
    setPaymentError(error);
    setPaymentSuccess(false); // Clear success state
    onPaymentError?.(error);
  };

  const handleCancelPayment = async () => {
    if (isCancellingCheckout) return;
    setIsCancellingCheckout(true);
    try {
      if (activeCheckoutId) await httpsCallable(getFunctions(undefined, 'us-east1'), 'cancelPendingCheckout')({
        transactionId: activeCheckoutId, ...(isGuest ? { sessionToken } : {}),
      });
    } catch (error: unknown) {
      setPaymentError(error instanceof Error ? error.message : 'Could not cancel this payment. Its seats remain reserved.');
      return;
    } finally { setIsCancellingCheckout(false); }
    setActiveCheckoutId(null);
    console.log('🚫 Payment cancelled by user');
    setShowPaymentForm(false);
    setClientSecret(null);
      setPaymentError(null);
      setPaymentWarning(null);
    setPaymentSuccess(false);
    setGuestServerAmount(null);
    setGuestServerCurrency(null);
    setLocallyPaidAttendeeIds(new Set());
  };

  if (!event.pricing || !hasPaymentRequired) {
    return null; // Don't show payment section for free events
  }

  return (
    <>
      {/* Success Animation Modal (Used only in standalone mode when no host modal is active) */}
      {showSuccessAnimation && (
        <PaymentStatusAnimation
          status="success"
          amount={animationAmount}
          currency={event.pricing?.currency || 'USD'}
          onClose={() => {
            setShowSuccessAnimation(false);
          }}
          autoCloseDelay={4000}
        />
      )}

      {/* Error Animation Modal */}
      {showErrorAnimation && (
        <PaymentStatusAnimation
          status="error"
          amount={animationAmount}
          currency={event.pricing?.currency || 'USD'}
          onClose={() => setShowErrorAnimation(false)}
          autoCloseDelay={0} // Manual close only for errors
        />
      )}

      <div className={compact ? '' : 'bg-white border border-gray-200 rounded-lg mb-3 sm:mb-4 overflow-hidden'}>
        {/* Clickable Header */}
        {!compact && (
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className={`w-full px-3 sm:px-4 py-2.5 sm:py-3 border-b border-gray-200 transition-colors ${paymentSuccess
            ? 'bg-gradient-to-r from-green-50 to-emerald-50 hover:from-green-100 hover:to-emerald-100'
            : hasUnpaidAmount
              ? 'bg-gradient-to-r from-amber-50 to-yellow-50 hover:from-amber-100 hover:to-yellow-100'
              : 'bg-gradient-to-r from-green-50 to-emerald-50 hover:from-green-100 hover:to-emerald-100'
            }`}
        >
          <div className="flex items-center gap-2 sm:gap-3">
            <div className={`p-1.5 sm:p-2 bg-white rounded-lg shadow-sm ${paymentSuccess ? 'ring-2 ring-green-500' : ''
              }`}>
              {paymentSuccess ? (
                <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5 text-green-600" />
              ) : hasUnpaidAmount ? (
                <DollarSign className="w-4 h-4 sm:w-5 sm:h-5 text-amber-600" />
              ) : (
                <DollarSign className="w-4 h-4 sm:w-5 sm:h-5 text-green-600" />
              )}
            </div>
            <div className="flex-1 text-left">
              <h3 className="font-semibold text-gray-900 text-xs sm:text-sm">
                {paymentSuccess || (goingAttendees.length > 0 && unpaidAttendees.length === 0)
                  ? 'Payment Complete'
                  : hasUnpaidAmount
                    ? 'Payment Required'
                    : 'Event Payment'}
              </h3>
              <p className="text-xs text-gray-600">
                {unpaidAttendees.length > 0 ? (
                  `${unpaidAttendees.length} ${unpaidAttendees.length !== 1 ? 'spots' : 'spot'} to pay • Total: $${((paymentSummary?.totalAmount || 0) / 100).toFixed(2)}`
                ) : paidAttendees.length > 0 ? (
                  `All ${paidAttendees.length} ${paidAttendees.length !== 1 ? 'spots' : 'spot'} confirmed & paid`
                ) : paymentSummary ? (
                  `Total: $${(paymentSummary.totalAmount / 100).toFixed(2)}`
                ) : (
                  'Calculating...'
                )}
              </p>
            </div>
            <ChevronDown
              className={`w-4 h-4 sm:w-5 sm:h-5 text-gray-600 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
            />
          </div>
        </button>
        )}

        {/* Collapsible Payment Content */}
        {(isExpanded || compact) && (
          <div className={compact ? '' : 'p-3 sm:p-4'}>
            {/* Payment Status Banner */}
            {paymentSuccess && paidAttendees.length > 0 && (
              <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-green-900">Payment Successful!</p>
                    <p className="text-xs text-green-700">
                      Paid for {paidAttendees.length} attendee{paidAttendees.length !== 1 ? 's' : ''}.
                    </p>
                  </div>
                </div>
                {onViewTickets && (
                  <button
                    type="button"
                    onClick={onViewTickets}
                    className="inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl font-bold text-xs text-white bg-gradient-to-r from-[#F25129] via-[#FF5E36] to-[#FF9800] shadow-sm hover:shadow transition-all whitespace-nowrap self-start sm:self-center"
                  >
                    <Ticket className="w-3.5 h-3.5 shrink-0" />
                    <span>View Passes 🎟️</span>
                  </button>
                )}
              </div>
            )}

            {/* Error Message */}
            {paymentWarning && !showPaymentForm && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-amber-900">Payment Warning</p>
                  <p className="text-xs text-amber-800">{paymentWarning}</p>
                </div>
              </div>
            )}
            {paymentError && !showPaymentForm && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3">
                <XCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-red-900">Payment Error</p>
                  <p className="text-xs text-red-700">{paymentError}</p>
                </div>
              </div>
            )}

            {/* Payment Form */}
            {showPaymentForm && paymentSummary && (
              <div className="mb-4">
                {stripePromise && clientSecret ? (
                  <Elements stripe={stripePromise} options={{ clientSecret }}>
                    <PaymentForm
                      amount={isGuest && guestServerAmount !== null ? guestServerAmount : paymentSummary.totalAmount}
                      currency={isGuest && guestServerCurrency ? guestServerCurrency : paymentSummary.currency}
                      unpaidAttendees={unpaidAttendees}
                      payerName={payerName}
                      payerEmail={payerEmail}
                      onSuccess={handlePaymentSuccess}
                      onError={handlePaymentError}
                      onCancel={handleCancelPayment}
                      showAmountSummary={!compact}
                    />
                  </Elements>
                ) : (
                  <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-center space-y-3">
                    <p className="text-sm font-semibold text-red-800">Card payments are not available right now.</p>
                    <p className="text-xs text-red-700">
                      Please try again later or contact us at{' '}
                      <a href="mailto:momsfitnessmojo@gmail.com" className="font-semibold underline">
                        momsfitnessmojo@gmail.com
                      </a>.
                    </p>
                    <button
                      type="button"
                      onClick={handleCancelPayment}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                    >
                      Back
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Attendee Breakdown */}
            {!showPaymentForm && (
              <>
                <div className="space-y-2">
                  {/* When all attendees are paid */}
                  {unpaidAttendees.length === 0 && paidAttendees.length > 0 && (
                    <div className="p-3.5 bg-green-50 border border-green-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
                        <div>
                          <p className="text-xs sm:text-sm font-bold text-green-900">All Spots Paid & Confirmed</p>
                          <p className="text-xs text-green-700">
                            {paidAttendees.length} {paidAttendees.length === 1 ? 'attendee is' : 'attendees are'} fully confirmed.
                          </p>
                        </div>
                      </div>
                      {onViewTickets && (
                        <button
                          type="button"
                          onClick={onViewTickets}
                          className="inline-flex items-center justify-center gap-1.5 py-2 px-3.5 rounded-xl font-bold text-xs text-white bg-gradient-to-r from-[#F25129] via-[#FF5E36] to-[#FF9800] shadow-sm hover:shadow transition-all whitespace-nowrap self-start sm:self-center"
                        >
                          <Ticket className="w-3.5 h-3.5 shrink-0" />
                          <span>View {paidAttendees.length > 1 ? `${paidAttendees.length} Tickets` : 'Ticket'} 🎟️</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Waiting for Approval Attendees Section (Zelle payments) */}
                  {waitingAttendees.length > 0 && waitingSummary?.breakdown && (
                    <>
                      <div className="text-xs font-semibold text-amber-700 mb-1 mt-3">⏳ Waiting for Approval</div>
                      {waitingSummary.breakdown.map((breakdownItem) => {
                        return (
                          <div
                            key={breakdownItem.attendeeId}
                            className="rounded-lg bg-amber-50 border border-amber-200"
                          >
                            {/* Attendee Header */}
                            <div className="flex items-center justify-between py-2 px-2.5 sm:px-3">
                              <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
                                <svg className="w-4 h-4 text-amber-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs sm:text-sm font-medium text-gray-900 truncate">
                                    {breakdownItem.attendeeName}
                                  </p>
                                  <p className="text-xs text-gray-500">
                                    {getAgeGroupDisplayLabel(breakdownItem.ageGroup, event.id)}
                                    <span className="ml-2 text-amber-600 font-semibold">• PENDING APPROVAL</span>
                                  </p>
                                </div>
                              </div>
                              <span className="text-xs sm:text-sm font-semibold flex-shrink-0 text-amber-700">
                                {breakdownItem.subtotal > 0 ? `$${(breakdownItem.subtotal / 100).toFixed(2)}` : 'Free'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                      <div className="mt-2 p-2 bg-blue-50 border border-blue-200 rounded-lg">
                        <p className="text-xs text-blue-900">
                          📧 Payment submitted via Zelle. Waiting for admin to verify payment screenshot.
                        </p>
                      </div>
                    </>
                  )}

                  {/* Active Checkout Items Section (only when there are unpaid attendees) */}
                  {!compact && unpaidAttendees.length > 0 && paymentSummary?.breakdown && paymentSummary.breakdown.length > 0 ? (
                    <>
                      <div className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                        <Ticket className="w-3.5 h-3.5 text-[#F25129]" />
                        <span>Ticket Summary ({unpaidAttendees.length} {unpaidAttendees.length === 1 ? 'Spot' : 'Spots'})</span>
                      </div>
                      {/* Filter out any duplicate attendee IDs */}
                      {paymentSummary.breakdown
                        .filter((item, index, self) =>
                          index === self.findIndex((t) => t.attendeeId === item.attendeeId)
                        )
                        .map((breakdownItem) => {
                          const canDeleteGuest = isGuest && !!onDeleteGuestAttendee;
                          const isDeleting = deletingAttendeeIds.has(breakdownItem.attendeeId);

                          const ticketPrice = breakdownItem.ticketPrice ?? breakdownItem.price ?? 0;

                          return (
                            <div
                              key={breakdownItem.attendeeId}
                              className="rounded-xl bg-gray-50 border border-gray-200/90 shadow-2xs"
                            >
                              {/* Attendee Header */}
                              <div className="flex items-center justify-between py-2 px-2.5 sm:px-3">
                                <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
                                  <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-gray-600 flex-shrink-0" />
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs sm:text-sm font-medium text-gray-900 truncate">
                                      {breakdownItem.attendeeName}
                                    </p>
                                    <p className="text-xs text-gray-500">
                                      {getAgeGroupDisplayLabel(breakdownItem.ageGroup, event.id)}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                  <span className="text-xs sm:text-sm font-semibold text-gray-900">
                                    {ticketPrice > 0 ? `$${(ticketPrice / 100).toFixed(2)}` : 'Free'}
                                  </span>
                                  {canDeleteGuest && (
                                    <button
                                      type="button"
                                      aria-label={`Remove ${breakdownItem.attendeeName}`}
                                      className="w-6 h-6 inline-flex items-center justify-center rounded-full bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-60"
                                      disabled={isDeleting}
                                      onClick={async () => {
                                        try {
                                          setDeletingAttendeeIds(prev => new Set(prev).add(breakdownItem.attendeeId));
                                          await onDeleteGuestAttendee!(breakdownItem.attendeeId);
                                        } catch (error) {
                                          console.error('❌ Error deleting attendee:', error);
                                          setPaymentError('Failed to remove attendee. Please try again.');
                                        } finally {
                                          setDeletingAttendeeIds(prev => {
                                            const next = new Set(prev);
                                            next.delete(breakdownItem.attendeeId);
                                            return next;
                                          });
                                        }
                                      }}
                                    >
                                      {isDeleting ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                      ) : (
                                        <XCircle className="w-4 h-4" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                    </>
                  ) : null}

                  {goingAttendees.length === 0 && (
                    <div className="text-center py-6 sm:py-8 text-gray-500">
                      <Users className="w-8 h-8 sm:w-10 sm:h-10 mx-auto mb-2 text-gray-300" />
                      <p className="text-xs sm:text-sm">Add attendees to see pricing</p>
                    </div>
                  )}
                </div>

                {/* Total Section */}
                {hasUnpaidAmount && paymentSummary && (
                  <div className={compact ? 'space-y-2' : 'mt-3 sm:mt-4 pt-3 sm:pt-4 border-t border-gray-200 space-y-2'}>
                    {/* Transparent Standard Receipt */}
                    {!compact && (
                    <div className="p-3.5 rounded-xl border space-y-2 text-xs bg-slate-50 border-slate-200/90">
                      <div className="flex items-center justify-between text-slate-600">
                        <span>
                          Tickets Subtotal ({unpaidAttendees.length} attendee{unpaidAttendees.length !== 1 ? 's' : ''})
                        </span>
                        <span className="font-semibold text-slate-800">
                          ${((paymentSummary?.subtotalCents ?? paymentSummary?.totalAmount ?? 0) / 100).toFixed(2)}
                        </span>
                      </div>
                      {((paymentSummary?.eventSupportCents) || 0) > 0 ? (
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Event Support Contribution</span>
                          <span className="font-semibold text-purple-700">
                            ${(((paymentSummary?.eventSupportCents) || 0) / 100).toFixed(2)}
                          </span>
                        </div>
                      ) : null}
                      {!isZellePayment && (((paymentSummary?.stripeFeeCents) || 0) > 0) ? (
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="flex items-center gap-1">
                            <span>Processing Fee</span>
                            <span className="text-[10px] text-slate-400">(Stripe fee)</span>
                          </span>
                          <span className="font-semibold text-slate-800">
                            ${(((paymentSummary?.stripeFeeCents) || 0) / 100).toFixed(2)}
                          </span>
                        </div>
                      ) : null}
                      {isZellePayment && (
                        <div className="flex items-center justify-between text-purple-700 font-medium">
                          <span>Payment Method</span>
                          <span>Zelle (No transaction fee)</span>
                        </div>
                      )}
                      <div className="pt-2 border-t border-slate-200 flex items-center justify-between font-bold text-sm text-slate-900">
                        <span>Total Due</span>
                        <span className={`text-base font-extrabold ${
                          isZellePayment ? 'text-purple-600' : 'text-[#F25129]'
                        }`}>
                          ${((paymentSummary?.totalAmount || 0) / 100).toFixed(2)}
                        </span>
                      </div>
                    </div>
                    )}

                    {/* Pay Now Button */}
                    {hasUnpaidAmount && !showPaymentForm && (
                      <>
                        <button
                          onClick={handlePayNow}
                          disabled={isCreatingIntent || unpaidAttendees.length === 0 || (isZellePayment && isZelleLocked)}
                          className={`w-full mt-3 px-4 py-3 ${isZellePayment
                            ? 'bg-purple-600 hover:bg-purple-700'
                            : 'bg-green-600 hover:bg-green-700'
                            } text-white font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer shadow-md`}
                        >
                          {isCreatingIntent ? (
                            <>
                              <Loader2 className="w-5 h-5 animate-spin" />
                              Preparing Payment...
                            </>
                          ) : (
                            <>
                              {isZellePayment ? (
                                <>
                                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                                  </svg>
                                  Pay via Zelle ${(paymentSummary.totalAmount / 100).toFixed(2)}
                                </>
                              ) : (
                                <>
                                  <CreditCard className="w-5 h-5" />
                                  Pay ${(paymentSummary.totalAmount / 100).toFixed(2)}
                                </>
                              )}
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Non-Refundable Policy Declaration Modal */}
      {showNonRefundableModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 sm:p-6 border border-slate-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 leading-snug">Important: Non-Refundable Booking</h3>
                <p className="text-xs text-slate-500">Please review before completing payment</p>
              </div>
            </div>

            <div className="p-3.5 bg-amber-50/80 border border-amber-200/80 rounded-xl mb-4">
              <p className="text-xs sm:text-sm text-amber-900 leading-relaxed font-medium">
                {event.pricing?.cancellationPolicyText || 
                  "Please note: All tickets and RSVPs for this event are strictly non-refundable. Once payment is processed, cancellations, refunds, and transfers cannot be accommodated."}
              </p>
            </div>

            <label className="flex items-start gap-2.5 mb-5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={agreedNonRefundable}
                onChange={(e) => setAgreedNonRefundable(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-[#F25129] focus:ring-[#F25129] cursor-pointer"
              />
              <span className="text-xs text-slate-700 font-medium">
                I understand and agree that this booking is non-refundable and cannot be cancelled once paid.
              </span>
            </label>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowNonRefundableModal(false)}
                className="flex-1 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
              >
                Review RSVP
              </button>
              <button
                type="button"
                disabled={!agreedNonRefundable}
                onClick={() => {
                  setAgreedNonRefundable(true);
                  setShowNonRefundableModal(false);
                  if (pendingPaymentMethod === 'zelle') {
                    void executeZelleCheckout();
                  } else {
                    executeStripePayNow();
                  }
                }}
                className="flex-1 px-4 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-[#F25129] to-[#FF825C] hover:opacity-95 rounded-xl shadow-md disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
              >
                Agree & Proceed
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Zelle QR Modal */}
      {isZellePayment && (
        <ZelleQRModal
          isOpen={showZelleModal}
          onClose={() => setShowZelleModal(false)}
          onPaid={handleZellePaymentConfirmed}
          amount={guestServerAmount ?? paymentSummary?.totalAmount ?? 0}
        />
      )}
    </>
  );
};
