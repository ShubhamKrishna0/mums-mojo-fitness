import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Calendar,
  Download,
  RotateCcw,
  Share2,
  Check,
  Ticket,
  MailOpen,
  ShieldCheck,
  Slash,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import { listAttendees } from '../../services/attendeeService';
import { PaymentService } from '../../services/paymentService';
import { Attendee } from '../../types/attendee';
import { PaymentTransaction } from '../../types/payment';
import { TicketTemplateId } from '../../types';
import { getTicketTheme, TICKET_THEMES, TICKET_THEME_ORDER } from './ticket/ticketThemes';
import { TicketStage } from './ticket/TicketStage';
import { ThemeEmblem } from './ticket/TicketPass';
import { DiwaliOrnaments } from './ticket/DiwaliOrnaments';
import { GoldenSparkleBackdrop } from './ticket/GoldenSparkleBackdrop';
import { FoldingInvitationCard } from './ticket/FoldingInvitationCard';
import { TicketPaymentCard, PaymentBreakdownInfo } from './ticket/TicketPaymentCard';
import { PrintableTicketsSheet } from './ticket/PrintableTicketsSheet';
import { SavePassSheet } from './ticket/SavePassSheet';
import { PassImage, renderPassImages, shouldSavePassAsImage } from './ticket/ticketImage';
import { calculateNetAmount } from '../../utils/stripePricing';
import { TicketAttendee, googleCalendarUrl, holdsTicket, useTicketWidth, isDiwaliEvent, hasTicketPass } from './ticket/ticketUtils';

export type { TicketAttendee } from './ticket/ticketUtils';

export interface AnimatedTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: {
    id: string;
    title: string;
    startAt?: unknown;
    endAt?: unknown;
    date?: unknown;
    time?: string;
    location?: string;
    venueName?: string;
    venueAddress?: string;
    imageUrl?: string;
    isOnline?: boolean;
    ticketTemplate?: TicketTemplateId;
    ticketCustomMessage?: string;
    pricing?: {
      isFree?: boolean;
      adultPrice?: number;
      payThere?: boolean;
      requiresPayment?: boolean;
      eventSupportAmount?: number;
      eventSupportMode?: 'per_booking' | 'per_person';
      paymentMethod?: string;
      currency?: string;
    };
    maxAttendees?: number;
    currentAttendees?: number;
    attendingCount?: number;
    waitlistEnabled?: boolean;
    visibility?: 'public' | 'members';
    description?: string;
    subtitle?: string;
    cursiveQuote?: string;
    highlights?: (string | { title?: string; description?: string; icon?: string })[];
  } | null;
  attendeeName?: string;
  attendees?: TicketAttendee[];
  ticketNumber?: string;
  previewMode?: boolean;
  /** 'discover' for event card browsing (shows the Royal Invitation & Section to Add), 'confirmed' for post-purchase */
  mode?: 'discover' | 'confirmed';
  onTemplateChange?: (newTemplate: TicketTemplateId) => void;
  /** Always open on the Royal Invitation, even for members who already have a ticket */
  forceInvitation?: boolean;
  /** Called instead of showing the pass when the member turns out to have a ticket (e.g. go to the event page) */
  onBooked?: () => void;
  /** When true, eliminates transparent backdrop latency/fade on direct page visits */
  instantBackdrop?: boolean;
}

function getPriceInfo(pricing?: {
  isFree?: boolean;
  adultPrice?: number;
  payThere?: boolean;
  requiresPayment?: boolean;
  eventSupportAmount?: number;
  paymentMethod?: string;
}): { label: string; perSpotCents: number; isPaidOnline: boolean; isFree: boolean } {
  if (!pricing || pricing.isFree) return { label: 'Free', perSpotCents: 0, isPaidOnline: false, isFree: true };
  if (pricing.payThere) {
    const p = pricing.adultPrice || 0;
    return { label: p > 0 ? `$${(p / 100).toFixed(2)}` : 'Pay at Door', perSpotCents: p, isPaidOnline: false, isFree: false };
  }
  const baseCents = pricing.requiresPayment && pricing.adultPrice ? pricing.adultPrice : 0;
  // Invitation shows only the admission price; event support is added at checkout
  if (baseCents === 0) return { label: 'Free', perSpotCents: 0, isPaidOnline: false, isFree: true };
  const formatted = `$${(baseCents / 100).toFixed(baseCents % 100 === 0 ? 0 : 2)}`;
  return { label: formatted, perSpotCents: baseCents, isPaidOnline: pricing.paymentMethod !== 'zelle', isFree: false };
}

export const AnimatedTicketModal: React.FC<AnimatedTicketModalProps> = ({
  isOpen,
  onClose,
  event,
  attendeeName,
  attendees,
  ticketNumber,
  previewMode = false,
  mode = 'discover',
  onTemplateChange,
  forceInvitation = false,
  onBooked,
  instantBackdrop = false,
}) => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const theme = getTicketTheme(event?.ticketTemplate);
  const width = useTicketWidth(340, 40);
  const [playKey, setPlayKey] = useState(1);
  const [copied, setCopied] = useState(false);
  const [spotsCount, setSpotsCount] = useState(1);
  const [booking, setBooking] = useState<'unknown' | 'none' | 'going' | 'payment_pending' | 'waitlisted'>(
    !currentUser ? 'none' : 'unknown'
  );
  const [myAttendees, setMyAttendees] = useState<Attendee[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [activeTab, setActiveTab] = useState<'invitation' | 'pass'>('invitation');
  const [mobilePassView, setMobilePassView] = useState<'ticket' | 'payment'>('ticket');
  const [savedPasses, setSavedPasses] = useState<PassImage[] | null>(null);
  const [savingPass, setSavingPass] = useState(false);
  const ticketWidth = Math.min(315, width);

  const modalRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const savedPassesRef = useRef(savedPasses);
  savedPassesRef.current = savedPasses;

  // Compute pricing info
  const priceInfo = useMemo(() => getPriceInfo(event?.pricing), [event?.pricing]);

  // Compute spots left
  const spotsLeft = useMemo(() => {
    if (!event || event.maxAttendees === undefined || event.maxAttendees === null) return null;
    const taken = event.currentAttendees ?? event.attendingCount ?? 0;
    return Math.max(0, event.maxAttendees - taken);
  }, [event]);

  // Check attendee booking status and payment records for current logged-in user
  useEffect(() => {
    if (!event?.id) return;
    if (!currentUser?.id) {
      setBooking('none');
      setMyAttendees([]);
      setTransactions([]);
      return;
    }
    setBooking('unknown');
    let cancelled = false;
    listAttendees(event.id, currentUser.id)
      .then((list) => {
        if (cancelled) return;
        const mine = list.filter((a) => a.userId === currentUser.id);
        setMyAttendees(mine);

        const primary = mine.find((a) => a.attendeeType === 'primary' || a.relationship === 'self') || mine[0];
        if (!primary || primary.rsvpStatus === 'not-going') return setBooking('none');
        if (primary.rsvpStatus === 'waitlisted') return setBooking('waitlisted');
        if (primary.rsvpStatus !== 'going') return setBooking('none');

        const unpaid =
          priceInfo.isPaidOnline &&
          mine.some((a) => a.rsvpStatus === 'going' && a.paymentStatus !== 'paid' && !a.paymentTransactionId);
        setBooking(unpaid ? 'payment_pending' : 'going');
      })
      .catch(() => {
        if (!cancelled) {
          setBooking('none');
          setMyAttendees([]);
        }
      });

    PaymentService.getEventPaymentsByUser(event.id, currentUser.id)
      .then((txs) => {
        if (!cancelled) setTransactions(txs);
      })
      .catch((err) => {
        console.warn('Could not fetch user payments:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [event?.id, currentUser?.id, priceInfo.isPaidOnline]);

  const isConfirmed = booking === 'going' || mode === 'confirmed';

  // Derive party / attendees for the admission pass
  const party: TicketAttendee[] = useMemo(() => {
    if (attendees && attendees.length > 0) return attendees;
    if (myAttendees && myAttendees.length > 0) {
      const going = myAttendees.filter((a) => a.rsvpStatus === 'going');
      if (going.length > 0) {
        return going.map((a) => ({
          id: a.attendeeId || a.id,
          attendeeId: a.attendeeId || a.id,
          name: a.name,
          ageGroup: a.ageGroup,
          relationship: a.relationship,
          paymentStatus: a.paymentStatus,
          paymentTransactionId: a.paymentTransactionId,
          settledFree: a.settledFree,
          price: a.price,
        }));
      }
    }
    const name = attendeeName || currentUser?.displayName || currentUser?.name || 'Mojo Member';
    return [{ name, ageGroup: 'adult', relationship: 'self' }];
  }, [attendees, myAttendees, attendeeName, currentUser?.displayName, currentUser?.name]);

  // Only people who hold a ticket get a pass, a receipt line or a printed ticket. Unpaid guests are
  // paid for on the RSVP page and show up here once paid. The admin preview shows the design as is.
  const ticketHolders = useMemo(
    () => (previewMode ? party : party.filter((m) => holdsTicket(m, event?.pricing))),
    [previewMode, party, event?.pricing]
  );

  // Compute itemized payment breakdown for the CURRENT active reservation
  const paymentInfo = useMemo<PaymentBreakdownInfo>(() => {
    if (priceInfo.isFree || !isConfirmed || (booking === 'none' && mode !== 'confirmed')) {
      return {
        totalPaidCents: 0,
        subtotalCents: 0,
        supportCents: 0,
        stripeFeeCents: 0,
        currency: 'USD',
        transactionCount: 0,
      };
    }

    // Filter to active ticket holders in current party (unpaid guests are not on the receipt)
    const activeParty = ticketHolders.filter(
      (m) => m.rsvpStatus !== 'not-going' && m.rsvpStatus !== 'cancelled'
    );
    if (activeParty.length === 0) {
      return {
        totalPaidCents: 0,
        subtotalCents: 0,
        supportCents: 0,
        stripeFeeCents: 0,
        currency: 'USD',
        transactionCount: 0,
      };
    }

    // Receipt = the real charges: every paid transaction that covered someone still in this party.
    // A family can pay in several transactions (primary first, guests later), so they are summed.
    const activeIds = new Set(activeParty.map((m) => m.attendeeId || m.id).filter(Boolean) as string[]);
    const paidTxs = transactions.filter((t) =>
      (t.metadata?.paidAttendees || []).some((a) => activeIds.has(a.attendeeId))
    );

    if (paidTxs.length > 0) {
      let totalPaidCents = 0;
      let subtotalCents = 0;
      let supportCents = 0;
      for (const tx of paidTxs) {
        const lines = tx.metadata?.breakdown || [];
        const txTickets = lines.reduce((sum, l) => sum + (l.ticketPrice ?? l.price ?? 0), 0);
        const hasSupportData = lines.some((l) => typeof l.eventSupport === 'number');
        const txNet = tx.method === 'zelle' ? tx.amount : calculateNetAmount(tx.amount);
        const txSupport = hasSupportData
          ? lines.reduce((sum, l) => sum + (l.eventSupport || 0), 0)
          : Math.max(0, txNet - txTickets); // older transactions did not store support separately
        totalPaidCents += tx.amount;
        subtotalCents += txTickets;
        supportCents += txSupport;
      }
      const latest = paidTxs[0]; // getEventPaymentsByUser orders newest first
      return {
        totalPaidCents,
        subtotalCents,
        supportCents,
        stripeFeeCents: Math.max(0, totalPaidCents - subtotalCents - supportCents),
        currency: latest.currency || event?.pricing?.currency || 'USD',
        paymentMethod: latest.method || event?.pricing?.paymentMethod || 'stripe',
        transactionCount: paidTxs.length,
        lastPaidAt: latest.paidAt?.toDate?.() || latest.createdAt?.toDate?.() || null,
      };
    }

    // No transaction on record (e.g. still syncing): show what this party would be charged
    const estimate = PaymentService.calculatePaymentSummary(
      activeParty.map((m) => ({ ...m, attendeeId: m.attendeeId || m.id || '', rsvpStatus: 'going' })) as unknown as Attendee[],
      event?.pricing as any
    );
    return {
      totalPaidCents: estimate.totalAmount,
      subtotalCents: estimate.subtotalCents || 0,
      supportCents: estimate.eventSupportCents || 0,
      stripeFeeCents: estimate.stripeFeeCents || 0,
      currency: event?.pricing?.currency || 'USD',
      paymentMethod: event?.pricing?.paymentMethod || 'stripe',
      transactionCount: 0,
      lastPaidAt: null,
    };
  }, [priceInfo.isFree, isConfirmed, booking, transactions, ticketHolders, event?.pricing]);

  // Ticket holders who opened an event from a list go to the event page instead of a pop-up
  useEffect(() => {
    if (isOpen && onBooked && !forceInvitation && mode !== 'confirmed' && booking === 'going') onBooked();
  }, [isOpen, onBooked, forceInvitation, mode, booking]);

  // A booking cancelled while the pass is open closes the modal instead of replaying the invitation
  const prevBookingRef = useRef(booking);
  useEffect(() => {
    const wasGoing = prevBookingRef.current === 'going' || prevBookingRef.current === 'payment_pending';
    prevBookingRef.current = booking;
    if (isOpen && wasGoing && booking === 'none') onCloseRef.current();
  }, [booking, isOpen]);

  // Pick the view before paint once it is known (so the invitation never flashes before the pass for
  // someone who has already booked) and start its animation once per opening. The booking lookup
  // goes unknown -> known while the card is already playing; replaying on that restarted the unroll /
  // ticket reveal, which members saw as the card flashing twice. Only a different view or template replays.
  const playedViewRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!isOpen) {
      playedViewRef.current = null;
      setSavedPasses(null);
      return;
    }
    if (!(forceInvitation || mode === 'confirmed' || booking !== 'unknown')) return;
    const tab = !forceInvitation && (mode === 'confirmed' || booking === 'going') ? 'pass' : 'invitation';
    const view = `${tab}:${theme.id}`;
    if (playedViewRef.current === view) return;
    const isFirstRun = playedViewRef.current === null;
    playedViewRef.current = view;
    setActiveTab(tab);
    if (!isFirstRun) {
      setPlayKey((k) => k + 1);
    }
    setSpotsCount(1);
  }, [isOpen, mode, booking, theme.id, forceInvitation]);

  // Pass images live as object URLs while the save sheet is open
  useEffect(() => {
    if (!savedPasses) return;
    return () => savedPasses.forEach((p) => URL.revokeObjectURL(p.url));
  }, [savedPasses]);

  // Keyboard accessibility: Escape key & Focus Trap
  useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Focus close button on mount
    const timer = setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 60);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (savedPassesRef.current) setSavedPasses(null);
        else onCloseRef.current();
        return;
      }

      // Focus trap
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen]);

  const handleAddToCalendar = () => {
    if (!event) return;
    const details = `${event.ticketCustomMessage ? `${event.ticketCustomMessage}\n\n` : ''}Moms Fitness Mojo — where fitness meets friendship.`;
    window.open(googleCalendarUrl(event, details), '_blank', 'noopener');
  };

  // Phones save the pass as an image: window.print() is a no-op in iOS home-screen apps and in-app browsers
  const handleSavePass = async () => {
    if (!event || savingPass) return;
    if (!shouldSavePassAsImage()) {
      window.print();
      return;
    }
    setSavingPass(true);
    try {
      const passes = await renderPassImages({ theme, event, party: ticketHolders, note: event.ticketCustomMessage });
      if (passes.length === 0) toast.error('There is no paid pass to save yet');
      else setSavedPasses(passes);
    } catch (err) {
      console.error('Could not create the pass image:', err);
      toast.error('Could not create your pass image. Please take a screenshot instead.');
    } finally {
      setSavingPass(false);
    }
  };

  const handleShare = async () => {
    if (!event) return;
    const url = `${window.location.origin}/events/${event.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: event.title, text: `I'm going to ${event.title} — come with me!`, url });
        return;
      } catch {
        // fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Event link copied');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast.error('Could not copy the link');
    }
  };

  const handleAcceptInvitation = () => {
    if (!event) return;
    if (booking === 'going') {
      setActiveTab('pass');
      return;
    }
    onClose();
    navigate(`/events/${event.id}/rsvp`, { state: { requestedSpots: spotsCount } });
  };

  const handleViewFullDetails = () => {
    if (!event) return;
    onClose();
    navigate(`/events/${event.id}`, { state: { skipAutoInvitation: true } });
  };

  if (!event) return null;
  // If event has no card presentation (ticketTemplate === 'none' or not configured) and not in preview mode, do not display
  if (!previewMode && !hasTicketPass(event)) return null;
  // Wait until we know whether this member booked, then open straight into the right view
  const handingOff = !!onBooked && !forceInvitation && mode !== 'confirmed' && booking === 'going';
  const bookingKnown = forceInvitation || !currentUser || (!handingOff && (previewMode || mode === 'confirmed' || booking !== 'unknown'));
  const isDiwali = isDiwaliEvent(event) || theme.id === 'diwali_diya';
  // Royal Invitation and the Festival of Lights pass use the sparkling gold ground for Diwali
  const onGold = isDiwali && (activeTab === 'invitation' || theme.festiveDecor);
  const topChip = onGold
    ? 'bg-white/55 hover:bg-white/75 border border-[#4A1606]/15 text-[#4A1606]'
    : 'bg-white/10 hover:bg-white/20 border border-white/15 text-white';

  return createPortal(
    <>
      <AnimatePresence>
        {isOpen && (
        <motion.div
          key="animated-ticket-backdrop"
          initial={instantBackdrop ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          onClick={onClose}
          // No items-center here: content taller than the screen (the invitation stacked on a phone)
          // would overflow above the scroll start and its top could never be reached. Children use
          // my-auto instead, which centers only when there is room.
          className="fixed inset-0 z-[100] overflow-y-auto overflow-x-hidden overscroll-contain select-none flex justify-center p-3 sm:p-5"
        >
          {/* Backdrop: the Royal Invitation sits on sparkling gold with Diwali decor for Diwali;
              normal everyday events sit on their clean, theme-tailored ambient ground. */}
          <div className="fixed inset-0" style={{ background: onGold ? undefined : theme.backdrop }}>
            {onGold ? (
              <>
                <GoldenSparkleBackdrop />
                <DiwaliOrnaments tone="gold" />
              </>
            ) : (
              <>
                <div
                  className="absolute inset-0 pointer-events-none opacity-40 blur-3xl"
                  style={{
                    background: `radial-gradient(circle at 50% 30%, ${theme.glow || 'rgba(255,209,102,0.2)'} 0%, transparent 70%)`,
                  }}
                />
                {event.imageUrl && (
                  <img
                    src={event.imageUrl}
                    alt=""
                    className="w-full h-full object-cover scale-110 blur-3xl opacity-20 mix-blend-soft-light pointer-events-none"
                  />
                )}
              </>
            )}
          </div>

          {/* Screen Reader Live Region */}
          <div className="sr-only" aria-live="polite">
            {theme.name} celebration invitation for {event.title}. {priceInfo.isFree ? 'Free admission.' : priceInfo.label}.{' '}
            {spotsLeft !== null ? `${spotsLeft} spots available.` : ''}
          </div>

          {!bookingKnown ? (
            <div className={`relative my-auto flex flex-col items-center gap-3 ${onGold ? 'text-[#4A1606]' : 'text-[#FFF6E8]'}`} role="status" onClick={(e) => e.stopPropagation()}>
              <span className={`w-10 h-10 rounded-full border-4 animate-spin ${onGold ? 'border-[#8A5A12]/30 border-t-[#8A5A12]' : 'border-[#FFE3A1]/40 border-t-[#FFE3A1]'}`} />
              <span className="text-sm font-medium">Opening {event.title}…</span>
            </div>
          ) : (
          <motion.div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Event Invitation for ${event.title}`}
            onClick={(e) => e.stopPropagation()}
            initial={instantBackdrop ? false : { opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-4xl lg:max-w-5xl mx-auto my-auto flex flex-col items-center transition-all duration-300"
          >
            {/* Top Navigation & Status Bar */}
            <div className={`w-full flex items-center justify-between mb-3 sm:mb-4 ${onGold ? 'text-[#4A1606]' : 'text-white'}`}>
              {/* Left Brand Badge */}
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-md"
                  style={{ background: theme.accent, color: theme.dark ? '#7A2A0C' : '#fff' }}
                >
                  <ThemeEmblem theme={theme} className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <span className="text-sm font-bold truncate block">{event.title}</span>
                </div>
                {previewMode && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-300 text-slate-900 shrink-0">
                    Preview
                  </span>
                )}
              </div>

              {/* Center Toggle or Back Button */}
              {previewMode ? (
                <div className="hidden sm:flex items-center p-1 rounded-2xl bg-white/10 border border-white/15">
                  <button
                    type="button"
                    onClick={() => setActiveTab('invitation')}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition ${
                      activeTab === 'invitation'
                        ? 'bg-[#FFD778] text-slate-950 shadow-sm'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    <MailOpen className="w-3.5 h-3.5" />
                    <span>{isDiwali ? 'Royal Invitation' : 'Event Invitation'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('pass')}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition ${
                      activeTab === 'pass'
                        ? 'bg-[#FFD778] text-slate-950 shadow-sm'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    <Ticket className="w-3.5 h-3.5" />
                    <span>Admission Pass ({ticketHolders.length})</span>
                  </button>
                </div>
              ) : null}

              {/* Right Controls */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPlayKey((k) => k + 1)}
                  className={`w-9 h-9 rounded-full ${topChip} flex items-center justify-center transition shadow-sm`}
                  title="Replay reveal animation"
                  aria-label="Replay reveal animation"
                >
                  <RotateCcw className={`w-4 h-4 ${onGold ? 'text-brand-ink' : 'text-[#FFE3A1]'}`} />
                </button>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={onClose}
                  className={`w-9 h-9 rounded-full ${topChip} flex items-center justify-center transition shadow-sm`}
                  title="Close modal"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Mobile Back / Toggle Switcher (Preview Mode Only) */}
            {previewMode && (
              <div className="sm:hidden w-full flex items-center p-1 rounded-2xl bg-white/10 border border-white/15 mb-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('invitation')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-xs font-bold transition ${
                    activeTab === 'invitation'
                      ? 'bg-[#FFD778] text-slate-950 shadow-sm'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <MailOpen className="w-3.5 h-3.5" />
                  <span>{isDiwali ? 'Royal Invitation' : 'Event Invitation'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('pass')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-xs font-bold transition ${
                    activeTab === 'pass'
                      ? 'bg-[#FFD778] text-slate-950 shadow-sm'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <Ticket className="w-3.5 h-3.5" />
                  <span>Admission Pass ({ticketHolders.length})</span>
                </button>
              </div>
            )}

            {/* Admin template switcher (preview mode only) */}
            {previewMode && onTemplateChange && (
              <div className="w-full mb-4 p-1 rounded-2xl bg-white/10 border border-white/15 flex gap-1 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => onTemplateChange('none')}
                  className="relative flex-1 min-w-max px-3 py-2 rounded-xl text-xs font-semibold transition-colors text-white/75 hover:text-white hover:bg-white/10 flex items-center justify-center gap-1.5"
                  title="Remove card presentation & use normal event behavior"
                >
                  <Slash className="w-3.5 h-3.5 text-slate-300" />
                  <span>None (Standard)</span>
                </button>
                {TICKET_THEME_ORDER.map((id) => {
                  const t = TICKET_THEMES[id];
                  const active = theme.id === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onTemplateChange(id)}
                      className={`relative flex-1 min-w-max px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                        active ? 'text-slate-900' : 'text-white/75 hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span layoutId="preview-template-pill" className="absolute inset-0 rounded-xl bg-white" />
                      )}
                      <span className="relative inline-flex items-center gap-1.5">
                        <ThemeEmblem theme={t} className="w-3.5 h-3.5" />
                        {t.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* ===================================================================== */}
            {/* CONTENT STAGE: ROYAL INVITATION vs CONFIRMED ADMISSION PASS           */}
            {/* ===================================================================== */}
            {activeTab === 'invitation' ? (
              /* Royal 3D Folding Invitation Folio (Horizontal spread, zero vertical scroll!) */
              <div className="w-full flex items-center justify-center py-1">
                <FoldingInvitationCard
                  acceptLabel={booking === 'going' ? 'View my ticket' : undefined}
                  theme={theme}
                  event={event}
                  party={ticketHolders}
                  paymentInfo={paymentInfo}
                  priceInfo={priceInfo}
                  spotsLeft={spotsLeft}
                  spotsCount={spotsCount}
                  onSpotsChange={setSpotsCount}
                  onAcceptInvitation={handleAcceptInvitation}
                  onViewDetails={handleViewFullDetails}
                  isConfirmed={isConfirmed}
                  playKey={playKey}
                />
              </div>
            ) : (
              /* Confirmed Admission Pass & Payment Folio (Two-Panel Greeting Card Spread) */
              <div className="w-full flex flex-col items-center">
                {/* Mobile View Segmented Switcher (Pass vs Payment) */}
                <div className="md:hidden w-full flex items-center p-1 rounded-2xl bg-white/10 border border-white/15 mb-3 max-w-md">
                  <button
                    type="button"
                    onClick={() => setMobilePassView('ticket')}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition ${
                      mobilePassView === 'ticket'
                        ? 'bg-[#FFD778] text-slate-950 shadow-sm'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    <Ticket className="w-3.5 h-3.5" />
                    <span>
                      Admission Pass ({ticketHolders.length})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobilePassView('payment')}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition ${
                      mobilePassView === 'payment'
                        ? 'bg-[#FFD778] text-slate-950 shadow-sm'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Payment Receipt ({paymentInfo.totalPaidCents > 0 ? `$${(paymentInfo.totalPaidCents / 100).toFixed(2)}` : 'Free'})</span>
                  </button>
                </div>

                {/* Main Two-Panel Luxury Greeting Card Container */}
                <div
                  className="relative w-full rounded-[28px] overflow-hidden shadow-[0_25px_70px_rgba(110,28,6,0.45)] border border-[#FFD778]/45 p-4 sm:p-6 md:p-7"
                  style={{ background: theme.stage }}
                >
                  {/* Silk Grain & Ambient Top Glow */}
                  <div
                    aria-hidden
                    className="absolute inset-0 opacity-15 pointer-events-none"
                    style={{
                      backgroundImage:
                        "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.6 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
                    }}
                  />
                  <div
                    aria-hidden
                    className="absolute -top-24 inset-x-0 h-48 pointer-events-none blur-3xl opacity-35"
                    style={{ background: 'radial-gradient(ellipse at top, #f59e0b 0%, #b45309 50%, transparent 80%)' }}
                  />

                  {/* 2-Column Panoramic Greeting Card Grid */}
                  <div className="relative z-10 w-full grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 items-center md:divide-x md:divide-[#FFD778]/20">
                    
                    {/* LEFT WING: The Physical Admission Pass */}
                    <div className={`w-full flex flex-col items-center justify-center ${mobilePassView === 'payment' ? 'hidden md:flex' : 'flex'}`}>
                      <TicketStage
                        theme={theme}
                        event={event}
                        party={ticketHolders}
                        note={event.ticketCustomMessage}
                        playKey={playKey}
                        width={ticketWidth}
                        ticketNumber={ticketNumber}
                        isConfirmed={isConfirmed}
                      />

                      {/* On mobile, when viewing pass, show the 3 action buttons right below it */}
                      <div className="md:hidden w-full mt-3.5 grid grid-cols-3 gap-2" style={{ maxWidth: ticketWidth }}>
                        <button
                          type="button"
                          onClick={handleAddToCalendar}
                          className="py-2.5 px-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[11px] font-semibold flex flex-col items-center gap-1 transition"
                        >
                          <Calendar className="w-4 h-4 text-[#FFE3A1]" />
                          <span>Calendar</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSavePass}
                          disabled={savingPass}
                          className="py-2.5 px-2 rounded-xl text-[11px] font-semibold flex flex-col items-center gap-1 transition shadow-lg text-slate-950 font-bold disabled:opacity-70"
                          style={{ background: theme.accent }}
                        >
                          <Download className={`w-4 h-4 ${savingPass ? 'animate-pulse' : ''}`} />
                          <span>{savingPass ? 'Saving…' : 'Save pass'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleShare}
                          className="py-2.5 px-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[11px] font-semibold flex flex-col items-center gap-1 transition"
                        >
                          {copied ? <Check className="w-4 h-4 text-emerald-300" /> : <Share2 className="w-4 h-4 text-[#FFE3A1]" />}
                          <span>Invite</span>
                        </button>
                      </div>
                    </div>

                    {/* RIGHT WING: The Payment Receipt & Action Hub */}
                    <div className={`w-full flex flex-col justify-between space-y-4 md:pl-6 lg:pl-8 ${mobilePassView === 'ticket' ? 'hidden md:flex' : 'flex'}`}>
                      <TicketPaymentCard
                        eventId={event.id}
                        eventTitle={event.title}
                        party={ticketHolders}
                        paymentInfo={paymentInfo}
                        eventPricing={event.pricing}
                      />

                      {/* Confirmed Action Bar: Calendar, Save Pass, Invite */}
                      <div className="w-full grid grid-cols-3 gap-2.5">
                        <button
                          type="button"
                          onClick={handleAddToCalendar}
                          className="py-3 px-2 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold flex flex-col items-center gap-1 transition shadow-sm hover:scale-[1.02]"
                        >
                          <Calendar className="w-4 h-4 text-[#FFE3A1]" />
                          <span>Calendar</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSavePass}
                          disabled={savingPass}
                          className="py-3 px-2 rounded-2xl text-xs font-semibold flex flex-col items-center gap-1 transition shadow-lg text-slate-950 font-bold hover:scale-[1.02] disabled:opacity-70"
                          style={{ background: theme.accent }}
                        >
                          <Download className={`w-4 h-4 ${savingPass ? 'animate-pulse' : ''}`} />
                          <span>{savingPass ? 'Saving…' : 'Save pass'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleShare}
                          className="py-3 px-2 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold flex flex-col items-center gap-1 transition shadow-sm hover:scale-[1.02]"
                        >
                          {copied ? <Check className="w-4 h-4 text-emerald-300" /> : <Share2 className="w-4 h-4 text-[#FFE3A1]" />}
                          <span>Invite</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
    {isOpen && savedPasses && (
      <SavePassSheet passes={savedPasses} eventTitle={event.title} onClose={() => setSavedPasses(null)} />
    )}
    {isOpen && event && (
      <PrintableTicketsSheet
        theme={theme}
        event={event}
        party={ticketHolders}
        note={event.ticketCustomMessage}
      />
    )}
  </>,
  document.body
);
};

export default AnimatedTicketModal;
