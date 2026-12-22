import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { QRCodeService } from '../../../services/qrCodeService';
import { eventAgeGroupLabel } from '../../../utils/ageGroupUtils';

export interface TicketAttendee {
  id?: string;
  attendeeId?: string;
  name: string;
  ageGroup?: string;
  relationship?: string;
  paymentStatus?: string;
  paymentTransactionId?: string;
  /** $0 ticket marked paid by the settleFreeAttendees function */
  settledFree?: boolean;
  /** Ticket price in cents recorded for this attendee */
  price?: number;
  rsvpStatus?: string;
  ticketNumber?: string;
}

export interface TicketPricingInfo {
  isFree?: boolean;
  requiresPayment?: boolean;
  payThere?: boolean;
  adultPrice?: number;
  eventSupportAmount?: number;
}

export interface TicketEventInfo {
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
  pricing?: TicketPricingInfo;
}

/** Tickets must be paid online before a pass is issued (not free, not paid at the door). */
export function requiresOnlinePayment(pricing?: TicketPricingInfo | null): boolean {
  if (!pricing || pricing.isFree || pricing.payThere) return false;
  return Boolean(pricing.requiresPayment || (pricing.adultPrice || 0) > 0 || (pricing.eventSupportAmount || 0) > 0);
}

/**
 * Whether this person has a ticket. On events paid online only paid (or settled-free) attendees do:
 * an unpaid guest gets no pass, no QR and no printed ticket, and is not listed on the receipt.
 * Same rule the event page uses for its confirmed-members list.
 */
export function holdsTicket(attendee: TicketAttendee, pricing?: TicketPricingInfo | null): boolean {
  if (!requiresOnlinePayment(pricing)) return true;
  return (
    attendee.paymentStatus === 'paid' ||
    Boolean(attendee.paymentTransactionId) ||
    attendee.settledFree === true ||
    attendee.price === 0
  );
}

export function parseEventDate(value: unknown): Date {
  if (!value) return new Date();
  if (typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  const d = new Date(value as string | number | Date);
  return isNaN(d.getTime()) ? new Date() : d;
}

export function formatAgeGroup(ag?: string, eventId?: string): string {
  const eventLabel = eventAgeGroupLabel(ag, eventId);
  if (eventLabel) return eventLabel;
  switch (ag) {
    case 'adult':
      return 'Adult';
    case '11+':
      return 'Teen';
    case '5-10':
    case '6-10':
      return 'Child';
    case '3-4':
    case '3-5':
      return 'Toddler';
    case '0-2':
      return 'Infant';
    default:
      return ag ? ag.charAt(0).toUpperCase() + ag.slice(1) : 'Adult';
  }
}

export function firstNameOf(name?: string): string {
  return (name || '').trim().split(/\s+/)[0] || 'friend';
}

export function venueLabel(event: TicketEventInfo): string {
  if (event.isOnline) return event.venueName || 'Online';
  if (event.venueName && event.venueAddress) return `${event.venueName}, ${event.venueAddress}`;
  return event.venueName || event.location || event.venueAddress || 'Venue to be announced';
}

export function eventTimeLabels(event: TicketEventInfo) {
  const start = parseEventDate(event.startAt || event.date);
  const end = event.endAt ? parseEventDate(event.endAt) : null;
  const safe = (d: Date, f: string, fallback: string) => {
    try {
      return format(d, f);
    } catch {
      return fallback;
    }
  };
  return {
    start,
    end,
    weekday: safe(start, 'EEEE', ''),
    day: safe(start, 'd', ''),
    month: safe(start, 'MMM', ''),
    dateLong: safe(start, 'EEEE, MMMM d', 'Date TBD'),
    dateShort: safe(start, 'EEE, MMM d', 'Date TBD'),
    time: event.time || `${safe(start, 'h:mm a', '')}${end ? ` – ${safe(end, 'h:mm a', '')}` : ''}`,
  };
}

/** Stable, human-readable pass number per event + attendee */
export function ticketSerial(prefix: string, eventId: string, attendeeKey: string, index: number, total: number): string {
  const seed = `${eventId}:${attendeeKey}`;
  let hash = 7;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const base = String((hash % 90000) + 10000);
  return total > 1 ? `${prefix}-${base}-${index + 1}` : `${prefix}-${base}`;
}

export function googleCalendarUrl(event: TicketEventInfo, details: string): string {
  const { start, end } = eventTimeLabels(event);
  const stop = end || new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const iso = (d: Date) => d.toISOString().replace(/-|:|\.\d+/g, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title || 'Moms Fitness Mojo Event',
    dates: `${iso(start)}/${iso(stop)}`,
    details,
    location: venueLabel(event),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function mapsUrl(event: TicketEventInfo): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venueLabel(event))}`;
}

/** Check-in QR image for the event (same payload the check-in flow already expects) */
export function useTicketQr(eventId: string | undefined, label: string, enabled = true): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled || !eventId) return;
    let cancelled = false;
    try {
      const data = QRCodeService.generateQRData(eventId, label);
      QRCodeService.generateQRCodeImage(data)
        .then((u) => !cancelled && setUrl(u))
        .catch((err) => console.warn('QR Code generation failed:', err));
    } catch (err) {
      console.warn('QR Code generation error:', err);
    }
    return () => {
      cancelled = true;
    };
  }, [eventId, label, enabled]);
  return url;
}

export function buzz(pattern: number | number[] = 12) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Vibration is best-effort only
  }
}

/** Ticket width that fits the viewport with a comfortable gutter */
export function useTicketWidth(max = 340, gutter = 40): number {
  const calc = () => (typeof window === 'undefined' ? max : Math.max(260, Math.min(max, window.innerWidth - gutter)));
  const [w, setW] = useState(calc);
  useEffect(() => {
    const onResize = () => setW(calc());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [max, gutter]);
  return w;
}

/** Determine whether an event is specifically a Diwali celebration or a general/fitness event */
export function isDiwaliEvent(event?: { title?: string; ticketTemplate?: string } | null): boolean {
  if (!event) return false;
  // If the admin explicitly marked the event as 'none' (or another template), honor that override
  if (event.ticketTemplate === 'none') return false;
  if (event.ticketTemplate === 'diwali_diya') return true;
  if (event.ticketTemplate && event.ticketTemplate !== 'diwali_diya') return false;
  const title = (event.title || '').toLowerCase();
  return (
    title.includes('diwali') ||
    title.includes('deepavali') ||
    title.includes('deepawali') ||
    title.includes('festival of light')
  );
}

/** Determine whether an event has an active ticket card presentation & animated pass enabled (not 'none' and not undefined) */
export function hasTicketPass(event?: { ticketTemplate?: string | null } | null): boolean {
  if (!event || !event.ticketTemplate) return false;
  return event.ticketTemplate !== 'none';
}
