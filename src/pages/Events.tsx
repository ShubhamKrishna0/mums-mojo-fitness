import { AnimatePresence, motion } from 'framer-motion';
import {
  Calendar,
  ChevronDown,
  Clock,
  Grid,
  Heart,
  MapPin,
  Search,
  Tag,
  Users,
  Video,
  Globe,
  Plus,
  X,
  Check,
  Ticket,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { useDebounce } from 'use-debounce';
import CreateEventModal from '../components/events/CreateEventModal';
import { EditEventsContentModal } from '../components/events/EditEventsContentModal';
import EventCalendar from '../components/events/EventCalendar';
import EventList from '../components/events/EventList';
import { PastEventModal } from '../components/events/PastEventModal';
import { EventsListSeo } from '../components/seo/EventsListSeo';
import { useAuth } from '../contexts/AuthContext';
import { EventDoc, useEvents } from '../hooks/useEvents';
import { useRealTimeEvents } from '../hooks/useRealTimeEvents';
import { useAttendees } from '../hooks/useAttendees';
import { EventDeletionService } from '../services/eventDeletionService';
import {
  DEFAULT_EVENTS_PAGE_CONTENT,
  EventsPageContent,
  getCachedEventsPageContent,
  subscribeToEventsPageContent,
} from '../services/siteContentService';
import { safeFormat, safeToDate } from '../utils/dateUtils';
import { getPerSpotPrice } from '../utils/stripePricing';
import { stripMarkdownToPlainText } from '../utils/markdownUtils';
import { AnimatedTicketModal } from '../components/events/AnimatedTicketModal';
import { EventCoverImage } from '../components/events/EventCoverImage';
import { SoldOutStamp } from '../components/events/SoldOutStamp';
import { seatStatus } from '../utils/eventCapacity';
import { eventCoverUrl } from '../utils/eventPhotos';
import { hasTicketPass } from '../components/events/ticket/ticketUtils';
import { StorageImage } from '../components/ui/StorageImage';

type QuickFilter = 'all' | 'week' | 'month' | 'online' | 'in_person' | 'free' | 'paid';

export const Events: React.FC = () => {
  const { currentUser } = useAuth();
  const navigate = useNavigate();

  const { upcomingEvents, pastEvents, loading } = useEvents({ includeGuestTeasers: true });

  // Real-time events
  const { events: realTimeEvents } = useRealTimeEvents({
    enableNotifications: false,
    enableRealTimeUpdates: true,
    userId: currentUser?.id,
    isApproved: currentUser ? currentUser.status === 'approved' || !currentUser.status : false,
  });

  const [activeTab, setActiveTab] = useState<'upcoming' | 'past'>('upcoming');
  const [viewMode, setViewMode] = useState<'grid' | 'calendar' | 'list'>('grid');
  const [showModal, setShowModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventDoc | null>(null);

  // Open the festive Royal Invitation modal for visitors / unconfirmed members when ticket design is active.
  // When marked 'none' (or no ticket design), route normally to the event details page.
  const [invitationEvent, setInvitationEvent] = useState<EventDoc | null>(null);
  const openEvent = (ev: EventDoc) => {
    if (activeTab === 'past' || !hasTicketPass(ev)) {
      navigate(`/events/${ev.id}`);
      return;
    }
    setInvitationEvent(ev);
  };

  // Search & Filters
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch] = useDebounce(searchInput, 250);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [sortBy, setSortBy] = useState<'date' | 'title' | 'location' | 'popularity'>('date');
  const [deletedEventIds, setDeletedEventIds] = useState<Set<string>>(new Set());

  // Past event modal & Calendar modals
  const [selectedPastEvent, setSelectedPastEvent] = useState<EventDoc | null>(null);
  const [showPastEventModal, setShowPastEventModal] = useState(false);

  // Dynamic Site Content for Events Page
  // Start from this device's copy of the saved content; the hero photo waits for it (or for Firestore)
  // so the stock default photo never flashes before the admin's photo
  const [pageContent, setPageContent] = useState<EventsPageContent>(() => getCachedEventsPageContent() || DEFAULT_EVENTS_PAGE_CONTENT);
  const [pageContentLoaded, setPageContentLoaded] = useState(() => getCachedEventsPageContent() !== null);
  const [showEditContentModal, setShowEditContentModal] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeToEventsPageContent((content) => {
      setPageContent(content);
      setPageContentLoaded(true);
    });
    return () => unsubscribe();
  }, []);

  // Delete event handler
  const handleDeleteEvent = async (event: EventDoc) => {
    if (!currentUser || currentUser.role !== 'admin') {
      toast.error('Only admins can delete events');
      return;
    }

    const confirmed = window.confirm(
      `🚨 Delete "${event.title}"?\n\nThis will remove the event, all RSVPs, and attendees. This action cannot be undone.`
    );
    if (!confirmed) return;

    try {
      const result = await EventDeletionService.deleteEvent(event.id, currentUser.id);
      if (result.success) {
        setDeletedEventIds((prev) => new Set(prev).add(event.id));
        toast.success('Event deleted successfully');
      } else {
        toast.error(`Failed to delete event: ${result.errors.join(', ')}`);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete event');
    }
  };

  const handleEditEvent = (event: EventDoc) => {
    setEditingEvent(event);
    setShowModal(true);
  };

  // Base list of events
  const baseList = useMemo(() => {
    const raw =
      realTimeEvents.length > 0 && activeTab === 'upcoming'
        ? realTimeEvents
        : activeTab === 'upcoming'
        ? upcomingEvents
        : pastEvents;
    return (raw || []).filter((e) => !deletedEventIds.has(e.id));
  }, [realTimeEvents, upcomingEvents, pastEvents, activeTab, deletedEventIds]);

  // Featured Event Spotlight (Selected by admin)
  const featuredEvent = useMemo(() => {
    const list = realTimeEvents.length > 0 ? realTimeEvents : upcomingEvents;
    if (!list || list.length === 0) return null;
    const explicit = list.find(
      (e) => !deletedEventIds.has(e.id) && Boolean(e.isFeatured || (e as any).featured)
    );
    return explicit || null;
  }, [realTimeEvents, upcomingEvents, deletedEventIds]);

  // Check helper: Is event paid?
  function isEventPaid(e: EventDoc) {
    if (!e.pricing) return false;
    return !!(
      e.pricing.requiresPayment ||
      (e.pricing.adultPrice && e.pricing.adultPrice > 0) ||
      (e.pricing.eventSupportAmount && e.pricing.eventSupportAmount > 0)
    );
  }

  // Check helper: Is event online?
  function isEventOnline(e: EventDoc) {
    if (e.isOnline || e.locationType === 'online') return true;
    const loc = (e.location || e.venueName || e.venueAddress || '').toLowerCase();
    return loc.includes('online') || loc.includes('zoom') || loc.includes('virtual');
  }

  // Check if current user is confirmed for the featured event
  const { attendees: featuredAttendees } = useAttendees(featuredEvent?.id || '', currentUser?.id || '');
  const isFeaturedConfirmed = useMemo(() => {
    if (!currentUser?.id || !featuredAttendees || featuredAttendees.length === 0 || !featuredEvent) return false;
    const userRecords = featuredAttendees.filter((a) => a.userId === currentUser.id);
    if (userRecords.length === 0) return false;
    const primary =
      userRecords.find((a) => (a.attendeeType === 'primary' || a.relationship === 'self') && a.rsvpStatus === 'going') ||
      userRecords.find((a) => a.rsvpStatus === 'going') || userRecords[0];
    if (!primary || primary.rsvpStatus !== 'going') return false;
    if (isEventPaid(featuredEvent) && !featuredEvent.pricing?.payThere) {
      return primary.paymentStatus === 'paid' || Boolean(primary.paymentTransactionId);
    }
    return true;
  }, [currentUser?.id, featuredAttendees, featuredEvent]);

  // Filtered and Sorted Events
  const filteredEvents = useMemo(() => {
    let list = baseList.filter((e) => {
      // Search filter
      const q = debouncedSearch.trim().toLowerCase();
      if (q) {
        const inTitle = (e.title || '').toLowerCase().includes(q);
        const inLoc = (e.location || e.venueName || e.venueAddress || '').toLowerCase().includes(q);
        const inDesc = (e.description || '').toLowerCase().includes(q);
        const inTags = (e.tags || []).some((t) => t.toLowerCase().includes(q));
        if (!inTitle && !inLoc && !inDesc && !inTags) return false;
      }

      // Quick filter pills
      const eventDate = safeToDate(e.startAt);
      const now = new Date();

      if (quickFilter === 'online' && !isEventOnline(e)) return false;
      if (quickFilter === 'in_person' && isEventOnline(e)) return false;
      if (quickFilter === 'free' && isEventPaid(e)) return false;
      if (quickFilter === 'paid' && !isEventPaid(e)) return false;

      if (quickFilter === 'week' && eventDate) {
        const endOfWeek = new Date();
        endOfWeek.setDate(now.getDate() + 7);
        if (eventDate < now || eventDate > endOfWeek) return false;
      }

      if (quickFilter === 'month' && eventDate) {
        const endOfMonth = new Date();
        endOfMonth.setDate(now.getDate() + 30);
        if (eventDate < now || eventDate > endOfMonth) return false;
      }

      // Date Range Picker
      if (dateRange.start && eventDate) {
        const start = new Date(dateRange.start);
        if (eventDate < start) return false;
      }
      if (dateRange.end && eventDate) {
        const end = new Date(dateRange.end);
        end.setHours(23, 59, 59, 999);
        if (eventDate > end) return false;
      }

      return true;
    });

    // Remove duplicates
    const map = new Map(list.map((e) => [e.id, e]));
    list = Array.from(map.values());

    // Sort
    list.sort((a, b) => {
      if (sortBy === 'title') return (a.title || '').localeCompare(b.title || '');
      if (sortBy === 'location') {
        const aLoc = (a.venueName || a.location || '').toLowerCase();
        const bLoc = (b.venueName || b.location || '').toLowerCase();
        return aLoc.localeCompare(bLoc);
      }
      if (sortBy === 'popularity') return (b.maxAttendees || 0) - (a.maxAttendees || 0);

      // Date sort (soonest first)
      const aTime = a.startAt?.seconds || safeToDate(a.startAt)?.getTime() || 0;
      const bTime = b.startAt?.seconds || safeToDate(b.startAt)?.getTime() || 0;
      return aTime - bTime;
    });

    return list;
  }, [baseList, debouncedSearch, quickFilter, dateRange, sortBy]);

  // Featured event price calculation (clean base price)
  const featuredPrice = useMemo(() => {
    if (!featuredEvent) return 'FREE';
    if (!isEventPaid(featuredEvent)) return 'FREE';

    if (featuredEvent.pricing?.payThere) return 'Pay at Door';

    const { perSpotCents, label } = getPerSpotPrice(featuredEvent.pricing);
    return perSpotCents > 0 ? label : 'Paid';
  }, [featuredEvent]);

  // Featured event capacity for the spots meter (only when the event has a limit)
  const featuredCapacity = useMemo(() => {
    const max = featuredEvent?.maxAttendees || 0;
    if (max <= 0) return null;
    const taken = Math.min(max, Math.max(0, featuredEvent?.attendingCount || 0));
    const left = max - taken;
    return { max, taken, left, low: left > 0 && left <= Math.max(5, Math.ceil(max * 0.1)) };
  }, [featuredEvent?.maxAttendees, featuredEvent?.attendingCount]);
  // Sold-out watermark; clears by itself when a spot opens (useEvents listens to events live)
  const featuredSeats = seatStatus(featuredEvent);

  return (
    <div className="min-h-screen bg-[#FCFAF8]">
      <EventsListSeo />

      {/* ============================================================ */}
      {/* HERO BANNER (optional: Admin → Events page → Show hero banner) */}
      {/* ============================================================ */}
      {pageContent.showHero ? (
        <section className="relative bg-gradient-to-r from-[#FFF5F0] via-[#FFF9F6] to-[#FFF0EA] border-b border-[#FFE8DF] pt-8 pb-10 sm:py-12 px-4 sm:px-6 lg:px-8 overflow-hidden">
          {/* Subtle decorative background petals */}
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-[#FFEFE8]/60 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-10 left-10 w-72 h-72 bg-[#FFF0EA]/70 rounded-full blur-2xl pointer-events-none" />

          <div className="max-w-7xl mx-auto relative z-10">
            <div className="flex flex-col lg:flex-row items-center justify-between gap-8 lg:gap-12">
              {/* Left Content */}
              <div className="flex-1 text-center lg:text-left">
                {/* Category pill */}
                <p className="text-[11px] sm:text-xs font-bold tracking-widest text-[#B58273] uppercase mb-2">
                  {pageContent.heroBadge}
                </p>

                {/* Main Heading */}
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight mb-3">
                  {pageContent.heroTitle}
                </h1>

                {/* Subtitle */}
                <p className="text-slate-600 text-sm sm:text-base leading-relaxed max-w-xl mx-auto lg:mx-0 mb-6">
                  {pageContent.heroSubtitle}
                </p>
              </div>

              {/* Right Visual Image & Badges */}
              <div className="relative w-full max-w-md lg:max-w-lg flex-shrink-0 flex items-center justify-center">
                {/* Handwritten Script floating above */}
                <div className="hidden sm:block absolute -top-4 left-4 z-20 pointer-events-none">
                  <span className="font-['Caveat',cursive] text-2xl sm:text-3xl font-bold text-slate-700 transform -rotate-3 block filter drop-shadow-sm">
                    {pageContent.heroCursiveText}
                  </span>
                </div>

                {/* Main Image Container */}
                <div className="relative rounded-3xl overflow-hidden shadow-2xl border-4 border-white w-full h-44 sm:h-64 bg-slate-100">
                  {pageContentLoaded && (
                    <StorageImage
                      src={pageContent.heroImageUrl}
                      size="large"
                      eager
                      alt={pageContent.heroTitle}
                      className="w-full h-full object-cover object-center"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent pointer-events-none" />
                </div>

                {/* Coral Ribbon Sticker */}
                <div className="hidden sm:flex absolute -bottom-3 right-0 sm:-right-4 z-20 bg-[#F25129] text-white px-4 py-2.5 rounded-2xl shadow-xl transform rotate-3 flex-col items-center justify-center leading-none text-center pointer-events-none">
                  <span className="text-[10px] font-black uppercase tracking-wider text-white/90">
                    {pageContent.ribbonTopText}
                  </span>
                  <span className="text-xs font-black uppercase tracking-wider text-white mt-0.5">
                    {pageContent.ribbonBottomText}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : (
        // Without the banner the page opens on search and filters; the heading is for screen readers
        <h1 className="sr-only">Events</h1>
      )}

      {/* ============================================================ */}
      {/* 1. SEARCH & QUICK FILTER BAR                                */}
      {/* ============================================================ */}
      <section className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-20 mb-8 ${pageContent.showHero ? '-mt-6' : 'pt-6 sm:pt-8'}`}>
        <div className="bg-white rounded-2xl sm:rounded-full p-2.5 sm:p-2 shadow-lg border border-slate-100 flex flex-col md:flex-row items-center gap-3">
          {/* Search Input Box */}
          <div className="relative flex-1 w-full flex items-center pl-3">
            <Search className="w-4 h-4 text-slate-400 flex-shrink-0 mr-2.5" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search events, activities, hosts..."
              className="w-full text-sm text-slate-800 placeholder-slate-400 bg-transparent border-none focus:outline-none focus:ring-0 py-1.5"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-full mr-2"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0 px-2 scrollbar-none">
            {/* All Events */}
            <button
              type="button"
              onClick={() => setQuickFilter('all')}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all duration-200 whitespace-nowrap ${
                quickFilter === 'all'
                  ? 'bg-[#F25129] text-white shadow-sm'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              All Events
            </button>

            {/* This Week */}
            <button
              type="button"
              onClick={() => setQuickFilter('week')}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                quickFilter === 'week'
                  ? 'bg-[#F25129] text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
              }`}
            >
              This Week
            </button>

            {/* This Month */}
            <button
              type="button"
              onClick={() => setQuickFilter('month')}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                quickFilter === 'month'
                  ? 'bg-[#F25129] text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
              }`}
            >
              This Month
            </button>

            {/* Online */}
            <button
              type="button"
              onClick={() => setQuickFilter('online')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                quickFilter === 'online'
                  ? 'bg-[#F25129] text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Online</span>
            </button>

            {/* In Person */}
            <button
              type="button"
              onClick={() => setQuickFilter('in_person')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                quickFilter === 'in_person'
                  ? 'bg-[#F25129] text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>In Person</span>
            </button>

            {/* Free */}
            <button
              type="button"
              onClick={() => setQuickFilter('free')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                quickFilter === 'free'
                  ? 'bg-[#F25129] text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Free</span>
            </button>

            {/* Paid */}
            <button
              type="button"
              onClick={() => setQuickFilter('paid')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                quickFilter === 'paid'
                  ? 'bg-[#F25129] text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Paid</span>
            </button>

            {/* Date Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowDatePicker(!showDatePicker)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                  dateRange.start || dateRange.end
                    ? 'bg-[#F25129] text-white shadow-sm'
                    : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Date</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {/* Date picker modal/dropdown */}
              <AnimatePresence>
                {showDatePicker && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-slate-100 p-4 z-40"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-bold text-slate-800">Filter by Date</span>
                      <button
                        type="button"
                        onClick={() => {
                          setDateRange({ start: '', end: '' });
                          setShowDatePicker(false);
                        }}
                        className="text-[11px] font-semibold text-[#F25129] hover:underline"
                      >
                        Reset
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          From Date
                        </label>
                        <input
                          type="date"
                          value={dateRange.start}
                          onChange={(e) =>
                            setDateRange((prev) => ({ ...prev, start: e.target.value }))
                          }
                          className="w-full text-xs p-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-1 focus:ring-[#F25129]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          To Date
                        </label>
                        <input
                          type="date"
                          value={dateRange.end}
                          onChange={(e) =>
                            setDateRange((prev) => ({ ...prev, end: e.target.value }))
                          }
                          className="w-full text-xs p-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-1 focus:ring-[#F25129]"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowDatePicker(false)}
                      className="w-full mt-3 bg-[#F25129] text-white text-xs font-bold py-2 rounded-xl"
                    >
                      Apply Filter
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Quick Create Event Button (for Admins, Trainers, and Approved Members) */}
            {(currentUser?.role === 'admin' || currentUser?.role === 'trainer' || (currentUser as any)?.isAdmin === true || (currentUser?.role === 'member' && currentUser?.status === 'approved')) && (
              <button
                type="button"
                onClick={() => {
                  setEditingEvent(null);
                  setShowModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-gradient-to-r from-[#F25129] to-[#FF5E36] text-white shadow-sm hover:shadow-md transition-all active:scale-95 whitespace-nowrap md:ml-auto"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Event</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* 2. FEATURED EVENT SPOTLIGHT CARD                             */}
      {/* ============================================================ */}
      {featuredEvent && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            data-featured-event
            className="bg-white rounded-3xl border border-slate-100 shadow-sm hover:shadow-md transition-all duration-300 overflow-hidden p-4 sm:p-6 flex flex-col lg:flex-row gap-6 items-center"
          >
            {/* Left / Image portion */}
            <div className="relative w-full lg:w-[380px] h-52 sm:h-60 rounded-2xl overflow-hidden bg-slate-100 flex-shrink-0 group">
              <EventCoverImage
                src={eventCoverUrl(featuredEvent)}
                alt={featuredEvent.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                eager
              />
              <SoldOutStamp show={featuredSeats.soldOut} waitlistOpen={featuredSeats.waitlistOpen} />

              {/* Featured Badge */}
              <div className="absolute top-3.5 left-3.5 z-10">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F25129] text-white text-[11px] font-extrabold uppercase tracking-wider shadow-md">
                  ★ FEATURED
                </span>
              </div>

              {/* The event's own quote, if the organizer wrote one */}
              {featuredEvent.cursiveQuote?.trim() && (
                <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-3.5 pt-8 text-white pointer-events-none">
                  <p className="text-xs font-medium text-white/90 leading-tight line-clamp-2">
                    {featuredEvent.cursiveQuote.trim().split(/\s*\n\s*/).join(' ')}
                  </p>
                </div>
              )}
            </div>

            {/* Center / Details portion */}
            <div className="flex-1 w-full flex flex-col justify-between py-1">
              <div>
                {/* Event Type Badge & Confirmed Status */}
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-blue-600 uppercase">
                    <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse" />
                    <span>
                      {isEventOnline(featuredEvent) ? 'ONLINE EVENT' : 'IN-PERSON EVENT'}
                    </span>
                  </div>

                  {isFeaturedConfirmed && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-600 text-white shadow-md">
                      <Check className="w-3 h-3 stroke-[3]" />
                      CONFIRMED
                    </span>
                  )}
                </div>

                {/* Event Title */}
                <h2
                  onClick={() => {
                    if (isFeaturedConfirmed) {
                      navigate(`/events/${featuredEvent.id}`);
                    } else {
                      openEvent(featuredEvent);
                    }
                  }}
                  className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-2 hover:text-[#F25129] cursor-pointer transition"
                >
                  {featuredEvent.title}
                </h2>

                {/* Description */}
                <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed mb-4">
                  {stripMarkdownToPlainText(featuredEvent.description) ||
                    'High-energy Latin rhythms, dance moves, and family fun! Guaranteed cardio blast designed for all fitness levels.'}
                </p>

                {/* Metadata Row */}
                <div className="flex flex-wrap items-center gap-y-2 gap-x-5 text-xs font-medium text-slate-600 mb-4">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#F25129]" />
                    <span>{safeFormat(featuredEvent.startAt, 'MMM d, yyyy')}</span>
                  </div>

                  {featuredEvent.startAt && (
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-[#F25129]" />
                      <span>
                        {safeFormat(featuredEvent.startAt, 'h:mm a')}
                        {featuredEvent.endAt ? ` - ${safeFormat(featuredEvent.endAt, 'h:mm a')}` : ''}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5">
                    {isEventOnline(featuredEvent) ? (
                      <>
                        <Video className="w-4 h-4 text-[#F25129]" />
                        <span>Online (Zoom)</span>
                      </>
                    ) : (
                      <>
                        <MapPin className="w-4 h-4 text-[#F25129]" />
                        <span className="truncate max-w-[200px]">
                          {featuredEvent.venueAddress || featuredEvent.location || 'Millburn, NJ'}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Meta & Visibility Row */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {featuredEvent.visibility === 'truly_public' && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-sky-100 text-sky-800 border border-sky-200/60">
                      <Globe className="w-3.5 h-3.5 text-sky-600" />
                      {currentUser ? 'Public Event' : 'Guest RSVP • No Sign-Up Needed'}
                    </span>
                  )}
                  {featuredEvent.visibility === 'members' && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-200/60">
                      <Users className="w-3.5 h-3.5 text-amber-700" />
                      Members Only
                    </span>
                  )}
                  {/* Events with a spot limit show this in the meter under the button instead */}
                  {!featuredCapacity && (
                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                      <Users className="w-3.5 h-3.5 text-[#F25129]" />
                      <span>
                        {typeof featuredEvent.attendingCount === 'number' ? featuredEvent.attendingCount : 0} attending
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right / CTA Box */}
            <div className="w-full lg:w-72 xl:w-80 flex flex-col justify-center items-center lg:items-end text-center lg:text-right flex-shrink-0 lg:border-l lg:border-slate-100 lg:pl-6">
              {/* Price */}
              <div className="text-3xl font-black text-slate-900 mb-3 tracking-tight">
                {featuredPrice}
              </div>

              {/* Action Button */}
              <button
                type="button"
                onClick={() => {
                  if (isFeaturedConfirmed) {
                    navigate(`/events/${featuredEvent.id}`);
                  } else {
                    openEvent(featuredEvent);
                  }
                }}
                className={`w-full font-bold text-xs sm:text-sm py-2.5 sm:py-3 px-3 sm:px-4 rounded-2xl shadow-md hover:shadow-lg transition-all duration-200 flex items-center justify-center gap-1.5 sm:gap-2 group active:scale-95 whitespace-nowrap overflow-hidden ${
                  isFeaturedConfirmed
                    ? 'bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-800 text-white shadow-emerald-600/25'
                    : featuredSeats.soldOut && !featuredSeats.waitlistOpen
                    ? 'bg-slate-700 hover:bg-slate-800 text-white'
                    : 'bg-[#F25129] hover:bg-[#E0451F] text-white'
                }`}
              >
                {isFeaturedConfirmed ? (
                  <>
                    <Ticket className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className="whitespace-nowrap">
                      <span className="hidden sm:inline lg:hidden xl:inline">You're going · </span>
                      <span>View Event</span>
                    </span>
                    <span className="transform group-hover:translate-x-1 transition-transform shrink-0">➔</span>
                  </>
                ) : featuredSeats.soldOut ? (
                  <>
                    <span className="whitespace-nowrap">{featuredSeats.waitlistOpen ? 'Sold out · Join the waitlist' : 'Sold out · View details'}</span>
                    <span className="transform group-hover:translate-x-1 transition-transform shrink-0">➔</span>
                  </>
                ) : (
                  <>
                    <span className="whitespace-nowrap">
                      <span>RSVP</span>
                      <span className="hidden sm:inline lg:hidden xl:inline"> &amp; View Details</span>
                      <span className="hidden lg:inline xl:hidden"> &amp; Details</span>
                    </span>
                    <span className="transform group-hover:translate-x-1 transition-transform shrink-0">➔</span>
                  </>
                )}
              </button>

              {/* Who's going and spots left, under the action (the left column no longer repeats it) */}
              {featuredCapacity && (
                <div className="w-full mt-4 text-left">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 whitespace-nowrap">
                      <Users className="w-3.5 h-3.5 text-[#F25129] shrink-0" />
                      {featuredCapacity.taken} going
                    </span>
                    <span
                      className={`font-bold text-right ${
                        featuredCapacity.left === 0
                          ? 'text-rose-600'
                          : featuredCapacity.low
                          ? 'text-rose-600'
                          : 'text-slate-500'
                      }`}
                    >
                      {featuredCapacity.left === 0
                        ? 'Sold out'
                        : featuredCapacity.low
                        ? `Only ${featuredCapacity.left} spots left`
                        : `${featuredCapacity.left} of ${featuredCapacity.max} spots left`}
                    </span>
                  </div>
                  <div
                    className="mt-2 h-2 w-full rounded-full bg-slate-100 overflow-hidden"
                    role="progressbar"
                    aria-label={`${featuredCapacity.taken} of ${featuredCapacity.max} spots taken`}
                    aria-valuemin={0}
                    aria-valuemax={featuredCapacity.max}
                    aria-valuenow={featuredCapacity.taken}
                  >
                    <div
                      className={`h-full rounded-full ${
                        featuredCapacity.low || featuredCapacity.left === 0
                          ? 'bg-rose-500'
                          : 'bg-gradient-to-r from-[#F25129] to-[#FF9800]'
                      }`}
                      style={{ width: `${Math.max(3, (featuredCapacity.taken / featuredCapacity.max) * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </section>
      )}

      {/* ============================================================ */}
      {/* 3. UPCOMING EVENTS HEADER & CARDS GRID                       */}
      {/* ============================================================ */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        {/* Section Header (title above the controls until there is room for both on one row) */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 mb-6">
          {/* Title & Count */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Upcoming events
            </h2>
            <span className="text-sm font-medium text-slate-500 bg-white border border-slate-200 px-3 py-1 rounded-full shadow-2xs whitespace-nowrap">
              {filteredEvents.length} upcoming {filteredEvents.length === 1 ? 'event' : 'events'}
            </span>
          </div>

          {/* Controls: Sort dropdown & View Switcher (wrap on narrow phones instead of running off-screen) */}
          <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3 self-stretch lg:self-auto">
            {/* Sort Dropdown */}
            <div className="relative">
              <select
                value={sortBy}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  setSortBy(e.target.value as 'date' | 'title' | 'location' | 'popularity')
                }
                className="appearance-none bg-white border border-slate-200 rounded-full pl-4 pr-9 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:border-slate-300 focus:outline-none focus:ring-1 focus:ring-[#F25129]"
              >
                <option value="date">Date · Soonest</option>
                <option value="title">Title (A-Z)</option>
                <option value="location">Location</option>
                <option value="popularity">Popularity</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Upcoming vs Past Toggle */}
            <div className="flex items-center bg-white border border-slate-200 rounded-full p-0.5 text-xs font-medium shadow-2xs">
              <button
                type="button"
                onClick={() => setActiveTab('upcoming')}
                className={`px-3 py-1 rounded-full transition ${
                  activeTab === 'upcoming'
                    ? 'bg-[#F25129] text-white font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Upcoming
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('past')}
                className={`px-3 py-1 rounded-full transition ${
                  activeTab === 'past'
                    ? 'bg-[#F25129] text-white font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Past
              </button>
            </div>

            {/* View Switchers */}
            <div className="flex items-center bg-white border border-slate-200 rounded-full p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid View"
                className={`p-1.5 rounded-full transition ${
                  viewMode === 'grid'
                    ? 'bg-[#F25129] text-white shadow-2xs'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('calendar')}
                aria-label="Calendar View"
                className={`p-1.5 rounded-full transition ${
                  viewMode === 'calendar'
                    ? 'bg-[#F25129] text-white shadow-2xs'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* View Mode: Calendar vs Grid */}
        {viewMode === 'calendar' ? (
          <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm">
            <EventCalendar
              events={filteredEvents}
              onSelect={(e: EventDoc) => openEvent(e)}
            />
          </div>
        ) : (
          <div>
          <EventList
            events={filteredEvents}
            loading={loading}
            onEdit={handleEditEvent}
            onDelete={handleDeleteEvent}
            onClick={(e) => openEvent(e)}
            emptyText="No events found matching your criteria."
          />
          </div>
        )}

        {/* ============================================================ */}
        {/* 4. BOTTOM VALUE PROPS & COMMUNITY TRUST BANNER               */}
        {/* ============================================================ */}
        <section className="bg-[#FFF9F6] rounded-3xl p-6 sm:p-8 mt-14 border border-[#FFEFE8] shadow-sm flex flex-col lg:flex-row items-center justify-between gap-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full lg:w-3/4">
            {(pageContent.trustPillars || DEFAULT_EVENTS_PAGE_CONTENT.trustPillars).map((pillar, idx) => {
              const icons = [
                <Users key="users" className="w-5 h-5" />,
                <Calendar key="calendar" className="w-5 h-5" />,
                <Heart key="heart" className="w-5 h-5" />,
              ];
              return (
                <div key={idx} className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-[#FFEFE8] flex items-center justify-center flex-shrink-0 text-[#F25129]">
                    {icons[idx % icons.length]}
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 mb-0.5">{pillar.title}</h4>
                    <p className="text-xs text-slate-500 leading-relaxed">{pillar.description}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Cursive Signature Accent */}
          <div className="w-full lg:w-auto text-center lg:text-right flex-shrink-0 pt-4 lg:pt-0 border-t lg:border-t-0 border-slate-200">
            <span className="font-['Caveat',cursive] text-2xl md:text-3xl text-[#F25129] font-bold transform -rotate-3 inline-block">
              {pageContent.footerCursiveText}
            </span>
          </div>
        </section>
      </main>

      {/* Admin Create / Edit Event Modal */}
      {showModal && (
        <CreateEventModal
          isOpen={showModal}
          onClose={() => {
            setShowModal(false);
            setEditingEvent(null);
          }}
          eventToEdit={editingEvent}
          onEventCreated={() => {
            setShowModal(false);
            setEditingEvent(null);
            toast.success('Event published to community! 🎉');
          }}
        />
      )}

      {/* Admin Edit Events Page Content Modal */}
      {showEditContentModal && (
        <EditEventsContentModal
          isOpen={showEditContentModal}
          onClose={() => setShowEditContentModal(false)}
          currentContent={pageContent}
          onSaved={() => {
            toast.success('Events page updated');
          }}
        />
      )}

      {/* Royal Invitation Modal for Guest Visitors */}
      {invitationEvent && hasTicketPass(invitationEvent) && (
        <AnimatedTicketModal
          event={invitationEvent}
          isOpen={Boolean(invitationEvent)}
          onClose={() => setInvitationEvent(null)}
          mode="discover"
          forceInvitation
        />
      )}

      {/* Past Event Modal */}
      {showPastEventModal && selectedPastEvent && (
        <PastEventModal
          event={selectedPastEvent}
          isOpen={showPastEventModal}
          onClose={() => {
            setShowPastEventModal(false);
            setSelectedPastEvent(null);
          }}
        />
      )}
    </div>
  );
};

export default Events;
