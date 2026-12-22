import { collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { canMemberCancelBooking } from '../utils/cancellationPolicy';
import { AnimatedTicketModal } from '../components/events/AnimatedTicketModal';
import { hasTicketPass } from '../components/events/ticket/ticketUtils';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CalendarCheck,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Heart,
  Lock,
  Mail,
  MapPin,
  Play,
  Ticket,
  Printer,
  QrCode,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Users,
  Video,
  Globe,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useInView } from 'react-intersection-observer';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import CommentSection from '../components/common/CommentSection';
import { ReservationHelpMenu } from '../components/events/ReservationHelpMenu';
import TieredPricingDisplay from '../components/events/TieredPricingDisplay';
import { WaitlistStatus } from '../components/events/WaitlistStatus';
import { EventSeo } from '../components/seo/EventSeo';
import { db } from '../config/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useAttendees } from '../hooks/useAttendees';
import { EventDoc } from '../hooks/useEvents';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useUserFollows } from '../hooks/useUserFollows';
import { logAnalyticsEvent } from '../services/analyticsService';
import { subscribeToAllAttendees } from '../services/attendeeService';
import { SavedEventService } from '../services/savedEventService';
import { UserFollowService } from '../services/userFollowService';
import { Attendee, CreateAttendeeData } from '../types/attendee';
import { EventSocialProof } from '../types/follow';
import { downloadIcsFile, getGoogleCalendarUrl } from '../utils/calendarLinks';
import { safeFormat, safeToDate } from '../utils/dateUtils';
import { formatPriceCents, getEventPricingTiers, removeTypedPriceList } from '../utils/pricingTiers';
import { sanitizeEventDescription } from '../utils/markdownUtils';
import { eventCoverUrl, eventPhotoUrls } from '../utils/eventPhotos';
import { waitlistPlaceOf, waitlistQueue } from '../utils/waitlist';
import { seatStatus } from '../utils/eventCapacity';

export const EventDetailsPage: React.FC = () => {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser } = useAuth();
  const { followingIds, mutualIds } = useUserFollows(currentUser?.id);

  const [event, setEvent] = useState<EventDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'About' | 'Schedule' | 'What to Bring' | 'FAQs' | 'Community'>('About');

  // The Royal Invitation opens from its tile in the media strip or automatically on direct link
  const [showInvitation, setShowInvitation] = useState(false);
  const [isDirectAutoOpen, setIsDirectAutoOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const searchParams = new URLSearchParams(window.location.search);
    const skipParam = searchParams.get('invitation') === 'false';
    const skipState = (window.history?.state?.usr as any)?.skipAutoInvitation === true;
    return !skipParam && !skipState;
  });
  const hasAutoOpenedInvitationRef = useRef(false);

  // Dynamic similar events fetched directly from Firestore
  const [similarEvents, setSimilarEvents] = useState<EventDoc[]>([]);

  // Interactive Saved / Favorites State (persisted in Firestore)
  const [isSaved, setIsSaved] = useState(false);
  const [socialProof, setSocialProof] = useState<EventSocialProof | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Community-wide attendees (all users, for public confirmed members showcase & capacity)
  const [allEventAttendees, setAllEventAttendees] = useState<Attendee[]>([]);
  // Members-only events keep their attendee list from signed-out visitors (firestore.rules); the page then
  // shows the server-kept attendingCount instead of an empty list
  const [attendeeListHidden, setAttendeeListHidden] = useState(false);
  // Until the first snapshot arrives the list shows a placeholder and counts use the event's attendingCount
  const [attendeesLoaded, setAttendeesLoaded] = useState(false);

  useEffect(() => {
    setAllEventAttendees([]);
    setAttendeeListHidden(false);
    setAttendeesLoaded(false);
  }, [eventId]);

  // Public and open-to-all events let anyone read the list, so one subscription serves the whole visit.
  // Members-only and private events depend on who is signed in: subscribe again when the user changes.
  // (Resubscribing on every sign-in threw away the first listener before it delivered, so signed-in
  // visitors waited for two round trips.)
  const attendeeListViewer =
    attendeeListHidden || event?.visibility === 'members' || event?.visibility === 'private'
      ? currentUser?.id || 'signed-out'
      : 'anyone';

  useEffect(() => {
    if (!eventId) return;
    const unsubscribe = subscribeToAllAttendees(
      eventId,
      (fetchedAttendees) => {
        setAllEventAttendees(fetchedAttendees || []);
        setAttendeeListHidden(false);
        setAttendeesLoaded(true);
      },
      (error) => {
        if (error.code === 'permission-denied') {
          setAllEventAttendees([]);
          setAttendeeListHidden(true);
        }
        setAttendeesLoaded(true);
      }
    );
    return () => {
      unsubscribe();
    };
  }, [eventId, attendeeListViewer]);

  // Current user's own household attendees & RSVP logic
  const {
    attendees,
    bulkAddAttendees,
    removeAttendee,
    setAttendeeStatus,
    updateAttendee,
    refreshAttendees,
  } = useAttendees(eventId || '', currentUser?.id || '');

  // Modals & Popups
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [activeGalleryIndex, setActiveGalleryIndex] = useState(0);
  const [showPaymentDetailsModal, setShowPaymentDetailsModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showCalendarDropdown, setShowCalendarDropdown] = useState(false);
  const [showCancelConfirmModal, setShowCancelConfirmModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const loggedEventViewRef = useRef<string | null>(null);
  const calendarMenuRef = useRef<HTMLDivElement | null>(null);

  // lg+ shows the RSVP console in the sticky right column; below that it sits inside the content flow
  const isDesktopLayout = useMediaQuery('(min-width: 1024px)');
  // The mobile sticky bar repeats the console's price and button, so it hides while the console is on screen
  const { ref: rsvpConsoleRef, inView: rsvpConsoleInView } = useInView();

  // Track scroll position for mobile floating sticky RSVP bar
  const [showMobileStickyBar, setShowMobileStickyBar] = useState(false);
  useEffect(() => {
    const handleScroll = () => {
      setShowMobileStickyBar(window.scrollY > 400);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Fetch real social proof from user's following list (no fake data)
  useEffect(() => {
    let isCancelled = false;
    if (!currentUser?.id || !eventId || followingIds.size === 0) {
      setSocialProof(null);
      return;
    }

    UserFollowService.getFollowedAttendeesForEvent(eventId, Array.from(followingIds), mutualIds)
      .then((proof) => {
        if (!isCancelled) setSocialProof(proof);
      })
      .catch((err) => {
        console.warn('Error fetching followed attendees for event details:', err);
      });

    return () => {
      isCancelled = true;
    };
  }, [eventId, currentUser?.id, followingIds, mutualIds]);

  // Smooth scroll to sections when tabs are clicked
  // NOTE: The old "Hosted By" section was removed per product feedback —
  // the Attending card now moves up directly under the RSVP console.
  const scrollToSection = (tab: 'About' | 'Schedule' | 'What to Bring' | 'FAQs' | 'Community') => {
    setActiveTab(tab);
    const targetMap: Record<string, string> = {
      About: 'section-about',
      Schedule: 'section-schedule',
      'What to Bring': 'section-what-to-bring',
      FAQs: 'section-faqs',
      Community: 'section-community',
    };
    const targetId = targetMap[tab];
    if (targetId) {
      const el = document.getElementById(targetId);
      if (el) {
        const yOffset = -90;
        const y = el.getBoundingClientRect().top + window.pageYOffset + yOffset;
        window.scrollTo({ top: y, behavior: 'smooth' });
      }
    }
  };

  // Close calendar menu on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (calendarMenuRef.current && !calendarMenuRef.current.contains(e.target as Node)) {
        setShowCalendarDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Real-time Event Listener from Firestore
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
          const eventData = { id: eventSnap.id, ...eventSnap.data() } as EventDoc;
          
          const searchParams = new URLSearchParams(window.location.search);
          const skipParam = searchParams.get('invitation') === 'false';
          const skipState = (location.state as any)?.skipAutoInvitation === true;
          const shouldAutoOpen = hasTicketPass(eventData) && !skipParam && !skipState && !hasAutoOpenedInvitationRef.current;

          if (shouldAutoOpen) {
            hasAutoOpenedInvitationRef.current = true;
            setShowInvitation(true);
            setIsDirectAutoOpen(true);
          } else {
            setIsDirectAutoOpen(false);
          }

          setEvent(eventData);
          setError(null);
        } else {
          setError('Event not found');
          setIsDirectAutoOpen(false);
        }
        setLoading(false);
      },
      (err) => {
        console.error('Error fetching event:', err);
        setError('Failed to load event details');
        setIsDirectAutoOpen(false);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [eventId]);

  const similarEventIds = (event as unknown as { similarEventIds?: string[] } | null)?.similarEventIds;

  // Real-time query for Similar Events from Firestore (Mapped similar events with live fallback)
  useEffect(() => {
    if (!eventId) return;

    const isStrictlyUpcoming = (evData: any) => {
      const d = safeToDate(evData.startAt);
      if (!d) return false;
      // Allow events starting now or in the future (with 2 hour grace for active today events)
      return d.getTime() >= Date.now() - 2 * 60 * 60 * 1000;
    };

    const mappedIds: string[] = similarEventIds || [];
    let loadedMappedUpcoming: EventDoc[] = [];

    // Fetch specifically mapped similar live events
    const fetchMapped = async () => {
      if (mappedIds.length > 0) {
        try {
          const loaded: EventDoc[] = [];
          for (const simId of mappedIds) {
            if (simId === eventId) continue;
            const simDocSnap = await getDoc(doc(db, 'events', simId));
            if (simDocSnap.exists()) {
              const d = simDocSnap.data();
              if (d.status !== 'canceled' && d.status !== 'draft' && isStrictlyUpcoming(d)) {
                loaded.push({ id: simDocSnap.id, ...d } as EventDoc);
              }
            }
          }
          loadedMappedUpcoming = loaded;
          if (loaded.length >= 3) {
            setSimilarEvents(loaded.slice(0, 3));
            return;
          }
        } catch (simErr) {
          console.warn('Error loading mapped similar events:', simErr);
        }
      }

      // Query active live public events for fallback
      const eventsCol = collection(db, 'events');
      const q = query(eventsCol, where('visibility', 'in', ['public', 'truly_public']));
      const unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          const liveUpcomingList: EventDoc[] = [];
          snapshot.forEach((docSnap) => {
            if (docSnap.id !== eventId) {
              const d = docSnap.data();
              if (d.status !== 'canceled' && d.status !== 'draft' && isStrictlyUpcoming(d)) {
                liveUpcomingList.push({ id: docSnap.id, ...d } as EventDoc);
              }
            }
          });

          // Sort ascending so earliest upcoming events appear first
          liveUpcomingList.sort(
            (a, b) =>
              (safeToDate(a.startAt)?.getTime() || 0) -
              (safeToDate(b.startAt)?.getTime() || 0)
          );

          // Combine mapped upcoming with other live upcoming events (avoiding duplicates)
          const combined = [
            ...loadedMappedUpcoming,
            ...liveUpcomingList.filter(
              (ev) => !loadedMappedUpcoming.some((u) => u.id === ev.id)
            ),
          ];

          setSimilarEvents(combined.slice(0, 3));
        },
        (err) => {
          console.warn('Error fetching similar events:', err);
        }
      );
      return () => unsubscribe();
    };

    fetchMapped();
  }, [eventId, similarEventIds]);

  // Subscribe to Saved status for this event in Firestore
  useEffect(() => {
    if (!eventId) return;
    const unsub = SavedEventService.subscribeToSavedEvent(
      currentUser?.id,
      eventId,
      (saved) => setIsSaved(saved)
    );
    return () => unsub();
  }, [eventId, currentUser?.id]);

  // Analytics logging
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
        eventCategory: event.tags?.[0] || 'fitness',
        source: 'event_details_dynamic',
      },
    });
  }, [event?.id, event?.title, event?.tags, currentUser]);

  // Derived Values
  const startDate = useMemo(() => safeToDate(event?.startAt), [event?.startAt]);
  const endDate = useMemo(() => safeToDate(event?.endAt), [event?.endAt]);

  // Current primary user attendee record (prioritizing confirmed / paid record if multiple exist)
  const primaryAttendee = useMemo(() => {
    if (!currentUser) return null;
    const userRecords = attendees.filter((a) => a.userId === currentUser.id);
    if (userRecords.length === 0) return null;

    // 1. Highest priority: primary/self record that is 'going' and paid (or has payment transaction)
    const paidSelfGoing = userRecords.find(
      (a) => (a.attendeeType === 'primary' || a.relationship === 'self') &&
             a.rsvpStatus === 'going' &&
             (a.paymentStatus === 'paid' || Boolean(a.paymentTransactionId))
    );
    if (paidSelfGoing) return paidSelfGoing;

    // 2. Primary/self record that is 'going'
    const selfGoing = userRecords.find(
      (a) => (a.attendeeType === 'primary' || a.relationship === 'self') && a.rsvpStatus === 'going'
    );
    if (selfGoing) return selfGoing;

    // 3. Any record of user that is 'going' and paid
    const anyPaidGoing = userRecords.find(
      (a) => a.rsvpStatus === 'going' && (a.paymentStatus === 'paid' || Boolean(a.paymentTransactionId))
    );
    if (anyPaidGoing) return anyPaidGoing;

    // 4. Any record of user that is 'going'
    const anyGoing = userRecords.find((a) => a.rsvpStatus === 'going');
    if (anyGoing) return anyGoing;

    // 5. Fallback to primary/self
    const selfRecord = userRecords.find((a) => a.attendeeType === 'primary' || a.relationship === 'self');
    if (selfRecord) return selfRecord;

    return userRecords[0];
  }, [attendees, currentUser]);

  // Same rule as the RSVP page and firestore.rules: held (unpaid) bookings can always be cancelled;
  // once money is paid, only if the event allows cancellation. Admins and the creator are not limited.
  const canCancelReservation = useMemo(() => {
    if (!currentUser) return false;
    if (currentUser.role === 'admin' || event?.createdBy === currentUser.id) return true;
    return canMemberCancelBooking(event?.pricing, attendees.filter((a) => a.userId === currentUser.id));
  }, [currentUser, event?.createdBy, event?.pricing, attendees]);

  // Pricing Model Breakdown from Firestore (Actual base ticket & support fee without calculating Stripe fees upfront)
  const pricingInfo = useMemo(() => {
    const pricing = event?.pricing;
    const baseTicketCents = pricing?.adultPrice || 0;
    const eventSupportCents = pricing?.eventSupportAmount || 0;
    const totalNetCents = baseTicketCents + eventSupportCents;
    const isFree =
      !pricing ||
      pricing.isFree ||
      (!pricing.requiresPayment && !pricing.payThere && totalNetCents === 0);
    const isCashOnArrival = Boolean(pricing?.payThere);
    const isPaidOnline = Boolean(
      pricing?.requiresPayment || eventSupportCents > 0 || totalNetCents > 0
    ) && !isCashOnArrival && !isFree;

    const isStripe = isPaidOnline && pricing?.paymentMethod !== 'zelle';
    const isZelle = isPaidOnline && pricing?.paymentMethod === 'zelle';

    // Base actual dollars configured by admin (e.g. $25.00 admission, $5.00 support fee)
    const baseTicketDollars = (baseTicketCents / 100).toFixed(2);
    const eventSupportDollars = (eventSupportCents / 100).toFixed(2);
    const totalNetDollars = (totalNetCents / 100).toFixed(2);

    // Headline display amount: price per spot = admission + event support (processing fee is added at checkout)
    const displayPriceDollars = totalNetDollars;

    return {
      isFree,
      isCashOnArrival,
      isPaidOnline,
      isStripe,
      isZelle,
      baseTicketCents,
      baseTicketDollars,
      eventSupportCents,
      eventSupportDollars,
      hasExtraFee: eventSupportCents > 0,
      totalNetCents,
      totalNetDollars,
      adultPriceCents: totalNetCents,
      adultPriceDollars: displayPriceDollars,
      totalPayableDollars: totalNetDollars,
      currency: pricing?.currency || 'USD',
    };
  }, [event?.pricing]);

  // Admission per age group, only when the organizer set family pricing for this event
  const pricingTiers = useMemo(() => getEventPricingTiers(event?.pricing, event?.id), [event?.pricing, event?.id]);
  const hasTieredPricing = pricingInfo.isPaidOnline && pricingTiers.tiers.length > 0;

  // With the price grid on the page, a price list typed into the description would only repeat it
  const aboutText = useMemo(() => {
    const raw = hasTieredPricing ? removeTypedPriceList(event?.description || '') : event?.description || '';
    return sanitizeEventDescription(raw);
  }, [hasTieredPricing, event?.description]);

  const isUserRegistered = useMemo(() => {
    return Boolean(primaryAttendee && primaryAttendee.rsvpStatus === 'going');
  }, [primaryAttendee]);

  // This member's people on the waitlist of a full event, and their place in the queue (from the
  // attendee list already loaded; without it the place shows without a number)
  const myWaiting = useMemo(
    () => (currentUser ? attendees.filter((a) => a.userId === currentUser.id && a.rsvpStatus === 'waitlisted') : []),
    [attendees, currentUser]
  );
  const myWaitlistPlace = useMemo(
    () => (myWaiting.length ? waitlistPlaceOf(waitlistQueue(allEventAttendees), currentUser?.id) : null),
    [myWaiting.length, allEventAttendees, currentUser?.id]
  );

  const isUserPaid = useMemo(() => {
    if (!pricingInfo.isPaidOnline || pricingInfo.isCashOnArrival) return true;
    return primaryAttendee?.paymentStatus === 'paid' || Boolean(primaryAttendee?.paymentTransactionId);
  }, [pricingInfo.isPaidOnline, pricingInfo.isCashOnArrival, primaryAttendee]);

  // Check if user has submitted payment that is awaiting verification (e.g. Zelle)
  const isWaitingApproval = useMemo(() => {
    if (!currentUser || isUserPaid) return false;
    const userRecords = attendees.filter((a) => a.userId === currentUser.id && a.rsvpStatus === 'going');
    return userRecords.some((a) => a.paymentStatus === 'waiting_for_approval');
  }, [currentUser, isUserPaid, attendees]);

  // Check if previous payment attempt failed or was rejected
  const isPaymentFailed = useMemo(() => {
    if (!currentUser || isUserPaid || isWaitingApproval) return false;
    const userRecords = attendees.filter((a) => a.userId === currentUser.id && a.rsvpStatus === 'going');
    return userRecords.some((a) => a.paymentStatus === 'failed' || a.paymentStatus === 'rejected');
  }, [currentUser, isUserPaid, isWaitingApproval, attendees]);

  // Tagline / photo caption / FAQs. A tagline written as a question is really an FAQ (the form used to
  // sit these fields under the FAQ inputs), so it is shown in the FAQ section with its answer instead
  // of as the headline and photo caption.
  const eventContent = useMemo(() => {
    const subtitle = (event?.subtitle || '').trim();
    const quote = (event?.cursiveQuote || '').trim();
    const faqs = (event?.faqs || []).filter((f: any) => f?.question?.trim());
    const subtitleIsQuestion = subtitle.endsWith('?');
    const faqAnswers = new Set(faqs.map((f: any) => (f.answer || '').trim()));
    const displayFaqs = [...faqs];
    if (subtitleIsQuestion && !faqs.some((f: any) => f.question.trim() === subtitle)) {
      displayFaqs.push({ question: subtitle, answer: quote });
    }
    return {
      subtitle: subtitle && !subtitleIsQuestion ? subtitle : '',
      quote: quote && !subtitleIsQuestion && !faqAnswers.has(quote) ? quote : '',
      faqs: displayFaqs,
    };
  }, [event?.subtitle, event?.cursiveQuote, event?.faqs]);

  const [selectedPhoto, setSelectedPhoto] = useState(0);

  // Reset auto-open guard when viewing a different event
  useEffect(() => {
    hasAutoOpenedInvitationRef.current = false;
  }, [eventId]);

  // When visiting the event directly (e.g. from SMS or direct share link), automatically open the card animation
  useEffect(() => {
    if (!event) return;
    const searchParams = new URLSearchParams(location.search);
    const skipParam = searchParams.get('invitation') === 'false';
    const skipState = (location.state as any)?.skipAutoInvitation === true;

    if (hasTicketPass(event) && !skipParam && !skipState && !hasAutoOpenedInvitationRef.current) {
      hasAutoOpenedInvitationRef.current = true;
      setShowInvitation(true);
      setIsDirectAutoOpen(true);
    }
  }, [event, location.search, location.state]);

  // Confirmed attendees list (strictly dynamic from Firestore across all users)
  // Deduplicated by unique attendee identity so count and list always match 1:1
  const goingAttendees = useMemo(() => {
    const list = allEventAttendees.filter((a) => {
      if (a.rsvpStatus !== 'going') return false;
      if (pricingInfo.isPaidOnline) {
        return (
          a.paymentStatus === 'paid' ||
          Boolean(a.paymentTransactionId) ||
          a.settledFree === true ||
          a.price === 0
        );
      }
      return true;
    });

    const seen = new Set<string>();
    return list.filter((a) => {
      const key = a.userId
        ? `${a.userId}_${(a.name || '').trim().toLowerCase()}_${a.ageGroup || 'adult'}`
        : a.guestPhone
        ? `${a.guestPhone}_${(a.name || '').trim().toLowerCase()}_${a.ageGroup || 'adult'}`
        : a.attendeeId || a.id || (a.name || '').trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [allEventAttendees, pricingInfo.isPaidOnline]);

  // Capacity calculations — strictly confirmed/paid attendees count towards capacity.
  // max 0 means the event has no spot limit (spotsLeft is then null).
  const capacityInfo = useMemo(() => {
    const max = event?.maxAttendees && event.maxAttendees > 0 ? event.maxAttendees : 0;
    // Always prefer the client-side confirmed list length so the badge matches the visible list.
    // Fall back to the server counter while the list loads (instead of a flash of "0 going") and when it
    // is hidden (members-only event viewed by a non-member).
    const attending = attendeeListHidden || !attendeesLoaded
      ? Math.max(0, event?.attendingCount || 0)
      : goingAttendees.length;
    const spotsLeft = max > 0 ? Math.max(0, max - attending - (event?.reservedSeatCount || 0)) : null;
    return { max, attending, spotsLeft };
  }, [event?.maxAttendees, event?.attendingCount, event?.reservedSeatCount, attendeeListHidden, attendeesLoaded, goingAttendees]);

  // Sold out (server seat count, as event cards show it). A free event with a waitlist takes new RSVPs
  // onto the waitlist; otherwise there is nothing to book until a spot opens.
  const seats = seatStatus(event);
  const soldOutClosed = seats.soldOut && (pricingInfo.isPaidOnline || !seats.waitlistOpen);

  // The event's photos in their saved order; the first is the cover
  const galleryImages = useMemo(
    () => eventPhotoUrls({ imageUrl: event?.imageUrl, galleryImages: event?.galleryImages }),
    [event?.galleryImages, event?.imageUrl]
  );
  const bookingComplete = isUserRegistered && isUserPaid;
  const heroPhotoIndex = selectedPhoto;

  // Toggle Save / Favorite in Firestore
  const handleToggleSave = async () => {
    if (isSaving || !event?.id) return;
    setIsSaving(true);
    try {
      const nextSaved = await SavedEventService.toggleSaveEvent(currentUser?.id, event.id);
      setIsSaved(nextSaved);
      toast.success(nextSaved ? 'Saved to your favorite events! ❤️' : 'Removed from saved events');
    } catch {
      toast.error('Could not update saved status');
    } finally {
      setIsSaving(false);
    }
  };

  // Share Event handler
  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: event?.title || "Mom's Fitness Mojo Event",
          text: event?.description?.slice(0, 100) || 'Join me for this fitness event!',
          url,
        });
        return;
      } catch {
        // Fallback to modal
      }
    }
    setShowShareModal(true);
  };

  const copyEventUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      toast.success('Event link copied to clipboard!');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error('Failed to copy link');
    }
  };

  // Handle Cancel RSVP
  const handleConfirmCancelRsvp = async () => {
    if (!currentUser || !eventId) return;
    if (!canCancelReservation) {
      toast.error('This booking is non-refundable and cannot be cancelled.');
      setShowCancelConfirmModal(false);
      return;
    }
    setIsSubmitting(true);
    try {
      try {
        window.sessionStorage.removeItem(`locally_paid_${eventId}_${currentUser.id}`);
      } catch {}

      const allUserAttendees = attendees.filter((a) => a.userId === currentUser.id);

      // 1. Delete ALL attendee documents for this user and their family first. If this fails the
      //    reservation is still active, so we stop before marking any records as cancelled.
      await Promise.all(allUserAttendees.map((a) => removeAttendee(a.attendeeId || a.id)));

      // 2. Mark the RSVP document as cancelled with Stripe tracking & clear numeric values to 0
      try {
        const rsvpDocRef = doc(db, 'events', eventId, 'rsvps', currentUser.id);
        const rsvpSnap = await getDoc(rsvpDocRef);
        const transactionId = allUserAttendees.find((a) => a.paymentTransactionId)?.paymentTransactionId
          || (rsvpSnap.exists() ? rsvpSnap.data()?.paymentTransactionId : undefined);
        const existingPrevious = rsvpSnap.exists() ? (rsvpSnap.data()?.previousTransactions || []) : [];
        const newPrevious = (transactionId && !existingPrevious.some((p: any) => p.transactionId === transactionId))
          ? [...existingPrevious, { transactionId, cancelledAt: new Date().toISOString() }]
          : existingPrevious;

        await setDoc(rsvpDocRef, {
          eventId,
          status: 'cancelled',
          rsvpStatus: 'cancelled',
          currentPaidAmount: 0,
          totalPaidCents: 0,
          cancelledAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          userId: currentUser.id,
          userName: currentUser.displayName || `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || 'Member',
          userEmail: currentUser.email || '',
          paymentTransactionId: transactionId || null,
          previousTransactions: newPrevious,
        }, { merge: true });
      } catch (rsvpErr) {
        console.warn('Optional RSVP doc update note:', rsvpErr);
      }

      // 3. Mark active payment_transactions for this event & user as cancelled
      try {
        const txQuery = query(
          collection(db, 'payment_transactions'),
          where('eventId', '==', eventId),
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

      toast.success('Your reservation has been cancelled');
      setShowCancelConfirmModal(false);
      await refreshAttendees();
    } catch (err) {
      console.error('Failed to cancel reservation error:', err);
      toast.error('Failed to cancel reservation');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Join / RSVP
  const handleConfirmRsvp = async () => {
    if (!currentUser) {
      if (event?.visibility === 'truly_public') {
        navigate(`/events/${eventId}/guest-rsvp`);
        return;
      }
      toast.error('Please log in to RSVP for this event');
      navigate('/login');
      return;
    }

    if (currentUser.blockedFromRsvp) {
      toast.error('RSVP access is restricted for your account. Please contact Moms Fitness Mojo.');
      return;
    }

    // Already on the waitlist: show where they stand instead of booking a second time
    if (pricingInfo.isPaidOnline || myWaiting.length > 0) {
      navigate(`/events/${eventId}/rsvp`);
      return;
    }

    setIsSubmitting(true);
    try {
      // Said no before: that booking is switched back on rather than a second one added
      const declined = attendees.find(
        (a) => a.userId === currentUser.id && (a.attendeeType === 'primary' || a.relationship === 'self') && a.rsvpStatus === 'not-going'
      );
      const selfData: CreateAttendeeData = {
        eventId: eventId,
        userId: currentUser.id,
        attendeeType: 'primary',
        relationship: 'self',
        name: currentUser.displayName || `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || 'Member',
        ageGroup: 'adult',
        rsvpStatus: 'going',
        familyMemberId: null,
      };
      // A full event puts the RSVP on the waitlist (attendeeService checks the spots left)
      const waitlisted = declined
        ? (await updateAttendee(declined.attendeeId, { rsvpStatus: 'going' })) === 'waitlisted'
        : (await bulkAddAttendees([selfData])).waitlisted.length > 0;
      refreshAttendees();
      if (waitlisted) {
        toast("This event is full, so you're on the waitlist. You'll move up automatically if a spot opens.", { icon: '⏳', duration: 6000 });
        navigate(`/events/${eventId}/rsvp`);
      } else {
        toast.success("You're going! 🎉 Spot confirmed.");
        navigate(`/events/${eventId}/rsvp`, { state: { justBooked: true } });
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to complete RSVP');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#FFF8F5] via-[#FFF5F2] to-white flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-[#F25129] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm font-semibold text-slate-600">Loading event details...</p>
        </div>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#FFF8F5] via-[#FFF5F2] to-white flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-slate-200 text-center shadow-lg">
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-3" />
          <h2 className="text-xl font-bold text-slate-900 mb-2">Event Not Found</h2>
          <p className="text-sm text-slate-500 mb-6">{error || 'This event could not be located.'}</p>
          <button
            onClick={() => navigate('/events')}
            className="px-6 py-2.5 bg-[#F25129] text-white rounded-xl font-semibold text-sm hover:bg-[#d9421c] transition-colors"
          >
            Back to Events
          </button>
        </div>
      </div>
    );
  }

  // Title, meta, price and booking actions. Desktop keeps it in the sticky right column; below lg it
  // renders after About/Schedule so price and checkout are not buried under FAQs and the discussion.
  const rsvpConsole = (
    <div id="rsvp-console" ref={rsvpConsoleRef} className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-7 shadow-sm border border-slate-100 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <h1 className="min-w-0 text-xl sm:text-2xl md:text-3xl font-bold text-slate-900 tracking-tight leading-snug break-words [overflow-wrap:anywhere]">
          {event.title}
        </h1>
        {/* Help, then cancellation, under ⋯ (the only cancel entry on this page) */}
        {isUserRegistered && (
          <ReservationHelpMenu
            canCancel={canCancelReservation}
            onCancel={() => setShowCancelConfirmModal(true)}
            disabled={isSubmitting}
            className="-mr-2 -mt-1"
          />
        )}
      </div>
      {eventContent.subtitle && (
        <p className="text-slate-600 text-xs sm:text-sm mt-2 leading-relaxed break-words [overflow-wrap:anywhere]">{eventContent.subtitle}</p>
      )}

      {/* Meta Rows */}
      <div className="space-y-3 mt-5 pt-4 border-t border-slate-100 text-xs sm:text-sm text-slate-700">
        {/* Date & Time */}
        <div className="flex flex-wrap items-center gap-x-2.5 sm:gap-x-3 gap-y-1">
          <Calendar className="w-4 h-4 text-[#F25129] shrink-0" />
          <span>
            {startDate ? safeFormat(startDate, 'EEEE, MMM d, yyyy', 'Date TBD') : 'Date TBD'}
          </span>
          <span className="text-slate-300">•</span>
          <div className="flex items-center gap-1.5 text-slate-600">
            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              {startDate ? safeFormat(startDate, 'h:mm a', '') : ''}
              {endDate ? ` – ${safeFormat(endDate, 'h:mm a', '')}` : ''}
            </span>
          </div>
        </div>

        {/* Location / Zoom */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          <MapPin className="w-4 h-4 text-[#F25129] shrink-0" />
          <span className="truncate">
            {event.venueAddress || event.location || (event.isOnline ? 'Online Event (Zoom)' : 'Venue TBD')}
          </span>
        </div>

        {/* Capacity */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          <Users className="w-4 h-4 text-[#F25129] shrink-0" />
          <span>
            {capacityInfo.spotsLeft === null ? (
              `${capacityInfo.attending} attending`
            ) : seats.soldOut ? (
              <>
                <span className="font-bold text-rose-600">Sold out</span> • {capacityInfo.attending} of {capacityInfo.max} attending
                {seats.waitlistOpen && !pricingInfo.isPaidOnline ? ' • waitlist open' : ''}
              </>
            ) : (
              `${capacityInfo.attending} attending • ${capacityInfo.spotsLeft} spots left (of ${capacityInfo.max})`
            )}
            {seats.reserved > 0 && <span className="text-xs text-slate-500"> · {seats.reserved} temporarily reserved</span>}
          </span>
        </div>

        {/* Dynamic Price: one price, or admission per age group when family pricing was set */}
        <div className="flex flex-col gap-1.5 pt-2">
          <div className="flex flex-wrap items-baseline gap-2">
            {hasTieredPricing ? (
              <span className="text-sm font-bold text-slate-900">Tickets per person</span>
            ) : (
              <span className="text-2xl sm:text-3xl font-black text-slate-900">
                {pricingInfo.isFree ? 'Free' : `$${pricingInfo.adultPriceDollars}`}
              </span>
            )}
            {!pricingInfo.isFree && pricingInfo.isStripe && (
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                <CreditCard className="w-3 h-3" />
                <span>Card Payment</span>
              </span>
            )}
            {!pricingInfo.isFree && pricingInfo.isZelle && (
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                Zelle
              </span>
            )}
          </div>
          {hasTieredPricing && (
            <>
              <TieredPricingDisplay tiers={pricingTiers.tiers} className="mt-1" />
              {pricingTiers.supportCents > 0 && (
                <p className="text-xs text-slate-600 font-semibold">
                  + {formatPriceCents(pricingTiers.supportCents)} event support{' '}
                  {pricingTiers.supportMode === 'per_booking' ? 'per booking' : 'per paying guest'}
                </p>
              )}
            </>
          )}
          {!hasTieredPricing && !pricingInfo.isFree && pricingInfo.hasExtraFee && (
            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-1.5 font-semibold">
              <span>Admission: ${pricingInfo.baseTicketDollars}</span>
              <span className="text-slate-400">+</span>
              <span>Event Support: ${pricingInfo.eventSupportDollars}</span>
            </div>
          )}
          {!pricingInfo.isFree && pricingInfo.isStripe && (
            <p className="text-[11px] text-slate-400 font-medium">
              • Standard payment processing fee calculated at checkout
            </p>
          )}
        </div>
      </div>

      {/* Action Buttons Section */}
      <div className="mt-5 sm:mt-6 pt-2">
        {!isUserRegistered && myWaiting.length > 0 ? (
          /* The event was full: their place in the queue, and the RSVP page to see or leave it */
          <WaitlistStatus position={myWaitlistPlace?.position ?? null} names={myWaiting.map((a) => a.name)} paid={pricingInfo.isPaidOnline}>
            <button
              type="button"
              onClick={() => navigate(`/events/${event.id}/rsvp`)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 transition-colors"
            >
              View or leave the waitlist →
            </button>
          </WaitlistStatus>
        ) : isUserRegistered ? (
          <div className="space-y-3 sm:space-y-4">
            {myWaiting.length > 0 && (
              <WaitlistStatus othersOnly position={myWaitlistPlace?.position ?? null} names={myWaiting.map((a) => a.name)} paid={pricingInfo.isPaidOnline} />
            )}
            {/* Active Confirmed, Waiting Approval, Payment Failed, or Pending Badge */}
            {/* One status line + one action per state (this used to be repeated in a banner above) */}
            {isUserPaid ? (
              <>
                <div className="w-full py-3 px-4 bg-emerald-50 rounded-2xl flex items-center justify-center gap-2 text-emerald-800 font-bold text-xs sm:text-sm shadow-2xs border border-emerald-200">
                  <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 shrink-0" />
                  <span>Reservation Confirmed 🎉</span>
                </div>
                <button
                  onClick={() => {
                    if (hasTicketPass(event)) {
                      navigate(`/events/${event.id}/rsvp`, { state: { openTicket: true } });
                    } else {
                      navigate(`/events/${event.id}/rsvp`, { state: { activeTab: 'qr' } });
                    }
                  }}
                  className="w-full py-3.5 px-4 bg-gradient-to-r from-[#F25129] via-[#FF5E36] to-[#FF9800] text-white font-extrabold text-xs sm:text-sm rounded-2xl shadow-lg shadow-orange-500/25 hover:shadow-xl hover:scale-[1.02] active:scale-98 transition-all flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap overflow-hidden"
                >
                  {hasTicketPass(event) ? (
                    <>
                      <Ticket className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                      <span className="whitespace-nowrap">View my ticket →</span>
                    </>
                  ) : (
                    <>
                      <QrCode className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                      <span className="whitespace-nowrap">View RSVP & Check-in QR →</span>
                    </>
                  )}
                </button>
                <p className="text-center text-[11px] text-slate-500 font-medium">
                  {hasTicketPass(event)
                    ? 'Your pass, directions and help are all on your ticket.'
                    : 'Your RSVP details, check-in QR and directions are ready.'}
                </p>
              </>
            ) : isWaitingApproval ? (
              <>
                <div className="w-full py-3 px-4 bg-purple-50 rounded-2xl flex items-center justify-center gap-2 text-purple-800 font-bold text-xs sm:text-sm shadow-2xs border border-purple-200 text-center">
                  <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-purple-600 shrink-0" />
                  <span>Spot Held • Awaiting Admin Approval</span>
                </div>
                <button
                  onClick={() => navigate(`/events/${event.id}/rsvp`)}
                  className="w-full py-3.5 px-5 bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-extrabold text-sm rounded-2xl shadow-lg shadow-purple-500/25 hover:shadow-xl hover:scale-[1.02] active:scale-98 transition-all flex items-center justify-center gap-2"
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>View RSVP & Payment Status →</span>
                </button>
                <p className="text-center text-[11px] text-slate-500 font-medium">
                  Your payment was submitted and is awaiting organizer approval. Your spot is held.
                </p>
              </>
            ) : isPaymentFailed ? (
              <>
                <div className="w-full py-3 px-4 bg-rose-50 rounded-2xl flex items-center justify-center gap-2 text-rose-800 font-bold text-xs sm:text-sm shadow-2xs border border-rose-200 text-center">
                  <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5 text-rose-600 shrink-0" />
                  <span>Payment Issue • Action Required</span>
                </div>
                <button
                  onClick={() => navigate(`/events/${event.id}/rsvp`)}
                  className="w-full py-3.5 px-5 bg-gradient-to-r from-rose-600 to-[#F25129] text-white font-extrabold text-sm rounded-2xl shadow-lg shadow-rose-500/25 hover:shadow-xl hover:scale-[1.02] active:scale-98 transition-all flex items-center justify-center gap-2"
                >
                  <CreditCard className="w-4 h-4 shrink-0" />
                  <span>Retry Payment Now →</span>
                </button>
                <p className="text-center text-[11px] text-slate-500 font-medium">
                  Your previous payment attempt was not successful. Please retry payment to unlock your pass.
                </p>
              </>
            ) : (
              <>
                <div className="w-full py-3 px-4 bg-amber-50 rounded-2xl flex items-center justify-center gap-2 text-amber-800 font-bold text-xs sm:text-sm shadow-2xs border border-amber-200 text-center">
                  <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-amber-600 shrink-0" />
                  <span>Payment Pending • Complete to Confirm</span>
                </div>
                <button
                  onClick={() => navigate(`/events/${event.id}/rsvp`)}
                  className="w-full py-3.5 px-5 bg-gradient-to-r from-[#F25129] via-[#FF5E36] to-[#FF9800] text-white font-extrabold text-sm rounded-2xl shadow-lg shadow-orange-500/25 hover:shadow-xl hover:scale-[1.02] active:scale-98 transition-all flex items-center justify-center gap-2"
                >
                  <CreditCard className="w-4 h-4 shrink-0" />
                  <span>Complete Payment Now →</span>
                </button>
                <p className="text-center text-[11px] text-slate-500 font-medium">
                  Complete payment to confirm your spot and unlock your ticket pass.
                </p>
              </>
            )}

            {/* 3 Quick Action Buttons */}
            <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
              {/* Add to Calendar */}
              <div className="relative" ref={calendarMenuRef}>
                <button
                  onClick={() => setShowCalendarDropdown(!showCalendarDropdown)}
                  className="w-full h-full p-2 sm:p-2.5 rounded-xl sm:rounded-2xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 flex flex-col items-center justify-center gap-1 text-center transition-all group"
                >
                  <CalendarPlus className="w-4 h-4 text-slate-600 group-hover:text-[#F25129]" />
                  <span className="text-[10px] sm:text-[11px] font-semibold text-slate-700 leading-tight">
                    Add to Calendar ⌵
                  </span>
                </button>

                <AnimatePresence>
                  {showCalendarDropdown && (
                    <motion.div
                      initial={{ opacity: 0, y: -5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -5 }}
                      className="absolute left-0 bottom-full mb-2 w-48 bg-white rounded-2xl shadow-xl border border-slate-100 py-1.5 z-30 text-xs font-semibold text-slate-700"
                    >
                      <a
                        href={getGoogleCalendarUrl({
                          title: event.title,
                          description: event.description,
                          location: event.location || event.venueAddress || 'Online',
                          startAt: startDate || new Date(),
                          endAt: endDate || new Date(Date.now() + 7200000),
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setShowCalendarDropdown(false)}
                        className="flex items-center gap-2.5 px-4 py-2.5 hover:bg-orange-50 hover:text-[#F25129] transition-colors"
                      >
                        <Calendar className="w-4 h-4 text-[#F25129]" />
                        <span>Google Calendar</span>
                      </a>
                      <button
                        onClick={() => {
                          downloadIcsFile({
                            title: event.title,
                            description: event.description,
                            location: event.location || event.venueAddress || 'Online',
                            startAt: startDate || new Date(),
                            endAt: endDate || new Date(Date.now() + 7200000),
                          });
                          setShowCalendarDropdown(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2.5 hover:bg-orange-50 hover:text-[#F25129] text-left transition-colors"
                      >
                        <CalendarCheck className="w-4 h-4 text-emerald-600" />
                        <span>Apple / Outlook (.ics)</span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* View Pass & QR */}
              <button
                onClick={() => {
                  if (isWaitingApproval) {
                    toast('Payment verification is pending. View status on your RSVP page.', { icon: '⏳' });
                    navigate(`/events/${event.id}/rsvp`);
                    return;
                  }
                  if (!isUserPaid) {
                    toast.error('Please complete payment to view your ticket pass and QR code.');
                    navigate(`/events/${event.id}/rsvp`);
                    return;
                  }
                  navigate(`/events/${event.id}/rsvp`);
                }}
                className="p-2 sm:p-2.5 rounded-xl sm:rounded-2xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 flex flex-col items-center justify-center gap-1 text-center transition-all group"
              >
                {isUserPaid ? (
                  <QrCode className="w-4 h-4 text-slate-600 group-hover:text-[#F25129]" />
                ) : isWaitingApproval ? (
                  <Clock className="w-4 h-4 text-purple-600 group-hover:text-[#F25129]" />
                ) : (
                  <Lock className="w-4 h-4 text-amber-600 group-hover:text-[#F25129]" />
                )}
                <span className="text-[10px] sm:text-[11px] font-semibold text-slate-700 leading-tight">
                  {isUserPaid ? (
                    <>View Check-in<br />Pass & QR</>
                  ) : isWaitingApproval ? (
                    <>Pass Pending<br />Approval</>
                  ) : (
                    <>Ticket Pass<br />(Locked)</>
                  )}
                </span>
              </button>

              {/* Invite a Friend */}
              <button
                onClick={() => setShowShareModal(true)}
                className="p-2 sm:p-2.5 rounded-xl sm:rounded-2xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 flex flex-col items-center justify-center gap-1 text-center transition-all group"
              >
                <Users className="w-4 h-4 text-slate-600 group-hover:text-[#F25129]" />
                <span className="text-[10px] sm:text-[11px] font-semibold text-slate-700 leading-tight">
                  Invite a<br />Friend
                </span>
              </button>
            </div>
          </div>
        ) : (
          /* Unregistered RSVP State */
          <div className="space-y-4">
            <button
              onClick={handleConfirmRsvp}
              disabled={isSubmitting || soldOutClosed}
              className={`w-full py-3 sm:py-3.5 px-6 rounded-2xl font-bold text-xs sm:text-sm text-white shadow-md transition-all flex items-center justify-center gap-2 ${
                soldOutClosed
                  ? 'bg-slate-400 cursor-not-allowed'
                  : 'bg-gradient-to-r from-[#F25129] to-[#FF6B47] hover:from-[#d9421c] hover:to-[#e85532] hover:shadow-lg active:scale-98'
              }`}
            >
              {isSubmitting ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : soldOutClosed ? (
                <span>Sold out</span>
              ) : seats.soldOut ? (
                <span>Sold out · Join the waitlist</span>
              ) : pricingInfo.isPaidOnline ? (
                <>
                  <CreditCard className="w-4 h-4 shrink-0" />
                  {/* adultPriceDollars already includes support, so the split uses the admission price */}
                  <span>
                    {hasTieredPricing
                      ? 'Get Tickets'
                      : pricingInfo.hasExtraFee
                      ? `Get Tickets ($${pricingInfo.baseTicketDollars} + $${pricingInfo.eventSupportDollars} support)`
                      : `Get Tickets ($${pricingInfo.adultPriceDollars})`}
                  </span>
                </>
              ) : pricingInfo.isCashOnArrival ? (
                <>
                  <span>Reserve & Pay at Door (${pricingInfo.adultPriceDollars})</span>
                </>
              ) : (
                <>
                  <span>RSVP for Free 🎉</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Footer Security Badge */}
        <div className="flex items-center justify-center gap-1.5 text-slate-400 text-[11px] sm:text-xs mt-4">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span>
            {pricingInfo.isStripe
              ? '100% Secure checkout powered by Stripe'
              : pricingInfo.isZelle
              ? 'Payment processed directly via Zelle'
              : 'Secure event registration'}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={`min-h-screen bg-gradient-to-b from-[#FFF8F5] via-[#FFF5F2]/40 to-white text-slate-800 pb-20 overflow-x-hidden transition-opacity duration-300 ${
        showInvitation && isDirectAutoOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <EventSeo event={event} />

      {/* Main Page Container */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6">
        {/* Sub-header / Breadcrumb & Action Bar */}
        <div className="flex items-center justify-between py-2 mb-3 sm:mb-4">
          <button
            onClick={() => navigate('/events')}
            className="inline-flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors group"
          >
            <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 group-hover:-translate-x-0.5 transition-transform" />
            <span>Back to Events</span>
          </button>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 shadow-2xs transition-all active:scale-95"
            >
              <Share2 className="w-3.5 h-3.5 text-slate-500" />
              <span>Share</span>
            </button>

            <button
              onClick={handleToggleSave}
              disabled={isSaving}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium border shadow-2xs transition-all active:scale-95 ${
                isSaved
                  ? 'bg-rose-50 text-rose-600 border-rose-200 hover:bg-rose-100'
                  : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isSaved ? 'fill-rose-500 text-rose-500' : 'text-slate-500'}`} />
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </button>
          </div>
        </div>

        {/* 2-Column Responsive Cockpit Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start min-w-0">
          {/* ======================================================== */}
          {/* LEFT COLUMN: Media Hero, Gallery, Tabs & Information    */}
          {/* ======================================================== */}
          <div className="lg:col-span-7 xl:col-span-7 min-w-0 space-y-4 sm:space-y-6">
            {/* Cinematic Hero Card: the selected photo */}
            <div
              onClick={() => {
                if (galleryImages.length > 0) {
                  setActiveGalleryIndex(heroPhotoIndex);
                  setShowGalleryModal(true);
                }
              }}
              className={`relative rounded-2xl sm:rounded-3xl overflow-hidden shadow-md bg-slate-950 aspect-[16/10] group ${
                galleryImages.length > 0 ? 'cursor-pointer' : ''
              }`}
            >
              <img
                src={galleryImages[heroPhotoIndex] || event.imageUrl || 'https://images.unsplash.com/photo-1518611012118-696072aa579a?w=800&auto=format&fit=crop&q=80'}
                alt={event.title}
                className="w-full h-full object-cover object-center group-hover:scale-102 transition-transform duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/35 pointer-events-none" />

              {/* Top-Left Visibility Badge */}
              <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-10 flex items-center gap-2 flex-wrap">
                {event.visibility === 'members' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-0.5 sm:py-1 rounded-full text-[11px] sm:text-xs font-bold bg-amber-500/90 text-white shadow-sm backdrop-blur-sm border border-amber-300/40">
                    <Users className="w-3.5 h-3.5 text-white" />
                    Members Only
                  </span>
                )}
              </div>

              {/* Top-Right Favorite Heart Button */}
              <div className="absolute top-3 right-3 sm:top-4 sm:right-4 z-10">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleSave();
                  }}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/90 backdrop-blur-md flex items-center justify-center text-rose-500 hover:scale-110 active:scale-95 shadow transition-all"
                  title="Favorite this event"
                >
                  <Heart className={`w-4 h-4 sm:w-5 sm:h-5 ${isSaved ? 'fill-rose-500 text-rose-500' : 'text-rose-400'}`} />
                </button>
              </div>

              {/* Bottom-Right: after payment the ticket is the next step */}
              {bookingComplete && (
                <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 z-20">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (hasTicketPass(event)) {
                        navigate(`/events/${event.id}/rsvp`, { state: { openTicket: true } });
                      } else {
                        navigate(`/events/${event.id}/rsvp`, { state: { activeTab: 'qr' } });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 bg-white/90 hover:bg-white backdrop-blur-md text-slate-900 px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-full text-xs sm:text-sm font-semibold border border-white/60 shadow-lg transition-all hover:scale-105 active:scale-95"
                  >
                    {hasTicketPass(event) ? (
                      <>
                        <Ticket className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand" />
                        <span>View my ticket</span>
                      </>
                    ) : (
                      <>
                        <QrCode className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600" />
                        <span>View RSVP & QR</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Center Overlay Pill Button: Watch Preview (dynamic video URL) */}
              {event.previewVideoUrl && (
                <div className="absolute inset-0 flex items-center justify-center z-10">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowVideoModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 sm:gap-2 bg-black/65 hover:bg-black/80 backdrop-blur-md text-white px-4 py-2 sm:px-5 sm:py-2.5 rounded-full text-xs sm:text-sm font-semibold tracking-wide border border-white/25 shadow-xl transition-all hover:scale-105 active:scale-95"
                  >
                    <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-white text-white" />
                    <span>Watch Preview</span>
                  </button>
                </div>
              )}

              {/* Bottom-Left Overlay: Dynamic Cursive Handwritten Quote from Firestore */}
              {eventContent.quote && (
                <div className="absolute bottom-3 left-3 sm:bottom-4 sm:left-5 z-10 pointer-events-none max-w-[48%] sm:max-w-[55%]">
                  <p className="font-handwriting text-white text-base sm:text-xl md:text-2xl leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] whitespace-pre-line">
                    {eventContent.quote}
                  </p>
                </div>
              )}


            </div>

            {/* Media strip: the Invitation (opens with its scroll animation) when ticket pass is active, and event photos */}
            {(
              <div className="grid grid-cols-5 gap-2 sm:gap-3">
                {hasTicketPass(event) && (
                  <button
                    type="button"
                    onClick={() => setShowInvitation(true)}
                    className="relative rounded-xl sm:rounded-2xl overflow-hidden aspect-[4/3] group shadow-2xs border border-amber-200 hover:ring-2 hover:ring-brand/60 transition-all"
                    style={{ background: 'radial-gradient(120% 90% at 50% 45%, #FFF3C4 0%, #F6D77A 30%, #E6B64A 60%, #C9912C 100%)' }}
                    aria-label="Open the Event Invitation"
                    title="Open the Event Invitation"
                  >
                    {/* A tiny unrolled scroll: card between two rollers */}
                    <span className="absolute inset-y-[14%] left-[16%] w-[5%] rounded-sm bg-gradient-to-r from-[#5A2A0A] via-[#B98547] to-[#5A2A0A]" />
                    <span className="absolute inset-y-[14%] right-[16%] w-[5%] rounded-sm bg-gradient-to-r from-[#5A2A0A] via-[#B98547] to-[#5A2A0A]" />
                    <span className="absolute inset-y-[18%] inset-x-[21%] rounded-sm bg-gradient-to-br from-[#F7934F] via-[#E4572E] to-[#9E2E14] shadow-md flex flex-col items-center justify-center gap-0.5 group-hover:scale-105 transition-transform">
                      <Mail className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#FFE3A1]" />
                      <span className="font-['Playfair_Display',serif] text-[9px] sm:text-[11px] font-bold text-[#FFF6E8] leading-tight text-center px-1">
                        Invitation
                      </span>
                    </span>
                  </button>
                )}
                {galleryImages.slice(0, hasTicketPass(event) ? 4 : 5).map((img, idx) => {
                  const maxTiles = hasTicketPass(event) ? 4 : 5;
                  const isLast = idx === maxTiles - 1 && galleryImages.length > maxTiles;
                  const isSelected = heroPhotoIndex === idx;
                  return (
                    <button
                      type="button"
                      key={idx}
                      onClick={() => {
                        if (isLast) {
                          setActiveGalleryIndex(idx);
                          setShowGalleryModal(true);
                        } else {
                          setSelectedPhoto(idx);
                        }
                      }}
                      aria-pressed={isSelected}
                      className={`relative rounded-xl sm:rounded-2xl overflow-hidden aspect-[4/3] group shadow-2xs border border-slate-100 transition-all bg-slate-100 ${
                        isSelected ? 'ring-2 ring-offset-2 ring-brand' : 'hover:ring-2 hover:ring-brand/60'
                      }`}
                    >
                      <img
                        src={img}
                        alt={`Photo ${idx + 1}`}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {isLast && (
                        <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] flex items-center justify-center text-white text-xs sm:text-sm font-bold gap-1 transition-colors group-hover:bg-black/70">
                          <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-white text-white" />
                          <span>+{galleryImages.length - (maxTiles - 1)} more</span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Section Navigation Tabs Strip (Dynamically displays only existing sections) */}
            <div className="border-b border-slate-200/90 pt-1 sticky top-14 sm:top-16 z-20 bg-white/95 backdrop-blur-md">
              <nav className="flex items-center gap-4 sm:gap-6 overflow-x-auto no-scrollbar scroll-smooth">
                {(['About', ...(event?.schedule && event.schedule.length > 0 ? ['Schedule'] : []), ...(event?.whatToBring && event.whatToBring.length > 0 ? ['What to Bring'] : []), ...(eventContent.faqs.length > 0 ? ['FAQs'] : []), 'Community'] as Array<'About' | 'Schedule' | 'What to Bring' | 'FAQs' | 'Community'>).map((tab) => {
                  const isActive = activeTab === tab;
                  return (
                    <button
                      key={tab}
                      onClick={() => scrollToSection(tab)}
                      className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-semibold whitespace-nowrap relative transition-colors ${
                        isActive ? 'text-[#F25129]' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab}
                      {isActive && (
                        <motion.div
                          layoutId="activeTabUnderline"
                          className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#F25129] rounded-full"
                        />
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Section Tab Content */}
            <div className="space-y-6 sm:space-y-8 pt-1 min-w-0">
              {/* "About This Event" Section */}
              <div id="section-about" className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-2.5 sm:mb-3">About This Event</h2>
                <div className="text-slate-700 text-sm md:text-base leading-relaxed mb-4 break-words [overflow-wrap:anywhere] [word-break:break-word]">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      p: ({ node, ...props }) => (
                        <p className="mb-4 last:mb-0 leading-relaxed text-slate-700" {...props} />
                      ),
                      strong: ({ node, ...props }) => (
                        <strong className="font-bold text-slate-900" {...props} />
                      ),
                      em: ({ node, ...props }) => (
                        <em className="italic text-slate-700" {...props} />
                      ),
                      ul: ({ node, ...props }) => (
                        <ul className="list-disc pl-5 mb-4 space-y-2 text-slate-700 marker:text-orange-500" {...props} />
                      ),
                      ol: ({ node, ...props }) => (
                        <ol className="list-decimal pl-5 mb-4 space-y-2 text-slate-700 marker:text-orange-500 font-medium" {...props} />
                      ),
                      li: ({ node, ...props }) => (
                        <li className="pl-1 leading-relaxed font-normal text-slate-700" {...props} />
                      ),
                      h1: ({ node, ...props }) => (
                        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-6 mb-3 first:mt-0 tracking-tight" {...props} />
                      ),
                      h2: ({ node, ...props }) => (
                        <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-5 mb-2.5 first:mt-0 tracking-tight" {...props} />
                      ),
                      h3: ({ node, ...props }) => (
                        <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-4 mb-2 first:mt-0 tracking-tight" {...props} />
                      ),
                      a: ({ node, ...props }) => (
                        <a
                          className="text-[#F25129] font-medium underline underline-offset-2 hover:text-[#d9421c] transition-colors"
                          target="_blank"
                          rel="noopener noreferrer"
                          {...props}
                        />
                      ),
                      blockquote: ({ node, ...props }) => (
                        <blockquote className="border-l-4 border-orange-400 pl-4 py-2 my-4 text-slate-600 italic bg-orange-50/70 rounded-r-xl" {...props} />
                      ),
                      hr: ({ node, ...props }) => (
                        <hr className="my-6 border-slate-200" {...props} />
                      ),
                    }}
                  >
                    {aboutText}
                  </ReactMarkdown>
                </div>

                {/* Dynamic Feature Highlights from Firestore */}
                {event.highlights && event.highlights.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 mt-4 sm:mt-6">
                    {event.highlights.map((h, idx) => (
                      <div
                        key={idx}
                        className="p-3 sm:p-3.5 rounded-2xl bg-orange-50/50 border border-orange-100/80 flex items-center gap-2.5 sm:gap-3"
                      >
                        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-orange-100 flex items-center justify-center text-[#F25129] text-base shrink-0">
                          {h.icon}
                        </div>
                        <span className="text-xs sm:text-sm font-semibold text-slate-800 leading-tight">
                          {h.title}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Dynamic "Event Schedule" Section from Firestore */}
              {event.schedule && event.schedule.length > 0 && (
                <div id="section-schedule" className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-4">Event Schedule</h2>
                  <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-orange-200">
                    {event.schedule.map((item, idx) => (
                      <div key={idx} className="relative flex items-start gap-4">
                        <span className="absolute -left-6 top-1.5 w-3.5 h-3.5 rounded-full border-2 border-[#F25129] bg-white ring-4 ring-[#FFF5F2]" />
                        <div className="min-w-32 sm:min-w-36 text-xs sm:text-sm font-semibold text-slate-700 shrink-0">
                          {item.time}
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-xs sm:text-sm font-bold text-slate-900 break-words [overflow-wrap:anywhere]">{item.title}</h4>
                          {item.description && (
                            <p className="text-xs text-slate-500 mt-0.5 break-words [overflow-wrap:anywhere]">{item.description}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Phones and tablets: price and booking follow About/Schedule instead of sitting below the discussion */}
              {!isDesktopLayout && rsvpConsole}

              {/* Dynamic "What to Bring" Section from Firestore */}
              {event.whatToBring && event.whatToBring.length > 0 && (
                <div id="section-what-to-bring">
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-4">What to Bring</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3">
                    {event.whatToBring.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-100 shadow-2xs flex flex-col justify-between"
                      >
                        <div className="text-xl mb-2">{item.icon}</div>
                        <div>
                          <h4 className="text-xs font-bold text-slate-900">{item.name}</h4>
                          <p className="text-[11px] text-slate-500 mt-0.5">{item.note}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Dynamic "Frequently Asked Questions" Section from Firestore */}
              {eventContent.faqs.length > 0 && (
                <div id="section-faqs" className="pt-2 min-w-0">
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-3.5">
                    Frequently Asked Questions
                  </h2>
                  <div className="space-y-2.5">
                    {eventContent.faqs.map((faq: any, idx: number) => (
                      <details
                        key={idx}
                        className="group rounded-2xl bg-white border border-slate-100 shadow-2xs overflow-hidden transition-all"
                      >
                        <summary className="flex items-center justify-between p-3.5 sm:p-4 font-bold text-xs sm:text-sm text-slate-800 cursor-pointer list-none select-none hover:text-[#F25129] transition-colors">
                          <span className="break-words [overflow-wrap:anywhere] pr-2">{faq.question}</span>
                          <span className="w-5 h-5 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 group-open:rotate-180 group-open:bg-orange-100 group-open:text-[#F25129] transition-transform shrink-0 ml-2 text-xs">
                            ▼
                          </span>
                        </summary>
                        <div className="px-3.5 pb-3.5 sm:px-4 sm:pb-4 text-xs sm:text-sm text-slate-600 leading-relaxed border-t border-slate-50 pt-2.5 break-words [overflow-wrap:anywhere]">
                          {faq.answer}
                        </div>
                      </details>
                    ))}
                  </div>
                </div>
              )}

              {/* Community Discussion Section */}
              <div id="section-community" className={activeTab === 'Community' ? 'pt-4' : 'pt-2'}>
                <CommentSection
                  targetType="event"
                  targetId={event.id}
                  title="Community Discussion"
                  className="border-none shadow-none p-0"
                />
              </div>
            </div>
          </div>

          {/* ======================================================== */}
          {/* RIGHT COLUMN: RSVP Console (lg+), Attendees, Location    */}
          {/* (Hosted By section removed — Attending card moves up)    */}
          {/* ======================================================== */}
          <div className="lg:col-span-5 xl:col-span-5 min-w-0 space-y-4 sm:space-y-6 lg:sticky lg:top-20">
            {isDesktopLayout && rsvpConsole}

            {/* Confirmed Paid Attendees Showcase (Visible to Everyone) */}
            <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-100 flex flex-col">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-orange-50 text-[#F25129] flex items-center justify-center font-bold shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
                      <span>Confirmed Members</span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {capacityInfo.attending} Going
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Verified members attending
                    </p>
                  </div>
                </div>
              </div>

              {!attendeesLoaded ? (
                /* Loading: placeholder rows instead of "Be the first to confirm!" */
                <div className="space-y-2.5" aria-busy="true" aria-label="Loading confirmed members">
                  {Array.from({ length: Math.min(3, Math.max(1, event?.attendingCount || 1)) }).map((_, idx) => (
                    <div key={idx} className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 animate-pulse">
                      <div className="w-9 h-9 rounded-full bg-slate-100 shrink-0" />
                      <div className="flex-1 space-y-1.5">
                        <div className="h-3 w-32 rounded bg-slate-100" />
                        <div className="h-2.5 w-24 rounded bg-slate-100" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : goingAttendees.length > 0 ? (
                <div className="max-h-80 sm:max-h-96 overflow-y-auto pr-1 space-y-2.5 [scrollbar-width:thin]">
                  {goingAttendees.map((member, idx) => {
                    const initials = (member.name || 'M')
                      .split(' ')
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase();
                    const avatarColors = [
                      'bg-orange-100 text-[#F25129]',
                      'bg-amber-100 text-amber-800',
                      'bg-emerald-100 text-emerald-800',
                      'bg-purple-100 text-purple-800',
                      'bg-rose-100 text-rose-800',
                      'bg-blue-100 text-blue-800',
                    ];
                    const colorClass = avatarColors[idx % avatarColors.length];

                    return (
                      <div
                        key={`side-${member.attendeeId || member.id || idx}`}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50/70 border border-slate-100 hover:bg-slate-50 transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-[11px] shrink-0 shadow-2xs ${colorClass}`}
                          >
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-xs font-bold text-slate-900 truncate">{member.name}</h4>
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                              <span className="capitalize">
                                {member.relationship === 'self' || member.attendeeType === 'primary'
                                  ? 'Member'
                                  : member.relationship === 'child'
                                  ? 'Child'
                                  : 'Family'}
                              </span>
                              <span>•</span>
                              <span className="text-emerald-600 font-semibold inline-flex items-center gap-0.5">
                                <Check className="w-2.5 h-2.5 stroke-[3]" /> Confirmed
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : attendeeListHidden ? (
                /* Members-only event viewed by someone who may not see the attendee list */
                <div className="flex-1 flex flex-col items-center justify-center p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center">
                  <Lock className="w-5 h-5 text-slate-400 mx-auto mb-1" />
                  <p className="text-xs font-bold text-slate-700">
                    {currentUser ? 'Only members can see who is going' : 'Sign in to see who is going'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {capacityInfo.attending > 0
                      ? `${capacityInfo.attending} ${capacityInfo.attending === 1 ? 'member has' : 'members have'} confirmed so far.`
                      : 'Be the first to confirm your spot.'}
                  </p>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center">
                  <Sparkles className="w-5 h-5 text-amber-400 mx-auto mb-1" />
                  <p className="text-xs font-bold text-slate-700">Be the first to confirm!</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Reserve your spot above to lead the attendee list.
                  </p>
                </div>
              )}
            </div>

            {/* Followed Connections Attending (Private to User's Network) */}
            {socialProof?.hasFollowedAttendees && (
              <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-100">
                <div className="flex items-center justify-between mb-3.5">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#F25129]" />
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                      Connections Attending ({socialProof.followedAttendees.length})
                    </h3>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {socialProof.followedAttendees.map((conn) => (
                    <div key={conn.userId} className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {conn.photoURL ? (
                          <img
                            src={conn.photoURL}
                            alt={conn.displayName}
                            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover shrink-0 ring-1 ring-slate-100"
                          />
                        ) : (
                          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-orange-100 text-[#F25129] flex items-center justify-center font-bold text-xs shrink-0">
                            {conn.displayName?.[0]?.toUpperCase() || 'M'}
                          </div>
                        )}
                        <div className="min-w-0">
                          <h4 className="text-xs sm:text-sm font-bold text-slate-900 truncate">{conn.displayName}</h4>
                          {conn.isMutual ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-full border border-amber-200/60">
                              <Sparkles className="w-2.5 h-2.5 text-amber-500" /> Mutual Connection
                            </span>
                          ) : (
                            <p className="text-[10px] sm:text-[11px] text-slate-500">Following</p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Dynamic "Event Location" Card */}
            <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-100">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 mb-3.5">Event Location</h3>
              {event.isOnline ? (
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#2D8CFF] text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Video className="w-4 h-4 sm:w-5 sm:h-5 fill-white" />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900">Online Event (Zoom)</h4>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                      {isUserRegistered && event.zoomLink
                        ? `Zoom Link: ${event.zoomLink}`
                        : 'Zoom link will be shared via email after registration.'}
                    </p>
                    <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-600 mt-2 font-medium">
                      <span>🌐</span>
                      <span>You can join from anywhere!</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <MapPin className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                      {event.venueName || event.location || 'Venue Location'}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                      {event.venueAddress || event.location || 'Address provided upon RSVP'}
                    </p>
                    {(event.venueAddress || event.location) && (
                      <a
                        href={`https://maps.google.com/?q=${encodeURIComponent(event.venueAddress || event.location || '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-[#F25129] hover:underline mt-2"
                      >
                        <span>View on Google Maps</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Organizer Support Card */}
            <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-sm border border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-orange-50 text-[#F25129] flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900">Have questions?</h4>
                  <p className="text-[11px] text-slate-500 truncate">Contact the organizers</p>
                </div>
              </div>
              <a
                href={`mailto:momsfitnessmojo@gmail.com?subject=${encodeURIComponent(`Question regarding ${event.title}`)}`}
                className="shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-50 hover:bg-[#F25129] hover:text-white text-slate-700 transition-all border border-slate-200 hover:border-[#F25129]"
              >
                Email us
              </a>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* BOTTOM FULL-WIDTH SECTION: Dynamic Similar Events & CTA  */}
        {/* ======================================================== */}
        <div className="mt-10 sm:mt-14 pt-6 sm:pt-8 border-t border-slate-200/80">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left: Dynamic Similar Events directly from Firestore */}
            <div className="lg:col-span-8 space-y-4">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">Similar Events You Might Like</h2>
              {similarEvents.length === 0 ? (
                <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-100 p-6 sm:p-8 text-center flex flex-col items-center justify-center space-y-2.5">
                  <span className="text-2xl">✨</span>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    More Events Coming Soon!
                  </h3>
                  <p className="text-xs text-slate-500 max-w-sm">
                    We're actively scheduling more exciting gatherings and workouts for moms. Check out our upcoming calendar!
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
                  {similarEvents.map((sim) => {
                    const simDate = safeToDate(sim.startAt);
                    const simPrice = sim.pricing;
                    const simIsFree = !simPrice || simPrice.isFree;
                    const simIsCash = Boolean(simPrice?.payThere);
                    const simPriceStr = simIsFree
                      ? 'Free'
                      : simIsCash
                      ? 'Pay There'
                      : simPrice?.adultPrice
                      ? `$${(simPrice.adultPrice / 100).toFixed(2)}`
                      : 'Free';

                    return (
                      <div
                        key={sim.id}
                        onClick={() => {
                          navigate(`/events/${sim.id}`);
                          window.scrollTo(0, 0);
                        }}
                        className="bg-white rounded-2xl sm:rounded-3xl overflow-hidden border border-slate-100 shadow-2xs hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between"
                      >
                        <div className="relative aspect-[16/10] overflow-hidden bg-slate-100">
                          <img
                            src={eventCoverUrl(sim) || 'https://images.unsplash.com/photo-1518611012118-696072aa579a?w=800&auto=format&fit=crop&q=80'}
                            alt={sim.title}
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1518611012118-696072aa579a?w=800&auto=format&fit=crop&q=80';
                            }}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              SavedEventService.toggleSaveEvent(currentUser?.id, sim.id).then((s) => {
                                toast.success(s ? 'Event saved!' : 'Removed from saved');
                              });
                            }}
                            className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-white/90 backdrop-blur-md flex items-center justify-center text-rose-500 shadow-xs active:scale-90 transition-transform"
                          >
                            <Heart className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between">
                          <div>
                            <h4 className="font-bold text-slate-900 text-xs sm:text-sm line-clamp-1 group-hover:text-[#F25129] transition-colors">
                              {sim.title}
                            </h4>
                            <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{simDate ? safeFormat(simDate, 'MMM d, yyyy • h:mm a') : 'Date TBD'}</span>
                            </p>
                          </div>
                          <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-50 text-[11px]">
                            <span className="text-slate-500">
                              👥 {sim.attendingCount || 0} / {sim.maxAttendees || 30} spots
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold ${
                                simIsFree
                                  ? 'bg-slate-100 text-slate-700'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {simIsFree ? '🎉 Free' : simIsCash ? '💵 Pay There' : `💳 ${simPriceStr}`}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Promotional Community CTA Card from Firestore backend */}
            <div className="lg:col-span-4 bg-gradient-to-br from-[#FFF2EC] via-[#FFEBE0] to-[#FFE2D4] rounded-2xl sm:rounded-3xl p-5 sm:p-7 border border-orange-100/90 flex flex-col justify-between shadow-2xs relative overflow-hidden">
              <div>
                <div className="flex items-center gap-2 mb-2.5 sm:mb-3 text-base sm:text-lg">
                  <span>🔔</span>
                  <span>🫶</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-snug">
                  {event.promoCard?.title || 'Fitness. Friendship. A Stronger You.'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed">
                  {event.promoCard?.subtitle || 'Join a community of amazing moms today.'}
                </p>
                <div className="mt-4 sm:mt-5">
                  <button
                    onClick={() => {
                      navigate('/events');
                      window.scrollTo(0, 0);
                    }}
                    className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-2xl bg-[#F25129] hover:bg-[#d9421c] text-white font-semibold text-xs sm:text-sm shadow-sm transition-all active:scale-95"
                  >
                    <span>{event.promoCard?.buttonText || 'Explore More Events'}</span>
                    <span>→</span>
                  </button>
                </div>
              </div>

              {/* Handwritten Cursive Signature Quote */}
              <div className="mt-6 sm:mt-8 text-right">
                <p className="font-handwriting text-rose-500/80 text-lg sm:text-2xl leading-none whitespace-pre-line">
                  {event.promoCard?.cursiveQuote || 'Stronger Moms\nBrighter Tomorrows ♡'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* MODAL 1: Dynamic Video Preview Modal                     */}
      {/* ======================================================== */}
      <AnimatePresence>
        {showVideoModal && event.previewVideoUrl && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-3xl bg-slate-950 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl border border-white/10"
            >
              <div className="flex items-center justify-between p-3.5 sm:p-4 border-b border-white/10 text-white">
                <div className="flex items-center gap-2">
                  <Play className="w-4 h-4 text-[#F25129] fill-[#F25129]" />
                  <h3 className="font-bold text-xs sm:text-sm truncate">{event.title} - Preview</h3>
                </div>
                <button
                  onClick={() => setShowVideoModal(false)}
                  className="p-1 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="aspect-video w-full bg-black relative flex items-center justify-center">
                <video
                  src={event.previewVideoUrl}
                  controls
                  autoPlay
                  className="w-full h-full object-contain"
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ======================================================== */}
      {/* MODAL 2: Media Gallery Lightbox Modal                    */}
      {/* ======================================================== */}
      <AnimatePresence>
        {/* Invitation window (scroll animation), opened from the media strip */}
        {hasTicketPass(event) && (
          <AnimatedTicketModal
            event={event as any}
            isOpen={showInvitation}
            onClose={() => {
              setShowInvitation(false);
              setIsDirectAutoOpen(false);
            }}
            mode="discover"
            forceInvitation
            instantBackdrop={isDirectAutoOpen}
          />
        )}

        {showGalleryModal && galleryImages.length > 0 && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-4xl bg-slate-950 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
            >
              <div className="flex items-center justify-between p-3.5 sm:p-4 text-white border-b border-white/10">
                <span className="text-xs font-semibold text-slate-300">
                  Photo {activeGalleryIndex + 1} of {galleryImages.length}
                </span>
                <button
                  onClick={() => setShowGalleryModal(false)}
                  className="p-1 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 min-h-[280px] sm:min-h-[350px] relative flex items-center justify-center p-3 sm:p-4">
                <img
                  src={galleryImages[activeGalleryIndex]}
                  alt="Gallery view"
                  className="max-h-[60vh] max-w-full object-contain rounded-xl"
                />
              </div>
              {/* Thumbnail carousel (only shown when multiple images exist) */}
              {galleryImages.length > 1 && (
                <div className="p-3 sm:p-4 bg-black/40 flex items-center justify-center gap-2 overflow-x-auto no-scrollbar">
                  {galleryImages.map((img, i) => (
                    <button
                      key={i}
                      onClick={() => setActiveGalleryIndex(i)}
                      className={`w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden shrink-0 border-2 transition-all ${
                        activeGalleryIndex === i
                          ? 'border-[#F25129] scale-105'
                          : 'border-transparent opacity-60 hover:opacity-100'
                      }`}
                    >
                      <img src={img} alt="thumb" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ======================================================== */}
      {/* MODAL 3: Dynamic Payment Details / Receipt Modal         */}
      {/* ======================================================== */}
      <AnimatePresence>
        {showPaymentDetailsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-slate-100"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <h3 className="font-bold text-slate-900 text-base">Payment Receipt</h3>
                </div>
                <button
                  onClick={() => setShowPaymentDetailsModal(false)}
                  className="p-1 rounded-full text-slate-400 hover:text-slate-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="py-4 space-y-3 text-xs sm:text-sm">
                <div className="flex justify-between text-slate-500">
                  <span>Transaction ID</span>
                  <span className="font-mono font-medium text-slate-800">
                    MFM-{event.id.slice(0, 4).toUpperCase()}-{(primaryAttendee?.attendeeId || primaryAttendee?.id)?.slice(0, 5) || 'REG'}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Event</span>
                  <span className="font-medium text-slate-800 text-right truncate max-w-[60%]">
                    {event.title}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Date & Time</span>
                  <span className="font-medium text-slate-800">
                    {startDate ? safeFormat(startDate, 'MMM d, yyyy') : 'Date TBD'}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Attendee</span>
                  <span className="font-medium text-slate-800">
                    {currentUser?.displayName || currentUser?.firstName || 'Member'} (Adult)
                  </span>
                </div>
                {pricingInfo.baseTicketCents > 0 && (
                  <div className="flex justify-between text-slate-500">
                    <span>Admission Ticket</span>
                    <span className="font-medium text-slate-800">
                      ${pricingInfo.baseTicketDollars}
                    </span>
                  </div>
                )}
                {pricingInfo.eventSupportCents > 0 && (
                  <div className="flex justify-between text-slate-500">
                    <span>Event Support (Community Fee)</span>
                    <span className="font-medium text-slate-800">
                      ${pricingInfo.eventSupportDollars}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-500">
                  <span>Payment Method</span>
                  <span className="font-medium text-slate-800 flex items-center gap-1">
                    <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                    <span>
                      {pricingInfo.isPaidOnline
                        ? pricingInfo.isStripe
                          ? 'Card (via Stripe)'
                          : 'Zelle'
                        : pricingInfo.isCashOnArrival
                        ? 'Cash at Venue'
                        : 'Free Admission'}
                    </span>
                  </span>
                </div>
                <div className="pt-3 border-t border-slate-100 flex justify-between font-bold text-base text-slate-900">
                  <span>Price per Spot</span>
                  <span className="text-emerald-600">
                    {pricingInfo.isFree ? '$0.00' : `$${pricingInfo.adultPriceDollars}`}
                  </span>
                </div>
              </div>

              <div className="flex gap-2 pt-3 border-t border-slate-100">
                <button
                  onClick={() => window.print()}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Receipt</span>
                </button>
                <button
                  onClick={() => setShowPaymentDetailsModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-[#F25129] text-white text-xs font-semibold hover:bg-[#d9421c] transition-colors"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ======================================================== */}
      {/* MODAL 5: Share Event Modal                               */}
      {/* ======================================================== */}
      <AnimatePresence>
        {showShareModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-slate-100 relative"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-[#F25129]" />
                  <h3 className="font-bold text-slate-900 text-base">Invite a Friend</h3>
                </div>
                <button
                  onClick={() => setShowShareModal(false)}
                  className="p-1 rounded-full text-slate-400 hover:text-slate-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-xs text-slate-500 mt-3">
                Share this fitness session with friends and workout buddies!
              </p>

              <div className="mt-4 flex items-center gap-2 p-2 bg-slate-50 rounded-2xl border border-slate-200">
                <input
                  type="text"
                  readOnly
                  value={window.location.href}
                  className="flex-1 bg-transparent text-xs text-slate-700 outline-none px-2 select-all"
                />
                <button
                  onClick={copyEventUrl}
                  className="px-3.5 py-1.5 rounded-xl bg-[#F25129] text-white text-xs font-semibold hover:bg-[#d9421c] transition-colors flex items-center gap-1.5 shrink-0"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              {/* Social share options */}
              <div className="mt-4 grid grid-cols-2 gap-2">
                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`Check out this event: ${event.title} - ${window.location.href}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors flex items-center justify-center gap-2"
                >
                  <span>💬 WhatsApp</span>
                </a>
                <a
                  href={`mailto:?subject=${encodeURIComponent(event.title)}&body=${encodeURIComponent(`Join me at this event: ${window.location.href}`)}`}
                  className="p-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 transition-colors flex items-center justify-center gap-2"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email</span>
                </a>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ======================================================== */}
      {/* MODAL 6: Cancel RSVP Confirmation Modal                  */}
      {/* ======================================================== */}
      <AnimatePresence>
        {showCancelConfirmModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm bg-white rounded-3xl p-6 text-center shadow-2xl border border-slate-100"
            >
              <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center mx-auto mb-3">
                <Trash2 className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-slate-900 text-base">Cancel Reservation?</h3>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Are you sure you want to cancel your spot for {event.title}? Your spot will be released to others.
              </p>
              <div className="mt-5 flex gap-2">
                <button
                  onClick={() => setShowCancelConfirmModal(false)}
                  className="flex-1 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
                >
                  Keep Spot
                </button>
                <button
                  onClick={handleConfirmCancelRsvp}
                  disabled={isSubmitting}
                  className="flex-1 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-colors"
                >
                  {isSubmitting ? 'Canceling...' : 'Yes, Cancel'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ======================================================== */}
      {/* MOBILE FLOATING STICKY RSVP BAR                          */}
      {/* Visible only on mobile screens when scrolled down        */}
      {/* ======================================================== */}
      <AnimatePresence>
        {showMobileStickyBar && !rsvpConsoleInView && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(0,0,0,0.1)] flex items-center justify-between gap-3"
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-slate-900 truncate">{event.title}</p>
              <p className="text-[11px] font-extrabold text-[#F25129] truncate">
                {pricingInfo.isFree
                  ? 'Free Admission'
                  : hasTieredPricing
                  ? pricingTiers.summary
                  : `$${pricingInfo.totalPayableDollars}`}
              </p>
            </div>
            <div className="shrink-0">
              {isUserRegistered ? (
                <button
                  onClick={() => navigate(`/events/${event.id}/rsvp`)}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#F25129] to-[#FF5E36] text-white font-bold text-xs flex items-center gap-1.5 shadow-md active:scale-95 transition-transform"
                >
                  {isUserPaid ? (
                    <>
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>View Ticket</span>
                    </>
                  ) : isWaitingApproval ? (
                    <>
                      <Clock className="w-3.5 h-3.5" />
                      <span>View Status</span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Pay Now</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  onClick={handleConfirmRsvp}
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F25129] to-[#FF6B47] text-white font-bold text-xs shadow-md active:scale-95 flex items-center gap-1.5 transition-transform"
                >
                  <span>{pricingInfo.isFree ? 'RSVP for Free 🎉' : 'Get Tickets'}</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default EventDetailsPage;
