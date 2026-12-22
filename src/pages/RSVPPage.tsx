import { collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  MapPin,
  Plus,
  
  Sparkles,
  Ticket,
  Trash2,
  Users,
  X,
  XCircle
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import toast from 'react-hot-toast';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { PaymentSection } from '../components/events/PaymentSection';
import { AnimatedTicketModal } from '../components/events/AnimatedTicketModal';
import { ReservationHelpMenu } from '../components/events/ReservationHelpMenu';
import { WaitlistStatus } from '../components/events/WaitlistStatus';
import { holdsTicket, hasTicketPass } from '../components/events/ticket/ticketUtils';
import { useEventDates } from '../components/events/RSVPModalNew/hooks/useEventDates';
import { db } from '../config/firebase';
import { PaymentService } from '../services/paymentService';
import { eventAgeGroupLabel, getAgeGroupDisplayLabel, normalizeAgeGroup } from '../utils/ageGroupUtils';
import { canMemberCancelBooking, isMoneyPaid } from '../utils/cancellationPolicy';
import { useAuth } from '../contexts/AuthContext';
import { useAttendees } from '../hooks/useAttendees';
import { EventDoc } from '../hooks/useEvents';
import { useFamilyMembers } from '../hooks/useFamilyMembers';
import { useUserBlocking } from '../hooks/useUserBlocking';
import { useWaitlistQueue } from '../hooks/useWaitlistQueue';
import { logAnalyticsEvent } from '../services/analyticsService';
import { AgeGroup, AttendeeStatus, Relationship } from '../types/attendee';
import { safeFormat, safeToDate } from '../utils/dateUtils';
import { createEventCanonicalUrl } from '../utils/seo';
import { waitlistPlaceOf } from '../utils/waitlist';
import { CapacityError } from '../errors';

const getUserDisplayName = (user: any): string => {
  if (!user) return 'Member';
  if (user.displayName && typeof user.displayName === 'string' && user.displayName.trim() && user.displayName !== 'undefined undefined') {
    return user.displayName.trim();
  }
  const parts = [user.firstName, user.lastName].filter(
    (p: any) => Boolean(p && typeof p === 'string' && p.trim() && p !== 'undefined')
  );
  if (parts.length > 0) {
    return parts.join(' ').trim();
  }
  if (user.name && typeof user.name === 'string' && user.name.trim() && user.name !== 'undefined undefined') {
    return user.name.trim();
  }
  if (user.phoneNumber) {
    return user.phoneNumber;
  }
  return 'Member';
};

const getUserInitial = (user: any): string => {
  const name = getUserDisplayName(user);
  return name.charAt(0).toUpperCase() || 'M';
};

export const RSVPPage: React.FC = () => {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as { requestedSpots?: number; openTicket?: boolean } | null;
  const requestedSpots = locationState?.requestedSpots;
  const shouldOpenTicket = Boolean(locationState?.openTicket);
  const { currentUser } = useAuth();
  const { blockedUsers } = useUserBlocking();

  const [event, setEvent] = useState<EventDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [realTimeAttendingCount, setRealTimeAttendingCount] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showAnimatedTicketModal, setShowAnimatedTicketModal] = useState(false);
  const [showAddGuestDrawer, setShowAddGuestDrawer] = useState(false);

  interface GuestAgeCategoryOption {
    ageGroup: AgeGroup;
    label: string;
    priceLabel: string;
    priceCents: number;
  }

  const [newGuestName, setNewGuestName] = useState('');
  const [selectedGuestAgeGroup, setSelectedGuestAgeGroup] = useState<AgeGroup>('adult');

  const loggedEventViewRef = useRef<string | null>(null);
  const paymentSectionRef = useRef<HTMLDivElement | null>(null);
  const ticketRevealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isStagingRef = useRef(false);

  // After a successful RSVP/payment, let the success toast land before the ticket pops up (if card presentation active)
  const openTicketAfterSuccess = () => {
    if (ticketRevealTimerRef.current) clearTimeout(ticketRevealTimerRef.current);
    if (hasTicketPass(event)) {
      ticketRevealTimerRef.current = setTimeout(() => setShowAnimatedTicketModal(true), 700);
    }
  };

  useEffect(() => {
    return () => {
      if (ticketRevealTimerRef.current) clearTimeout(ticketRevealTimerRef.current);
    };
  }, []);

  // Real-time Event Listener
  useEffect(() => {
    if (!eventId) {
      setError('Event ID not provided');
      setLoading(false);
      return;
    }

    const eventRef = doc(db, 'events', eventId);
    const unsubscribe = onSnapshot(
      eventRef,
      (eventSnap) => {
        if (eventSnap.exists()) {
          const eventData = eventSnap.data();
          const loadedEvent = { id: eventSnap.id, ...eventData } as EventDoc;
          setEvent(loadedEvent);
          setRealTimeAttendingCount(loadedEvent.attendingCount || 0);
          setError(null);
        } else {
          setError('Event not found');
        }
        setLoading(false);
      },
      (err) => {
        console.error('RSVPPage: Error fetching event:', err);
        setError('Failed to load event details');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [eventId]);

  // Analytics
  useEffect(() => {
    if (!event?.id) return;
    if (loggedEventViewRef.current === event.id) return;
    loggedEventViewRef.current = event.id;

    logAnalyticsEvent({
      eventType: 'event_view',
      eventId: event.id,
      page: window.location.pathname,
      userId: currentUser?.id,
      userType: currentUser?.role || (currentUser ? 'member' : 'guest'),
      metadata: {
        eventTitle: event.title,
        eventTags: event.tags || [],
        eventCategory: event.tags?.[0] || 'uncategorized',
        source: 'rsvp_page_v2',
      },
    });
  }, [event?.id, event?.title, event?.tags, currentUser]);

  // Dates hook
  const emptyEvent = useMemo(() => ({} as EventDoc), []);
  const { isEventPast } = useEventDates(event || emptyEvent);

  // Attendees hook
  const isEventCreator = currentUser?.id === event?.createdBy;
  const isAdmin = currentUser?.role === 'admin' || isEventCreator;

  const {
    attendees,
    bulkAddAttendees,
    refreshAttendees,
    updateAttendee,
    removeAttendee,
  } = useAttendees(event?.id || '', currentUser?.id || '', isAdmin);

  const { familyMembers } = useFamilyMembers();

  // This booking's people on the waitlist of a full event, and their place in the queue (listened to
  // only while someone is waiting)
  const myWaiting = useMemo(
    () => (currentUser ? attendees.filter((a) => a.userId === currentUser.id && a.rsvpStatus === 'waitlisted') : []),
    [attendees, currentUser]
  );
  const waitlist = useWaitlistQueue(myWaiting.length > 0 ? event?.id || '' : '');
  const myWaitlistPlace = waitlistPlaceOf(waitlist, currentUser?.id);
  // On the waitlist with nobody of the booking going yet: nothing to check out until a spot opens
  const waitingOnly = myWaiting.length > 0 && !attendees.some((a) => a.userId === currentUser?.id && a.rsvpStatus === 'going');

  // Derived user attendee items - ensure paid record takes precedence and deduplicate
  const primaryAttendee = useMemo(() => {
    if (!currentUser) return undefined;
    const userAttendees = attendees.filter((a) => a.userId === currentUser.id && a.rsvpStatus === 'going');
    if (userAttendees.length === 0) return undefined;

    // 1. Highest priority: self record that is already paid or has a transaction ID
    const paidSelf = userAttendees.find(
      (a) => (a.attendeeType === 'primary' || a.relationship === 'self') && (a.paymentStatus === 'paid' || Boolean(a.paymentTransactionId))
    );

    if (paidSelf) return paidSelf;

    // 2. Primary / self attendee
    const selfAttendee = userAttendees.find(
      (a) => a.attendeeType === 'primary' || a.relationship === 'self'
    );
    if (selfAttendee) return selfAttendee;

    // DO NOT fall back to userAttendees[0] which could be a guest or child
    return undefined;
  }, [attendees, currentUser]);

  const userFamilyAttendees = useMemo(() => {
    if (!currentUser) return [];
    return attendees.filter(
      (a) =>
        a.userId === currentUser.id &&
        a.attendeeType !== 'primary' &&
        a.relationship !== 'self' &&
        a.attendeeId !== primaryAttendee?.attendeeId &&
        a.rsvpStatus === 'going'
    );
  }, [attendees, currentUser, primaryAttendee?.attendeeId]);

  // The member's own record when it is not 'going' (primaryAttendee only covers going): on the waitlist
  // or declined. Confirming again reuses it instead of adding a second booking.
  const ownOtherRecord = useMemo(
    () =>
      currentUser
        ? attendees.find(
            (a) => a.userId === currentUser.id && (a.attendeeType === 'primary' || a.relationship === 'self') && a.rsvpStatus !== 'going'
          )
        : undefined,
    [attendees, currentUser]
  );

  const currentRsvpStatus: AttendeeStatus | null = useMemo(() => {
    return primaryAttendee?.rsvpStatus ?? ownOtherRecord?.rsvpStatus ?? null;
  }, [primaryAttendee, ownOtherRecord]);

  const isBlockedFromRSVP = useMemo(() => {
    if (!currentUser) return false;
    return Boolean(currentUser.blockedFromRsvp) || blockedUsers?.includes(currentUser.id) || false;
  }, [currentUser, blockedUsers]);

  const startDate = useMemo(() => safeToDate(event?.startAt), [event?.startAt]);
  const endDate = useMemo(() => safeToDate(event?.endAt), [event?.endAt]);

  const venueString = useMemo(() => {
    if (!event) return 'Location to be announced';
    if (event.venueName && event.venueAddress) {
      return `${event.venueName}, ${event.venueAddress}`;
    }
    return event.location || event.venueName || event.venueAddress || 'Location to be announced';
  }, [event]);

  const mapsUrl = useMemo(() => {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venueString)}`;
  }, [venueString]);

  const priceBreakdown = useMemo(() => {
    const pricing = event?.pricing;
    if (!pricing) return { label: 'Free', isFree: true, baseDollars: '0.00', supportDollars: '0.00', totalDollars: '0.00', stripeFeeDollars: '0.00', hasSupportFee: false, hasBaseFee: false, isStripe: false, hasStripeFee: false };
    if (pricing.type === 'free' && (!pricing.requiresPayment && !pricing.eventSupportAmount)) {
      return { label: 'Free', isFree: true, baseDollars: '0.00', supportDollars: '0.00', totalDollars: '0.00', stripeFeeDollars: '0.00', hasSupportFee: false, hasBaseFee: false, isStripe: false, hasStripeFee: false };
    }
    const baseCents = pricing.requiresPayment && pricing.adultPrice ? pricing.adultPrice : 0;
    const supportCents = pricing.eventSupportAmount || 0;
    const totalNetCents = baseCents + supportCents;

    if (totalNetCents === 0) {
      return { label: 'Free', isFree: true, baseDollars: '0.00', supportDollars: '0.00', totalDollars: '0.00', stripeFeeDollars: '0.00', hasSupportFee: false, hasBaseFee: false, isStripe: false, hasStripeFee: false };
    }

    const isStripe = pricing.paymentMethod !== 'zelle' && !pricing.payThere;

    // Use clean base amounts without calculating Stripe fees upfront
    const baseDollars = (baseCents / 100).toFixed(2);
    const supportDollars = (supportCents / 100).toFixed(2);
    const totalDollars = (totalNetCents / 100).toFixed(2);
    return {
      // Price per spot = admission + event support; the processing fee is added at checkout
      label: `$${totalDollars}`,
      isFree: false,
      isStripe,
      baseDollars,
      supportDollars,
      totalDollars,
      stripeFeeDollars: '0.00',
      hasSupportFee: supportCents > 0,
      hasBaseFee: baseCents > 0,
      hasStripeFee: false
    };
  }, [event?.pricing]);

  const isPaidOnlineEvent = useMemo(() => {
    const pricing = event?.pricing;
    if (!pricing || pricing.isFree) return false;
    if (pricing.payThere) return false;
    const baseCents = (pricing.requiresPayment && pricing.adultPrice) ? pricing.adultPrice : 0;
    const supportCents = pricing.eventSupportAmount || 0;
    return baseCents > 0 || supportCents > 0;
  }, [event?.pricing]);

  // Per-booking event support is covered once any of this family's spots has been paid
  const familySupportPaid = useMemo(
    () => PaymentService.hasPaidSpot(attendees.filter((a) => a.userId === currentUser?.id)),
    [attendees, currentUser?.id]
  );

  // Strict Definition of Confirmation:
  // For Paid Events: User is confirmed ONLY IF payment has been completed.
  // For Free Events: User is confirmed if primary attendee has rsvpStatus === 'going'.
  const isConfirmed = useMemo(() => {
    if (!primaryAttendee || primaryAttendee.rsvpStatus !== 'going') return false;
    if (isPaidOnlineEvent) {
      return Boolean(primaryAttendee.paymentStatus === 'paid' || primaryAttendee.paymentTransactionId);
    }
    return true;
  }, [primaryAttendee, isPaidOnlineEvent]);

  // All going family & guests (both paid and unpaid) so we can render correct status per member
  const confirmedFamilyAttendees = useMemo(() => {
    if (!currentUser) return [];
    return attendees.filter((a) => {
      if (a.userId !== currentUser.id || a.attendeeType === 'primary') return false;
      if (a.rsvpStatus !== 'going') return false;
      return true;
    });
  }, [attendees, currentUser]);

  // All Confirmed Attendees in user's party
  const userPartyConfirmedAttendees = useMemo(() => {
    if (!currentUser || !isConfirmed || !primaryAttendee) return [];
    return [primaryAttendee, ...confirmedFamilyAttendees];
  }, [currentUser, isConfirmed, primaryAttendee, confirmedFamilyAttendees]);

  // Passes actually issued: unpaid guests in the party have no ticket until they are paid for
  const ticketPassCount = useMemo(
    () => userPartyConfirmedAttendees.filter((a) => holdsTicket(a, event?.pricing)).length,
    [userPartyConfirmedAttendees, event?.pricing]
  );

  // Deduplicated attendees for initial unconfirmed checkout
  const unconfirmedCheckoutAttendees = useMemo(() => {
    if (!currentUser) return [];
    const list: Attendee[] = [];
    if (primaryAttendee && primaryAttendee.rsvpStatus === 'going') {
      list.push(primaryAttendee);
    } else {
      // In-memory virtual primary attendee for checkout (only persisted to Firestore when payment is explicitly initiated)
      list.push({
        attendeeId: `temp_primary_${currentUser.id}`,
        id: `temp_primary_${currentUser.id}`,
        eventId: event?.id || '',
        userId: currentUser.id,
        attendeeType: 'primary',
        relationship: 'self',
        name: getUserDisplayName(currentUser),
        ageGroup: 'adult',
        rsvpStatus: 'going',
        paymentStatus: 'unpaid',
        createdAt: null,
        updatedAt: null,
      });
    }
    userFamilyAttendees.forEach((fa) => {
      const id = fa.attendeeId || fa.id;
      if (fa.rsvpStatus === 'going' && id !== primaryAttendee?.attendeeId && !list.some((l) => (l.attendeeId || l.id) === id)) {
        list.push(fa);
      }
    });
    return list;
  }, [currentUser, primaryAttendee, userFamilyAttendees, event?.id]);

  const canAddAttendees = useMemo(() => {
    if (isAdmin || currentUser?.role === 'trainer') return true;
    if (event?.createdBy === currentUser?.id) return true;
    return event?.allowMembersToAddAttendees !== false;
  }, [isAdmin, currentUser?.role, currentUser?.id, event?.createdBy, event?.allowMembersToAddAttendees]);

  // Payment summary for all attendees in current unconfirmed party
  const unconfirmedPaymentSummary = useMemo(() => {
    if (!event?.pricing || unconfirmedCheckoutAttendees.length === 0) return null;
    return PaymentService.calculatePaymentSummary(unconfirmedCheckoutAttendees, event.pricing, { supportAlreadyPaid: familySupportPaid });
  }, [unconfirmedCheckoutAttendees, event?.pricing, familySupportPaid]);

  const totalAttendeesCount = useMemo(() => {
    if (isConfirmed) {
      return userPartyConfirmedAttendees.length;
    }
    return Math.max(1, unconfirmedCheckoutAttendees.length);
  }, [isConfirmed, userPartyConfirmedAttendees.length, unconfirmedCheckoutAttendees.length]);

  const hasUnpaidGoingAttendees = useMemo(() => {
    if (!isPaidOnlineEvent) return false;
    const userAttendees = attendees.filter(
      (a) => a.userId === currentUser?.id && a.rsvpStatus === 'going'
    );
    if (userAttendees.length === 0) return false;
    return userAttendees.some(
      (a) => a.paymentStatus !== 'paid' && !a.paymentTransactionId
    );
  }, [isPaidOnlineEvent, attendees, currentUser?.id]);


  // All registered attendees in this user's party for passes
  const userPartyGoingAttendees = useMemo(() => {
    if (!currentUser) return [];
    const sourceList = isConfirmed
      ? userPartyConfirmedAttendees
      : attendees.filter((a) => a.userId === currentUser.id && a.rsvpStatus === 'going');
    return sourceList.map((a) => ({
      id: a.attendeeId || a.id,
      attendeeId: a.attendeeId || a.id,
      name: a.name || 'Member',
      ageGroup: a.ageGroup || 'adult',
      relationship: a.relationship || (a.attendeeType === 'primary' ? 'self' : 'guest'),
      paymentStatus: a.paymentStatus,
      paymentTransactionId: a.paymentTransactionId,
    }));
  }, [attendees, currentUser, isConfirmed, userPartyConfirmedAttendees]);

  // Unpaid companion attendees for confirmed users adding new guests
  const unpaidCompanionAttendees = useMemo(() => {
    return userFamilyAttendees.filter(
      (a) => a.rsvpStatus === 'going' && a.paymentStatus !== 'paid' && !a.paymentTransactionId
    );
  }, [userFamilyAttendees]);

  // Auto-open the ticket once when arriving from "View my ticket". The flag lives in history state, so it is
  // cleared after use; otherwise every refresh / back-navigation / 3DS return would pop the ticket again.
  // Only a confirmed (paid, for paid events) booking may open it.
  useEffect(() => {
    if (!shouldOpenTicket || loading || !event) return;
    if (isConfirmed && hasTicketPass(event)) setShowAnimatedTicketModal(true);
    const { openTicket: _consumed, ...restState } = locationState || {};
    navigate(location.pathname, { replace: true, state: Object.keys(restState).length ? restState : null });
  }, [shouldOpenTicket, loading, event, isConfirmed]);

  // Amount actually owed right now: only unpaid spots (excluding spots already paid or waiting for Zelle approval).
  // Must match what PaymentSection charges.
  const unpaidTotalLabel = useMemo(() => {
    if (!isPaidOnlineEvent || !event?.pricing) return priceBreakdown.label;
    const owed = isConfirmed
      ? unpaidCompanionAttendees
      : unconfirmedCheckoutAttendees.filter(
          (a) => a.paymentStatus !== 'paid' && a.paymentStatus !== 'waiting_for_approval' && !a.paymentTransactionId
        );
    if (owed.length === 0) {
      const anyWaiting = unconfirmedCheckoutAttendees.some((a) => a.paymentStatus === 'waiting_for_approval');
      if (anyWaiting) return 'Pending Approval';
      return isConfirmed ? '$0.00' : priceBreakdown.label;
    }
    const summary = PaymentService.calculatePaymentSummary(owed, event.pricing, { supportAlreadyPaid: familySupportPaid });
    return summary.totalAmount > 0 ? `$${(summary.totalAmount / 100).toFixed(2)}` : priceBreakdown.label;
  }, [isPaidOnlineEvent, event?.pricing, isConfirmed, unpaidCompanionAttendees, unconfirmedCheckoutAttendees, priceBreakdown.label, familySupportPaid]);

  // Attendance capacity count: only count confirmed paid attendees (or going if free)
  const confirmedAttendingCount = useMemo(() => {
    if (!attendees || attendees.length === 0) return realTimeAttendingCount;
    const going = attendees.filter((a) => {
      if (a.rsvpStatus !== 'going') return false;
      if (isPaidOnlineEvent) {
        return a.paymentStatus === 'paid' || Boolean(a.paymentTransactionId);
      }
      return true;
    });
    return going.length;
  }, [attendees, isPaidOnlineEvent, realTimeAttendingCount]);

  // Shared with EventDetailsPage and enforced by firestore.rules: a held (unpaid) booking can always be
  // cancelled; once money is paid, only if the event allows cancellation.
  const isCancellationAllowed = useMemo(
    () => isAdmin || canMemberCancelBooking(event?.pricing, attendees.filter((a) => a.userId === currentUser?.id)),
    [isAdmin, event?.pricing, attendees, currentUser?.id]
  );

  // Age category options for adding guests, matching event creation fields
  const availableGuestAgeOptions = useMemo<GuestAgeCategoryOption[]>(() => {
    const baseCategories: { ageGroup: AgeGroup; label: string }[] = [
      { ageGroup: 'adult', label: 'Adult' },
      { ageGroup: '11+', label: 'Teen (11+)' },
      { ageGroup: '6-10', label: 'Children (5-10)' },
      { ageGroup: '3-5', label: 'Toddler (3-4)' },
      { ageGroup: '0-2', label: 'Infant (0-2)' },
    ];

    if (!event) return [];

    let filtered = baseCategories;

    // If event explicitly configured certain age categories during creation:
    if (
      event.pricing?.configuredAgeGroups &&
      Array.isArray(event.pricing.configuredAgeGroups) &&
      event.pricing.configuredAgeGroups.length > 0
    ) {
      const allowedSet = new Set(event.pricing.configuredAgeGroups.map((g) => normalizeAgeGroup(g)));
      filtered = baseCategories.filter((cat) => allowedSet.has(normalizeAgeGroup(cat.ageGroup)));
    } else if (isPaidOnlineEvent && event.pricing) {
      // For existing/legacy paid events without configuredAgeGroups:
      if (Array.isArray(event.pricing.ageGroupPricing) && event.pricing.ageGroupPricing.length > 0) {
        const presentSet = new Set(event.pricing.ageGroupPricing.map((p) => normalizeAgeGroup(p.ageGroup)));
        filtered = baseCategories.filter((cat) => presentSet.has(normalizeAgeGroup(cat.ageGroup)));
      }
    }

    return filtered.map((cat) => {
      let priceCents = 0;
      if (isPaidOnlineEvent && event.pricing) {
        priceCents = PaymentService.getPriceForAgeGroup(cat.ageGroup, event.pricing);
      }
      const priceLabel =
        !isPaidOnlineEvent || priceCents === 0 ? 'Free' : `$${(priceCents / 100).toFixed(2)}`;

      return {
        ageGroup: cat.ageGroup,
        label: eventAgeGroupLabel(cat.ageGroup, event.id) || cat.label,
        priceLabel,
        priceCents,
      };
    });
  }, [event, isPaidOnlineEvent]);

  // Keep selected guest option resolved from available options
  const selectedGuestOption = useMemo(() => {
    return (
      availableGuestAgeOptions.find((o) => o.ageGroup === selectedGuestAgeGroup) ||
      availableGuestAgeOptions[0]
    );
  }, [availableGuestAgeOptions, selectedGuestAgeGroup]);

  // Clean up phantom duplicate primary attendee records from Firestore
  useEffect(() => {
    if (!currentUser || !event?.id || loading || !primaryAttendee) return;
    const isPaid = primaryAttendee.paymentStatus === 'paid' || Boolean(primaryAttendee.paymentTransactionId);
    if (!isPaid) return;

    const unpaidDuplicates = attendees.filter(
      (a) =>
        a.userId === currentUser.id &&
        a.attendeeId !== primaryAttendee.attendeeId &&
        (a.attendeeType === 'primary' || a.relationship === 'self' || (a.name || '').trim().toLowerCase() === getUserDisplayName(currentUser).trim().toLowerCase()) &&
        a.paymentStatus !== 'paid' &&
        !a.paymentTransactionId
    );

    if (unpaidDuplicates.length > 0) {
      console.log('🧹 [RSVPPage] Found phantom duplicate primary attendees to clean up:', unpaidDuplicates.map(d => d.attendeeId));
      unpaidDuplicates.forEach((dup) => {
        removeAttendee(dup.attendeeId)
          .then(() => {
            console.log(`✅ [RSVPPage] Deleted phantom duplicate attendee: ${dup.attendeeId}`);
            refreshAttendees();
          })
          .catch((err) => {
            console.warn('⚠️ [RSVPPage] Failed to remove phantom attendee:', err);
          });
      });
    }
  }, [currentUser, event?.id, loading, primaryAttendee, attendees, removeAttendee, refreshAttendees]);


  // Primary Action Handler for Free Events
  const handleConfirmRSVPFree = async () => {
    if (!event || !currentUser) {
      if (!currentUser) navigate('/login');
      return;
    }

    if (isBlockedFromRSVP) {
      toast.error('RSVP access is restricted for your account.');
      return;
    }

    if (isEventPast) {
      toast.error('This event has already ended.');
      return;
    }

    setIsSubmitting(true);
    try {
      // A full event saves the RSVP on the waitlist instead (attendeeService checks the spots left)
      let waitlisted = false;
      const existing = primaryAttendee || ownOtherRecord;
      if (existing?.rsvpStatus === 'waitlisted') {
        toast("You're already on the waitlist. You'll move up automatically when a spot opens.", { icon: '⏳' });
        return;
      }
      if (!existing) {
        const booked = await bulkAddAttendees([
          {
            eventId: event.id,
            userId: currentUser.id,
            attendeeType: 'primary',
            relationship: 'self',
            name: getUserDisplayName(currentUser),
            ageGroup: 'adult',
            rsvpStatus: 'going',
            paymentStatus: 'paid',
          },
        ]);
        waitlisted = booked.waitlisted.length > 0;
      } else {
        const saved = await updateAttendee(existing.attendeeId, {
          rsvpStatus: 'going',
          paymentStatus: 'paid',
        });
        waitlisted = saved === 'waitlisted';
      }
      const savedStatus = waitlisted ? 'waitlisted' : 'going';

      // Maintain Excel sheet/tracking document with the status actually saved
      try {
        await setDoc(doc(db, 'events', event.id, 'rsvps', currentUser.id), {
          eventId: event.id,
          status: savedStatus,
          rsvpStatus: savedStatus,
          cancelledAt: null,
          updatedAt: serverTimestamp(),
          userId: currentUser.id,
          userName: getUserDisplayName(currentUser),
          userEmail: currentUser.email || '',
        }, { merge: true });
      } catch (rsvpErr) {
        console.warn('RSVP record update note:', rsvpErr);
      }

      await refreshAttendees();
      if (waitlisted) {
        toast("This event is full, so you're on the waitlist. You'll move up automatically if a spot opens.", { icon: '⏳', duration: 6000 });
      } else {
        toast.success('Reservation confirmed! 🎉');
        openTicketAfterSuccess();
      }
    } catch (err: unknown) {
      console.error('Failed to confirm RSVP:', err);
      toast.error(err instanceof CapacityError ? err.message : 'Failed to confirm RSVP. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Leave the waitlist: only the waiting people are removed; anyone of the booking who is going stays
  const handleLeaveWaitlist = async () => {
    if (!event || !currentUser || myWaiting.length === 0) return;
    const names = myWaiting.map((a) => a.name).join(', ');
    if (!window.confirm(`Leave the waitlist for ${event.title}? (${names})`)) return;
    setIsSubmitting(true);
    try {
      await Promise.all(myWaiting.map((a) => removeAttendee(a.attendeeId)));
      if (waitingOnly) {
        await setDoc(
          doc(db, 'events', event.id, 'rsvps', currentUser.id),
          { eventId: event.id, userId: currentUser.id, status: 'cancelled', rsvpStatus: 'cancelled', cancelledAt: serverTimestamp(), updatedAt: serverTimestamp() },
          { merge: true }
        ).catch((err) => console.warn('RSVP record update note:', err));
      }
      await refreshAttendees();
      toast.success(waitingOnly ? "You've left the waitlist" : `${names} ${myWaiting.length > 1 ? 'are' : 'is'} off the waitlist`);
    } catch (err) {
      console.error('Failed to leave the waitlist:', err);
      toast.error('Could not leave the waitlist. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Explicit RSVP Cancellation: delete attendee data & mark Excel sheet RSVP as cancelled
  const handleCancelRSVP = async () => {
    if (!event || !currentUser) return;
    const targetPrimary = primaryAttendee || attendees.find((a) => a.userId === currentUser.id);
    if (!targetPrimary) return;
    if (!isCancellationAllowed) {
      toast.error('Cancellations are not permitted for this event.');
      return;
    }
    const confirmed = window.confirm(
      'Are you sure you want to cancel your RSVP? Your reservation will be cancelled.'
    );
    if (!confirmed) return;

    // Never let a pending or open ticket reveal play over a cancellation
    if (ticketRevealTimerRef.current) clearTimeout(ticketRevealTimerRef.current);
    setShowAnimatedTicketModal(false);

    setIsSubmitting(true);
    try {
      try {
        window.sessionStorage.removeItem(`locally_paid_${event.id}_${currentUser.id}`);
      } catch {}

      const allUserAttendees = attendees.filter((a) => a.userId === currentUser.id);
      const transactionIdFromAttendees = allUserAttendees.find((a) => a.paymentTransactionId)?.paymentTransactionId;

      // 1. Delete ALL attendee documents for this user and their family first. If this fails the
      //    reservation is still active, so we stop before marking any records as cancelled.
      await Promise.all(allUserAttendees.map((a) => removeAttendee(a.attendeeId)));

      // 2. Mark the RSVP document as cancelled with Stripe tracking for Excel/Admin records
      try {
        const rsvpRef = doc(db, 'events', event.id, 'rsvps', currentUser.id);
        const rsvpSnap = await getDoc(rsvpRef);
        const transactionId = transactionIdFromAttendees
          || (rsvpSnap.exists() ? rsvpSnap.data()?.paymentTransactionId : undefined);
        const existingPrevious = rsvpSnap.exists() ? (rsvpSnap.data()?.previousTransactions || []) : [];
        const newPrevious = (transactionId && !existingPrevious.some((p: any) => p.transactionId === transactionId))
          ? [...existingPrevious, { transactionId, cancelledAt: new Date().toISOString() }]
          : existingPrevious;

        await setDoc(rsvpRef, {
          eventId: event.id,
          userId: currentUser.id,
          status: 'cancelled',
          rsvpStatus: 'cancelled',
          currentPaidAmount: 0,
          totalPaidCents: 0,
          cancelledAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          userName: getUserDisplayName(currentUser),
          userEmail: currentUser.email || '',
          paymentTransactionId: transactionId || null,
          previousTransactions: newPrevious,
        }, { merge: true });
      } catch (rsvpErr) {
        console.warn('RSVP record update note:', rsvpErr);
      }

      // 3. Mark active payment_transactions for this event & user as cancelled
      try {
        const txQuery = query(
          collection(db, 'payment_transactions'),
          where('eventId', '==', event.id),
          where('userId', '==', currentUser.id),
          where('status', '==', 'paid')
        );
        const txSnap = await getDocs(txQuery);
        const batch = writeBatch(db);
        txSnap.docs.forEach((d) => {
          // Keep amount and Stripe ids on the transaction: support uses them to issue the refund
          batch.update(d.ref, {
            status: 'cancelled',
            refundStatus: 'requested',
            cancelledAt: serverTimestamp(),
            refundRequestedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        if (!txSnap.empty) {
          await batch.commit();
        }
      } catch (txErr) {
        console.warn('Could not cancel payment_transactions:', txErr);
      }

      await refreshAttendees();
      toast.success('Your RSVP has been cancelled.');
    } catch (err) {
      console.error('Failed to cancel RSVP:', err);
      toast.error('Failed to cancel RSVP. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Toggle Saved Family Member Attendance
  const handleToggleFamilyMember = async (member: { name: string; relationship?: string; ageGroup?: string }) => {
    if (!event || !currentUser) return;
    const existing = userFamilyAttendees.find(
      (a) => (a.name || '').toLowerCase() === (member.name || '').toLowerCase()
    );

    setIsSubmitting(true);
    try {
      if (existing) {
        // If already registered and going, remove or mark not-going
        if (existing.rsvpStatus === 'going') {
          await updateAttendee(existing.attendeeId, { rsvpStatus: 'not-going' });
          toast.success(`Removed ${member.name} from attendees.`);
        } else {
          const saved = await updateAttendee(existing.attendeeId, { rsvpStatus: 'going' });
          if (saved === 'waitlisted') toast(`The event is full, so ${member.name} is on the waitlist.`, { icon: '⏳' });
          else toast.success(`Added ${member.name} to attendees! 🎉`);
        }
      } else {
        // Add new family member
        const memberAgeGroup = member.ageGroup || 'adult';
        const memberPrice = event.pricing ? PaymentService.getPriceForAgeGroup(memberAgeGroup, event.pricing) : 0;
        const memberEventSupport = event.pricing
          ? PaymentService.allocateEventSupport([{ ageGroup: memberAgeGroup, ticketPrice: memberPrice }], event.pricing, familySupportPaid)[0]
          : 0;
        const isMemberFree = !isPaidOnlineEvent || (memberPrice === 0 && memberEventSupport === 0);

        const booked = await bulkAddAttendees([
          {
            eventId: event.id,
            userId: currentUser.id,
            attendeeType: 'family_member',
            relationship: member.relationship || 'family',
            name: member.name,
            ageGroup: memberAgeGroup,
            rsvpStatus: 'going',
            // On paid events only the server may mark a ticket paid (free tiers are settled below)
            paymentStatus: isPaidOnlineEvent ? 'unpaid' : 'paid',
          },
        ]);
        const [memberId] = booked;
        const memberSettled = isPaidOnlineEvent && isMemberFree
          ? (await PaymentService.settleFreeAttendees(event.id, [memberId])).includes(memberId)
          : !isPaidOnlineEvent;
        if (booked.waitlisted.length > 0) {
          toast(`The event is full, so ${member.name} is on the waitlist.`, { icon: '⏳' });
        } else if (!memberSettled) {
          toast.success(`Added ${member.name}! Complete payment below 💳`);
          setTimeout(() => {
            paymentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 100);
        } else {
          toast.success(`Added ${member.name} to attendees! 🎉`);
        }
      }

      // Ensure primary attendee is registered and going
      const existingSelf = attendees.find(
        (a) => a.userId === currentUser.id && (a.attendeeType === 'primary' || a.relationship === 'self')
      );
      if (!existingSelf) {
        await bulkAddAttendees([
          {
            eventId: event.id,
            userId: currentUser.id,
            attendeeType: 'primary',
            relationship: 'self',
            name: getUserDisplayName(currentUser),
            ageGroup: 'adult',
            rsvpStatus: 'going',
            paymentStatus: isPaidOnlineEvent ? 'unpaid' : 'paid',
          },
        ]);
      } else if (existingSelf.rsvpStatus !== 'going') {
        await updateAttendee(existingSelf.attendeeId, { rsvpStatus: 'going' });
      }

      await refreshAttendees();
    } catch (err) {
      console.error('Failed to toggle family member:', err);
      toast.error(err instanceof CapacityError ? err.message : 'Could not update attendee list.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Add Custom Guest
  const handleAddCustomGuest = async () => {
    if (!newGuestName.trim() || !event || !currentUser) {
      toast.error('Please enter the guest name.');
      return;
    }

    setIsSubmitting(true);
    try {
      const option = selectedGuestOption || availableGuestAgeOptions[0];
      const guestAgeGroup: AgeGroup = option ? option.ageGroup : 'adult';
      const guestRelationship: Relationship = guestAgeGroup === 'adult' ? 'guest' : 'child';
      const guestPrice = event.pricing ? PaymentService.getPriceForAgeGroup(guestAgeGroup, event.pricing) : 0;
      const guestEventSupport = event.pricing
        ? PaymentService.allocateEventSupport([{ ageGroup: guestAgeGroup, ticketPrice: guestPrice }], event.pricing, familySupportPaid)[0]
        : 0;
      const isGuestFree = !isPaidOnlineEvent || (guestPrice === 0 && guestEventSupport === 0);

      const bookedGuest = await bulkAddAttendees([
        {
          eventId: event.id,
          userId: currentUser.id,
          attendeeType: 'family_member',
          relationship: guestRelationship,
          name: newGuestName.trim(),
          ageGroup: guestAgeGroup,
          rsvpStatus: 'going',
          // On paid events only the server may mark a ticket paid (free tiers are settled below)
          paymentStatus: isPaidOnlineEvent ? 'unpaid' : 'paid',
        },
      ]);
      const [guestId] = bookedGuest;
      const guestWaitlisted = bookedGuest.waitlisted.length > 0;
      const guestSettled = isPaidOnlineEvent && isGuestFree
        ? (await PaymentService.settleFreeAttendees(event.id, [guestId])).includes(guestId)
        : !isPaidOnlineEvent;

      // Ensure primary attendee is registered and going
      const existingSelf = attendees.find(
        (a) => a.userId === currentUser.id && (a.attendeeType === 'primary' || a.relationship === 'self')
      );
      if (!existingSelf) {
        await bulkAddAttendees([
          {
            eventId: event.id,
            userId: currentUser.id,
            attendeeType: 'primary',
            relationship: 'self',
            name: getUserDisplayName(currentUser),
            ageGroup: 'adult',
            rsvpStatus: 'going',
            paymentStatus: isPaidOnlineEvent ? 'unpaid' : 'paid',
          },
        ]);
      } else if (existingSelf.rsvpStatus !== 'going') {
        await updateAttendee(existingSelf.attendeeId, { rsvpStatus: 'going' });
      }

      setNewGuestName('');
      setSelectedGuestAgeGroup(availableGuestAgeOptions[0]?.ageGroup || 'adult');
      setShowAddGuestDrawer(false);
      await refreshAttendees();
      if (guestWaitlisted) {
        toast(`The event is full, so ${newGuestName.trim()} is on the waitlist.`, { icon: '⏳' });
      } else if (!guestSettled) {
        toast.success(`Added ${newGuestName.trim()} (${option?.priceLabel})! Complete payment below 💳`);
        setTimeout(() => {
          paymentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 100);
      } else {
        toast.success('Guest added successfully! 🎉');
      }
    } catch (err) {
      console.error('Failed to add custom guest:', err);
      toast.error(err instanceof CapacityError ? err.message : 'Could not add guest.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Remove Guest
  const handleRemoveGuest = async (attendeeId: string, name: string) => {
    const target = attendees.find((a) => (a.attendeeId || a.id) === attendeeId);
    if (target && isMoneyPaid(target as any)) {
      toast.error(`${name}'s spot is paid and can't be removed here.`);
      return;
    }
    if (!confirm(`Remove ${name} from this event?`)) return;
    try {
      await removeAttendee(attendeeId);
      await refreshAttendees();
      toast.success(`${name} removed.`);
    } catch {
      toast.error('Failed to remove guest.');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 rounded-full border-4 border-[#F25129]/20 border-t-[#F25129] animate-spin mx-auto" />
          <p className="text-sm font-semibold text-gray-600">Loading RSVP experience...</p>
        </div>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 text-center">
          <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-3" />
          <h2 className="text-xl font-bold text-gray-900 mb-2">Event Not Available</h2>
          <p className="text-sm text-gray-600 mb-6">{error || 'Event could not be found.'}</p>
          <button
            onClick={() => navigate('/events')}
            className="px-6 py-2.5 bg-[#F25129] text-white font-semibold rounded-xl"
          >
            Back to Events
          </button>
        </div>
      </div>
    );
  }

  // Logged-out visitors on open-to-all events book as guests (phone + email, no account)
  if (!currentUser && event.visibility === 'truly_public') {
    return <Navigate to={`/events/${event.id}/guest-rsvp`} replace />;
  }

  if (!currentUser && event.visibility !== 'truly_public') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 text-center border border-gray-100">
          <Users className="w-14 h-14 text-orange-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Member Sign In Required</h2>
          <p className="text-sm text-gray-600 mb-6">
            This event is exclusive to Mom's Fitness Mojo members. Please sign in with your phone number to RSVP.
          </p>
          <button
            onClick={() => navigate('/login')}
            className="w-full py-3.5 px-6 bg-gradient-to-r from-[#F25129] to-[#FF5E36] text-white font-bold rounded-xl shadow-lg shadow-[#F25129]/30 hover:scale-[1.02] active:scale-98 transition-all"
          >
            Sign In to RSVP
          </button>
        </div>
      </div>
    );
  }

  const canonicalUrl = createEventCanonicalUrl(event);

  return (
    <>
      {canonicalUrl && (
        <Helmet>
          <link rel="canonical" href={canonicalUrl} />
        </Helmet>
      )}

      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-orange-50/20 text-gray-900 pb-20 lg:pb-8">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-gray-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
            <button
              onClick={() => navigate(`/events/${event.id}`)}
              className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-[#F25129] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Event Details</span>
            </button>

            {/* Quick Status Indicator */}
            <div className="flex items-center gap-2">
              {isConfirmed ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{isPaidOnlineEvent ? 'RSVP: Confirmed & Paid 🎉' : 'RSVP: Confirmed 🎉'}</span>
                </span>
              ) : waitingOnly ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-sky-800 bg-sky-100 border border-sky-300 rounded-full">
                  <span>⏳ Waitlist{myWaitlistPlace ? ` #${myWaitlistPlace.position}` : ''}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-gray-600 bg-gray-100 rounded-full">
                  <span>Not RSVP'd Yet</span>
                </span>
              )}
            </div>
          </div>
        </header>

        {/* Full-Page Zero-Scroll Cockpit Grid */}
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN: Event Ticket Summary Showcase (5 cols) */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white rounded-3xl shadow-xl border border-gray-200/70 overflow-hidden">
                {/* Event Image */}
                <div className="relative h-44 sm:h-52 w-full overflow-hidden bg-slate-900">
                  <img
                    src={event.imageUrl || '/logo.png'}
                    alt={event.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 text-white">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-orange-400 block mb-1">
                      Event Summary
                    </span>
                    <h1 className="text-xl sm:text-2xl font-black truncate drop-shadow-sm">
                      {event.title}
                    </h1>
                  </div>
                </div>

                {/* Ticket Details Strip */}
                <div className="p-5 space-y-3.5 text-sm">
                  {/* Date & Time */}
                  <div className="flex items-center gap-3 p-3 rounded-2xl bg-orange-50/60 border border-[#F25129]/15">
                    <div className="w-9 h-9 rounded-xl bg-[#F25129]/10 text-[#F25129] flex items-center justify-center flex-shrink-0">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-gray-500 font-medium uppercase">Date & Time</p>
                      <p className="font-bold text-gray-900 truncate">
                        {startDate ? safeFormat(startDate, 'EEEE, MMM d, yyyy') : 'Date TBD'}
                      </p>
                      <p className="text-xs text-gray-600">
                        {startDate ? safeFormat(startDate, 'h:mm a') : ''}
                        {endDate ? ` - ${safeFormat(endDate, 'h:mm a')}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Venue & Directions */}
                  <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200">
                    <div className="w-9 h-9 rounded-xl bg-gray-100 text-gray-700 flex items-center justify-center flex-shrink-0">
                      <MapPin className="w-4 h-4 text-[#F25129]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <p className="text-xs text-gray-500 font-medium uppercase">Location</p>
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-bold text-[#F25129] hover:underline inline-flex items-center gap-0.5"
                        >
                          <span>Directions</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <p className="font-semibold text-gray-900 truncate">{venueString}</p>
                    </div>
                  </div>

                  {/* Capacity Bar */}
                  {event.maxAttendees && event.maxAttendees > 0 && (
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-gray-600">Attendance</span>
                        <span className="text-[#F25129] font-bold">
                          {confirmedAttendingCount} / {event.maxAttendees} Attending
                        </span>
                      </div>
                      <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#F25129] to-[#FFC107] rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(100, (confirmedAttendingCount / event.maxAttendees) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Pricing Badge */}
                  <div className="pt-3 border-t border-gray-100">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs text-gray-500 font-medium">
                        {priceBreakdown.isFree ? 'Ticket Price' : 'Price per Spot'}
                      </span>
                      <span className="text-lg font-extrabold bg-gradient-to-r from-[#F25129] to-[#FF5E36] bg-clip-text text-transparent">
                        {priceBreakdown.label}
                      </span>
                    </div>
                    {!priceBreakdown.isFree && priceBreakdown.hasBaseFee && priceBreakdown.hasSupportFee && (
                      <div className="mt-2 space-y-1 text-[11px] text-gray-500">
                        <div className="flex justify-between">
                          <span>Admission</span>
                          <span>${priceBreakdown.baseDollars}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Event support</span>
                          <span>${priceBreakdown.supportDollars}</span>
                        </div>
                      </div>
                    )}
                    {priceBreakdown.isStripe && (
                      <p className="mt-2 text-[10px] text-gray-400">
                        Card via Stripe · processing fee added at checkout
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Version 2 RSVP Command Console (7 cols) */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white rounded-3xl shadow-xl border border-gray-200/70 p-6 sm:p-8 relative overflow-hidden">
                {/* Brand Background Glow */}
                <div className="absolute top-0 right-0 w-48 h-48 bg-gradient-to-bl from-[#F25129]/10 via-[#FFC107]/10 to-transparent rounded-full blur-2xl pointer-events-none" />

                {/* RSVP & Pass */}
                <div className="space-y-6">
                  {/* STEP 1: RSVP STATUS & CANCELLATION BANNER */}
                  {!isConfirmed ? (
                    currentRsvpStatus === 'going' ? (
                      /* Unpaid or pending spot held - user has spot and MUST have cancel option */
                      <div className={`p-4 sm:p-5 rounded-2xl border space-y-3 ${
                        primaryAttendee?.paymentStatus === 'waiting_for_approval'
                          ? 'bg-gradient-to-r from-purple-50 via-indigo-50 to-purple-50 border-purple-200'
                          : primaryAttendee?.paymentStatus === 'failed' || primaryAttendee?.paymentStatus === 'rejected'
                          ? 'bg-gradient-to-r from-rose-50 via-amber-50 to-rose-50 border-rose-200'
                          : 'bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 border-amber-200'
                      }`}>
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-700 flex items-center justify-center font-bold text-lg shadow-xs shrink-0">
                              {primaryAttendee?.paymentStatus === 'waiting_for_approval'
                                ? '⏳'
                                : primaryAttendee?.paymentStatus === 'failed' || primaryAttendee?.paymentStatus === 'rejected'
                                ? '⚠️'
                                : '⏳'}
                            </div>
                            <div>
                              <h3 className="text-sm sm:text-base font-extrabold text-amber-950">
                                {primaryAttendee?.paymentStatus === 'waiting_for_approval'
                                  ? 'Payment Submitted • Awaiting Admin Approval'
                                  : primaryAttendee?.paymentStatus === 'failed' || primaryAttendee?.paymentStatus === 'rejected'
                                  ? 'Payment Issue • Action Required'
                                  : 'Payment Pending • Complete to Confirm'}
                              </h3>
                              <p className="text-xs text-amber-800 font-medium">
                                {primaryAttendee?.paymentStatus === 'waiting_for_approval'
                                  ? 'Your payment was submitted via Zelle and is awaiting verification by the organizer. Your spot is held.'
                                  : primaryAttendee?.paymentStatus === 'failed' || primaryAttendee?.paymentStatus === 'rejected'
                                  ? 'Your previous payment attempt was not successful. Please re-submit payment below to secure your spot.'
                                  : 'Complete checkout below to confirm your spot and unlock your ticket pass.'}
                              </p>
                            </div>
                          </div>
                          <ReservationHelpMenu
                            canCancel={isCancellationAllowed}
                            onCancel={handleCancelRSVP}
                            disabled={isSubmitting}
                          />
                        </div>
                      </div>
                    ) : waitingOnly ? (
                      /* The event was full: their place in the queue and what happens next */
                      <WaitlistStatus
                        position={myWaitlistPlace?.position ?? null}
                        names={myWaiting.map((a) => a.name)}
                        paid={isPaidOnlineEvent}
                      >
                        <button
                          type="button"
                          onClick={handleLeaveWaitlist}
                          disabled={isSubmitting}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold text-sky-800 bg-white/80 hover:bg-white border border-sky-200 disabled:opacity-50 transition-colors"
                        >
                          Leave the waitlist
                        </button>
                      </WaitlistStatus>
                    ) : currentRsvpStatus === 'not-going' ? (
                      /* An earlier answer exists. A first visit shows no banner: the booking only exists once
                         the member adds someone or presses Pay. */
                      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-orange-50 via-amber-50 to-orange-50 border border-orange-200/90">
                        <h3 className="text-sm sm:text-base font-extrabold text-orange-950">You said you can't make it</h3>
                        <p className="text-xs text-orange-800 font-medium mt-0.5">
                          {isPaidOnlineEvent
                            ? 'Changed your mind? Review your reservation and pay below to take a spot.'
                            : 'Changed your mind? RSVP below to take a spot.'}
                        </p>
                      </div>
                    ) : null
                  ) : (
                    <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 border border-emerald-200 space-y-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-lg shadow-sm shrink-0">
                            ✓
                          </div>
                          <div>
                            <h3 className="text-sm sm:text-base font-extrabold text-emerald-950">
                              Reservation Confirmed 🎉
                            </h3>
                            <p className="text-xs text-emerald-800 font-medium">
                              Your spot is reserved. We look forward to seeing you!
                            </p>
                          </div>
                        </div>

                        {/* Help, then cancellation (or the non-refundable note), under ⋯ */}
                        <ReservationHelpMenu
                          canCancel={isCancellationAllowed}
                          onCancel={handleCancelRSVP}
                          disabled={isSubmitting}
                        />
                      </div>
                    </div>
                  )}

                  {/* Royal Invitation Requested Spots Banner (if multi-spot requested) */}
                  {requestedSpots && requestedSpots > 1 && totalAttendeesCount < requestedSpots && (
                    <div className="p-3.5 rounded-2xl bg-orange-50/90 border border-orange-200/90 flex items-start gap-2.5 shadow-sm">
                      <Sparkles className="w-4 h-4 text-[#F25129] flex-shrink-0 mt-0.5" />
                      <div className="text-xs">
                        <span className="font-bold text-orange-950">
                          {requestedSpots} Spots Selected from Royal Invitation
                        </span>
                        <p className="text-orange-800/90 mt-0.5">
                          Your reservation is ready for {requestedSpots} spots.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* UNCONFIRMED STATE: ORDER SUMMARY & ATTENDEE SELECTION (not while only waiting for a spot) */}
                  {!isConfirmed && !waitingOnly && (
                    <div className="space-y-5">
                      {/* Order / Ticket Summary */}
                      <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-gray-200/80 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                            <Ticket className="w-4 h-4 text-[#F25129]" />
                            <span>Reservation Details</span>
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-gray-900">
                              {unconfirmedCheckoutAttendees.length} {unconfirmedCheckoutAttendees.length === 1 ? 'Spot' : 'Spots'} Selected
                            </span>
                            {canAddAttendees && (
                              <button
                                type="button"
                                onClick={() => setShowAddGuestDrawer((v) => !v)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-[#F25129] bg-orange-50 hover:bg-orange-100 border border-orange-200/80 transition-colors"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>{showAddGuestDrawer ? 'Close Form' : 'Add Attendee'}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* List of attendees in party */}
                        <div className="space-y-1.5 pt-2 border-t border-gray-200">
                          {unconfirmedCheckoutAttendees.map((att, index) => {
                            const isPrimary = att.attendeeType === 'primary' || att.relationship === 'self';
                            const breakdownItem = unconfirmedPaymentSummary?.breakdown.find(
                              (b) => b.attendeeId === att.attendeeId || b.attendeeName === att.name
                            );
                            const priceCents = breakdownItem
                              ? breakdownItem.ticketPrice
                              : event?.pricing
                                ? PaymentService.getPriceForAgeGroup(att.ageGroup, event.pricing)
                                : 0;
                            const priceLabel = priceCents > 0 ? `$${(priceCents / 100).toFixed(2)}` : 'Free';

                            return (
                              <div key={att.attendeeId || index} className="flex items-center justify-between text-xs py-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="font-semibold text-gray-800 truncate">
                                    {att.name || 'Member'}
                                  </span>
                                  <span className="text-[10px] font-medium text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                                    {isPrimary ? 'Primary' : (getAgeGroupDisplayLabel(att.ageGroup, event?.id) || 'Guest')}
                                  </span>
                                  {att.paymentStatus === 'waiting_for_approval' && (
                                    <span className="text-[10px] font-semibold text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded">
                                      Awaiting Approval
                                    </span>
                                  )}
                                  {att.paymentStatus === 'paid' && (
                                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                      Paid
                                    </span>
                                  )}
                                </div>
                                {/* Fixed-width remove slot on every row keeps all prices in one column */}
                                <div className="flex items-center gap-1 flex-shrink-0">
                                  <span className="font-semibold text-gray-900 tabular-nums text-right min-w-[4.5rem]">{priceLabel}</span>
                                  <span className="w-7 flex justify-center">
                                    {!isPrimary && att.paymentStatus !== 'paid' && att.paymentStatus !== 'waiting_for_approval' && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveGuest(att.attendeeId, att.name)}
                                        className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                                        title={`Remove ${att.name || 'attendee'}`}
                                        aria-label={`Remove ${att.name || 'attendee'}`}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Subtotals, Contributions, Stripe Fees & Total */}
                        <div className="text-xs text-gray-600 space-y-1.5 pt-2 border-t border-gray-200 pr-8 tabular-nums">
                          {unconfirmedPaymentSummary && unconfirmedPaymentSummary.subtotalCents > 0 && (
                            <div className="flex items-center justify-between text-gray-500 text-[11px]">
                              <span>
                                Tickets Subtotal ({unconfirmedCheckoutAttendees.length}{' '}
                                {unconfirmedCheckoutAttendees.length === 1 ? 'attendee' : 'attendees'})
                              </span>
                              <span>${(unconfirmedPaymentSummary.subtotalCents / 100).toFixed(2)}</span>
                            </div>
                          )}
                          {unconfirmedPaymentSummary && unconfirmedPaymentSummary.eventSupportCents > 0 && (
                            <div className="flex items-center justify-between text-purple-700 text-[11px]">
                              <span>Event Support Contribution</span>
                              <span>${(unconfirmedPaymentSummary.eventSupportCents / 100).toFixed(2)}</span>
                            </div>
                          )}
                          {unconfirmedPaymentSummary && unconfirmedPaymentSummary.stripeFeeCents > 0 && (
                            <div className="flex items-center justify-between text-gray-500 text-[11px]">
                              <span>Processing Fee (Stripe fee)</span>
                              <span>${(unconfirmedPaymentSummary.stripeFeeCents / 100).toFixed(2)}</span>
                            </div>
                          )}
                          <div className="flex items-center justify-between font-bold text-gray-900 pt-1.5 border-t border-gray-200">
                            <span>Total Payable</span>
                            <span className="text-sm font-extrabold text-[#F25129]">{unpaidTotalLabel}</span>
                          </div>
                        </div>
                      </div>

                      {/* Add Custom Guest Drawer in Unconfirmed State */}
                      <AnimatePresence>
                        {showAddGuestDrawer && !isConfirmed && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="p-4 rounded-2xl bg-orange-50/70 border border-orange-200/90 space-y-3 overflow-hidden shadow-sm"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-gray-900">Add Attendee to Reservation</span>
                              <button
                                type="button"
                                onClick={() => setShowAddGuestDrawer(false)}
                                className="text-gray-400 hover:text-gray-600 p-1"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-bold text-gray-600 mb-1">Attendee Full Name</label>
                                <input
                                  type="text"
                                  placeholder="e.g. Jane Doe"
                                  value={newGuestName}
                                  onChange={(e) => setNewGuestName(e.target.value)}
                                  className="w-full px-3 py-2 text-xs bg-white border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F25129]"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-gray-600 mb-1">Age Category</label>
                                <select
                                  value={selectedGuestAgeGroup}
                                  onChange={(e) => setSelectedGuestAgeGroup(e.target.value as AgeGroup)}
                                  className="w-full px-3 py-2 text-xs bg-white border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F25129]"
                                >
                                  {availableGuestAgeOptions.map((opt) => (
                                    <option key={opt.ageGroup} value={opt.ageGroup}>
                                      {opt.label} ({opt.priceLabel})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            {selectedGuestOption && (
                              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-orange-100/70 border border-orange-200/70 text-xs">
                                <span className="text-gray-700 font-medium">Ticket Price:</span>
                                <span className="font-extrabold text-[#F25129]">
                                  {selectedGuestOption.label} • {selectedGuestOption.priceLabel}
                                </span>
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={handleAddCustomGuest}
                              disabled={isSubmitting || !newGuestName.trim()}
                              className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#F25129] to-[#FF5E36] hover:from-[#e0451f] hover:to-[#f0502a] shadow-md shadow-orange-500/20 disabled:opacity-50 transition-all flex items-center justify-center gap-1.5"
                            >
                              <span>Add Attendee to Reservation</span>
                              {selectedGuestOption && (
                                <span className="opacity-90">({selectedGuestOption.priceLabel})</span>
                              )}
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* If Paid Event: Show Payment Section Directly (Rule 3) */}
                      {isPaidOnlineEvent ? (
                        <div className="space-y-4">
                          <div className="flex items-center gap-2">
                            <CreditCard className="w-4 h-4 text-[#F25129]" />
                            <label className="text-xs font-bold uppercase tracking-wider text-gray-700">
                              Payment & Confirmation
                            </label>
                          </div>
                          <div ref={paymentSectionRef}>
                            <PaymentSection
                              compact
                              supportAlreadyPaid={familySupportPaid}
                              event={event}
                              attendees={unconfirmedCheckoutAttendees}
                              onPaymentComplete={async () => {
                                if (event && currentUser) {
                                  try {
                                    const activeTotal = (unconfirmedPaymentSummary?.totalAmount || 0) / 100;
                                    await setDoc(doc(db, 'events', event.id, 'rsvps', currentUser.id), {
                                      eventId: event.id,
                                      status: 'going',
                                      rsvpStatus: 'going',
                                      currentPaidAmount: activeTotal,
                                      totalPaidCents: unconfirmedPaymentSummary?.totalAmount || 0,
                                      cancelledAt: null,
                                      updatedAt: serverTimestamp(),
                                      userId: currentUser.id,
                                      userName: getUserDisplayName(currentUser),
                                      userEmail: currentUser.email || '',
                                    }, { merge: true });
                                  } catch (rsvpErr) {
                                    console.warn('RSVP record update note:', rsvpErr);
                                  }
                                }
                                await refreshAttendees();
                                toast.success('Payment settled successfully! Reservation confirmed 🎉');
                                openTicketAfterSuccess();
                              }}
                              onPaymentError={(err) => {
                                console.error('Payment error:', err);
                              }}
                            />
                          </div>
                        </div>
                      ) : (
                        /* Free Event RSVP Button */
                        <div className="pt-2">
                          <motion.button
                            data-testid="rsvp-submit-btn"
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            disabled={isSubmitting}
                            onClick={handleConfirmRSVPFree}
                            className="w-full flex items-center justify-center gap-2.5 py-4 px-6 rounded-2xl font-extrabold text-base text-white shadow-xl shadow-[#F25129]/25 hover:shadow-2xl hover:shadow-[#F25129]/35 bg-gradient-to-r from-[#F25129] via-[#FF5E36] to-[#FF9800] transition-all duration-300 disabled:opacity-50"
                          >
                            {isSubmitting ? (
                              <>
                                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                <span>Confirming your reservation... ⏳</span>
                              </>
                            ) : (
                              <>
                                <CalendarCheck className="w-5 h-5" />
                                <span>Confirm RSVP ({totalAttendeesCount} {totalAttendeesCount === 1 ? 'Spot' : 'Spots'}) 🎉</span>
                              </>
                            )}
                          </motion.button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* CONFIRMED STATE: ATTENDEE LIST & TICKET PASS */}
                  {isConfirmed && (
                    <div className="space-y-6">
                      {/* Someone of the booking was added after the event filled up */}
                      {myWaiting.length > 0 && (
                        <WaitlistStatus
                          othersOnly
                          position={myWaitlistPlace?.position ?? null}
                          names={myWaiting.map((a) => a.name)}
                          paid={isPaidOnlineEvent}
                        >
                          <button
                            type="button"
                            onClick={handleLeaveWaitlist}
                            disabled={isSubmitting}
                            className="px-3 py-1.5 rounded-xl text-xs font-bold text-sky-800 bg-white/80 hover:bg-white border border-sky-200 disabled:opacity-50 transition-colors"
                          >
                            Take off the waitlist
                          </button>
                        </WaitlistStatus>
                      )}

                      {/* Confirmed Party Attendees List */}
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <div>
                            <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                              <Users className="w-4 h-4 text-[#F25129]" />
                              <span>Attendees ({ticketPassCount} confirmed)</span>
                            </h3>
                            {/* Guests still to be paid for are listed below but are not confirmed and have no pass */}
                            <p className="text-xs text-gray-500 mt-0.5">
                              {userPartyConfirmedAttendees.length > ticketPassCount
                                ? `${userPartyConfirmedAttendees.length - ticketPassCount} awaiting payment · their pass is issued once paid.`
                                : 'Everyone here has a pass for this event.'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowAddGuestDrawer((v) => !v)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-[#F25129] bg-orange-50 hover:bg-orange-100 border border-orange-200/80 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{showAddGuestDrawer ? 'Close Form' : 'Add Guest'}</span>
                          </button>
                        </div>

                        <div className="space-y-2 mb-3">
                          {/* Primary Attendee Card */}
                          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-emerald-50/40 border border-emerald-200/80 shadow-xs">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 font-bold text-sm flex items-center justify-center">
                                {getUserInitial(currentUser)}
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <p className="text-xs font-bold text-gray-900">
                                    {getUserDisplayName(currentUser)}
                                  </p>
                                  <span className="text-[10px] font-semibold text-[#F25129] bg-orange-50 px-1.5 py-0.5 rounded-md border border-orange-200/60">
                                    Primary
                                  </span>
                                </div>
                                <p className="text-[11px] text-gray-500">
                                  {currentUser?.phoneNumber || currentUser?.email || 'Mojo Member'}
                                </p>
                              </div>
                            </div>
                            <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                              {isPaidOnlineEvent ? '✓ Confirmed & Paid' : '✓ Confirmed'}
                            </span>
                          </div>

                          {/* Confirmed Family/Guests Cards */}
                          {confirmedFamilyAttendees.map((fa) => (
                            <div
                              key={fa.attendeeId}
                              className="flex items-center justify-between p-3 rounded-2xl bg-white border border-gray-200 shadow-xs"
                            >
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 font-bold text-xs flex items-center justify-center">
                                  {fa.name?.[0] || 'G'}
                                </div>
                                <div>
                                  <p className="text-xs font-bold text-gray-900">{fa.name}</p>
                                  <p className="text-[11px] text-gray-500">
                                    {fa.relationship && fa.relationship !== 'child' && fa.relationship !== 'guest' && fa.relationship !== 'other'
                                      ? `${fa.relationship.charAt(0).toUpperCase() + fa.relationship.slice(1)} • ${getAgeGroupDisplayLabel(fa.ageGroup, event?.id)}`
                                      : getAgeGroupDisplayLabel(fa.ageGroup, event?.id)}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                {isPaidOnlineEvent && fa.paymentStatus !== 'paid' && !fa.paymentTransactionId ? (
                                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                    ⏳ Payment Pending
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                    {isPaidOnlineEvent ? '✓ Confirmed & Paid' : '✓ Confirmed'}
                                  </span>
                                )}
                                {/* Paid spots can't be removed here; only an unpaid guest can be taken off before paying */}
                                {!isMoneyPaid(fa as any) && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveGuest(fa.attendeeId, fa.name)}
                                    className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                                    title={`Remove ${fa.name}`}
                                    aria-label={`Remove ${fa.name}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Add Custom Guest Drawer */}
                        <AnimatePresence>
                          {showAddGuestDrawer && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              className="mt-3 p-4 rounded-2xl bg-orange-50/70 border border-orange-200/90 space-y-3 overflow-hidden shadow-sm"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-gray-900">Add New Guest to Party</span>
                                <button
                                  type="button"
                                  onClick={() => setShowAddGuestDrawer(false)}
                                  className="text-gray-400 hover:text-gray-600 p-1"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-[11px] font-bold text-gray-600 mb-1">Guest Full Name</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. John Doe"
                                    value={newGuestName}
                                    onChange={(e) => setNewGuestName(e.target.value)}
                                    className="w-full px-3 py-2 text-xs bg-white border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F25129]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-bold text-gray-600 mb-1">Age Category</label>
                                  <select
                                    value={selectedGuestAgeGroup}
                                    onChange={(e) => setSelectedGuestAgeGroup(e.target.value as AgeGroup)}
                                    className="w-full px-3 py-2 text-xs bg-white border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F25129]"
                                  >
                                    {availableGuestAgeOptions.map((opt) => (
                                      <option key={opt.ageGroup} value={opt.ageGroup}>
                                        {opt.label} ({opt.priceLabel})
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              {selectedGuestOption && (
                                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-orange-100/70 border border-orange-200/70 text-xs">
                                  <span className="text-gray-700 font-medium">Ticket Price:</span>
                                  <span className="font-extrabold text-[#F25129]">
                                    {selectedGuestOption.label} • {selectedGuestOption.priceLabel}
                                  </span>
                                </div>
                              )}

                              <button
                                type="button"
                                onClick={handleAddCustomGuest}
                                disabled={isSubmitting || !newGuestName.trim()}
                                className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#F25129] to-[#FF5E36] hover:from-[#e0451f] hover:to-[#f0502a] shadow-md shadow-orange-500/20 disabled:opacity-50 transition-all flex items-center justify-center gap-1.5"
                              >
                                <span>Add Guest to Party</span>
                                {selectedGuestOption && (
                                  <span className="opacity-90">({selectedGuestOption.priceLabel})</span>
                                )}
                              </button>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>

                      {/* If any newly added companion is unpaid, show payment for that companion */}
                      {isPaidOnlineEvent && hasUnpaidGoingAttendees && (
                        <div className="pt-2 border-t border-gray-100">
                          <div className="flex items-center gap-2 mb-2.5">
                            <CreditCard className="w-4 h-4 text-[#F25129]" />
                            <label className="text-xs font-bold uppercase tracking-wider text-gray-700">
                              Additional Guest Payment ({unpaidTotalLabel})
                            </label>
                          </div>
                          <div ref={paymentSectionRef}>
                            <PaymentSection
                              supportAlreadyPaid={familySupportPaid}
                              event={event}
                              attendees={unpaidCompanionAttendees}
                              onPaymentComplete={async () => {
                                await refreshAttendees();
                                toast.success('Guest payment completed! Ticket updated 🎉');
                                openTicketAfterSuccess();
                              }}
                              onPaymentError={(err) => {
                                console.error('Payment error:', err);
                              }}
                            />
                          </div>
                        </div>
                      )}

                      {/* VIEW TICKET PASS CTA */}
                      {hasTicketPass(event) && (
                        <div className="pt-2 border-t border-gray-100">
                          <motion.button
                            data-testid="rsvp-submit-btn"
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            disabled={isSubmitting}
                            onClick={() => setShowAnimatedTicketModal(true)}
                            className="w-full flex items-center justify-center gap-2.5 py-4 px-4 sm:px-6 rounded-2xl font-extrabold text-sm sm:text-base text-white shadow-xl shadow-[#F25129]/25 hover:shadow-2xl hover:shadow-[#F25129]/35 bg-gradient-to-r from-[#F25129] via-[#FF5E36] to-[#FF9800] transition-all duration-300"
                          >
                            <Ticket className="w-5 h-5 shrink-0" />
                            <span className="whitespace-nowrap">
                              {ticketPassCount > 1 ? `View my tickets · ${ticketPassCount} passes` : 'View my ticket'} 🎟️
                            </span>
                          </motion.button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Need Help Footer */}
                <div className="pt-8 pb-2 text-center text-xs text-slate-500">
                  <p>
                    Have questions or need assistance with your booking? Contact us at{' '}
                    <a
                      href={`mailto:momsfitnessmojo@gmail.com?subject=${encodeURIComponent(`Assistance with RSVP for ${event?.title || 'Event'}`)}`}
                      className="font-bold text-[#F25129] hover:underline"
                    >
                      momsfitnessmojo@gmail.com
                    </a>
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Animated Ticket Reveal Modal */}
          {/* The pass only exists for a confirmed booking when card presentation is configured */}
          {showAnimatedTicketModal && event && isConfirmed && hasTicketPass(event) && (
            <AnimatedTicketModal
              isOpen={showAnimatedTicketModal}
              onClose={() => setShowAnimatedTicketModal(false)}
              mode="confirmed"
              event={{
                id: event.id,
                title: event.title,
                startAt: event.startAt,
                date: event.date,
                time: event.time,
                location: event.location,
                venueName: event.venueName,
                venueAddress: event.venueAddress,
                imageUrl: event.imageUrl,
                ticketTemplate: event.ticketTemplate,
                ticketCustomMessage: event.ticketCustomMessage,
                pricing: event.pricing,
              }}
              attendees={userPartyConfirmedAttendees.length > 0 ? userPartyConfirmedAttendees : userPartyGoingAttendees}
              attendeeName={getUserDisplayName(currentUser)}
            />
          )}
        </main>
      </div>
    </>
  );
};

export default RSVPPage;
