import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { db } from '../../config/firebase';
import type { Attendee } from '../../types/attendee';

/**
 * Guest (no account) booking for "open to all" (truly public) events. Wraps the deployed callables:
 * submitTrulyPublicGuestRsvp, sendGuestOTP, verifyGuestOTP, deleteGuestAttendee. Payment goes through
 * PaymentSection in guest mode (createGuestPaymentIntent) with the session from verifyCode.
 */

const fns = () => getFunctions(undefined, 'us-east1');
const call = async <I, O>(name: string, data: I): Promise<O> => {
  try {
    return (await httpsCallable<I, O>(fns(), name)(data)).data;
  } catch (err: any) {
    throw new Error(err?.message?.replace(/^.*?:\s*/, '') || 'Something went wrong. Please try again.');
  }
};

export interface GuestContact {
  firstName: string;
  lastName: string;
  email: string;
  phone: string; // E.164
}

export interface GuestPerson {
  name: string;
  relationship: string;
  ageGroup: string;
}

/** Same id the server gives this guest's attendees: guest_{eventId}_{phone digits}. */
export const guestUserIdFor = (eventId: string, phoneE164: string) => `guest_${eventId}_${phoneE164.replace(/\D/g, '')}`;

export interface GuestRsvpResult {
  success: boolean;
  memberExists?: boolean;
  alreadySubmitted?: boolean;
  guestUserId?: string;
  attendeeIds?: string[];
  error?: string;
  message?: string;
}

/** Book (first time) or add people to an existing guest booking (same phone). */
export function submitGuestRsvp(eventId: string, contact: GuestContact, people: GuestPerson[]) {
  return call<unknown, GuestRsvpResult>('submitTrulyPublicGuestRsvp', {
    eventId,
    guest: { firstName: contact.firstName, lastName: contact.lastName, email: contact.email, phoneNumber: contact.phone },
    additionalAttendees: people,
  });
}

const OTP_ERROR_MESSAGES: Record<string, string> = {
  invalid_phone: 'Please enter a valid US mobile phone number.',
  rate_limit_exceeded: 'Too many verification attempts. Please wait a few minutes before trying again.',
  service_unavailable: 'SMS verification is temporarily unavailable. Please try again in a moment.',
};

export async function sendCode(eventId: string, phone: string, firstName: string) {
  const res = await call<unknown, { success: boolean; error?: string; attemptsRemaining?: number }>('sendGuestOTP', {
    eventId,
    phone,
    firstName,
  });
  if (!res.success) {
    const message = (res.error && OTP_ERROR_MESSAGES[res.error]) || res.error || 'We could not send a code to that number.';
    throw new Error(message);
  }
}

export interface GuestSession {
  token: string;
  expiresAt: number;
  contact: GuestContact;
}

export async function verifyCode(contact: GuestContact, code: string): Promise<GuestSession> {
  const res = await call<unknown, { verified: boolean; sessionToken?: string; expiresAt?: string; error?: string }>('verifyGuestOTP', {
    phone: contact.phone,
    code,
    contactInfo: contact,
  });
  if (!res.verified || !res.sessionToken) {
    const message = (res.error && OTP_ERROR_MESSAGES[res.error]) || res.error || 'That code did not match. Check it and try again.';
    throw new Error(message);
  }
  return {
    token: res.sessionToken,
    expiresAt: res.expiresAt ? Date.parse(res.expiresAt) : Date.now() + 15 * 60 * 1000,
    contact,
  };
}

export function removeGuestAttendee(session: GuestSession, eventId: string, attendeeId: string) {
  return call<unknown, unknown>('deleteGuestAttendee', { sessionToken: session.token, eventId, attendeeId });
}

/** Live attendees of one guest booking (attendees of open-to-all events are publicly readable). */
export function watchGuestBooking(eventId: string, guestUserId: string, onChange: (a: Attendee[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    query(collection(db, 'events', eventId, 'attendees'), where('userId', '==', guestUserId)),
    (snap) => onChange(snap.docs.map((d) => ({ ...(d.data() as Attendee), id: d.id, attendeeId: d.id }))),
    onError
  );
}

/** Keep the 15-minute session across a refresh of this event's page. */
const sessionKey = (eventId: string) => `mojo_guest_session_${eventId}`;
export const saveSession = (eventId: string, s: GuestSession | null) => {
  try {
    if (s) window.sessionStorage.setItem(sessionKey(eventId), JSON.stringify(s));
    else window.sessionStorage.removeItem(sessionKey(eventId));
  } catch {
    /* storage unavailable: session lasts for this page view only */
  }
};
export const loadSession = (eventId: string): GuestSession | null => {
  try {
    const raw = window.sessionStorage.getItem(sessionKey(eventId));
    const s = raw ? (JSON.parse(raw) as GuestSession) : null;
    return s && s.expiresAt > Date.now() + 30_000 ? s : null;
  } catch {
    return null;
  }
};
