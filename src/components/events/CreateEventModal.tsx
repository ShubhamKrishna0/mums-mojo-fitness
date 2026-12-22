import { zodResolver } from '@hookform/resolvers/zod';
import { format } from 'date-fns';
import { addDoc, collection, deleteField, doc, getDocs, limit, query, serverTimestamp, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Calendar, CheckCircle2, ChevronDown, ChevronUp, Clock, DollarSign, Eye, FileText, HelpCircle, Image as ImageIcon, Info, Loader2, MapPin, Plus, Search, Slash, Sparkles, Star, Tag, Ticket, Trash2, Users, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { v4 as uuid } from 'uuid';
import { z } from 'zod';
import { db } from '../../config/firebase';
import { useAuth } from '../../contexts/AuthContext';
import type { EventDoc } from '../../hooks/useEvents';
import { useStorage } from '../../hooks/useStorage';
import { EventFeaturedService } from '../../services/eventFeaturedService';
import { PaymentService } from '../../services/paymentService';
import { AgeGroup, EventPricing } from '../../types/payment';
import { eventAgeGroupLabel, normalizeAgeGroup } from '../../utils/ageGroupUtils';
import { safeFormat, safeISODate } from '../../utils/dateUtils';
import { calculateProportionalPricing, centsToDollars, dollarsToCents } from '../../utils/stripePricing';
import { EventImage } from './EventImage';
import type { TicketTemplateId } from '../../types';
import { AnimatedTicketModal } from './AnimatedTicketModal';
import { TicketTemplatePicker } from './ticket/TicketTemplatePicker';
import { getTicketTheme } from './ticket/ticketThemes';
import { EventDescriptionEditor } from './EventDescriptionEditor';
import { stripMarkdownToPlainText } from '../../utils/markdownUtils';
import { MAX_EVENT_PHOTOS, eventPhotoFields, eventPhotoUrls, isValidPhotoUrl } from '../../utils/eventPhotos';

export interface ScheduleItem {
  time: string;
  title: string;
  description: string;
}

export interface WhatToBringItem {
  icon: string;
  name: string;
  note: string;
  color?: string;
}

export interface HighlightItem {
  icon: string;
  title: string;
  color?: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

/** A photo in the event form: a saved URL, or a new file (url is its local preview until upload) */
interface EventPhotoItem {
  id: string;
  url: string;
  file?: File;
}

const MAX_PHOTO_BYTES = 25 * 1024 * 1024; // storage.rules limit for event images

function photoItems(event?: { imageUrl?: string | null; galleryImages?: string[] | null } | null): EventPhotoItem[] {
  return eventPhotoUrls(event).map((url) => ({ id: uuid(), url }));
}

const DEFAULT_HIGHLIGHTS: HighlightItem[] = [
  { icon: '🎵', title: 'High Energy Music', color: 'orange' },
  { icon: '❤️', title: 'All Fitness Levels', color: 'rose' },
  { icon: '👥', title: 'Kids Friendly', color: 'amber' },
  { icon: '🫂', title: 'Supportive Community', color: 'indigo' },
];

const DEFAULT_SCHEDULE: ScheduleItem[] = [
  { time: 'Start', title: 'Welcome & Warm Up', description: 'Quick intro, meet fellow moms and stretch' },
  { time: '+15 mins', title: 'Main Workout Session', description: 'Guided routines designed for all fitness levels' },
  { time: 'Final 15 mins', title: 'Cool Down & Connection', description: 'Relax, celebrate, and connect together' },
];

const DEFAULT_WHAT_TO_BRING: WhatToBringItem[] = [
  { icon: '💧', name: 'Water Bottle', note: 'Stay hydrated', color: 'blue' },
  { icon: '👟', name: 'Comfortable Shoes', note: 'For easy movement', color: 'purple' },
  { icon: '🧘', name: 'Yoga Mat', note: '(Optional)', color: 'indigo' },
  { icon: '🧻', name: 'Towel', note: "You'll sweat!", color: 'teal' },
  { icon: '😊', name: 'Your Best Energy', note: 'And a big smile! 😊', color: 'amber' },
];

const DEFAULT_FAQS: FaqItem[] = [
  { question: 'What if I need to cancel or change my reservation?', answer: 'You can easily cancel your reservation from your confirmation screen at any time.' },
  { question: 'Are kids welcome to join the session?', answer: 'Yes! Moms and kids of all ages are warmly invited.' },
  { question: 'What should I wear or bring with me?', answer: 'Wear comfortable athletic clothing and supportive sneakers.' },
];

function normalizeHighlights(raw: unknown): HighlightItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return { icon: '✨', title: item.trim(), color: 'orange' };
      if (item && typeof item === 'object') {
        const h = item as Record<string, unknown>;
        const title = typeof h.title === 'string' ? h.title.trim() : typeof h.name === 'string' ? h.name.trim() : '';
        const icon = typeof h.icon === 'string' ? h.icon.trim() : '✨';
        const color = typeof h.color === 'string' ? h.color : 'orange';
        return { icon: icon || '✨', title, color };
      }
      return null;
    })
    .filter((h): h is HighlightItem => h !== null);
}

function normalizeSchedule(raw: unknown): ScheduleItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return { time: 'Start', title: item.trim(), description: '' };
      if (item && typeof item === 'object') {
        const s = item as Record<string, unknown>;
        const title = typeof s.title === 'string' ? s.title.trim() : typeof s.name === 'string' ? s.name.trim() : '';
        const time = typeof s.time === 'string' ? s.time.trim() : 'Start';
        const description = typeof s.description === 'string' ? s.description.trim() : '';
        return { time: time || 'Start', title, description };
      }
      return null;
    })
    .filter((s): s is ScheduleItem => s !== null);
}

function normalizeWhatToBring(raw: unknown): WhatToBringItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return { icon: '🎒', name: item.trim(), note: '', color: 'blue' };
      if (item && typeof item === 'object') {
        const w = item as Record<string, unknown>;
        const name = typeof w.name === 'string' ? w.name.trim() : typeof w.title === 'string' ? w.title.trim() : '';
        const icon = typeof w.icon === 'string' ? w.icon.trim() : '🎒';
        const note = typeof w.note === 'string' ? w.note.trim() : '';
        const color = typeof w.color === 'string' ? w.color : 'blue';
        return { icon: icon || '🎒', name, note, color };
      }
      return null;
    })
    .filter((w): w is WhatToBringItem => w !== null);
}

function normalizeFaqs(raw: unknown): FaqItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (item && typeof item === 'object') {
        const f = item as Record<string, unknown>;
        const question = typeof f.question === 'string' ? f.question.trim() : typeof f.q === 'string' ? f.q.trim() : '';
        const answer = typeof f.answer === 'string' ? f.answer.trim() : typeof f.a === 'string' ? f.a.trim() : '';
        return { question, answer };
      }
      return null;
    })
    .filter((f): f is FaqItem => f !== null);
}

// Firestore shouldn't see undefined fields
function stripUndefined<T extends Record<string, any>>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}

// Helper function to convert timestamp to Date
function tsToDate(v: any): Date {
  if (!v) return new Date();
  if (typeof v?.toDate === 'function') return v.toDate();
  if (v instanceof Date) return v;
  if (typeof v === 'string') return new Date(v);
  return new Date(v);
}

/**
 * Accurately extracts stored age group prices in dollars without inventing fallback ratios or defaults.
 */
function getStoredAgeGroupPriceDollars(
  pricing: any,
  ageGroup: '11+' | '6-10' | '3-5' | '0-2',
  directField: 'teenPrice' | 'childPrice' | 'toddlerPrice' | 'infantPrice'
): string {
  if (!pricing) return '';
  const configured = Array.isArray(pricing.configuredAgeGroups)
    ? pricing.configuredAgeGroups.map((g: string) => normalizeAgeGroup(g))
    : null;

  // If configuredAgeGroups is defined, only populate if the organizer explicitly enabled this age group
  if (configured && !configured.includes(ageGroup)) {
    return '';
  }

  // Check direct property on pricing object
  if (typeof pricing[directField] === 'number') {
    return pricing[directField] === 0 ? '0' : centsToDollars(pricing[directField]);
  }

  // Check ageGroupPricing array
  if (Array.isArray(pricing.ageGroupPricing)) {
    const item = pricing.ageGroupPricing.find(
      (p: any) => p && (normalizeAgeGroup(p.ageGroup) === ageGroup || p.ageGroup === ageGroup)
    );
    if (item && typeof item.price === 'number') {
      return item.price === 0 ? '0' : centsToDollars(item.price);
    }
  }

  return '';
}

const eventSchema = z.object({
  title: z.string().min(1, 'Event title is required'),
  description: z.string().min(5, 'Event description must be at least 5 characters'),
  date: z.string().min(1, 'Event date is required'),
  time: z.string().min(1, 'Event time is required'),
  endTime: z.string().optional(),
  endDate: z.string().optional(),
  isAllDay: z.boolean().optional(),
  duration: z.string().optional(), // Duration in hours
  location: z.string().optional(), // Optional for backward compatibility
  venueName: z.string().optional(),
  venueAddress: z.string().optional(),
  maxAttendees: z.string().optional().refine((val) => {
    if (!val) return true;
    const num = parseInt(val);
    return !isNaN(num) && num > 0;
  }, 'Max attendees must be a positive number'),
  waitlistEnabled: z.boolean().optional(),
  waitlistLimit: z.string().optional(),
  waitlistCount: z.string().optional(),
  allowMembersToAddAttendees: z.boolean().optional(),
  // Payment fields
  requiresPayment: z.boolean().optional(),
  payThere: z.boolean().optional(),
  paymentMethod: z.enum(['stripe', 'zelle']).optional(),
  adultPrice: z.string().optional(),
  teenPrice: z.string().optional(),
  childPrice: z.string().optional(),
  toddlerPrice: z.string().optional(),
  infantPrice: z.string().optional(),
  currency: z.string().optional(),
  refundAllowed: z.boolean().optional(),
  refundDeadline: z.string().optional(),
  allowCancellation: z.boolean().optional(),
  cancellationPolicyText: z.string().optional(),
  eventSupportAmountEnabled: z.boolean().optional(),
  eventSupportAmount: z.string().optional(),
  eventSupportMode: z.enum(['per_booking', 'per_person']).optional(),
  isReadOnly: z.boolean().optional(),
}).refine((data) => {
  // If endTime is provided, validate with endDate (or default to date)
  if (data.endTime && data.time && data.date) {
    const endDateStr = data.endDate || data.date;
    const startDateTime = new Date(`${data.date}T${data.time}:00`);
    const endDateTime = new Date(`${endDateStr}T${data.endTime}:00`);

    if (isNaN(startDateTime.getTime()) || isNaN(endDateTime.getTime())) {
      return false;
    }

    return endDateTime > startDateTime;
  }

  return true;
}, {
  message: "End time must be after start time",
  path: ["endTime"]
});

type EventFormData = z.infer<typeof eventSchema>;

const FORM_SECTIONS = [
  { id: 'basics', step: '1', title: 'Basics' },
  { id: 'when-where', step: '2', title: 'When & Where' },
  { id: 'access', step: '3', title: 'Access & RSVP' },
  { id: 'pricing', step: '4', title: 'Tickets & Pricing' },
  { id: 'experience', step: '5', title: 'Experience & Pass' },
] as const;

/** Numbered card that groups related fields of the event form (target of the section jump-nav).
 *  Optional sections can start collapsed; the jump-nav opens them via an 'event-form:open' event. */
const FormSection: React.FC<{
  id: string;
  step: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  collapsedHint?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ id, step, title, subtitle, icon: Icon, collapsedHint, defaultOpen = true, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    const onOpen = (e: Event) => {
      if ((e as CustomEvent<string>).detail === id) setOpen(true);
    };
    window.addEventListener('event-form:open', onOpen);
    return () => window.removeEventListener('event-form:open', onOpen);
  }, [id]);
  const collapsible = collapsedHint !== undefined;
  const header = (
    <>
      <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-brand to-[#FF8A50] text-white text-sm font-bold flex items-center justify-center shadow-sm shrink-0">
        {step}
      </span>
      <div className="min-w-0 flex-1 text-left">
        <h3 className="text-base font-semibold text-gray-900 flex items-center gap-2">
          <Icon className="w-4 h-4 text-brand" />
          {title}
        </h3>
        <p className="text-xs text-gray-500">{open || !collapsedHint ? subtitle : collapsedHint}</p>
      </div>
      {collapsible && (
        <span className="text-xs font-semibold text-brand-ink shrink-0">{open ? 'Hide' : 'Show options'}</span>
      )}
    </>
  );
  return (
    <section id={`event-form-${id}`} className="scroll-mt-20 rounded-2xl border border-gray-200 bg-white shadow-sm">
      {collapsible ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className={`w-full flex items-center gap-3 px-5 py-4 bg-gradient-to-r from-orange-50/70 to-transparent ${open ? 'border-b border-gray-100 rounded-t-2xl' : 'rounded-2xl'}`}
        >
          {header}
        </button>
      ) : (
        <header className="flex items-center gap-3 px-5 py-4 border-b border-gray-100 bg-gradient-to-r from-orange-50/70 to-transparent rounded-t-2xl">
          {header}
        </header>
      )}
      <div className={open ? 'p-5 space-y-5' : 'hidden'}>{children}</div>
    </section>
  );
};

interface CreateEventModalProps {
  onClose: () => void;
  onEventCreated: () => void;
  eventToEdit?: any; // New prop for editing
}

const CreateEventModal: React.FC<CreateEventModalProps> = ({ onClose, onEventCreated, eventToEdit }) => {
  const { currentUser } = useAuth();
  const isAdmin = currentUser?.role === 'admin' || (currentUser as any)?.isAdmin === true;
  const { uploadFile, getStoragePath } = useStorage();
  const [isLoading, setIsLoading] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [eventVisibility, setEventVisibility] = useState<'public' | 'truly_public' | 'members' | 'private'>('public'); // Default to public
  const [invitedUserIds, setInvitedUserIds] = useState<string[]>([]);
  const [invitedUserDetails, setInvitedUserDetails] = useState<{ [key: string]: any }>({});
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [isManuallyOverridden, setIsManuallyOverridden] = useState(false); // Track if end date/time are manually overridden
  // Payment state
  const [requiresPayment, setRequiresPayment] = useState(false);
  const [payThere, setPayThere] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'stripe' | 'zelle'>('stripe');
  const [eventSupportAmountEnabled, setEventSupportAmountEnabled] = useState(false);

  // Waitlist state
  const [waitlistEnabled, setWaitlistEnabled] = useState(false);
  const [waitlistCount, setWaitlistCount] = useState('0');

  // Read-only state
  const [isReadOnly, setIsReadOnly] = useState(false);

  // Featured Event spotlight state
  const [isFeatured, setIsFeatured] = useState<boolean>(() => {
    return Boolean(eventToEdit?.isFeatured || (eventToEdit as any)?.featured);
  });

  // Allow members to add attendees state
  const [allowMembersToAddAttendees, setAllowMembersToAddAttendees] = useState(true);

  // Address autocomplete state
  const [addressSuggestions, setAddressSuggestions] = useState<any[]>([]);
  const [isAddressLoading, setIsAddressLoading] = useState(false);
  const [showAddressSuggestions, setShowAddressSuggestions] = useState(false);
  const [isVenueResolving, setIsVenueResolving] = useState(false);

  // Venue name autocomplete state
  const [venueSuggestions, setVenueSuggestions] = useState<any[]>([]);
  const [isVenueLoading, setIsVenueLoading] = useState(false);
  const [showVenueSuggestions, setShowVenueSuggestions] = useState(false);

  // Event photos: one ordered list, the first is the cover (see utils/eventPhotos)
  const [photos, setPhotos] = useState<EventPhotoItem[]>(() => photoItems(eventToEdit));
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const photosRef = useRef(photos);
  photosRef.current = photos;

  // Experience & Rich Details states (100% Optional - empty by default for new events)
  const [highlightItems, setHighlightItems] = useState<HighlightItem[]>(() => {
    return eventToEdit?.highlights && Array.isArray(eventToEdit.highlights) && eventToEdit.highlights.length > 0
      ? normalizeHighlights(eventToEdit.highlights)
      : [];
  });
  const [scheduleItems, setScheduleItems] = useState<ScheduleItem[]>(() => {
    return eventToEdit?.schedule && Array.isArray(eventToEdit.schedule) && eventToEdit.schedule.length > 0
      ? normalizeSchedule(eventToEdit.schedule)
      : [];
  });
  const [whatToBringItems, setWhatToBringItems] = useState<WhatToBringItem[]>(() => {
    return eventToEdit?.whatToBring && Array.isArray(eventToEdit.whatToBring) && eventToEdit.whatToBring.length > 0
      ? normalizeWhatToBring(eventToEdit.whatToBring)
      : [];
  });
  const [faqItems, setFaqItems] = useState<FaqItem[]>(() => {
    return eventToEdit?.faqs && Array.isArray(eventToEdit.faqs) && eventToEdit.faqs.length > 0
      ? normalizeFaqs(eventToEdit.faqs)
      : [];
  });
  const [customSubtitle, setCustomSubtitle] = useState<string>(eventToEdit?.subtitle || '');
  const [customQuote, setCustomQuote] = useState<string>(eventToEdit?.cursiveQuote || '');
  const [selectedSimilarEventIds, setSelectedSimilarEventIds] = useState<string[]>(() => {
    return Array.isArray(eventToEdit?.similarEventIds) ? eventToEdit.similarEventIds : [];
  });
  const [availableEvents, setAvailableEvents] = useState<EventDoc[]>([]);
  const [isLoadingAvailableEvents, setIsLoadingAvailableEvents] = useState(false);
  const [similarEventsSearch, setSimilarEventsSearch] = useState('');
  const [isExperienceOpen, setIsExperienceOpen] = useState(() => {
    return Boolean(
      (eventToEdit?.highlights && eventToEdit.highlights.length > 0) ||
      (eventToEdit?.schedule && eventToEdit.schedule.length > 0) ||
      (eventToEdit?.whatToBring && eventToEdit.whatToBring.length > 0) ||
      (eventToEdit?.faqs && eventToEdit.faqs.length > 0)
    );
  });
  const [isSimilarEventsOpen, setIsSimilarEventsOpen] = useState(() => {
    return Boolean(eventToEdit?.similarEventIds && eventToEdit.similarEventIds.length > 0);
  });
  const [isTicketDesignOpen, setIsTicketDesignOpen] = useState(false);

  // Ticket Pass Template State
  const [ticketTemplate, setTicketTemplate] = useState<TicketTemplateId>(() => {
    return eventToEdit?.ticketTemplate || 'none';
  });
  const [ticketCustomMessage, setTicketCustomMessage] = useState<string>(() => {
    return eventToEdit?.ticketCustomMessage || '';
  });
  const [isPreviewTicketModalOpen, setIsPreviewTicketModalOpen] = useState(false);

  const addressTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const addressAbortControllerRef = useRef<AbortController | null>(null);

  const isEditing = !!eventToEdit;

  useEffect(() => {
    let isMounted = true;
    const fetchAvailableEvents = async () => {
      setIsLoadingAvailableEvents(true);
      try {
        const q = query(collection(db, 'events'), limit(50));
        const snap = await getDocs(q);
        if (!isMounted) return;
        const list: EventDoc[] = [];
        snap.forEach(docSnap => {
          if (eventToEdit?.id && docSnap.id === eventToEdit.id) return;
          const d = docSnap.data();
          const dDate = tsToDate(d.startAt);
          const isUpcoming = dDate ? dDate.getTime() >= Date.now() - 2 * 60 * 60 * 1000 : false;
          if (d.status !== 'canceled' && d.status !== 'draft' && isUpcoming) {
            list.push({ id: docSnap.id, ...d } as EventDoc);
          }
        });
        list.sort((a, b) => (tsToDate(a.startAt)?.getTime() || 0) - (tsToDate(b.startAt)?.getTime() || 0));
        setAvailableEvents(list);
      } catch (e) {
        console.error('Failed to load available events for similarity mapping:', e);
      } finally {
        if (isMounted) setIsLoadingAvailableEvents(false);
      }
    };

    fetchAvailableEvents();
    return () => {
      isMounted = false;
    };
  }, [eventToEdit?.id]);

  const revokePreview = (photo: EventPhotoItem) => {
    if (photo.file) {
      try { URL.revokeObjectURL(photo.url); } catch { /* already released */ }
    }
  };

  // New photos go to the end, so adding photos never changes the cover
  const handlePhotoFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    const slots = MAX_EVENT_PHOTOS - photos.length;
    if (slots <= 0) {
      toast.error(`You can add up to ${MAX_EVENT_PHOTOS} photos`);
      return;
    }
    const images = files.filter((f) => f.type.startsWith('image/'));
    const fitting = images.filter((f) => f.size < MAX_PHOTO_BYTES);
    if (images.length < files.length) toast.error('Only image files can be added');
    if (fitting.length < images.length) toast.error('Photos must be smaller than 25 MB');
    const toAdd = fitting.slice(0, slots);
    if (fitting.length > slots) toast(`Only ${slots} more photo(s) fit (max ${MAX_EVENT_PHOTOS})`, { icon: 'ℹ️' });
    if (toAdd.length === 0) return;
    setPhotos((prev) => [...prev, ...toAdd.map((file) => ({ id: uuid(), url: URL.createObjectURL(file), file }))]);
  };

  const handleAddPhotoUrl = () => {
    const url = photoUrlInput.trim();
    if (!url) return;
    if (!isValidPhotoUrl(url)) {
      toast.error('Please enter a valid http(s) image link');
      return;
    }
    if (photos.length >= MAX_EVENT_PHOTOS) {
      toast.error(`You can add up to ${MAX_EVENT_PHOTOS} photos`);
      return;
    }
    if (photos.some((p) => !p.file && p.url === url)) {
      toast.error('That photo is already added');
      return;
    }
    setPhotos((prev) => [...prev, { id: uuid(), url }]);
    setPhotoUrlInput('');
  };

  const removePhoto = (id: string) => {
    const photo = photos.find((p) => p.id === id);
    if (photo) revokePreview(photo);
    setPhotos((prev) => prev.filter((p) => p.id !== id));
  };

  const makeCoverPhoto = (id: string) => {
    setPhotos((prev) => {
      const photo = prev.find((p) => p.id === id);
      return photo ? [photo, ...prev.filter((p) => p.id !== id)] : prev;
    });
  };

  const handleClose = () => {
    setPreviewMode(false);
    reset();
    setTags([]);
    setTagInput('');
    setInvitedUserIds([]);
    setInvitedUserDetails({});
    setUserSearchQuery('');
    setSearchResults([]);
    setEventVisibility('public');
    setIsFeatured(false);

    photos.forEach(revokePreview);
    setPhotos([]);
    setPhotoUrlInput('');
    setHighlightItems([]);
    setScheduleItems([]);
    setWhatToBringItems([]);
    setFaqItems([]);
    setCustomSubtitle('');
    setCustomQuote('');
    setSelectedSimilarEventIds([]);
    setSimilarEventsSearch('');
    setTicketTemplate(eventToEdit?.ticketTemplate || 'none');
    setTicketCustomMessage(eventToEdit?.ticketCustomMessage || '');
    setIsPreviewTicketModalOpen(false);

    // Cleanup address autocomplete
    setAddressSuggestions([]);
    setShowAddressSuggestions(false);
    setIsVenueResolving(false);

    // Cleanup venue suggestions
    setVenueSuggestions([]);
    setShowVenueSuggestions(false);

    if (addressTimeoutRef.current) {
      clearTimeout(addressTimeoutRef.current);
    }
    if (addressAbortControllerRef.current) {
      addressAbortControllerRef.current.abort();
    }

    onClose();
  };

  // Load photos only when a different event is opened: a live refresh of the same event (new RSVP,
  // seat count) must not throw away photos the admin has added, removed or reordered but not saved
  const photosEventIdRef = useRef(eventToEdit?.id);
  useEffect(() => {
    if (photosEventIdRef.current === eventToEdit?.id) return;
    photosEventIdRef.current = eventToEdit?.id;
    photosRef.current.forEach(revokePreview);
    setPhotos(photoItems(eventToEdit));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventToEdit?.id]);

  // Release local previews of photos that were never saved
  useEffect(() => () => {
    photosRef.current.forEach((p) => {
      if (p.file) {
        try { URL.revokeObjectURL(p.url); } catch { /* already released */ }
      }
    });
  }, []);

  const { register, handleSubmit, formState: { errors }, reset, watch, setValue, getValues } = useForm<EventFormData>({
    resolver: zodResolver(eventSchema),
    defaultValues: isEditing ? {
      title: eventToEdit.title,
      description: eventToEdit.description,
      date: safeFormat(tsToDate(eventToEdit.startAt), 'yyyy-MM-dd'),
      time: safeFormat(tsToDate(eventToEdit.startAt), 'HH:mm'),
      endTime: eventToEdit.endAt ? safeFormat(tsToDate(eventToEdit.endAt), 'HH:mm') : undefined,
      endDate: eventToEdit.endAt ? safeFormat(tsToDate(eventToEdit.endAt), 'yyyy-MM-dd') : undefined,
      isAllDay: false, // Default to false for existing events
      location: eventToEdit.location,
      maxAttendees: eventToEdit.maxAttendees?.toString() || '',
      waitlistEnabled: eventToEdit.waitlistEnabled || false,
      waitlistLimit: eventToEdit.waitlistLimit?.toString() || '',
      waitlistCount: eventToEdit.waitlistCount?.toString() || '0',
      allowMembersToAddAttendees: eventToEdit.allowMembersToAddAttendees !== false,
      // Payment fields
      requiresPayment: eventToEdit.pricing?.requiresPayment || false,
      payThere: eventToEdit.pricing?.payThere || false,
      paymentMethod: eventToEdit.pricing?.paymentMethod || 'stripe',
      adultPrice: eventToEdit.pricing?.adultPrice !== undefined && eventToEdit.pricing.adultPrice > 0 ? centsToDollars(eventToEdit.pricing.adultPrice) : '',
      teenPrice: getStoredAgeGroupPriceDollars(eventToEdit.pricing, '11+', 'teenPrice'),
      childPrice: getStoredAgeGroupPriceDollars(eventToEdit.pricing, '6-10', 'childPrice'),
      toddlerPrice: getStoredAgeGroupPriceDollars(eventToEdit.pricing, '3-5', 'toddlerPrice'),
      infantPrice: getStoredAgeGroupPriceDollars(eventToEdit.pricing, '0-2', 'infantPrice'),
      currency: eventToEdit.pricing?.currency || 'USD',
      refundAllowed: eventToEdit.pricing?.refundPolicy?.allowed === true,
      allowCancellation: eventToEdit.pricing?.allowCancellation === true,
      cancellationPolicyText: eventToEdit.pricing?.cancellationPolicyText || 'All ticket purchases, event support contributions, and fees for this event are strictly non-refundable once confirmed.',
      eventSupportAmountEnabled: eventToEdit.pricing?.eventSupportAmount ? true : false,
      eventSupportAmount: eventToEdit.pricing?.eventSupportAmount ? centsToDollars(eventToEdit.pricing.eventSupportAmount) : '',
      // Events saved before this setting existed charge support per person
      eventSupportMode: eventToEdit.pricing?.eventSupportMode || 'per_person',
    } : {
      date: safeFormat(new Date(), 'yyyy-MM-dd'), // Default to today
      time: safeFormat(new Date(), 'HH:mm'), // Default to current time
      isAllDay: false, // Default to false for new events
      duration: '1', // Default 1 hour duration
      allowMembersToAddAttendees: true, // Default to true for new events
      maxAttendees: '',
      requiresPayment: false, // Default to free events
      payThere: false, // Default to no pay there
      paymentMethod: 'stripe', // Default to Stripe
      currency: 'USD', // Default currency
      adultPrice: '',
      teenPrice: '',
      childPrice: '',
      toddlerPrice: '',
      infantPrice: '',
      refundAllowed: false, // Default no refunds
      allowCancellation: true, // Default to allowing cancellations
      cancellationPolicyText: 'Please notify us if you can no longer attend so another mom can take your spot.',
      eventSupportAmountEnabled: false, // Default to no event support amount
      eventSupportAmount: '', // Default empty
      eventSupportMode: 'per_booking', // New events: support once per family
    },
  });

  // Watch form values for smart defaults
  const watchedDate = watch('date');
  const watchedTime = watch('time');
  const watchedEndTime = watch('endTime');
  const watchedEndDate = watch('endDate');
  const watchedIsAllDay = watch('isAllDay');
  const watchedDuration = watch('duration');
  const watchedTitle = watch('title');
  const watchedDescription = watch('description');
  const watchedVenueName = watch('venueName');
  const watchedVenueAddress = watch('venueAddress');
  const watchedLocation = watch('location');
  const watchedMaxAttendees = watch('maxAttendees');

  // Watch payment fields for live calculation
  const watchedAdultPrice = watch('adultPrice');
  const watchedTeenPrice = watch('teenPrice');
  const watchedChildPrice = watch('childPrice');
  const watchedToddlerPrice = watch('toddlerPrice');
  const watchedInfantPrice = watch('infantPrice');
  const watchedEventSupportAmount = watch('eventSupportAmount');
  const watchedCurrency = watch('currency');
  const watchedRefundAllowed = watch('refundAllowed');
  const watchedRefundDeadline = watch('refundDeadline');
  const watchedEventSupportAmountEnabled = watch('eventSupportAmountEnabled');
  const watchedRequiresPayment = watch('requiresPayment');
  const watchedPayThere = watch('payThere');
  const watchedPaymentMethod = watch('paymentMethod');

  // Smart template suggestion based on title keywords
  useEffect(() => {
    if (!eventToEdit && watchedTitle) {
      const lower = watchedTitle.toLowerCase();
      if (
        lower.includes('diwali') ||
        lower.includes('deepavali') ||
        lower.includes('pooja') ||
        lower.includes('puja') ||
        lower.includes('festival of light')
      ) {
        setTicketTemplate('diwali_diya');
      } else if (lower.includes('vip') || lower.includes('gala') || lower.includes('gold')) {
        setTicketTemplate('golden_vip');
      } else if (lower.includes('holiday') || lower.includes('christmas') || lower.includes('celebration')) {
        setTicketTemplate('holiday_envelope');
      }
    }
  }, [watchedTitle, eventToEdit]);

  const parseLocalDateTime = (dateStr?: string | null, timeStr?: string | null): Date => {
    const d = (dateStr || '').trim();
    const t = (timeStr || '').trim();
    if (!d) return new Date();
    // Safari-safe: always include seconds
    const iso = t ? `${d}T${t}:00` : `${d}T00:00:00`;
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  };

  const buildPricingConfig = (data: EventFormData): EventPricing | undefined => {
    // Mirrors the onSubmit pricing logic so preview matches saved events.
    let pricing: EventPricing | undefined;

    if (data.requiresPayment) {
      const adultPrice = data.adultPrice ? dollarsToCents(data.adultPrice) : 0;

      const ageGroupPricing: Partial<Record<AgeGroup, number>> = {
        adult: adultPrice,
      };

      const configuredAgeGroups: AgeGroup[] = ['adult'];

      if (data.infantPrice !== undefined && String(data.infantPrice).trim() !== '') {
        ageGroupPricing['0-2'] = dollarsToCents(data.infantPrice);
        configuredAgeGroups.push('0-2');
      }
      if (data.toddlerPrice !== undefined && String(data.toddlerPrice).trim() !== '') {
        ageGroupPricing['3-5'] = dollarsToCents(data.toddlerPrice);
        configuredAgeGroups.push('3-5');
      }
      if (data.childPrice !== undefined && String(data.childPrice).trim() !== '') {
        ageGroupPricing['6-10'] = dollarsToCents(data.childPrice);
        configuredAgeGroups.push('6-10');
      }
      if (data.teenPrice !== undefined && String(data.teenPrice).trim() !== '') {
        ageGroupPricing['11+'] = dollarsToCents(data.teenPrice);
        configuredAgeGroups.push('11+');
      }

      pricing = PaymentService.createPaidEventPricing(adultPrice, ageGroupPricing, data.currency || 'USD');
      pricing.configuredAgeGroups = configuredAgeGroups;
      pricing.paymentMethod = data.paymentMethod || 'stripe';
      pricing.allowCancellation = data.allowCancellation === true;
      pricing.cancellationPolicyText = data.cancellationPolicyText || 'All ticket purchases, event support contributions, and fees for this event are strictly non-refundable once confirmed.';

      if (data.allowCancellation || data.refundAllowed) {
        const policy: any = {
          allowed: true,
          feePercentage: 5,
        };
        if (data.refundDeadline) {
          policy.deadline = Timestamp.fromDate(new Date(data.refundDeadline + 'T00:00:00'));
        }
        pricing.refundPolicy = policy;
      } else {
        pricing.refundPolicy = { allowed: false };
      }
    } else if (data.payThere) {
      pricing = PaymentService.createDefaultPricing();
      pricing.payThere = true;
      pricing.allowCancellation = data.allowCancellation === true;
    } else {
      pricing = PaymentService.createDefaultPricing();
      pricing.allowCancellation = data.allowCancellation === true;
    }

    if (data.eventSupportAmountEnabled && data.eventSupportAmount) {
      const eventSupportAmount = dollarsToCents(data.eventSupportAmount);
      if (eventSupportAmount > 0) {
        if (!pricing) pricing = PaymentService.createDefaultPricing();
        pricing.eventSupportAmount = eventSupportAmount;
        pricing.eventSupportMode = data.eventSupportMode || 'per_booking';
      }
    }

    // If Stripe payment mode is active, calculate and save charged prices
    if (pricing && pricing.paymentMethod !== 'zelle' && !pricing.isFree && !pricing.payThere) {
      const adultNet = pricing.adultPrice || 0;
      const supportNet = pricing.eventSupportAmount || 0;
      if (adultNet > 0 || supportNet > 0) {
        const propBreakdown = calculateProportionalPricing(adultNet, supportNet);
        pricing.adultChargePrice = propBreakdown.ticketCharge;
        if (supportNet > 0) {
          pricing.eventSupportChargeAmount = propBreakdown.supportCharge;
        }
      }
      if (pricing.ageGroupPricing && pricing.ageGroupPricing.length > 0) {
        pricing.ageGroupPricing = pricing.ageGroupPricing.map((ag) => {
          if (ag.price > 0 || supportNet > 0) {
            const agProp = calculateProportionalPricing(ag.price, supportNet);
            return {
              ...ag,
              chargePrice: agProp.ticketCharge,
            };
          }
          return ag;
        });
      }
    }

    return pricing;
  };

  const previewEvent = useMemo<EventDoc>(() => {
    const startAt = parseLocalDateTime(watchedDate, watchedTime);

    let endAt: Date | undefined;
    if (!watchedIsAllDay) {
      if (watchedEndDate && watchedEndTime) {
        endAt = parseLocalDateTime(watchedEndDate, watchedEndTime);
      } else if (watchedDuration) {
        const hours = Number(watchedDuration);
        if (!Number.isNaN(hours) && hours > 0) {
          endAt = new Date(startAt.getTime() + hours * 60 * 60 * 1000);
        }
      }
    }

    const title = (watchedTitle || '').trim() || 'Untitled event';
    const description = (watchedDescription || '').trim() || 'Add a description to see it here.';
    const imageUrl = photos[0]?.url;

    const maxAttendeesNum = Number(watchedMaxAttendees);
    const maxAttendees = Number.isFinite(maxAttendeesNum) && maxAttendeesNum > 0 ? maxAttendeesNum : undefined;

    const previewPricing = buildPricingConfig(getValues());

    return {
      id: 'preview',
      title,
      description,
      startAt,
      endAt,
      allDay: !!watchedIsAllDay,
      duration: watchedDuration ? Number(watchedDuration) : undefined,
      location: watchedLocation?.trim() || undefined,
      venueName: watchedVenueName?.trim() || undefined,
      venueAddress: watchedVenueAddress?.trim() || undefined,
      imageUrl,
      maxAttendees,
      tags: tags.length ? tags : undefined,
      visibility: eventVisibility,
      invitedUserIds: eventVisibility === 'private' ? invitedUserIds : undefined,
      waitlistEnabled,
      waitlistCount: waitlistCount ? Number(waitlistCount) : undefined,
      pricing: previewPricing,
      isReadOnly,
      isFeatured,
      featured: isFeatured,
      attendingCount: 0,
      galleryImages: photos.map((p) => p.url),
      subtitle: customSubtitle?.trim() || undefined,
      highlights: highlightItems.filter(h => (h?.title || '').trim().length > 0),
      schedule: scheduleItems.filter(s => (s?.title || '').trim().length > 0),
      whatToBring: whatToBringItems.filter(w => (w?.name || '').trim().length > 0),
      faqs: faqItems.filter(f => (f?.question || '').trim().length > 0 && (f?.answer || '').trim().length > 0),
      cursiveQuote: customQuote?.trim() || undefined,
      similarEventIds: selectedSimilarEventIds.length > 0 ? selectedSimilarEventIds : undefined,
    };
  }, [
    buildPricingConfig,
    customQuote,
    customSubtitle,
    eventVisibility,
    faqItems,
    getValues,
    highlightItems,
    invitedUserIds,
    photos,
    scheduleItems,
    selectedSimilarEventIds,
    tags,
    waitlistCount,
    waitlistEnabled,
    whatToBringItems,
    watchedAdultPrice,
    watchedChildPrice,
    watchedCurrency,
    watchedDate,
    watchedDescription,
    watchedDuration,
    watchedEndDate,
    watchedEndTime,
    watchedEventSupportAmountEnabled,
    watchedIsAllDay,
    watchedLocation,
    watchedMaxAttendees,
    watchedPayThere,
    watchedPaymentMethod,
    watchedRefundAllowed,
    watchedRefundDeadline,
    watchedRequiresPayment,
    watchedTeenPrice,
    watchedTime,
    watchedTitle,
    watchedToddlerPrice,
    watchedInfantPrice,
    watchedEventSupportAmount,
    watchedVenueAddress,
    watchedVenueName,
    isReadOnly,
  ]);

  const EventPreviewCard: React.FC<{ event: EventDoc }> = ({ event }) => {
    const start = tsToDate(event.startAt);
    const end = event.endAt ? tsToDate(event.endAt) : null;

    const formatEventDate = (date: any) => safeFormat(date, 'MMM dd, yyyy', 'Date TBD');
    const formatEventTime = (date: any) => safeFormat(date, 'h:mm a', '');

    const totalAttendeeCount = typeof event.attendingCount === 'number' ? event.attendingCount : 0;
    const hasEnd = !event.allDay && !!end;

    const startingPriceCents =
      [
        event.pricing?.adultPrice,
        event.pricing?.teenPrice,
        event.pricing?.childPrice,
        event.pricing?.toddlerPrice,
        event.pricing?.infantPrice,
      ]
        .filter((v): v is number => typeof v === 'number' && v > 0)
        .sort((a, b) => a - b)[0] ?? null;

    const supportNetCents =
      typeof event.pricing?.eventSupportAmount === 'number' && event.pricing.eventSupportAmount > 0
        ? event.pricing.eventSupportAmount
        : 0;

    return (
      <div className="bg-white rounded-xl shadow-md hover:shadow-lg transition-all duration-300 overflow-hidden border border-gray-200 flex flex-col scroll-mt-20 relative w-full max-w-lg mx-auto h-auto">
        {/* Event Image */}
        <div className="w-full h-48 sm:h-56 md:h-64 flex-shrink-0 relative bg-gray-100">
          <div className="w-full h-full overflow-hidden rounded-t-xl">
            <EventImage
              src={event.imageUrl}
              alt={event.title}
              fit="contain"
              aspect="16/9"
              className="w-full h-full object-contain"
              title={event.title}
            />
          </div>
          {(event.isFeatured || (event as any).featured) && (
            <div className="absolute top-3 left-3 z-10">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F25129] text-white text-[11px] font-extrabold uppercase tracking-wider shadow-md">
                ★ FEATURED
              </span>
            </div>
          )}
        </div>

        {/* Event Content */}
        <div className="p-6 flex flex-col flex-1">
          <h3 className="text-lg sm:text-xl font-semibold text-gray-900 mb-3 line-clamp-1 truncate flex-shrink-0">
            {event.title}
          </h3>

          <div className="mb-4 relative flex flex-col">
            {event.description?.trim() ? (
              <p className="text-gray-600 text-sm md:text-base leading-5 md:leading-6 line-clamp-2 overflow-hidden break-words">
                {stripMarkdownToPlainText(event.description)}
              </p>
            ) : (
              <p className="text-gray-400 italic text-sm h-full flex items-center">No description available</p>
            )}
          </div>

          <div className="space-y-3 mb-4">
            {/* Line 1: Date and Time */}
            <div className="flex items-center gap-4 text-gray-700 text-sm sm:text-base flex-wrap">
              <div className="flex items-center gap-2.5">
                <Calendar className="w-5 h-5 text-[#F25129] flex-shrink-0" />
                <span className="font-normal">{formatEventDate(start)}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Clock className="w-5 h-5 text-[#F25129] flex-shrink-0" />
                <span className="font-normal">
                  {event.allDay ? 'All day' : formatEventTime(start)}
                  {hasEnd ? ` - ${formatEventTime(end)}` : ''}
                </span>
              </div>
            </div>

            {/* Line 2: Attendees and Price */}
            <div className="flex items-center gap-4 text-gray-700 text-sm sm:text-base flex-wrap">
              <div className="flex items-center gap-2.5">
                <Users className="w-5 h-5 text-[#F25129] flex-shrink-0" />
                <span className="font-normal">
                  {totalAttendeeCount} attending
                  {event.maxAttendees ? ` / ${event.maxAttendees} max` : ''}
                </span>
              </div>

              {event.pricing?.payThere ? (
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2.5">
                    <Tag className="w-5 h-5 text-blue-600 flex-shrink-0" />
                    <span className="font-semibold text-blue-600">Pay There</span>
                  </div>
                </div>
              ) : event.pricing && event.pricing.requiresPayment && startingPriceCents ? (
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2.5">
                    <Tag className="w-5 h-5 text-blue-600 flex-shrink-0" />
                    <span className="font-semibold text-blue-600">${(startingPriceCents / 100).toFixed(2)}</span>
                  </div>
                  {supportNetCents > 0 && (
                    <div className="text-xs text-gray-600 ml-7">Event Support: ${(supportNetCents / 100).toFixed(2)}</div>
                  )}
                </div>
              ) : supportNetCents > 0 ? (
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2.5">
                    <Tag className="w-5 h-5 text-blue-600 flex-shrink-0" />
                    <span className="font-semibold text-blue-600">${(supportNetCents / 100).toFixed(2)}</span>
                  </div>
                  <div className="text-xs text-gray-600 ml-7">Event Support</div>
                </div>
              ) : (
                <div className="flex items-center gap-2.5">
                  <Tag className="w-5 h-5 text-gray-500 flex-shrink-0" />
                  <span className="font-semibold text-gray-500">Free</span>
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons (preview-only, disabled) */}
          <div className="flex items-center justify-between mt-auto pt-2 pb-4 relative z-10" style={{ minHeight: '60px' }}>
            <div className="flex gap-1 flex-1">
              <button
                type="button"
                disabled
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg font-semibold transition-all duration-200 text-xs shadow-sm bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed"
              >
                Going
              </button>
              <button
                type="button"
                disabled
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg font-semibold transition-all duration-200 text-xs shadow-sm bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed"
              >
                Can't Go
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Calculate prices based on payment method
  // For Zelle: Show NET prices directly (no Stripe fees)
  // For Stripe: Calculate with proportional Stripe fees
  const calculatePricingPreview = (ticketPrice: string, supportAmount: string) => {
    if (!ticketPrice) return null;

    const ticketCents = dollarsToCents(ticketPrice);
    const supportCents = dollarsToCents(supportAmount || '0');

    // For Zelle, show NET prices directly
    if (paymentMethod === 'zelle') {
      return {
        ticketNet: ticketCents,
        supportNet: supportCents,
        ticketCharge: ticketCents,
        supportCharge: supportCents,
        totalCharge: ticketCents + supportCents,
        ticketChargeDisplay: `$${(ticketCents / 100).toFixed(2)}`,
        supportChargeDisplay: `$${(supportCents / 100).toFixed(2)}`,
        totalChargeDisplay: `$${((ticketCents + supportCents) / 100).toFixed(2)}`,
        ticketStripeFee: 0,
        supportStripeFee: 0,
        totalStripeFee: 0,
        ticketStripeFeeDisplay: '$0.00',
        supportStripeFeeDisplay: '$0.00',
        totalStripeFeeDisplay: '$0.00'
      };
    }

    // For Stripe, calculate with proportional fees
    return calculateProportionalPricing(ticketCents, supportCents);
  };

  const adultPricing = watchedAdultPrice
    ? calculatePricingPreview(watchedAdultPrice, watchedEventSupportAmount || '0')
    : null;
  const teenPricing = watchedTeenPrice
    ? calculatePricingPreview(watchedTeenPrice, watchedEventSupportAmount || '0')
    : null;
  const childPricing = watchedChildPrice
    ? calculatePricingPreview(watchedChildPrice, watchedEventSupportAmount || '0')
    : null;
  const toddlerPricing = watchedToddlerPrice
    ? calculatePricingPreview(watchedToddlerPrice, watchedEventSupportAmount || '0')
    : null;
  const infantPricing = watchedInfantPrice
    ? calculatePricingPreview(watchedInfantPrice, watchedEventSupportAmount || '0')
    : null;

  // Smart defaults: Set end date to start date when start date changes
  useEffect(() => {
    if (watchedDate && !watchedEndDate && !isEditing && !isManuallyOverridden) {
      setValue('endDate', watchedDate);
    }
  }, [watchedDate, watchedEndDate, setValue, isEditing, isManuallyOverridden]);

  // Smart defaults: Set end time to start time + 1 hour when start time changes
  useEffect(() => {
    if (watchedTime && !watchedEndTime && !isEditing && !isManuallyOverridden) {
      const [hours, minutes] = watchedTime.split(':').map(Number);
      const endTime = new Date();
      endTime.setHours(hours + 1, minutes, 0, 0);
      const endTimeString = endTime.toTimeString().slice(0, 5);
      setValue('endTime', endTimeString);
    }
  }, [watchedTime, watchedEndTime, setValue, isEditing, isManuallyOverridden]);

  // Clear end date/time when switching to all-day
  useEffect(() => {
    if (watchedIsAllDay) {
      setValue('endTime', '');
      setValue('endDate', '');
      setValue('duration', '');
    }
  }, [watchedIsAllDay, setValue]);

  // Duration calculation: Auto-calculate end time when duration changes
  useEffect(() => {
    if (watchedDuration && watchedDate && watchedTime && !watchedIsAllDay && !isEditing && !isManuallyOverridden) {
      const durationHours = parseFloat(watchedDuration);
      if (!isNaN(durationHours) && durationHours > 0) {
        // Parse start date and time properly for Safari
        const [hours, minutes] = watchedTime.split(':').map(Number);
        const startDateTime = new Date(watchedDate + 'T' + watchedTime + ':00');

        // Add duration in milliseconds
        const endDateTime = new Date(startDateTime.getTime() + (durationHours * 60 * 60 * 1000));

        // Format end time
        const endTimeString = endDateTime.toTimeString().slice(0, 5);

        // Format end date
        const endDateString = safeFormat(endDateTime, 'yyyy-MM-dd');

        setValue('endTime', endTimeString);
        setValue('endDate', endDateString);
      }
    }
  }, [watchedDuration, watchedDate, watchedTime, watchedIsAllDay, setValue, isEditing, isManuallyOverridden]);

  // Load existing event data for editing
  useEffect(() => {
    if (eventToEdit) {
      // Load form data from existing event
      setValue('title', eventToEdit.title);
      setValue('description', eventToEdit.description);
      setValue('location', eventToEdit.location);
      setValue('venueName', eventToEdit.venueName || '');
      setValue('venueAddress', eventToEdit.venueAddress || '');
      setValue('maxAttendees', eventToEdit.maxAttendees?.toString() || '');
      setValue('waitlistLimit', eventToEdit.waitlistLimit?.toString() || '');
      setValue('waitlistCount', eventToEdit.waitlistCount?.toString() || '0');
      setValue('allowMembersToAddAttendees', eventToEdit.allowMembersToAddAttendees !== false);
      setAllowMembersToAddAttendees(eventToEdit.allowMembersToAddAttendees !== false);

      // Set read-only state
      setIsReadOnly(eventToEdit.isReadOnly || false);

      // Set featured state
      setIsFeatured(Boolean(eventToEdit.isFeatured || (eventToEdit as any).featured));

      // Set dates
      if (eventToEdit.startAt) {
        const startDate = eventToEdit.startAt.toDate ? eventToEdit.startAt.toDate() : new Date(eventToEdit.startAt);
        setValue('date', format(startDate, 'yyyy-MM-dd'));
        setValue('time', format(startDate, 'HH:mm'));

        if (eventToEdit.endAt) {
          const endDate = eventToEdit.endAt.toDate ? eventToEdit.endAt.toDate() : new Date(eventToEdit.endAt);
          setValue('endTime', format(endDate, 'HH:mm'));
        }
      }

      // Set tags
      if (eventToEdit.tags && eventToEdit.tags.length > 0) {
        setTags(eventToEdit.tags);
      }

      // Set visibility
      setEventVisibility(eventToEdit.visibility || 'public');

      // Set invited users - Updated to use invitedUserIds
      setInvitedUserIds(eventToEdit.invitedUserIds || []);

      // Load existing invited users for display
      if (eventToEdit.invitedUserIds && eventToEdit.invitedUserIds.length > 0) {
        // Set invited user IDs for display
        setInvitedUserIds(eventToEdit.invitedUserIds);
      }


      // Set rich experience details exactly as saved: a section the organizer left empty stays empty
      // (suggestions are only added with the "Pre-fill" / "Add suggestions" buttons)
      setHighlightItems(normalizeHighlights(eventToEdit.highlights));
      setScheduleItems(normalizeSchedule(eventToEdit.schedule));
      setWhatToBringItems(normalizeWhatToBring(eventToEdit.whatToBring));
      setFaqItems(normalizeFaqs(eventToEdit.faqs));
      setCustomSubtitle(eventToEdit.subtitle || '');
      setCustomQuote(eventToEdit.cursiveQuote || '');
      setSelectedSimilarEventIds(Array.isArray(eventToEdit.similarEventIds) ? eventToEdit.similarEventIds : []);

      // Set payment configuration
      if (eventToEdit.pricing) {
        setValue('requiresPayment', eventToEdit.pricing.requiresPayment || false);
        setValue('payThere', eventToEdit.pricing.payThere || false);
        setValue('currency', eventToEdit.pricing.currency || 'USD');
        setValue('refundAllowed', eventToEdit.pricing.refundPolicy?.allowed === true);
        setValue('allowCancellation', eventToEdit.pricing.allowCancellation === true || eventToEdit.pricing.refundPolicy?.allowed === true);
        setValue('cancellationPolicyText', eventToEdit.pricing.cancellationPolicyText || 'All ticket purchases, event support contributions, and fees for this event are strictly non-refundable once confirmed.');

        // Set age group pricing (load exact values without auto-generated defaults or ratios)
        const editPricing = (eventToEdit.pricing || {}) as any;
        const agArr = Array.isArray(editPricing.ageGroupPricing) ? editPricing.ageGroupPricing : [];
        const adultP = typeof editPricing.adultPrice === 'number'
          ? editPricing.adultPrice
          : (agArr.find((p: any) => p && (p.ageGroup === 'adult' || normalizeAgeGroup(p.ageGroup) === 'adult'))?.price ?? 0);

        setValue('adultPrice', typeof adultP === 'number' && adultP > 0 ? centsToDollars(adultP) : '');
        setValue('teenPrice', getStoredAgeGroupPriceDollars(editPricing, '11+', 'teenPrice'));
        setValue('childPrice', getStoredAgeGroupPriceDollars(editPricing, '6-10', 'childPrice'));
        setValue('toddlerPrice', getStoredAgeGroupPriceDollars(editPricing, '3-5', 'toddlerPrice'));
        setValue('infantPrice', getStoredAgeGroupPriceDollars(editPricing, '0-2', 'infantPrice'));

        // Set refund deadline
        if (eventToEdit.pricing.refundPolicy?.deadline) {
          const deadline = eventToEdit.pricing.refundPolicy.deadline.toDate ?
            eventToEdit.pricing.refundPolicy.deadline.toDate() :
            new Date(eventToEdit.pricing.refundPolicy.deadline);
          setValue('refundDeadline', format(deadline, 'yyyy-MM-dd'));
        }

        // Update payment state
        setRequiresPayment(eventToEdit.pricing.requiresPayment || false);
        setPayThere(eventToEdit.pricing.payThere || false);

        // Set event support amount
        if (eventToEdit.pricing.eventSupportAmount) {
          setValue('eventSupportAmountEnabled', true);
          setValue('eventSupportAmount', centsToDollars(eventToEdit.pricing.eventSupportAmount));
          setValue('eventSupportMode', eventToEdit.pricing.eventSupportMode || 'per_person');
          setEventSupportAmountEnabled(true);
        }
      }

      // Update waitlist state
      setWaitlistEnabled(eventToEdit.waitlistEnabled || false);
      setWaitlistCount(eventToEdit.waitlistCount?.toString() || '0');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventToEdit]); // setValue from react-hook-form is stable, no need to include in deps

  const addTag = (raw: string) => {
    const t = raw.trim().toLowerCase().replace(/\s+/g, '-');
    if (t && !tags.includes(t)) setTags([...tags, t]);
  };

  // Address autocomplete functions - Using FREE OpenStreetMap Nominatim API
  const searchAddresses = async (query: string) => {
    if (!query || query.length < 3) {
      setAddressSuggestions([]);
      setShowAddressSuggestions(false);
      return;
    }

    // Cancel previous request
    if (addressAbortControllerRef.current) {
      addressAbortControllerRef.current.abort();
    }

    const controller = new AbortController();
    addressAbortControllerRef.current = controller;

    setIsAddressLoading(true);

    try {
      // Use FREE OpenStreetMap Nominatim API
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=us&limit=8&addressdetails=1&extratags=1`,
        {
          signal: controller.signal,
          headers: {
            'User-Agent': 'MomsFitnessMojo/1.0'
          }
        }
      );

      if (response.ok) {
        const data = await response.json();
        setAddressSuggestions(data.map((item: any, index: number) => ({
          id: `osm_${index}`,
          description: item.display_name,
          mainText: item.name || item.display_name.split(',')[0],
          secondaryText: item.display_name.split(',').slice(1).join(',').trim(),
          type: 'osm',
          lat: item.lat,
          lon: item.lon,
          category: item.category || 'address'
        })));
        setShowAddressSuggestions(true);
      }
    } catch (error: any) {
      if (error.name !== 'AbortError') {
        console.error('Address search error:', error);
        setAddressSuggestions([]);
      }
    } finally {
      setIsAddressLoading(false);
    }
  };

  const handleAddressInput = (value: string) => {
    setValue('venueAddress', value);

    // Clear previous timeout
    if (addressTimeoutRef.current) {
      clearTimeout(addressTimeoutRef.current);
    }

    // Set new timeout for debounced search
    addressTimeoutRef.current = setTimeout(() => {
      searchAddresses(value);
    }, 300);
  };

  const selectAddress = (suggestion: any) => {
    const currentVenueName = getValues('venueName');
    const fullAddress = suggestion.description;

    // Extract venue name from address (first part before comma)
    const extractedVenueName = suggestion.mainText || fullAddress.split(',')[0].trim();

    // Check if venue name is already manually set by user
    const isVenueManuallySet = currentVenueName && currentVenueName.length > 0;

    if (isVenueManuallySet) {
      // User has manually set venue name, preserve it and clean the address
      let cleanAddress = fullAddress;

      // If the address starts with the venue name, remove it to avoid duplication
      if (cleanAddress.toLowerCase().startsWith(currentVenueName.toLowerCase())) {
        cleanAddress = cleanAddress.substring(currentVenueName.length).trim();
        // Remove leading comma if present
        if (cleanAddress.startsWith(',')) {
          cleanAddress = cleanAddress.substring(1).trim();
        }
      }

      setValue('venueAddress', cleanAddress);
    } else {
      // No venue name set, auto-populate both fields
      setValue('venueName', extractedVenueName);

      // Strip venue name from address to avoid duplication
      let cleanAddress = fullAddress;
      if (cleanAddress.toLowerCase().startsWith(extractedVenueName.toLowerCase())) {
        cleanAddress = cleanAddress.substring(extractedVenueName.length).trim();
        // Remove leading comma if present
        if (cleanAddress.startsWith(',')) {
          cleanAddress = cleanAddress.substring(1).trim();
        }
      }

      setValue('venueAddress', cleanAddress);
    }

    setShowAddressSuggestions(false);
    setAddressSuggestions([]);
  };

  // Auto-resolve address from venue name
  const resolveVenueAddress = async (venueName: string) => {
    if (!venueName || venueName.length < 3) {
      setIsVenueResolving(false);
      return;
    }

    // Cancel previous request
    if (addressAbortControllerRef.current) {
      addressAbortControllerRef.current.abort();
    }

    const controller = new AbortController();
    addressAbortControllerRef.current = controller;

    setIsVenueResolving(true);

    try {
      // Search for the venue name specifically
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(venueName)}&countrycodes=us&limit=1&addressdetails=1&extratags=1&class=amenity`,
        {
          signal: controller.signal,
          headers: {
            'User-Agent': 'MomsFitnessMojo/1.0'
          }
        }
      );

      if (response.ok) {
        const data = await response.json();
        if (data.length > 0) {
          const venue = data[0];
          const address = venue.display_name;
          setValue('venueAddress', address);

          // Show a brief success message
          toast.success(`📍 Address found: ${venue.name || venueName}`);
        } else {
          // No venue found, show helpful message
          toast(`No address found for "${venueName}". Try typing the address manually.`, { icon: 'ℹ️' });
        }
      }
    } catch (error: any) {
      if (error.name !== 'AbortError') {
        console.log('Venue address resolution failed:', error);
        // Don't show error to user, just silently fail
      }
    } finally {
      setIsVenueResolving(false);
    }
  };

  // Search for venue suggestions
  const searchVenues = async (query: string) => {
    if (!query || query.length < 3) {
      setVenueSuggestions([]);
      setShowVenueSuggestions(false);
      return;
    }

    // Cancel previous request
    if (addressAbortControllerRef.current) {
      addressAbortControllerRef.current.abort();
    }

    const controller = new AbortController();
    addressAbortControllerRef.current = controller;

    setIsVenueLoading(true);

    try {
      // Search for venues/businesses
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=us&limit=5&addressdetails=1&extratags=1&class=amenity&type=business`,
        {
          signal: controller.signal,
          headers: {
            'User-Agent': 'MomsFitnessMojo/1.0'
          }
        }
      );

      if (response.ok) {
        const data = await response.json();
        setVenueSuggestions(data.map((item: any, index: number) => ({
          id: `venue_${index}`,
          name: item.name || item.display_name.split(',')[0],
          address: item.display_name,
          type: item.type || 'venue',
          category: item.category || 'business',
          lat: item.lat,
          lon: item.lon
        })));
        setShowVenueSuggestions(true);
      }
    } catch (error: any) {
      if (error.name !== 'AbortError') {
        console.error('Venue search error:', error);
        setVenueSuggestions([]);
      }
    } finally {
      setIsVenueLoading(false);
    }
  };

  const selectVenue = (venue: any) => {
    setValue('venueName', venue.name);
    setValue('venueAddress', venue.address);
    setShowVenueSuggestions(false);
    setVenueSuggestions([]);
    toast.success(`📍 Venue selected: ${venue.name}`);
  };

  const handleVenueNameInput = (value: string) => {
    setValue('venueName', value);

    // Clear previous timeout
    if (addressTimeoutRef.current) {
      clearTimeout(addressTimeoutRef.current);
    }

    // Set new timeout for debounced venue search
    addressTimeoutRef.current = setTimeout(() => {
      searchVenues(value);
    }, 300); // 300ms delay for venue search
  };

  // Search users for invitation
  const handleUserSearch = async () => {
    if (!userSearchQuery.trim()) return;

    setIsSearching(true);
    try {
      // Search users by displayName or email
      const usersRef = collection(db, 'users');
      const q = query(
        usersRef,
        where('displayName', '>=', userSearchQuery),
        where('displayName', '<=', userSearchQuery + '\uf8ff'),
        limit(10)
      );

      const snapshot = await getDocs(q);
      const results = snapshot.docs.map(doc => ({
        id: doc.id,
        displayName: doc.data().displayName || 'Unknown User',
        email: doc.data().email || 'No email',
        photoURL: doc.data().photoURL
      }));

      setSearchResults(results);
    } catch (error) {
      console.error('Failed to search users:', error);
      toast.error('Failed to search users');
    } finally {
      setIsSearching(false);
    }
  };

  // Add user to invitation list
  const handleInviteUser = (user: any) => {
    if (!invitedUserIds.includes(user.id)) {
      setInvitedUserIds([...invitedUserIds, user.id]);
      setInvitedUserDetails(prev => ({
        ...prev,
        [user.id]: user
      }));
      setSearchResults([]);
      setUserSearchQuery('');
      toast.success(`Invited ${user.displayName}`);
    }
  };

  // Remove user from invitation list
  const handleRemoveInvitedUser = (userId: string) => {
    setInvitedUserIds(invitedUserIds.filter(id => id !== userId));
    setInvitedUserDetails(prev => {
      const newDetails = { ...prev };
      delete newDetails[userId];
      return newDetails;
    });
  };

  const onSubmit = async (data: EventFormData) => {
    if (!currentUser) {
      toast.error('Please sign in to create an event.');
      return;
    }
    const canCreate =
      currentUser.role === 'admin' ||
      currentUser.role === 'trainer' ||
      (currentUser as any).isAdmin === true ||
      (currentUser.role === 'member' && currentUser.status === 'approved') ||
      eventVisibility === 'truly_public';
    if (!canCreate) {
      toast.error('You do not have permission to create events.');
      return;
    }

    // Handle all-day vs timed events
    let startAt: Date;
    let endAt: Date | undefined;

    if (data.isAllDay) {
      // All-day event: start at midnight of start date (Safari-safe)
      startAt = new Date(`${data.date}T00:00:00`);

      // For all-day events, end date is required
      if (data.endDate) {
        // Multi-day all-day event: end at midnight of end date (exclusive)
        endAt = new Date(`${data.endDate}T00:00:00`);
        endAt.setDate(endAt.getDate() + 1); // Make it exclusive
      } else {
        // Single-day all-day event: end at midnight of next day
        endAt = new Date(startAt.getTime());
        endAt.setDate(endAt.getDate() + 1);
      }
    } else {
      // Timed event: use start time (Safari-safe with ISO 8601 format)
      startAt = new Date(`${data.date}T${data.time || '00:00'}:00`);

      // Handle end time with optional end date for multi-day events
      if (data.endTime) {
        const endDateStr = data.endDate || data.date; // default to same day if no end date
        endAt = new Date(`${endDateStr}T${data.endTime}:00`);

        // Validate end date/time
        if (Number.isNaN(endAt.getTime())) {
          toast.error('Invalid end date or time');
          return;
        }

        // If no end date specified and end time <= start time, assume next day
        if (!data.endDate && endAt <= startAt) {
          endAt = new Date(endAt.getTime());
          endAt.setDate(endAt.getDate() + 1);
        }
      }
    }

    if (Number.isNaN(startAt.getTime())) {
      toast.error('Invalid start date or time');
      return;
    }
    if (endAt && Number.isNaN(endAt.getTime())) {
      toast.error('Invalid end time or date');
      return;
    }
    if (endAt && endAt <= startAt) {
      toast.error('End time must be after start time');
      return;
    }
    setIsLoading(true);
    try {
      // Create pricing configuration
      let pricing: EventPricing | undefined;
      if (data.requiresPayment) {
        const adultPrice = data.adultPrice ? dollarsToCents(data.adultPrice) : 0;

        // Build age group pricing object - only include values that were actually provided
        const ageGroupPricing: Partial<Record<AgeGroup, number>> = {
          'adult': adultPrice
        };

        const configuredAgeGroups: AgeGroup[] = ['adult'];

        // Only add child prices if they were explicitly entered (not empty)
        if (data.infantPrice !== undefined && String(data.infantPrice).trim() !== '') {
          ageGroupPricing['0-2'] = dollarsToCents(data.infantPrice);
          configuredAgeGroups.push('0-2');
        }
        if (data.toddlerPrice !== undefined && String(data.toddlerPrice).trim() !== '') {
          ageGroupPricing['3-5'] = dollarsToCents(data.toddlerPrice);
          configuredAgeGroups.push('3-5');
        }
        if (data.childPrice !== undefined && String(data.childPrice).trim() !== '') {
          ageGroupPricing['6-10'] = dollarsToCents(data.childPrice);
          configuredAgeGroups.push('6-10');
        }
        if (data.teenPrice !== undefined && String(data.teenPrice).trim() !== '') {
          ageGroupPricing['11+'] = dollarsToCents(data.teenPrice);
          configuredAgeGroups.push('11+');
        }

        pricing = PaymentService.createPaidEventPricing(adultPrice, ageGroupPricing, data.currency || 'USD');
        pricing.configuredAgeGroups = configuredAgeGroups;

        // Add payment method (Stripe or Zelle)
        pricing.paymentMethod = data.paymentMethod || 'stripe';
        pricing.allowCancellation = data.allowCancellation !== false;
        pricing.cancellationPolicyText = data.cancellationPolicyText || 'Please notify us if you can no longer attend so another mom can take your spot.';

        // Add refund policy aligned with cancellation setting
        if (data.allowCancellation || data.refundAllowed) {
          const policy: any = {
            allowed: true,
            feePercentage: 5 // Default 5% refund fee
          };
          if (data.refundDeadline) {
            policy.deadline = Timestamp.fromDate(new Date(data.refundDeadline + 'T00:00:00'));
          }
          pricing.refundPolicy = policy;
        } else {
          pricing.refundPolicy = {
            allowed: false
          };
        }

      } else if (data.payThere) {
        // Pay There event: treated as free event (no payment processing in app)
        // but marked as payThere so it displays differently
        pricing = PaymentService.createDefaultPricing();
        pricing.payThere = true;
        pricing.allowCancellation = data.allowCancellation !== false;
      } else {
        pricing = PaymentService.createDefaultPricing();
        pricing.allowCancellation = data.allowCancellation !== false;
      }

      // Add event support amount if enabled (independent of payment requirement)
      if (data.eventSupportAmountEnabled && data.eventSupportAmount) {
        const eventSupportAmount = dollarsToCents(data.eventSupportAmount);
        if (eventSupportAmount > 0) {
          if (!pricing) {
            pricing = PaymentService.createDefaultPricing();
          }
          pricing.eventSupportAmount = eventSupportAmount;
          pricing.eventSupportMode = data.eventSupportMode || 'per_booking';
        }
      }

      // If Stripe payment mode is active, calculate and save charged prices
      if (pricing && pricing.paymentMethod !== 'zelle' && !pricing.isFree && !pricing.payThere) {
        const adultNet = pricing.adultPrice || 0;
        const supportNet = pricing.eventSupportAmount || 0;
        if (adultNet > 0 || supportNet > 0) {
          const propBreakdown = calculateProportionalPricing(adultNet, supportNet);
          pricing.adultChargePrice = propBreakdown.ticketCharge;
          if (supportNet > 0) {
            pricing.eventSupportChargeAmount = propBreakdown.supportCharge;
          }
        }
        if (pricing.ageGroupPricing && pricing.ageGroupPricing.length > 0) {
          pricing.ageGroupPricing = pricing.ageGroupPricing.map((ag) => {
            if (ag.price > 0 || supportNet > 0) {
              const agProp = calculateProportionalPricing(ag.price, supportNet);
              return {
                ...ag,
                chargePrice: agProp.ticketCharge,
              };
            }
            return ag;
          });
        }
      }

      // Upload new photos (in parallel, results stay in list order); the first photo is the cover
      const photoUrls = await Promise.all(
        photos.map((p, i) =>
          p.file ? uploadFile(p.file, getStoragePath('events', `${i}_${p.file.name}`)) : Promise.resolve(p.url)
        )
      );
      const { imageUrl: coverUrl, galleryImages } = eventPhotoFields(photoUrls);

      // Clean structured fields
      const cleanHighlights = highlightItems
        .map(h => ({ ...h, icon: (h?.icon || '').trim() || '✨', title: (h?.title || '').trim() }))
        .filter(h => h.title.length > 0);

      const cleanSchedule = scheduleItems
        .map(s => ({ ...s, time: (s?.time || '').trim() || 'Start', title: (s?.title || '').trim(), description: (s?.description || '').trim() }))
        .filter(s => s.title.length > 0);

      const cleanWhatToBring = whatToBringItems
        .map(w => ({ ...w, icon: (w?.icon || '').trim() || '🎒', name: (w?.name || '').trim(), note: (w?.note || '').trim() }))
        .filter(w => w.name.length > 0);

      const cleanFaqs = faqItems
        .map(f => ({ question: (f?.question || '').trim(), answer: (f?.answer || '').trim() }))
        .filter(f => f.question.length > 0 && f.answer.length > 0);

      // Build event payload (no undefineds)
      const eventData = stripUndefined({
        title: data.title.trim(),
        titleLower: data.title.trim().toLowerCase(), // For EventTypeahead search
        description: data.description.trim(),
        startAt: Timestamp.fromDate(startAt),
        endAt: endAt ? Timestamp.fromDate(endAt) : undefined,
        allDay: Boolean(data.isAllDay), // Add all-day flag
        location: data.location?.trim() || data.venueAddress?.trim() || data.venueName?.trim() || undefined,
        venueName: data.venueName?.trim() || undefined,
        venueAddress: data.venueAddress?.trim() || undefined,
        imageUrl: coverUrl ?? undefined, // always the first photo
        maxAttendees: data.maxAttendees && Number(data.maxAttendees) > 0 ? Number(data.maxAttendees) : undefined,
        waitlistEnabled: waitlistEnabled,
        waitlistLimit: data.waitlistLimit ? Number(data.waitlistLimit) : undefined,
        waitlistCount: data.waitlistCount ? Number(data.waitlistCount) : undefined,
        allowMembersToAddAttendees: allowMembersToAddAttendees,
        tags: tags.length > 0 ? tags : undefined,
        createdBy: isEditing ? (eventToEdit?.createdBy || currentUser.id) : currentUser.id,
        visibility: eventVisibility,
        invitedUserIds: eventVisibility === 'private' ? invitedUserIds : undefined,
        attendingCount: eventToEdit?.attendingCount ?? 0,
        pricing: pricing,
        isReadOnly: isReadOnly,
        isFeatured: isFeatured,
        featured: isFeatured,
        status: eventToEdit?.status || 'scheduled',
        createdAt: eventToEdit?.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
        // Rich Dynamic Presentation Fields (100% OPTIONAL)
        galleryImages: galleryImages.length > 0 ? galleryImages : undefined,
        subtitle: customSubtitle.trim() || undefined,
        highlights: cleanHighlights.length > 0 ? cleanHighlights : undefined,
        schedule: cleanSchedule.length > 0 ? cleanSchedule : undefined,
        whatToBring: cleanWhatToBring.length > 0 ? cleanWhatToBring : undefined,
        cursiveQuote: customQuote.trim() || undefined,
        faqs: cleanFaqs.length > 0 ? cleanFaqs : undefined,
        similarEventIds: selectedSimilarEventIds.length > 0 ? selectedSimilarEventIds : undefined,
        host: isEditing ? (eventToEdit?.host || {
          id: currentUser.id,
          name: currentUser.displayName || `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || 'Moms Fitness Mojo Host',
          title: currentUser.role === 'admin' ? 'Official Community Host' : 'Event Organizer',
          location: currentUser.city || 'Short Hills & Millburn',
          bio: currentUser.bio || 'A community of moms who move, connect, and inspire each other.',
          avatarUrl: currentUser.photoURL || '/logo.png',
        }) : {
          id: currentUser.id,
          name: currentUser.displayName || `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || 'Moms Fitness Mojo Host',
          title: currentUser.role === 'admin' ? 'Official Community Host' : 'Event Organizer',
          location: currentUser.city || 'Short Hills & Millburn',
          bio: currentUser.bio || 'A community of moms who move, connect, and inspire each other.',
          avatarUrl: currentUser.photoURL || '/logo.png',
        },
        socialProof: isEditing ? (eventToEdit?.socialProof || undefined) : undefined,
        promoCard: isEditing ? eventToEdit?.promoCard : {
          title: 'Fitness. Friendship. A Stronger You.',
          subtitle: 'Join a community of amazing moms today.',
          buttonText: 'Explore More Events',
          cursiveQuote: 'Stronger Moms\nBrighter Tomorrows ♡',
        },
        ticketTemplate: ticketTemplate,
        ticketCustomMessage: ticketCustomMessage.trim() || undefined,
      });

      console.log('🔍 Final eventData:', eventData);

      if (isEditing) {
        // Update existing event with clean deletion of optional fields if cleared by user
        const updatePayload: Record<string, any> = {
          ...eventData,
          isFeatured: isFeatured,
          featured: isFeatured,
          highlights: cleanHighlights.length > 0 ? cleanHighlights : deleteField(),
          schedule: cleanSchedule.length > 0 ? cleanSchedule : deleteField(),
          whatToBring: cleanWhatToBring.length > 0 ? cleanWhatToBring : deleteField(),
          faqs: cleanFaqs.length > 0 ? cleanFaqs : deleteField(),
          subtitle: customSubtitle.trim() ? customSubtitle.trim() : deleteField(),
          cursiveQuote: customQuote.trim() ? customQuote.trim() : deleteField(),
          imageUrl: coverUrl ?? deleteField(),
          galleryImages: galleryImages.length > 0 ? galleryImages : deleteField(),
          similarEventIds: selectedSimilarEventIds.length > 0 ? selectedSimilarEventIds : deleteField(),
          ticketTemplate: ticketTemplate,
          ticketCustomMessage: ticketCustomMessage.trim() ? ticketCustomMessage.trim() : deleteField(),
        };

        if (isFeatured) {
          // If marked as featured, atomically unfeature any other featured events
          const existingFeaturedIds = await EventFeaturedService.getFeaturedEventDocIds();
          const batch = writeBatch(db);

          for (const id of existingFeaturedIds) {
            if (id !== eventToEdit.id) {
              batch.update(doc(db, 'events', id), {
                isFeatured: false,
                featured: false,
                updatedAt: serverTimestamp(),
              });
            }
          }

          batch.update(doc(db, 'events', eventToEdit.id), updatePayload);
          await batch.commit();
        } else {
          await updateDoc(doc(db, 'events', eventToEdit.id), updatePayload);
        }

        // Note: Cloud Functions handle event_teasers collection management
        // No need to manually manage teasers here

        toast.success('Event updated successfully!');
      } else {
        // Create new event
        if (isFeatured) {
          // If marked as featured, atomically unfeature any past featured events and create new featured event
          const existingFeaturedIds = await EventFeaturedService.getFeaturedEventDocIds();
          const batch = writeBatch(db);

          for (const id of existingFeaturedIds) {
            batch.update(doc(db, 'events', id), {
              isFeatured: false,
              featured: false,
              updatedAt: serverTimestamp(),
            });
          }

          const newDocRef = doc(collection(db, 'events'));
          batch.set(newDocRef, eventData);
          await batch.commit();
        } else {
          await addDoc(collection(db, 'events'), eventData);
        }
        // Note: Cloud Functions handle event_teasers collection management
        // No need to manually create teasers here
        toast.success('Event created successfully!');
      }

      handleClose(); // Use the centralized close function
      onEventCreated();
    } catch (e: any) {
      console.error('Error saving event:', e);
      toast.error(e?.message || `Failed to ${isEditing ? 'update' : 'create'} event`);
    } finally {
      setIsLoading(false);
    }
  };

  const onFormError = (fieldErrors: any) => {
    console.warn('Event form validation errors:', fieldErrors);
    const keys = Object.keys(fieldErrors);
    if (keys.length > 0) {
      const firstKey = keys[0];
      const errorMsg = fieldErrors[firstKey]?.message || `Please check the ${firstKey} field.`;
      toast.error(String(errorMsg));
    } else {
      toast.error('Please complete all required fields.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />

      <motion.div
        layout
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
        className={`relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/5 ${previewMode ? 'max-w-7xl' : 'max-w-4xl lg:max-w-5xl'
          }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#F25129] to-[#FFC107] px-4 py-3 text-white sm:px-6 sm:py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {previewMode && (
                <button
                  type="button"
                  onClick={() => setPreviewMode(false)}
                  className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white shadow-sm hover:bg-white/20"
                  aria-label="Back to editor"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <h2 className="truncate text-lg font-bold sm:text-2xl">
                {isEditing ? 'Edit Event' : 'Create New Event'}
              </h2>
            </div>
            <p className="mt-0.5 hidden truncate text-sm text-white/90 sm:block">
              Preview your event before publishing.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewMode((v) => !v)}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-white/10 shadow-sm transition hover:bg-white/20 ${previewMode ? 'ring-2 ring-white/30' : ''
                }`}
              title={previewMode ? 'Hide preview' : 'Show preview'}
              aria-pressed={previewMode}
            >
              <Eye className={`h-5 w-5 ${previewMode ? 'text-white' : 'text-white'}`} />
            </button>

            <button
              type="button"
              onClick={handleClose}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white shadow-sm transition hover:bg-white/20"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
          {/* Editor */}
          <div className={`min-h-0 flex-1 overflow-y-auto ${previewMode ? 'hidden md:block' : 'block'}`}>
            <form onSubmit={handleSubmit(onSubmit, onFormError)} className="p-6 space-y-6">
              {/* Section jump-nav */}
              <nav className="sticky top-0 z-20 -mx-6 -mt-6 mb-2 px-6 py-3 bg-white/95 backdrop-blur border-b border-gray-100 flex gap-2 overflow-x-auto">
                {FORM_SECTIONS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
        window.dispatchEvent(new CustomEvent('event-form:open', { detail: s.id }));
        document.getElementById(`event-form-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-gray-600 bg-gray-50 border border-gray-200 hover:text-[#F25129] hover:border-[#F25129]/40 hover:bg-orange-50 transition-colors"
                  >
                    <span className="w-4 h-4 rounded-full bg-[#F25129]/10 text-[#F25129] text-[10px] font-bold flex items-center justify-center">{s.step}</span>
                    {s.title}
                  </button>
                ))}
              </nav>

              <FormSection id="basics" step="1" title="Basics" subtitle="Name, description, cover image and tags" icon={FileText}>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Event Title</label>
                  <div className="relative">
                    <FileText className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      {...register('title')}
                      type="text"
                      disabled={isLoading}
                      className={`w-full pl-10 pr-4 py-3 rounded-lg border ${errors.title ? 'border-red-300' : 'border-gray-300'} focus:ring-2 focus:ring-[#F25129] focus:border-transparent`}
                      placeholder="Enter event title"
                    />
                  </div>
                  {errors.title && <p className="mt-1 text-sm text-red-600">{errors.title.message}</p>}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-sm font-medium text-gray-700">Description</label>
                    <span className="text-xs text-gray-400">Markdown & ChatGPT formatted text supported</span>
                  </div>
                  <EventDescriptionEditor
                    value={watch('description') || ''}
                    onChange={(val) => setValue('description', val, { shouldValidate: true, shouldDirty: true })}
                    disabled={isLoading}
                    error={errors.description?.message}
                    minCharacters={5}
                    placeholder="Describe your event in detail... Paste from ChatGPT or use the toolbar above to style headings, bold text, and lists!"
                  />
                </div>

                {/* Admin Featured Event Spotlight Option */}
                {(currentUser?.role === 'admin' || (currentUser as any)?.isAdmin === true) && (
                  <div className={`p-4 rounded-xl border transition-all ${
                    isFeatured
                      ? 'bg-gradient-to-r from-amber-50 to-orange-50/60 border-amber-300 ring-2 ring-amber-400/20 shadow-xs'
                      : 'bg-slate-50/80 border-slate-200 hover:border-slate-300'
                  }`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className={`p-2 rounded-lg mt-0.5 transition-colors ${
                          isFeatured ? 'bg-amber-500 text-white shadow-xs' : 'bg-slate-200 text-slate-500'
                        }`}>
                          <Star className={`w-5 h-5 ${isFeatured ? 'fill-white' : ''}`} />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-slate-900">Featured Event Spotlight</span>
                            {isFeatured ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-amber-500 text-white shadow-xs">
                                ★ Active Featured
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-200 text-slate-600">
                                Optional
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed max-w-xl">
                            Feature this event prominently in the hero spotlight section at the top of the Events page. Marking this event as featured will automatically replace any previously featured event.
                          </p>
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1" title="Toggle featured event">
                        <input
                          type="checkbox"
                          checked={isFeatured}
                          onChange={(e) => setIsFeatured(e.target.checked)}
                          disabled={isLoading}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-amber-300/40 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-gradient-to-r peer-checked:from-amber-500 peer-checked:to-[#F25129]"></div>
                      </label>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="event-tagline" className="block text-sm font-medium text-gray-700 mb-1">
                      Tagline <span className="font-normal text-gray-400">(optional)</span>
                    </label>
                    <input
                      id="event-tagline"
                      type="text"
                      value={customSubtitle}
                      onChange={(e) => setCustomSubtitle(e.target.value)}
                      maxLength={120}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300 focus:ring-2 focus:ring-brand focus:border-transparent"
                      placeholder="e.g. An evening of lights, music and family fun"
                    />
                    <p className="mt-1 text-xs text-gray-500">Shown under the event title. Put questions in FAQs instead.</p>
                  </div>
                  <div>
                    <label htmlFor="event-caption" className="block text-sm font-medium text-gray-700 mb-1">
                      Photo caption <span className="font-normal text-gray-400">(optional)</span>
                    </label>
                    <textarea
                      id="event-caption"
                      value={customQuote}
                      onChange={(e) => setCustomQuote(e.target.value)}
                      rows={2}
                      maxLength={120}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300 focus:ring-2 focus:ring-brand focus:border-transparent"
                      placeholder="e.g. Move together, shine together ♡"
                    />
                    <p className="mt-1 text-xs text-gray-500">Handwritten line on the cover photo.</p>
                  </div>
                </div>
                <div className="p-4 bg-orange-50/40 border border-orange-200/70 rounded-xl space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <label className="block text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                        <ImageIcon className="w-4 h-4 text-[#F25129]" />
                        Event Photos (Optional)
                      </label>
                      <p className="text-xs text-slate-500 mt-0.5">
                        The first photo is the cover on event cards and at the top of the event page. New photos are
                        added at the end; use <span className="font-semibold">Make cover</span> to change the cover.
                      </p>
                    </div>
                    <span className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full ${photos.length >= MAX_EVENT_PHOTOS ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
                      {photos.length} / {Math.max(MAX_EVENT_PHOTOS, photos.length)}
                    </span>
                  </div>

                  {photos.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {photos.map((photo, idx) => (
                        <div
                          key={photo.id}
                          className={`relative rounded-xl overflow-hidden bg-white aspect-[4/3] shadow-2xs border ${idx === 0 ? 'border-[#F25129] ring-2 ring-[#F25129]/30' : 'border-slate-200'}`}
                        >
                          <img
                            src={photo.url}
                            alt={idx === 0 ? 'Cover photo' : `Photo ${idx + 1}`}
                            className="w-full h-full object-cover bg-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => removePhoto(photo.id)}
                            disabled={isLoading}
                            className="absolute top-1.5 right-1.5 p-1 bg-red-600/90 text-white rounded-full hover:bg-red-700 transition-colors shadow-xs disabled:opacity-50"
                            title="Remove photo"
                            aria-label={`Remove photo ${idx + 1}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                          <div className="absolute bottom-1.5 inset-x-1.5 flex items-center justify-between gap-1">
                            {idx === 0 ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#F25129] text-[10px] text-white rounded font-bold">
                                <Star className="w-3 h-3 fill-current" />
                                Cover
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => makeCoverPhoto(photo.id)}
                                disabled={isLoading}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-white/95 text-[10px] text-slate-800 rounded font-semibold shadow-xs hover:bg-white disabled:opacity-50"
                              >
                                <Star className="w-3 h-3" />
                                Make cover
                              </button>
                            )}
                            {photo.file && (
                              <span className="px-1.5 py-0.5 bg-black/60 text-[10px] text-white rounded font-medium">New</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {photos.length < MAX_EVENT_PHOTOS && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="event-photo-upload" className="block text-xs font-medium text-slate-700 mb-1">Upload photo(s)</label>
                        <input
                          id="event-photo-upload"
                          type="file"
                          accept="image/*"
                          multiple
                          disabled={isLoading}
                          onChange={handlePhotoFilesChange}
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent file:mr-3 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-orange-50 file:text-[#F25129] hover:file:bg-orange-100"
                        />
                      </div>
                      <div>
                        <label htmlFor="event-photo-link" className="block text-xs font-medium text-slate-700 mb-1">Or add a photo by link</label>
                        <div className="flex gap-1.5">
                          <input
                            id="event-photo-link"
                            type="url"
                            value={photoUrlInput}
                            onChange={(e) => setPhotoUrlInput(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddPhotoUrl(); } }}
                            placeholder="https://example.com/photo.jpg"
                            disabled={isLoading}
                            className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-lg border border-slate-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent"
                          />
                          <button
                            type="button"
                            onClick={handleAddPhotoUrl}
                            disabled={isLoading || !photoUrlInput.trim()}
                            className="px-3 py-1.5 text-xs font-medium bg-slate-800 text-white rounded-lg hover:bg-slate-700 disabled:opacity-40 transition-colors shrink-0"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Tags (Optional)</label>
                  <div className="relative">
                    <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(tagInput); setTagInput(''); } }}
                      disabled={isLoading}
                      className="w-full pl-10 pr-4 py-3 rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent"
                      placeholder="Add tags (e.g., yoga, running)"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {tags.map(t => (
                      <span key={t} className="px-3 py-1 bg-[#F25129]/10 text-[#F25129] rounded-full text-sm">
                        {t}
                        <button onClick={() => setTags(tags.filter(x => x !== t))} className="ml-2">x</button>
                      </span>
                    ))}
                  </div>
                </div>
              </FormSection>

              <FormSection id="when-where" step="2" title="When & Where" subtitle="Date, time, venue and capacity" icon={Calendar}>
                {/* Event Start, Type & Duration - All in One Compact Row */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-5 h-5 text-[#F25129]" />
                    <h3 className="text-sm font-medium text-gray-700">Event Details</h3>
                  </div>

                  {/* Two-Row Layout: Start/End aligned, All Day/Duration on right */}
                  <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                    {/* Row 1: Start Date & Time */}
                    <div className="lg:col-span-1">
                      <label className="block text-xs font-medium text-gray-700 mb-1">Start Date</label>
                      <div className="relative">
                        <Calendar className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                          {...register('date')}
                          type="date"
                          disabled={isLoading}
                          className={`w-full pl-8 pr-3 py-2 text-sm rounded-lg border ${errors.date ? 'border-red-300' : 'border-gray-300'} focus:ring-2 focus:ring-[#F25129] focus:border-transparent transition-all duration-200`}
                        />
                      </div>
                      {errors.date && <p className="mt-1 text-xs text-red-600">{errors.date.message}</p>}
                    </div>

                    <div className="lg:col-span-1">
                      <label className="block text-xs font-medium text-gray-700 mb-1">Start Time</label>
                      <div className="relative">
                        <Clock className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                          {...register('time')}
                          type="time"
                          disabled={isLoading}
                          className={`w-full pl-8 pr-3 py-2 text-sm rounded-lg border ${errors.time ? 'border-red-300' : 'border-gray-300'} focus:ring-2 focus:ring-[#F25129] focus:border-transparent transition-all duration-200`}
                        />
                      </div>
                      {errors.time && <p className="mt-1 text-xs text-red-600">{errors.time.message}</p>}
                    </div>

                    {/* All Day Event Checkbox */}
                    <div className="lg:col-span-1">
                      <label className="block text-xs font-medium text-gray-700 mb-1">Event Type</label>
                      <div className="flex items-center gap-2 p-2 bg-gray-50 rounded-lg border border-gray-200 h-[40px]">
                        <input
                          {...register('isAllDay')}
                          type="checkbox"
                          id="isAllDay"
                          disabled={isLoading}
                          className="w-4 h-4 text-[#F25129] border-gray-300 rounded focus:ring-[#F25129]"
                        />
                        <label htmlFor="isAllDay" className="text-xs font-medium text-gray-700 cursor-pointer">
                          All Day
                        </label>
                      </div>
                    </div>

                    {/* Duration Field - Only show when not all-day */}
                    {!watchedIsAllDay && (
                      <div className="lg:col-span-1">
                        <label className="block text-xs font-medium text-gray-700 mb-1">Duration</label>
                        <div className="flex items-center gap-2">
                          <div className="relative flex-1">
                            <Clock className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                              {...register('duration')}
                              type="number"
                              min="0.5"
                              max="168"
                              step="0.5"
                              disabled={isLoading}
                              className={`w-full pl-8 pr-3 py-2 text-sm rounded-lg border ${errors.duration ? 'border-red-300' : 'border-gray-300'} focus:ring-2 focus:ring-[#F25129] focus:border-transparent transition-all duration-200`}
                              placeholder="1"
                            />
                          </div>
                          <span className="text-xs text-gray-500 font-medium whitespace-nowrap">hrs</span>
                        </div>
                        {errors.duration && <p className="mt-1 text-xs text-red-600">{errors.duration.message}</p>}
                      </div>
                    )}
                  </div>

                  {/* Row 2: End Date & Time - Aligned with Start fields */}
                  {!watch('isAllDay') && (
                    <div className="grid grid-cols-1 lg:grid-cols-4 gap-3 mt-3">
                      <div className="lg:col-span-1">
                        <label className="block text-xs font-medium text-gray-700 mb-1">End Date</label>
                        <div className="relative">
                          <Calendar className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                          <input
                            {...register('endDate')}
                            type="date"
                            disabled={isLoading}
                            onChange={(e) => {
                              setIsManuallyOverridden(true);
                              register('endDate').onChange(e);
                            }}
                            className={`w-full pl-8 pr-3 py-2 text-sm rounded-lg border ${errors.endDate ? 'border-red-300' : 'border-gray-300'} focus:ring-2 focus:ring-[#F25129] focus:border-transparent transition-all duration-200`}
                          />
                        </div>
                        {errors.endDate && <p className="mt-1 text-xs text-red-600">{errors.endDate.message}</p>}
                      </div>

                      <div className="lg:col-span-1">
                        <label className="block text-xs font-medium text-gray-700 mb-1">End Time</label>
                        <div className="relative">
                          <Clock className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                          <input
                            {...register('endTime')}
                            type="time"
                            disabled={isLoading}
                            onChange={(e) => {
                              setIsManuallyOverridden(true);
                              register('endTime').onChange(e);
                            }}
                            className={`w-full pl-8 pr-3 py-2 text-sm rounded-lg border ${errors.endTime ? 'border-red-300' : 'border-gray-300'} focus:ring-2 focus:ring-[#F25129] focus:border-transparent transition-all duration-200`}
                          />
                        </div>
                        {errors.endTime && <p className="mt-1 text-xs text-red-600">{errors.endTime.message}</p>}
                      </div>

                      {/* Empty space for alignment */}
                      <div className="lg:col-span-2"></div>
                    </div>
                  )}

                </div>

                {/* Manual Override Indicator - Only show when not all-day */}
                {!watch('isAllDay') && isManuallyOverridden && (
                  <div className="p-2 bg-yellow-50 border border-yellow-200 rounded-lg">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-yellow-600" />
                        <span className="text-sm font-medium text-yellow-800">Manual Override</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setIsManuallyOverridden(false);
                          // Recalculate from duration
                          if (watchedDuration && watchedDate && watchedTime) {
                            const durationHours = parseFloat(watchedDuration);
                            if (!isNaN(durationHours) && durationHours > 0) {
                              const [hours, minutes] = watchedTime.split(':').map(Number);
                              const startDateTime = new Date();
                              startDateTime.setHours(hours, minutes, 0, 0);

                              const endDateTime = new Date(startDateTime.getTime() + (durationHours * 60 * 60 * 1000));
                              const endTimeString = endDateTime.toTimeString().slice(0, 5);

                              const endDate = new Date(watchedDate);
                              if (endDateTime.getHours() < hours || (endDateTime.getHours() === hours && endDateTime.getMinutes() < minutes)) {
                                endDate.setDate(endDate.getDate() + 1);
                              }

                              setValue('endTime', endTimeString);
                              setValue('endDate', safeISODate(endDate));
                            }
                          }
                        }}
                        className="text-xs text-yellow-700 hover:text-yellow-800 underline"
                      >
                        Reset to Auto
                      </button>
                    </div>
                    <p className="text-xs text-yellow-700 mt-1">
                      End date/time manually set. Duration field ignored.
                    </p>
                  </div>
                )}

                <div className="relative">
                  <label className="block text-sm font-medium text-gray-700 mb-2">Venue Name (Optional)</label>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      {...register('venueName')}
                      type="text"
                      disabled={isLoading}
                      onChange={(e) => handleVenueNameInput(e.target.value)}
                      onFocus={() => {
                        if (venueSuggestions.length > 0) {
                          setShowVenueSuggestions(true);
                        }
                      }}
                      onBlur={() => {
                        // Delay hiding suggestions to allow clicking on them
                        setTimeout(() => setShowVenueSuggestions(false), 200);
                      }}
                      className={`w-full pl-10 pr-10 py-3 rounded-lg border ${errors.venueName ? 'border-red-300' : 'border-gray-300'} focus:ring-2 focus:ring-[#F25129] focus:border-transparent`}
                      placeholder="Start typing venue name..."
                      autoComplete="off"
                    />
                    {isVenueLoading && (
                      <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#F25129] animate-spin" />
                    )}
                    {!isVenueLoading && watch('venueName') && (
                      <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    )}
                  </div>

                  {/* Venue Suggestions Dropdown */}
                  {showVenueSuggestions && venueSuggestions.length > 0 && (
                    <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                      {venueSuggestions.map((venue) => (
                        <button
                          key={venue.id}
                          type="button"
                          onClick={() => selectVenue(venue)}
                          className="w-full px-4 py-3 text-left hover:bg-gray-50 border-b border-gray-100 last:border-b-0 focus:outline-none focus:bg-gray-50"
                        >
                          <div className="flex items-center gap-2">
                            <MapPin className="w-4 h-4 text-gray-400 flex-shrink-0" />
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-medium text-gray-900 truncate">
                                {venue.name}
                              </div>
                              <div className="text-xs text-gray-500 truncate">
                                {venue.address}
                              </div>
                            </div>
                            <div className="text-xs text-gray-400">
                              {venue.category === 'amenity' ? '📍' : '🏢'}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  <p className="text-xs text-gray-500 mt-1">
                    💡 Select a venue from suggestions to auto-fill both name and address
                  </p>
                  {errors.venueName && <p className="mt-1 text-sm text-red-600">{errors.venueName.message}</p>}
                </div>

                <div className="relative">
                  <label className="block text-sm font-medium text-gray-700 mb-2">Address (Optional)</label>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      {...register('venueAddress')}
                      type="text"
                      disabled={isLoading}
                      onChange={(e) => handleAddressInput(e.target.value)}
                      onFocus={() => {
                        if (addressSuggestions.length > 0) {
                          setShowAddressSuggestions(true);
                        }
                      }}
                      onBlur={() => {
                        // Delay hiding suggestions to allow clicking on them
                        setTimeout(() => setShowAddressSuggestions(false), 200);
                      }}
                      className={`w-full pl-10 pr-10 py-3 rounded-lg border ${errors.venueAddress ? 'border-red-300' : 'border-gray-300'} focus:ring-2 focus:ring-[#F25129] focus:border-transparent`}
                      placeholder="Start typing address..."
                      autoComplete="off"
                    />
                    {isAddressLoading && (
                      <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 animate-spin" />
                    )}
                    {!isAddressLoading && watch('venueAddress') && (
                      <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    )}
                  </div>

                  {/* Address Suggestions Dropdown - Fixed positioning */}
                  {showAddressSuggestions && addressSuggestions.length > 0 && (
                    <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                      {addressSuggestions.map((suggestion) => (
                        <button
                          key={suggestion.id}
                          type="button"
                          onClick={() => selectAddress(suggestion)}
                          className="w-full px-4 py-3 text-left hover:bg-gray-50 border-b border-gray-100 last:border-b-0 focus:outline-none focus:bg-gray-50"
                        >
                          <div className="flex items-center gap-2">
                            <MapPin className="w-4 h-4 text-gray-400 flex-shrink-0" />
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-medium text-gray-900 truncate">
                                {suggestion.mainText}
                              </div>
                              {suggestion.secondaryText && (
                                <div className="text-xs text-gray-500 truncate">
                                  {suggestion.secondaryText}
                                </div>
                              )}
                            </div>
                            <div className="text-xs text-gray-400">
                              {suggestion.category === 'amenity' ? '📍' : '🏠'}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {errors.venueAddress && <p className="mt-1 text-sm text-red-600">{errors.venueAddress.message}</p>}
                </div>

                {/* Event Capacity */}
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Event Capacity</label>
                  <div className="max-w-md">
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Max Attendees (Leave blank for unlimited)
                    </label>
                    <div className="relative">
                      <Users className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        {...register('maxAttendees')}
                        type="number"
                        min="1"
                        step="1"
                        inputMode="numeric"
                        disabled={isLoading}
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent"
                        placeholder="e.g. 50"
                      />
                    </div>
                    {errors.maxAttendees && (
                      <p className="mt-1 text-xs text-red-500">{errors.maxAttendees.message}</p>
                    )}
                  </div>
                </div>
              </FormSection>

              <FormSection id="access" step="3" title="Access & RSVP" subtitle="Who can see and join" icon={Users} defaultOpen={isEditing} collapsedHint="Optional · public to members by default">
                {/* Event Visibility Selection */}
                <div className="space-y-4">
                  <label className="block text-sm font-medium text-gray-700">Event Visibility</label>
                  {currentUser?.role !== 'admin' && (
                    <p className="text-xs text-gray-500 bg-blue-50 p-2 rounded-lg border border-blue-200">
                      💡 Events are public by default. Only administrators can change visibility settings.
                    </p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label
                      className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                        eventVisibility === 'truly_public'
                          ? 'border-sky-500 bg-sky-50/50 ring-2 ring-sky-500/20'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      } ${currentUser?.role !== 'admin' ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="radio"
                        name="visibility"
                        value="truly_public"
                        checked={eventVisibility === 'truly_public'}
                        onChange={(e) => setEventVisibility(e.target.value as 'public' | 'truly_public' | 'members' | 'private')}
                        disabled={isLoading || currentUser?.role !== 'admin'}
                        className="mt-0.5 h-4 w-4 text-sky-600 focus:ring-sky-500"
                      />
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-slate-900">🌐 Open to All (Truly Public)</span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-sky-100 text-sky-800">No Login Required</span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          Anyone can attend. Guests can RSVP directly with just name & phone without creating an account or signing in.
                        </p>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                        eventVisibility === 'public'
                          ? 'border-orange-500 bg-orange-50/40 ring-2 ring-orange-500/20'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <input
                        type="radio"
                        name="visibility"
                        value="public"
                        checked={eventVisibility === 'public'}
                        onChange={(e) => setEventVisibility(e.target.value as 'public' | 'truly_public' | 'members' | 'private')}
                        disabled={isLoading}
                        className="mt-0.5 h-4 w-4 text-[#F25129] focus:ring-[#F25129]"
                      />
                      <div>
                        <span className="text-sm font-bold text-slate-900">🌍 Community Public</span>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          Publicly discoverable on the site. Attendees must sign in with a free Mojo member account to RSVP.
                        </p>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                        eventVisibility === 'members'
                          ? 'border-amber-500 bg-amber-50/50 ring-2 ring-amber-500/20'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      } ${currentUser?.role !== 'admin' ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="radio"
                        name="visibility"
                        value="members"
                        checked={eventVisibility === 'members'}
                        onChange={(e) => setEventVisibility(e.target.value as 'public' | 'truly_public' | 'members' | 'private')}
                        disabled={isLoading || currentUser?.role !== 'admin'}
                        className="mt-0.5 h-4 w-4 text-amber-600 focus:ring-amber-500"
                      />
                      <div>
                        <span className="text-sm font-bold text-slate-900">👥 Members Only</span>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          Restricted to active registered community members only. Hidden from the general public.
                        </p>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                        eventVisibility === 'private'
                          ? 'border-purple-500 bg-purple-50/50 ring-2 ring-purple-500/20'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      } ${currentUser?.role !== 'admin' ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="radio"
                        name="visibility"
                        value="private"
                        checked={eventVisibility === 'private'}
                        onChange={(e) => setEventVisibility(e.target.value as 'public' | 'truly_public' | 'members' | 'private')}
                        disabled={isLoading || currentUser?.role !== 'admin'}
                        className="mt-0.5 h-4 w-4 text-purple-600 focus:ring-purple-500"
                      />
                      <div>
                        <span className="text-sm font-bold text-slate-900">🔒 Private (Invite Only)</span>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          Hidden from all event listings. Only invited members can view and RSVP.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Invitation System for Private Events */}
                {eventVisibility === 'private' && (
                  <div className="space-y-4 pt-4">
                    <label className="block text-sm font-medium text-gray-700">Invite Users</label>
                    <div className="space-y-3">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={userSearchQuery}
                          onChange={(e) => setUserSearchQuery(e.target.value)}
                          placeholder="Search users by name or email..."
                          className="flex-1 px-3 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129]"
                        />
                        <button
                          type="button"
                          onClick={handleUserSearch}
                          disabled={isLoading || !userSearchQuery.trim() || isSearching}
                          className="px-4 py-2 bg-[#F25129] text-white rounded-lg hover:bg-[#E0451F] disabled:opacity-50"
                        >
                          {isSearching ? 'Searching...' : 'Search'}
                        </button>
                      </div>

                      {/* Search Results */}
                      {searchResults.length > 0 && (
                        <div className="space-y-2">
                          <label className="text-sm font-medium text-gray-700">Search Results:</label>
                          <div className="space-y-2 max-h-40 overflow-y-auto">
                            {searchResults.map((user) => (
                              <div key={user.id} className="flex items-center justify-between p-2 bg-blue-50 rounded-lg border border-blue-200">
                                <div className="flex items-center gap-3">
                                  {user.photoURL && (
                                    <img
                                      src={user.photoURL}
                                      alt={user.displayName}
                                      className="w-8 h-8 rounded-full"
                                    />
                                  )}
                                  <div>
                                    <div className="font-medium text-sm text-gray-700">{user.displayName}</div>
                                    <div className="text-xs text-gray-500">{user.email}</div>
                                  </div>
                                </div>
                                <button
                                  onClick={() => handleInviteUser(user)}
                                  disabled={invitedUserIds.includes(user.id)}
                                  className={`px-3 py-1 text-xs rounded transition-colors ${invitedUserIds.includes(user.id)
                                      ? 'bg-gray-400 text-gray-600 cursor-not-allowed'
                                      : 'bg-green-600 text-white hover:bg-green-700'
                                    }`}
                                  title={invitedUserIds.includes(user.id) ? 'Already invited' : 'Invite user'}
                                >
                                  {invitedUserIds.includes(user.id) ? 'Invited' : 'Invite'}
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Invited Users List */}
                      {invitedUserIds.length > 0 && (
                        <div className="space-y-2">
                          <label className="text-sm font-medium text-gray-700">
                            Invited Users ({invitedUserIds.length}):
                          </label>
                          <div className="space-y-2">
                            {invitedUserIds.map((userId, index) => {
                              const userDetails = invitedUserDetails[userId] ||
                                { id: userId, displayName: 'Loading...', email: 'Loading...' };

                              return (
                                <div key={index} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg border border-gray-200">
                                  <div className="flex items-center gap-3">
                                    {userDetails.photoURL && (
                                      <img
                                        src={userDetails.photoURL}
                                        alt={userDetails.displayName}
                                        className="w-6 h-6 rounded-full"
                                      />
                                    )}
                                    <div>
                                      <div className="font-medium text-sm text-gray-700">{userDetails.displayName}</div>
                                      <div className="text-xs text-gray-500">{userDetails.email}</div>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveInvitedUser(userId)}
                                    className="px-2 py-1 text-xs bg-red-100 text-red-600 rounded hover:bg-red-200 transition-colors"
                                    title="Remove invitation"
                                  >
                                    Remove
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Allow Members to Add Attendees */}
                <div className="bg-purple-50 border border-purple-200 rounded-lg p-4">
                  <div className="flex items-start gap-3">
                    <Users className="w-5 h-5 text-purple-600 mt-0.5" />
                    <div className="flex-1">
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-sm font-medium text-purple-900">
                          Allow Members to Add Attendees
                        </label>
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            id="allowMembersToAddAttendees"
                            type="checkbox"
                            checked={allowMembersToAddAttendees}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setAllowMembersToAddAttendees(checked);
                              setValue('allowMembersToAddAttendees', checked, { shouldDirty: true });
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-purple-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600"></div>
                        </label>
                      </div>
                      <p className="text-xs text-purple-700">
                        When enabled, regular members can add additional attendees when they RSVP. When disabled, only admins and the event creator can add attendees.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Read-Only Event Setting */}
                <div>
                  <label className="flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                    <input
                      type="checkbox"
                      checked={isReadOnly}
                      onChange={(e) => setIsReadOnly(e.target.checked)}
                      disabled={isLoading}
                      className="rounded border-gray-300 text-[#F25129] focus:ring-[#F25129]"
                    />
                    <div>
                      <span className="text-sm font-medium text-blue-900">Read-Only Event</span>
                      <p className="text-xs text-blue-700 mt-1">
                        This event will be displayed without RSVP functionality. Users can view event details but cannot register to attend.
                      </p>
                    </div>
                  </label>
                </div>
              </FormSection>

              <FormSection id="pricing" step="4" title="Tickets & Pricing" subtitle="Ticket prices, event support and payment method" icon={DollarSign}>
                {/* Payment Configuration */}
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <DollarSign className="w-5 h-5 text-gray-600" />
                    <h3 className="text-lg font-semibold text-gray-900">Payment Configuration</h3>
                  </div>

                  <div className="space-y-4">
                    <label className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={requiresPayment}
                        onChange={(e) => {
                          setRequiresPayment(e.target.checked);
                          setValue('requiresPayment', e.target.checked);
                          // If unchecking requiresPayment, also uncheck payThere
                          if (!e.target.checked) {
                            setPayThere(false);
                            setValue('payThere', false);
                          }
                        }}
                        disabled={isLoading}
                        className="h-4 w-4 text-[#F25129] focus:ring-[#F25129]"
                      />
                      <div>
                        <span className="text-sm font-medium text-gray-700">Require Payment</span>
                        <p className="text-xs text-gray-500">Enable payment collection for this event</p>
                      </div>
                    </label>

                    <label className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={payThere}
                        onChange={(e) => {
                          setPayThere(e.target.checked);
                          setValue('payThere', e.target.checked);
                        }}
                        disabled={isLoading}
                        className="h-4 w-4 text-[#F25129] focus:ring-[#F25129]"
                      />
                      <div>
                        <span className="text-sm font-medium text-gray-700">Pay There Event</span>
                        <p className="text-xs text-gray-500">Payment will be handled separately at the event or directly with the hosting organization</p>
                      </div>
                    </label>

                    {/* Payment Method Selection - Only show if requiresPayment is true and payThere is false */}
                    {requiresPayment && !payThere && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.3 }}
                        className="bg-blue-50 p-4 rounded-lg border border-blue-200"
                      >
                        <label className="block text-sm font-medium text-gray-900 mb-3">
                          Select Payment Method
                        </label>
                        <div className="space-y-3">
                          <label className="flex items-center gap-3 cursor-pointer">
                            <input
                              type="radio"
                              value="stripe"
                              checked={paymentMethod === 'stripe'}
                              onChange={(e) => {
                                setPaymentMethod('stripe');
                                setValue('paymentMethod', 'stripe');
                              }}
                              disabled={isLoading}
                              className="h-4 w-4 text-[#F25129] focus:ring-[#F25129]"
                            />
                            <div>
                              <span className="text-sm font-semibold text-gray-900">Payment via Stripe</span>
                              <p className="text-xs text-gray-600">Automated online payment processing with Stripe fees applied</p>
                            </div>
                          </label>

                          <label className="flex items-center gap-3 cursor-pointer">
                            <input
                              type="radio"
                              value="zelle"
                              checked={paymentMethod === 'zelle'}
                              onChange={(e) => {
                                setPaymentMethod('zelle');
                                setValue('paymentMethod', 'zelle');
                              }}
                              disabled={isLoading}
                              className="h-4 w-4 text-[#F25129] focus:ring-[#F25129]"
                            />
                            <div>
                              <span className="text-sm font-semibold text-gray-900">Payment via Zelle</span>
                              <p className="text-xs text-gray-600">Manual payment via Zelle QR code - requires admin approval</p>
                            </div>
                          </label>
                        </div>
                      </motion.div>
                    )}

                    {requiresPayment && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.3 }}
                        className="space-y-4 bg-gray-50 p-4 rounded-lg border border-gray-200"
                      >
                        {/* Payment Method Info Banner */}
                        {!payThere && (
                          <div className={`p-3 rounded-lg border ${paymentMethod === 'stripe'
                              ? 'bg-green-50 border-green-200'
                              : 'bg-purple-50 border-purple-200'
                            }`}>
                            <p className="text-xs font-medium">
                              {paymentMethod === 'stripe'
                                ? '💳 Stripe Mode: User prices shown below include automated Stripe fee calculation'
                                : '💵 Zelle Mode: User will pay exactly the amounts you enter (no Stripe fees)'}
                            </p>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                              {eventAgeGroupLabel('adult', eventToEdit?.id) || 'Adult'} Base Price ($)
                            </label>
                            <input
                              {...register('adultPrice')}
                              type="text"
                              inputMode="decimal"
                              disabled={isLoading}
                              className="w-full px-3 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent"
                              placeholder="25.00"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Currency</label>
                            <select
                              {...register('currency')}
                              disabled={isLoading}
                              className="w-full px-3 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent"
                            >
                              <option value="USD">USD ($)</option>
                              <option value="EUR">EUR (€)</option>
                              <option value="GBP">GBP (£)</option>
                              <option value="CAD">CAD (C$)</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                            Additional Age Categories (Optional)
                          </label>
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">{eventAgeGroupLabel('11+', eventToEdit?.id) || 'Teen (11+)'} ($)</label>
                              <input
                                {...register('teenPrice')}
                                type="text"
                                inputMode="decimal"
                                disabled={isLoading}
                                className="w-full px-3 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent"
                                placeholder="20.00"
                              />
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">{eventAgeGroupLabel('6-10', eventToEdit?.id) || 'Children (5-10)'} ($)</label>
                              <input
                                {...register('childPrice')}
                                type="text"
                                inputMode="decimal"
                                disabled={isLoading}
                                className="w-full px-3 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent"
                                placeholder="15.00"
                              />
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">Toddler (3-4) ($)</label>
                              <input
                                {...register('toddlerPrice')}
                                type="text"
                                inputMode="decimal"
                                disabled={isLoading}
                                className="w-full px-3 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent"
                                placeholder="10.00"
                              />
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">Infant (0-2) ($)</label>
                              <input
                                {...register('infantPrice')}
                                type="text"
                                inputMode="decimal"
                                disabled={isLoading}
                                className="w-full px-3 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent"
                                placeholder="0.00"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="p-3 bg-slate-100/80 rounded-xl border border-slate-200 text-xs text-slate-700">
                          💳 <strong>Checkout Pricing Model:</strong> Standard base ticket prices configured above. At checkout, attendees see a clean transparent receipt: Tickets Subtotal + Event Support (if enabled) + Stripe processing fee (2.9% + $0.30) calculated on the order total.
                        </div>

                        {/* Cancellation & Non-Refundable Policy Settings */}
                        <div className="space-y-4 pt-4 border-t border-gray-200">
                          <label className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              {...register('allowCancellation')}
                              disabled={isLoading}
                              className="h-4 w-4 rounded text-[#F25129] focus:ring-[#F25129]"
                            />
                            <div>
                              <span className="text-sm font-bold text-gray-800">Allow RSVP Cancellation</span>
                              <p className="text-xs text-gray-500">
                                When enabled, members can cancel their RSVP. When disabled, the event is strictly non-refundable.
                              </p>
                            </div>
                          </label>

                          {!watch('allowCancellation') ? (
                            <div className="p-3.5 bg-amber-50/80 border border-amber-200 rounded-xl space-y-2">
                              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                                <span>🔒 Non-Refundable Declaration Policy</span>
                              </div>
                              <p className="text-xs text-amber-800">
                                Since cancellation is turned off, this event is non-refundable. Members will see a declaration popup before checkout requiring agreement to this policy.
                              </p>
                              <div>
                                <label className="block text-xs font-semibold text-gray-700 mb-1">
                                  Non-Refundable Declaration Notice (editable wording):
                                </label>
                                <textarea
                                  {...register('cancellationPolicyText')}
                                  rows={2}
                                  disabled={isLoading}
                                  className="w-full px-3 py-2 text-xs bg-white rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent"
                                  placeholder="All ticket purchases, event support contributions, and fees for this event are strictly non-refundable once confirmed."
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl">
                              <p className="text-xs text-emerald-800 font-medium">
                                ✅ Cancellation is enabled. Members can cancel their reservation from their RSVP pass, and no non-refundable declaration popup will be shown.
                              </p>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </div>
                </div>

                {/* Event Support Amount */}
                <div className="space-y-4 pt-5 border-t border-gray-100">
                  <div className="flex items-center gap-3">
                    <DollarSign className="w-5 h-5 text-purple-600" />
                    <h3 className="text-lg font-semibold text-gray-900">Event Support Amount (Optional)</h3>
                  </div>

                  <div className="space-y-3">
                    <label className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={eventSupportAmountEnabled}
                        onChange={(e) => {
                          setEventSupportAmountEnabled(e.target.checked);
                          setValue('eventSupportAmountEnabled', e.target.checked);
                          if (!e.target.checked) {
                            setValue('eventSupportAmount', '');
                          }
                        }}
                        disabled={isLoading}
                        className="h-4 w-4 text-[#F25129] focus:ring-[#F25129]"
                      />
                      <div>
                        <span className="text-sm font-medium text-gray-700">Event support contribution</span>
                        <p className="text-xs text-gray-500">An extra amount on top of ticket prices that goes to running the event</p>
                      </div>
                    </label>

                    {eventSupportAmountEnabled && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.3 }}
                        className="bg-purple-50 p-4 rounded-lg border border-purple-200"
                      >
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">
                            Enter Amount ($) - NET Amount *
                          </label>
                          <input
                            {...register('eventSupportAmount')}
                            type="text"
                            inputMode="decimal"
                            min="0"
                            required={eventSupportAmountEnabled}
                            disabled={isLoading}
                            className="w-full px-3 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent"
                            placeholder="5.00"
                          />
                          <p className="text-xs text-gray-500 mt-1">NET amount you receive; the card processing fee is added at checkout.</p>
                        </div>

                        <div className="mt-4">
                          <span className="block text-sm font-medium text-gray-700 mb-2">Charge support</span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {([
                              { value: 'per_booking', title: 'Once per family', hint: 'Charged on the first paid spot. Guests added later do not pay it again.' },
                              { value: 'per_person', title: 'For every person', hint: 'Charged on each paying attendee (free child tickets are never charged).' },
                            ] as const).map((opt) => {
                              const selected = (watch('eventSupportMode') || 'per_booking') === opt.value;
                              return (
                                <label
                                  key={opt.value}
                                  className={`cursor-pointer rounded-xl border p-3 transition-colors ${
                                    selected ? 'border-purple-500 bg-white ring-2 ring-purple-200' : 'border-purple-200 bg-white/60 hover:border-purple-300'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    value={opt.value}
                                    {...register('eventSupportMode')}
                                    disabled={isLoading}
                                    className="sr-only"
                                  />
                                  <span className="block text-sm font-semibold text-gray-900">{opt.title}</span>
                                  <span className="block text-xs text-gray-500 mt-0.5">{opt.hint}</span>
                                </label>
                              );
                            })}
                          </div>
                          {watchedEventSupportAmount && parseFloat(watchedEventSupportAmount) > 0 && (
                            <p className="mt-2 text-xs text-purple-800">
                              Example, parent + 2 kids: support ={' '}
                              {(watch('eventSupportMode') || 'per_booking') === 'per_booking'
                                ? `$${parseFloat(watchedEventSupportAmount).toFixed(2)} once`
                                : `$${(parseFloat(watchedEventSupportAmount) * 3).toFixed(2)} (3 × $${parseFloat(watchedEventSupportAmount).toFixed(2)})`}
                            </p>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </div>
                </div>
              </FormSection>

              <FormSection id="experience" step="5" title="Experience & Pass" subtitle="Ticket design, highlights and related events" icon={Sparkles} defaultOpen={isEditing} collapsedHint="Optional · default pass design and no extra highlights">
                {/* ======================================================== */}
                {/* Ticket Pass Template & Reveal Animation Selector          */}
                {/* ======================================================== */}
                {/* Ticket Pass Template & Reveal Animation Selector (Collapsible Accordion) */}
                <div className="border border-slate-200/90 rounded-2xl bg-white overflow-hidden shadow-2xs">
                  <div
                    className="flex items-center justify-between p-4 sm:p-5 cursor-pointer hover:bg-slate-50/70 transition-colors select-none"
                    onClick={() => setIsTicketDesignOpen(prev => !prev)}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-orange-100 text-[#F25129] flex items-center justify-center shrink-0">
                        <Ticket className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm sm:text-base font-bold text-gray-900">
                            Ticket design & Card Presentation
                          </h3>
                          {isAdmin && (
                            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 uppercase tracking-wider">
                              Admin Access
                            </span>
                          )}
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            Optional
                          </span>
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            ticketTemplate === 'none'
                              ? 'bg-slate-100 text-slate-600 border border-slate-200'
                              : 'bg-orange-100 text-[#F25129]'
                          }`}>
                            {ticketTemplate === 'none' ? 'None (Standard Flow)' : getTicketTheme(ticketTemplate).name}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Choose a card presentation & digital pass for attendees, or mark None for standard event flow.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {ticketTemplate !== 'none' ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsPreviewTicketModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#F25129] to-[#FF825C] text-white text-xs font-bold hover:shadow-md hover:scale-102 active:scale-98 transition-all"
                          title="Preview the interactive card and ticket pass reveal"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview Card</span>
                        </button>
                      ) : (
                        <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 text-slate-500 text-xs font-semibold">
                          <Slash className="w-3 h-3 text-slate-400" />
                          <span>No Card (None)</span>
                        </span>
                      )}
                      <button type="button" className="p-1 text-slate-400 hover:text-slate-600">
                        {isTicketDesignOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>

                  {isTicketDesignOpen && (
                    <div className="p-4 sm:p-5 pt-0 border-t border-slate-100 space-y-4">
                      {/* Admin Quick Select / None Pill Controls */}
                      <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl w-fit border border-slate-200/80">
                          <button
                            type="button"
                            onClick={() => setTicketTemplate('none')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                              ticketTemplate === 'none'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-500 hover:text-slate-900'
                            }`}
                          >
                            None (Standard Flow)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (ticketTemplate === 'none') {
                                setTicketTemplate('mojo_coral');
                              }
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                              ticketTemplate !== 'none'
                                ? 'bg-gradient-to-r from-[#F25129] to-[#FF825C] text-white shadow-xs'
                                : 'text-slate-500 hover:text-slate-900'
                            }`}
                          >
                            Card Presentation / Pass
                          </button>
                        </div>

                        {ticketTemplate === 'none' ? (
                          <span className="text-[11.5px] text-slate-500 font-medium">
                            ✓ Standard event flow active — no 3D card or pass reveal
                          </span>
                        ) : (
                          <span className="text-[11.5px] text-[#F25129] font-medium">
                            ✦ {getTicketTheme(ticketTemplate).name} theme selected
                          </span>
                        )}
                      </div>

                      {/* Ticket Template Picker Grid */}
                      <div>
                        <TicketTemplatePicker
                          value={ticketTemplate}
                          onChange={setTicketTemplate}
                          sample={{
                            id: eventToEdit?.id || 'preview-event',
                            title: watchedTitle || 'Sunrise Yoga & Coffee',
                            date: watchedDate || new Date(),
                            time: watchedTime || '9:00 AM',
                            venueName: watchedVenueName || 'Taylor Park Pavilion',
                          }}
                          attendeeName={currentUser?.displayName || 'Priya Sharma'}
                          note={ticketCustomMessage}
                        />
                      </div>

                      {/* Custom Ticket Message Input (only shown when not 'none') */}
                      {ticketTemplate !== 'none' ? (
                        <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                          <label className="block text-xs font-bold text-slate-700">
                            A handwritten note on every ticket (optional)
                          </label>
                          <input
                            type="text"
                            value={ticketCustomMessage}
                            onChange={(e) => setTicketCustomMessage(e.target.value)}
                            maxLength={120}
                            placeholder={
                              ticketTemplate === 'diwali_diya'
                                ? 'e.g. May your Diwali be illuminated with joy, health & community!'
                                : 'e.g. We cannot wait to sweat, connect and celebrate with you!'
                            }
                            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:ring-2 focus:ring-[#F25129] focus:outline-none bg-white"
                          />
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>Leave empty to use the design's default note.</span>
                            <span>{ticketCustomMessage.length}/120 chars</span>
                          </div>
                        </div>
                      ) : (
                        <div className="p-3 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 flex items-center gap-2">
                          <Info className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>Marked as None: No card presentation is displayed and standard event RSVP flow is preserved.</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Event Experience & Rich Details Section */}
                <div className="border border-orange-200/80 bg-gradient-to-br from-orange-50/30 via-white to-amber-50/20 rounded-2xl p-4 sm:p-5 shadow-xs space-y-5">
                  <div
                    className="flex items-center justify-between cursor-pointer select-none"
                    onClick={() => setIsExperienceOpen(prev => !prev)}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#F25129] to-[#FFC107] flex items-center justify-center text-white shadow-xs">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                          Event Details Experience
                          <span className="text-[11px] font-semibold px-2 py-0.5 bg-orange-100 text-[#F25129] rounded-full">
                            Editable & Dynamic
                          </span>
                        </h3>
                        <p className="text-xs text-slate-500">
                          Customize the badges, timeline schedule, what to bring list, and FAQs displayed on the event page.
                        </p>
                      </div>
                    </div>
                    <button type="button" className="p-1 text-slate-400 hover:text-slate-600">
                      {isExperienceOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </button>
                  </div>

                  {isExperienceOpen && (
                    <div className="space-y-6 pt-2 border-t border-orange-100">
                      {/* Optionality Notice & Quick Actions Toolbar */}
                      <div className="p-3 bg-amber-50/80 border border-amber-200/70 rounded-xl text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-2">
                          <span className="text-sm">💡</span>
                          <div>
                            <span className="font-semibold">All experience sections are 100% optional.</span> Leave blank if not needed; blank sections are cleanly omitted from both the event page and database.
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          <button
                            type="button"
                            onClick={() => {
                              setHighlightItems(DEFAULT_HIGHLIGHTS);
                              setScheduleItems(DEFAULT_SCHEDULE);
                              setWhatToBringItems(DEFAULT_WHAT_TO_BRING);
                              setFaqItems(DEFAULT_FAQS);
                              if (!customQuote) setCustomQuote('Move Together\nGrow Stronger\nBrighter Moms\nHappier Families ♡');
                              toast.success('Loaded recommended starter templates');
                            }}
                            className="px-2.5 py-1 text-xs font-semibold bg-white border border-amber-300 text-amber-900 rounded-lg hover:bg-amber-100 transition-colors shadow-2xs cursor-pointer"
                          >
                            ✨ Pre-fill All Templates
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setHighlightItems([]);
                              setScheduleItems([]);
                              setWhatToBringItems([]);
                              setFaqItems([]);
                              setCustomSubtitle('');
                              setCustomQuote('');
                              toast.success('Cleared all experience sections');
                            }}
                            className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-200 text-slate-600 rounded-lg hover:text-red-600 hover:border-red-200 transition-colors shadow-2xs cursor-pointer"
                          >
                            🗑️ Clear All
                          </button>
                        </div>
                      </div>

                      {/* 1. Feature Highlights */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                            <span>✨ Feature Badges / Highlights</span>
                          </label>
                          <div className="flex items-center gap-2">
                            {highlightItems.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => setHighlightItems([])}
                                className="text-xs text-slate-500 hover:text-red-600 transition-colors font-medium"
                              >
                                Clear All
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setHighlightItems(DEFAULT_HIGHLIGHTS)}
                                className="text-xs text-[#F25129] hover:underline font-medium"
                              >
                                + Add suggestions
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setHighlightItems(prev => [...prev, { icon: '⭐', title: '', color: 'orange' }])}
                              className="text-xs font-semibold text-[#F25129] hover:text-[#e0431b] flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" /> Add Highlight
                            </button>
                          </div>
                        </div>
                        <div className="space-y-2">
                          {highlightItems.map((h, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                              <input
                                type="text"
                                value={h.icon}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setHighlightItems(prev => prev.map((item, i) => i === idx ? { ...item, icon: val } : item));
                                }}
                                className="w-12 px-2 py-1.5 text-center text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-[#F25129]"
                                placeholder="🎵"
                                title="Icon / Emoji"
                              />
                              <input
                                type="text"
                                value={h.title}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setHighlightItems(prev => prev.map((item, i) => i === idx ? { ...item, title: val } : item));
                                }}
                                className="flex-1 px-3 py-1.5 text-xs sm:text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-[#F25129]"
                                placeholder="e.g. All Fitness Levels, Kids Friendly"
                              />
                              <button
                                type="button"
                                onClick={() => setHighlightItems(prev => prev.filter((_, i) => i !== idx))}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                                title="Remove highlight"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                          {highlightItems.length === 0 && (
                            <p className="text-xs text-slate-400 italic">No highlights added (section will be omitted).</p>
                          )}
                        </div>
                      </div>

                      {/* 2. Schedule / Timeline */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                            <span>🕒 Schedule / Timeline Steps</span>
                          </label>
                          <div className="flex items-center gap-2">
                            {scheduleItems.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => setScheduleItems([])}
                                className="text-xs text-slate-500 hover:text-red-600 transition-colors font-medium"
                              >
                                Clear All
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setScheduleItems(DEFAULT_SCHEDULE)}
                                className="text-xs text-[#F25129] hover:underline font-medium"
                              >
                                + Add suggestions
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setScheduleItems(prev => [...prev, { time: '', title: '', description: '' }])}
                              className="text-xs font-semibold text-[#F25129] hover:text-[#e0431b] flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" /> Add Step
                            </button>
                          </div>
                        </div>
                        <div className="space-y-2.5">
                          {scheduleItems.map((step, idx) => (
                            <div key={idx} className="p-3 bg-white border border-slate-200 rounded-xl space-y-2">
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={step.time}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setScheduleItems(prev => prev.map((item, i) => i === idx ? { ...item, time: val } : item));
                                  }}
                                  className="w-28 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 focus:ring-2 focus:ring-[#F25129]"
                                  placeholder="Start / +15m"
                                  title="Time marker"
                                />
                                <input
                                  type="text"
                                  value={step.title}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setScheduleItems(prev => prev.map((item, i) => i === idx ? { ...item, title: val } : item));
                                  }}
                                  className="flex-1 px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 focus:ring-2 focus:ring-[#F25129]"
                                  placeholder="Step title e.g. Warm Up & Stretch"
                                />
                                <button
                                  type="button"
                                  onClick={() => setScheduleItems(prev => prev.filter((_, i) => i !== idx))}
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                                  title="Remove step"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                              <input
                                type="text"
                                value={step.description}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setScheduleItems(prev => prev.map((item, i) => i === idx ? { ...item, description: val } : item));
                                }}
                                className="w-full px-3 py-1 text-xs text-slate-600 rounded-lg border border-slate-200 focus:ring-2 focus:ring-[#F25129]"
                                placeholder="Brief description e.g. Quick intro, meet fellow moms and stretch"
                              />
                            </div>
                          ))}
                          {scheduleItems.length === 0 && (
                            <p className="text-xs text-slate-400 italic">No schedule steps added (section will be omitted).</p>
                          )}
                        </div>
                      </div>

                      {/* 3. What to Bring */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                            <span>🎒 What to Bring Checklist</span>
                          </label>
                          <div className="flex items-center gap-2">
                            {whatToBringItems.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => setWhatToBringItems([])}
                                className="text-xs text-slate-500 hover:text-red-600 transition-colors font-medium"
                              >
                                Clear All
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setWhatToBringItems(DEFAULT_WHAT_TO_BRING)}
                                className="text-xs text-[#F25129] hover:underline font-medium"
                              >
                                + Add suggestions
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setWhatToBringItems(prev => [...prev, { icon: '💧', name: '', note: '' }])}
                              className="text-xs font-semibold text-[#F25129] hover:text-[#e0431b] flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" /> Add Item
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {whatToBringItems.map((item, idx) => (
                            <div key={idx} className="flex items-center gap-1.5 p-2 bg-white border border-slate-200 rounded-xl">
                              <input
                                type="text"
                                value={item.icon}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setWhatToBringItems(prev => prev.map((it, i) => i === idx ? { ...it, icon: val } : it));
                                }}
                                className="w-10 px-1 py-1.5 text-center text-sm rounded-lg border border-slate-300"
                                placeholder="💧"
                                title="Icon / Emoji"
                              />
                              <div className="flex-1 space-y-1">
                                <input
                                  type="text"
                                  value={item.name}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setWhatToBringItems(prev => prev.map((it, i) => i === idx ? { ...it, name: val } : it));
                                  }}
                                  className="w-full px-2 py-1 text-xs font-bold rounded border border-slate-300"
                                  placeholder="Water Bottle"
                                />
                                <input
                                  type="text"
                                  value={item.note}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setWhatToBringItems(prev => prev.map((it, i) => i === idx ? { ...it, note: val } : it));
                                  }}
                                  className="w-full px-2 py-0.5 text-[11px] text-slate-500 rounded border border-slate-200"
                                  placeholder="Stay hydrated"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => setWhatToBringItems(prev => prev.filter((_, i) => i !== idx))}
                                className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                                title="Remove item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                          {whatToBringItems.length === 0 && (
                            <p className="text-xs text-slate-400 italic sm:col-span-2">No items to bring added (section will be omitted).</p>
                          )}
                        </div>
                      </div>

                      {/* 4. Frequently Asked Questions (FAQs) */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                            <span>❓ Frequently Asked Questions</span>
                          </label>
                          <div className="flex items-center gap-2">
                            {faqItems.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => setFaqItems([])}
                                className="text-xs text-slate-500 hover:text-red-600 transition-colors font-medium"
                              >
                                Clear All
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setFaqItems(DEFAULT_FAQS)}
                                className="text-xs text-[#F25129] hover:underline font-medium"
                              >
                                + Add suggestions
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setFaqItems(prev => [...prev, { question: '', answer: '' }])}
                              className="text-xs font-semibold text-[#F25129] hover:text-[#e0431b] flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" /> Add FAQ
                            </button>
                          </div>
                        </div>
                        <div className="space-y-2.5">
                          {faqItems.map((faq, idx) => (
                            <div key={idx} className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5">
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={faq.question}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setFaqItems(prev => prev.map((item, i) => i === idx ? { ...item, question: val } : item));
                                  }}
                                  className="flex-1 px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 focus:ring-2 focus:ring-[#F25129]"
                                  placeholder="Question: e.g. What if I need to cancel?"
                                />
                                <button
                                  type="button"
                                  onClick={() => setFaqItems(prev => prev.filter((_, i) => i !== idx))}
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                                  title="Remove FAQ"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                              <textarea
                                value={faq.answer}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFaqItems(prev => prev.map((item, i) => i === idx ? { ...item, answer: val } : item));
                                }}
                                rows={2}
                                className="w-full px-3 py-1.5 text-xs text-slate-600 rounded-lg border border-slate-200 focus:ring-2 focus:ring-[#F25129]"
                                placeholder="Answer: e.g. You can easily cancel your reservation from your confirmation screen..."
                              />
                            </div>
                          ))}
                          {faqItems.length === 0 && (
                            <p className="text-xs text-slate-400 italic">No FAQs added (section will be omitted).</p>
                          )}
                        </div>
                      </div>

                    </div>
                  )}
                </div>

                {/* Similar Events Mapping (Collapsible Accordion) */}
                <div className="border border-slate-200/90 rounded-2xl bg-white overflow-hidden shadow-2xs">
                  <div
                    className="flex items-center justify-between p-4 sm:p-5 cursor-pointer hover:bg-slate-50/70 transition-colors select-none"
                    onClick={() => setIsSimilarEventsOpen(prev => !prev)}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-orange-100 text-[#F25129] flex items-center justify-center font-bold text-sm shrink-0">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm sm:text-base font-bold text-gray-900">Curated Similar Events</h3>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            Optional
                          </span>
                          {selectedSimilarEventIds.length > 0 && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-[#F25129]">
                              {selectedSimilarEventIds.length} Linked
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Hand-pick specific events to feature in the Similar Events showcase. If none are selected, active upcoming events are recommended automatically.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {selectedSimilarEventIds.length > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedSimilarEventIds([]);
                          }}
                          className="text-xs text-red-500 hover:text-red-700 font-medium px-2 py-1 rounded hover:bg-red-50 transition-colors"
                        >
                          Clear Selection ({selectedSimilarEventIds.length})
                        </button>
                      )}
                      <button type="button" className="p-1 text-slate-400 hover:text-slate-600">
                        {isSimilarEventsOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>

                  {isSimilarEventsOpen && (
                    <div className="p-4 sm:p-5 pt-0 border-t border-slate-100 space-y-3">
                      {isLoadingAvailableEvents ? (
                        <div className="flex items-center gap-2 py-4 text-xs text-gray-500">
                          <Loader2 className="w-4 h-4 animate-spin text-[#F25129]" />
                          <span>Loading available events...</span>
                        </div>
                      ) : availableEvents.length === 0 ? (
                        <div className="p-3 bg-gray-50 rounded-lg text-xs text-gray-500 border border-gray-100">
                          No other active events found. Active upcoming events will be recommended automatically.
                        </div>
                      ) : (
                        <div className="space-y-3 pt-2">
                          {availableEvents.length > 4 && (
                            <div className="relative">
                              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="text"
                                value={similarEventsSearch}
                                onChange={(e) => setSimilarEventsSearch(e.target.value)}
                                placeholder="Filter events by title..."
                                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:ring-2 focus:ring-[#F25129] focus:outline-none"
                              />
                            </div>
                          )}

                          <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                            {availableEvents
                              .filter(ev => !similarEventsSearch || ev.title?.toLowerCase().includes(similarEventsSearch.toLowerCase()))
                              .map((ev) => {
                                const isSelected = selectedSimilarEventIds.includes(ev.id);
                                const dateStr = ev.startAt ? safeFormat(tsToDate(ev.startAt), 'MMM d, yyyy') : '';
                                return (
                                  <label
                                    key={ev.id}
                                    className={`flex items-center justify-between p-2.5 rounded-lg border transition-all cursor-pointer ${isSelected
                                        ? 'border-[#F25129] bg-orange-50/50 shadow-2xs'
                                        : 'border-gray-200 hover:border-gray-300 bg-white'
                                      }`}
                                  >
                                    <div className="flex items-center gap-3 min-w-0 pr-2">
                                      <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={(e) => {
                                          if (e.target.checked) {
                                            setSelectedSimilarEventIds(prev => [...prev, ev.id]);
                                          } else {
                                            setSelectedSimilarEventIds(prev => prev.filter(id => id !== ev.id));
                                          }
                                        }}
                                        className="h-4 w-4 text-[#F25129] focus:ring-[#F25129] rounded border-gray-300 cursor-pointer"
                                      />
                                      <div className="min-w-0">
                                        <p className="text-xs font-semibold text-gray-800 truncate">{ev.title}</p>
                                        <p className="text-[11px] text-gray-500 truncate">
                                          {dateStr ? `${dateStr} • ` : ''}{ev.location || 'Online'}
                                        </p>
                                      </div>
                                    </div>
                                    {isSelected && (
                                      <span className="text-[10px] font-semibold text-[#F25129] bg-orange-100 px-2 py-0.5 rounded-full shrink-0">
                                        Linked
                                      </span>
                                    )}
                                  </label>
                                );
                              })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </FormSection>

              {/* Submit */}
              <div className="sticky bottom-0 z-20 -mx-6 -mb-6 px-6 py-4 bg-white/95 backdrop-blur border-t border-gray-200 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={isLoading}
                  className="px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-6 py-3 bg-gradient-to-r from-[#F25129] to-[#FFC107] text-white font-semibold rounded-lg hover:from-[#E0451F] hover:to-[#E55A2A] disabled:opacity-50"
                >
                  {isLoading ? (isEditing ? 'Updating...' : 'Creating...') : (isEditing ? 'Update Event' : 'Create Event')}
                </button>
              </div>
            </form>

          </div>

          {/* Mobile preview (inside modal) */}
          <AnimatePresence mode="wait" initial={false}>
            {previewMode && (
              <motion.div
                key="mobile-preview"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.18 }}
                className="md:hidden flex-1 overflow-y-auto bg-gradient-to-br from-[#fff7f3] via-[#fffbe6] to-[#ffe3c2] px-3 py-4"
              >
                <div className="w-full">
                  <EventPreviewCard event={previewEvent} />
                </div>

                <div className="mt-4 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setPreviewMode(false)}
                    className="flex-1 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-semibold text-gray-800 shadow-sm hover:bg-gray-50"
                  >
                    Back to editor
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmit(onSubmit, onFormError)}
                    disabled={isLoading}
                    className="flex-1 rounded-xl bg-gradient-to-r from-[#F25129] to-[#FFC107] px-4 py-3 text-sm font-semibold text-white shadow hover:from-[#E0451F] hover:to-[#E55A2A] disabled:opacity-50"
                  >
                    {isLoading ? (isEditing ? 'Updating…' : 'Creating…') : (isEditing ? 'Update' : 'Create')}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Desktop preview panel */}
          <AnimatePresence>
            {previewMode && (
              <motion.aside
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 24 }}
                transition={{ duration: 0.22 }}
                className="hidden md:flex w-[420px] flex-col border-l border-gray-200/70 bg-gradient-to-br from-[#fff7f3] via-[#fffbe6] to-[#ffe3c2]"
              >
                <div className="flex-1 overflow-y-auto p-5 sm:p-6 pb-16 min-h-[120px]">
                  <EventPreviewCard event={previewEvent} />
                </div>
              </motion.aside>
            )}
          </AnimatePresence>
        </div>
      </motion.div>

      {/* Animated Ticket Preview Modal for Admin */}
      {isPreviewTicketModalOpen && ticketTemplate !== 'none' && (
        <AnimatedTicketModal
          isOpen={isPreviewTicketModalOpen}
          onClose={() => setIsPreviewTicketModalOpen(false)}
          event={{
            id: eventToEdit?.id || 'preview-event',
            title: watchedTitle || 'Moms Fitness Mojo Community Event',
            date: watchedDate || safeFormat(new Date(), 'yyyy-MM-dd'),
            time: watchedTime || '10:00 AM',
            venueName: watchedVenueName || 'Short Hills Community Hall',
            venueAddress: watchedVenueAddress || '123 Main St, Short Hills, NJ',
            ticketTemplate: ticketTemplate,
            ticketCustomMessage: ticketCustomMessage,
          }}
          attendeeName={currentUser?.displayName || 'VIP Guest (Admin Preview)'}
          previewMode={true}
          onTemplateChange={(newTmpl) => {
            setTicketTemplate(newTmpl);
            if (newTmpl === 'none') {
              setIsPreviewTicketModalOpen(false);
              toast.success('Card presentation disabled (None selected). Normal event flow active.');
            }
          }}
        />
      )}
    </div>
  );
};

export default CreateEventModal;
