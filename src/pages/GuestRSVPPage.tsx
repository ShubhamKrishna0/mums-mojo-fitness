import { collection, doc, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { ArrowLeft, Calendar, CheckCircle2, LogIn, MapPin, Plus, ShieldCheck, Ticket, Trash2, UserPlus } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  guestUserIdFor,
  loadSession,
  removeGuestAttendee,
  saveSession,
  sendCode,
  submitGuestRsvp,
  verifyCode,
  watchGuestBooking,
  type GuestContact,
  type GuestPerson,
  type GuestSession,
} from '../components/guest/guestApi';
import { AnimatedTicketModal } from '../components/events/AnimatedTicketModal';
import { hasTicketPass } from '../components/events/ticket/ticketUtils';
import { PaymentSection } from '../components/events/PaymentSection';
import { db } from '../config/firebase';
import { useAuth } from '../contexts/AuthContext';
import type { EventDoc } from '../hooks/useEvents';
import type { Attendee } from '../types/attendee';
import { getAgeGroupDisplayLabel } from '../utils/ageGroupUtils';
import { isMoneyPaid } from '../utils/cancellationPolicy';
import { safeFormat } from '../utils/dateUtils';
import { normalizeUSPhoneToE164OrNull } from '../utils/phone';
import { getPerSpotPrice } from '../utils/stripePricing';

/**
 * Guest RSVP for "open to all" events, no account needed.
 * - New RSVP: name, email, phone (+ people). A number that belongs to a Mojo member is sent to log in.
 * - Manage: phone + email, then a 6-digit text code opens the booking for 15 minutes to add people,
 *   remove unpaid people and pay.
 */

type Step = 'book' | 'member' | 'booked' | 'find' | 'code' | 'manage';
const AGE_GROUPS = ['adult', '11+', '6-10', '3-5', '0-2'];
const input = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40';

const GuestRSVPPage: React.FC = () => {
  const { eventId = '' } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const [event, setEvent] = useState<EventDoc | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [step, setStep] = useState<Step>('book');
  const [busy, setBusy] = useState(false);
  const [contact, setContact] = useState<GuestContact>({ firstName: '', lastName: '', email: '', phone: '' });
  const [phoneInput, setPhoneInput] = useState('');
  const [people, setPeople] = useState<GuestPerson[]>([]);
  const [code, setCode] = useState('');
  const [session, setSession] = useState<GuestSession | null>(() => loadSession(eventId));
  const [booking, setBooking] = useState<Attendee[]>([]);
  const [newPerson, setNewPerson] = useState<GuestPerson>({ name: '', relationship: 'guest', ageGroup: 'adult' });
  const [pendingPeople, setPendingPeople] = useState<GuestPerson[] | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [showAnimatedTicketModal, setShowAnimatedTicketModal] = useState(false);
  const ticketRevealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // After a successful RSVP/payment, let the success toast land before the ticket pops up (if pass active)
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

  // Members go to the normal RSVP page
  useEffect(() => {
    if (currentUser) navigate(`/events/${eventId}/rsvp`, { replace: true });
  }, [currentUser, eventId, navigate]);

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'events', eventId),
        (snap) => {
          if (!snap.exists()) return setLoadError('This event could not be found.');
          const data: any = snap.data();
          if (data.visibility !== 'truly_public') return setLoadError('This event is for Mojo members. Please log in to RSVP.');
          setEvent({ ...data, id: snap.id, startAt: data.startAt?.toDate?.() ?? data.startAt });
        },
        () => setLoadError('This event could not be loaded.')
      ),
    [eventId]
  );

  // A saved session opens the booking straight away
  useEffect(() => {
    if (session) {
      setContact(session.contact);
      setStep('manage');
    }
  }, [session]);

  useEffect(() => {
    if (step !== 'manage' || !session) return;
    return watchGuestBooking(eventId, guestUserIdFor(eventId, session.contact.phone), setBooking, () =>
      toast.error('Your booking could not be loaded.')
    );
  }, [step, session, eventId]);

  const price = useMemo(() => getPerSpotPrice((event as any)?.pricing), [event]);
  const paysOnline = price.perSpotCents > 0 && !(event as any)?.pricing?.payThere;

  const readPhone = () => {
    const e164 = normalizeUSPhoneToE164OrNull(phoneInput);
    if (!e164) toast.error('Enter a valid US phone number.');
    return e164;
  };

  const startVerification = async (c: GuestContact) => {
    setAnnouncement(`Sending 6-digit verification code to ${c.phone}...`);
    await sendCode(eventId, c.phone, c.firstName);
    setContact(c);
    setCode('');
    setStep('code');
    setAnnouncement(`We texted a 6-digit verification code to ${c.phone}. Please enter the 6 digits below.`);
    toast.success(`We texted a code to ${c.phone}`);
  };

  const book = async (e: React.FormEvent) => {
    e.preventDefault();
    const phone = readPhone();
    if (!phone) return;
    if (!contact.firstName.trim() || !contact.lastName.trim()) {
      toast.error('Please enter your first and last name.');
      return;
    }
    const cleanEmail = contact.email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.error('Please enter a valid email address.');
      return;
    }
    const c = {
      ...contact,
      firstName: contact.firstName.trim(),
      lastName: contact.lastName.trim(),
      phone,
      email: cleanEmail,
    };
    setBusy(true);
    try {
      // Stash form data; actual DB write happens only after OTP verification in verify()
      const validPeople = people.filter((p) => p.name.trim());
      setPendingPeople(validPeople);
      await startVerification(c);
    } catch (err: any) {
      setAnnouncement(`Error: ${err.message}`);
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const find = async (e: React.FormEvent) => {
    e.preventDefault();
    const phone = readPhone();
    if (!phone) return;
    setBusy(true);
    try {
      const snap = await getDocs(query(collection(db, 'events', eventId, 'attendees'), where('userId', '==', guestUserIdFor(eventId, phone))));
      const primary = snap.docs.map((d) => d.data() as any).find((a) => a.attendeeType === 'primary') || snap.docs[0]?.data();
      if (!primary || (primary.guestEmail || '').toLowerCase() !== contact.email.trim().toLowerCase()) {
        throw new Error("We couldn't find a booking with that phone and email.");
      }
      const [firstName, ...rest] = String(primary.name || 'Guest').split(' ');
      setPendingPeople(null);
      await startVerification({ firstName, lastName: rest.join(' ') || 'Guest', email: primary.guestEmail, phone });
    } catch (err: any) {
      setAnnouncement(`Error: ${err.message}`);
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setAnnouncement('Verifying your code, please wait...');
    try {
      const s = await verifyCode(contact, code.trim());
      if (pendingPeople !== null) {
        // New guest RSVP submission: persist to DB only after successful phone verification
        setAnnouncement('Code verified. Finalizing your reservation...');
        const res = await submitGuestRsvp(eventId, contact, pendingPeople);
        if (res.memberExists) {
          setStep('member');
          setAnnouncement("You are already a Mojo member. Please log in to complete your RSVP.");
          return;
        }
        if (!res.success) {
          throw new Error(res.error || 'Your RSVP could not be saved.');
        }

        saveSession(eventId, s);
        setSession(s);
        setPendingPeople(null);

        if (res.alreadySubmitted) {
          setStep('manage');
          setAnnouncement('Welcome back! Here is your booking.');
          toast.success('Welcome back! Here is your booking.');
        } else if (paysOnline) {
          setStep('manage');
          setAnnouncement('Phone verified. Please complete payment below to confirm your spot.');
          toast.success('Phone verified! Please complete payment below.');
        } else {
          setStep('booked');
          setAnnouncement("RSVP confirmed! You are on the attendee list.");
          toast.success("RSVP confirmed! You're on the list.");
          openTicketAfterSuccess();
        }
      } else {
        // Managing existing booking
        saveSession(eventId, s);
        setSession(s);
        setStep('manage');
        setAnnouncement('Phone verified successfully. Your booking is open for management.');
        toast.success('Verified');
      }
    } catch (err: any) {
      setAnnouncement(`Error: ${err.message}`);
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const addPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPerson.name.trim()) return;
    setBusy(true);
    try {
      const res = await submitGuestRsvp(eventId, contact, [{ ...newPerson, name: newPerson.name.trim() }]);
      if (!res.success) throw new Error(res.error || 'That person could not be added.');
      toast.success(`${newPerson.name.trim()} added`);
      setNewPerson({ name: '', relationship: 'guest', ageGroup: 'adult' });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (a: Attendee) => {
    if (!session) return;
    setBusy(true);
    try {
      await removeGuestAttendee(session, eventId, a.attendeeId || a.id!);
      toast.success(`${a.name} removed`);
    } catch (err: any) {
      if (/session/i.test(err.message)) {
        saveSession(eventId, null);
        setSession(null);
        setStep('find');
      }
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loadError) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <p className="text-gray-700">{loadError}</p>
        <Link to="/login" className="inline-flex items-center gap-1.5 text-brand-ink font-semibold hover:underline">
          <LogIn className="w-4 h-4" /> Log in
        </Link>
      </div>
    );
  }
  if (!event) return <p className="py-20 text-center text-sm text-gray-500">Loading event…</p>;

  const going = booking.filter((a) => a.rsvpStatus === 'going');
  const confirmedAttendees = going.filter((a) => !paysOnline || isMoneyPaid(a as any));

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 space-y-5">
      {/* Screen reader live region for dynamic form and OTP state announcements */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <Link to={`/events/${eventId}`} className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900">
        <ArrowLeft className="w-4 h-4" /> Back to event
      </Link>

      <header className="rounded-2xl border border-gray-200 bg-white p-5">
        <h1 className="text-xl font-bold text-gray-900">{event.title}</h1>
        <div className="mt-2 space-y-1 text-sm text-gray-600">
          <p className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-brand" />
            {safeFormat(event.startAt, 'EEEE, MMM d, yyyy · h:mm a', 'Date to be announced')}
          </p>
          {((event as any).venueName || (event as any).location) && (
            <p className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-brand" />
              {(event as any).venueName || (event as any).location}
            </p>
          )}
          <p className="font-semibold text-gray-900">{price.label}{price.perSpotCents > 0 ? ' per person' : ''}</p>
        </div>
      </header>

      {(step === 'book' || step === 'find') && (
        <div role="tablist" aria-label="Guest RSVP options" className="flex rounded-xl bg-gray-100 p-1 text-sm font-semibold">
          {(['book', 'find'] as const).map((s) => (
            <button
              key={s}
              role="tab"
              aria-selected={step === s}
              aria-controls={s === 'book' ? 'guest-book-section' : 'guest-find-section'}
              type="button"
              onClick={() => setStep(s)}
              className={`flex-1 rounded-lg py-2 ${step === s ? 'bg-white shadow-sm text-gray-900' : 'text-gray-600'}`}
            >
              {s === 'book' ? 'RSVP as a guest' : 'Already booked? Manage'}
            </button>
          ))}
        </div>
      )}

      {step === 'book' && (
        <form id="guest-book-section" role="tabpanel" aria-busy={busy} onSubmit={book} className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
          <p className="text-sm text-gray-600">No account needed. We'll use your phone and email to find your booking later.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="guest-first" className="sr-only">First name</label>
              <input id="guest-first" required placeholder="First name" autoComplete="given-name" className={input} value={contact.firstName} onChange={(e) => setContact({ ...contact, firstName: e.target.value })} />
            </div>
            <div>
              <label htmlFor="guest-last" className="sr-only">Last name</label>
              <input id="guest-last" required placeholder="Last name" autoComplete="family-name" className={input} value={contact.lastName} onChange={(e) => setContact({ ...contact, lastName: e.target.value })} />
            </div>
            <div>
              <label htmlFor="guest-email" className="sr-only">Email address</label>
              <input id="guest-email" required type="email" placeholder="Email" autoComplete="email" className={input} value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
            </div>
            <div>
              <label htmlFor="guest-phone" className="sr-only">Mobile phone number</label>
              <input id="guest-phone" required type="tel" placeholder="Mobile phone" autoComplete="tel" className={input} value={phoneInput} onChange={(e) => setPhoneInput(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-gray-700">Anyone coming with you?</p>
            {people.map((p, i) => (
              <div key={i} className="flex gap-2">
                <label htmlFor={`companion-name-${i}`} className="sr-only">Companion {i + 1} Name</label>
                <input id={`companion-name-${i}`} placeholder="Name" className={input} value={p.name} onChange={(e) => setPeople(people.map((q, j) => (j === i ? { ...q, name: e.target.value } : q)))} />
                <label htmlFor={`companion-age-${i}`} className="sr-only">Companion {i + 1} Age Group</label>
                <select id={`companion-age-${i}`} className={`${input} w-40`} value={p.ageGroup} onChange={(e) => setPeople(people.map((q, j) => (j === i ? { ...q, ageGroup: e.target.value, relationship: e.target.value === 'adult' ? 'guest' : 'child' } : q)))}>
                  {AGE_GROUPS.map((g) => (
                    <option key={g} value={g}>{getAgeGroupDisplayLabel(g, eventId)}</option>
                  ))}
                </select>
                <button type="button" onClick={() => setPeople(people.filter((_, j) => j !== i))} className="p-2 text-gray-400 hover:text-rose-600" aria-label={`Remove companion ${p.name || i + 1}`}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <button type="button" onClick={() => setPeople([...people, { name: '', relationship: 'guest', ageGroup: 'adult' }])} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-ink hover:underline">
              <Plus className="w-4 h-4" /> Add a person
            </button>
          </div>

          <button disabled={busy} className="w-full rounded-xl bg-brand hover:bg-brand-dark text-white font-semibold py-3 disabled:opacity-50">
            {busy ? 'Please wait…' : paysOnline ? 'Continue to payment' : 'RSVP'}
          </button>
        </form>
      )}

      {step === 'member' && (
        <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-3">
          <p className="font-semibold text-amber-900">You're already a Mojo member.</p>
          <p className="text-sm text-amber-900">This phone number belongs to a registered account. Please log in to RSVP, so your booking shows in your profile.</p>
          <button type="button" onClick={() => navigate('/login')} className="inline-flex items-center gap-1.5 rounded-lg bg-brand hover:bg-brand-dark px-4 py-2 text-sm font-semibold text-white">
            <LogIn className="w-4 h-4" /> Log in
          </button>
        </div>
      )}

      {step === 'booked' && (
        <div role="alert" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 space-y-4">
          <p className="flex items-center gap-2 font-semibold text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" /> You're on the list!
          </p>
          <p className="text-sm text-emerald-900">
            Want to add someone later? Use "Already booked? Manage" with {contact.phone} and {contact.email}.
          </p>
          {hasTicketPass(event) && (
            <button
              type="button"
              onClick={() => setShowAnimatedTicketModal(true)}
              className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-xl font-bold text-sm sm:text-base text-white shadow-lg shadow-[#F25129]/25 hover:shadow-xl hover:shadow-[#F25129]/35 bg-gradient-to-r from-[#F25129] via-[#FF5E36] to-[#FF9800] transition-all hover:scale-[1.01] active:scale-[0.99]"
            >
              <Ticket className="w-5 h-5 shrink-0" />
              <span>View admission ticket 🎟️</span>
            </button>
          )}
          <div className="text-center pt-1">
            <button type="button" onClick={() => setStep('find')} className="text-xs font-semibold text-emerald-900 underline">
              Manage my booking
            </button>
          </div>
        </div>
      )}

      {step === 'find' && (
        <form id="guest-find-section" role="tabpanel" aria-busy={busy} onSubmit={find} className="rounded-2xl border border-gray-200 bg-white p-5 space-y-3">
          <p className="text-sm text-gray-600">Enter the phone and email you booked with. We'll text you a 6-digit code.</p>
          <label htmlFor="find-phone" className="sr-only">Mobile phone number</label>
          <input id="find-phone" required type="tel" placeholder="Mobile phone" autoComplete="tel" className={input} value={phoneInput} onChange={(e) => setPhoneInput(e.target.value)} />
          <label htmlFor="find-email" className="sr-only">Email address</label>
          <input id="find-email" required type="email" placeholder="Email" autoComplete="email" className={input} value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
          <button disabled={busy} className="w-full rounded-xl bg-brand hover:bg-brand-dark text-white font-semibold py-3 disabled:opacity-50">
            {busy ? 'Checking…' : 'Text me a code'}
          </button>
        </form>
      )}

      {step === 'code' && (
        <form aria-busy={busy} onSubmit={verify} className="rounded-2xl border border-gray-200 bg-white p-5 space-y-3">
          <p id="otp-instructions" className="flex items-center gap-2 text-sm text-gray-700">
            <ShieldCheck className="w-4 h-4 text-brand" /> Enter the code we texted to {contact.phone}.
          </p>
          <label htmlFor="guest-code" className="sr-only">6-digit verification code</label>
          <input
            id="guest-code"
            required
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            autoComplete="one-time-code"
            aria-describedby="otp-instructions"
            aria-required="true"
            aria-label="6-digit verification code"
            placeholder="6-digit code"
            className={`${input} tracking-[0.4em] text-center text-lg`}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
          <button disabled={busy || code.length !== 6} className="w-full rounded-xl bg-brand hover:bg-brand-dark text-white font-semibold py-3 disabled:opacity-50">
            {busy ? 'Verifying…' : 'Verify'}
          </button>
          <div className="flex items-center justify-between text-xs pt-1">
            <button type="button" disabled={busy} onClick={() => setStep(pendingPeople !== null ? 'book' : 'find')} className="text-gray-500 hover:text-gray-800 hover:underline">
              ← Change details
            </button>
            <button type="button" disabled={busy} onClick={() => startVerification(contact).catch((err) => toast.error(err.message))} className="text-brand-ink font-medium hover:underline">
              Resend code
            </button>
          </div>
        </form>
      )}

      {step === 'manage' && session && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-gray-900">Your booking</h2>
              <button type="button" onClick={() => { saveSession(eventId, null); setSession(null); setStep('book'); }} className="text-xs text-gray-500 hover:underline">
                Not you? Sign out
              </button>
            </div>
            {going.length === 0 ? (
              <p className="text-sm text-gray-500">No one is booked yet.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {going.map((a) => {
                  const paid = isMoneyPaid(a as any);
                  return (
                    <li key={a.attendeeId} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="text-gray-900">
                        {a.name} <span className="text-xs text-gray-500">· {getAgeGroupDisplayLabel(a.ageGroup, eventId)}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        {paysOnline && (
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${paid ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
                            {paid ? 'Paid' : 'Payment due'}
                          </span>
                        )}
                        {!paid && a.attendeeType !== 'primary' && (
                          <button type="button" disabled={busy} onClick={() => remove(a)} className="p-1 text-gray-400 hover:text-rose-600" aria-label={`Remove ${a.name}`}>
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* When there are confirmed attendees, show the View Passes CTA */}
            {confirmedAttendees.length > 0 && (
              <div className="pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowAnimatedTicketModal(true)}
                  className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-xl font-bold text-sm sm:text-base text-white shadow-lg shadow-[#F25129]/25 hover:shadow-xl hover:shadow-[#F25129]/35 bg-gradient-to-r from-[#F25129] via-[#FF5E36] to-[#FF9800] transition-all hover:scale-[1.01] active:scale-[0.99]"
                >
                  <Ticket className="w-5 h-5 shrink-0" />
                  <span className="whitespace-nowrap">
                    {confirmedAttendees.length > 1
                      ? `View my tickets · ${confirmedAttendees.length} passes`
                      : 'View my ticket'} 🎟️
                  </span>
                </button>
                <p className="text-center text-xs text-gray-500 mt-2">
                  Present your digital ticket passes or QR code at check-in.
                </p>
              </div>
            )}
          </section>

          <form onSubmit={addPerson} className="rounded-2xl border border-gray-200 bg-white p-5 space-y-3">
            <h2 className="flex items-center gap-2 font-semibold text-gray-900">
              <UserPlus className="w-4 h-4 text-brand" /> Add someone
            </h2>
            <div className="flex gap-2">
              <input placeholder="Name" className={input} value={newPerson.name} onChange={(e) => setNewPerson({ ...newPerson, name: e.target.value })} />
              <select className={`${input} w-40`} value={newPerson.ageGroup} onChange={(e) => setNewPerson({ ...newPerson, ageGroup: e.target.value, relationship: e.target.value === 'adult' ? 'guest' : 'child' })}>
                {AGE_GROUPS.map((g) => (
                  <option key={g} value={g}>{getAgeGroupDisplayLabel(g, eventId)}</option>
                ))}
              </select>
              <button disabled={busy || !newPerson.name.trim()} className="rounded-lg bg-gray-900 px-4 text-sm font-semibold text-white disabled:opacity-40">Add</button>
            </div>
          </form>

          {paysOnline && going.length > 0 && (
            <PaymentSection
              event={event}
              attendees={going}
              isGuest
              guestUserId={guestUserIdFor(eventId, session.contact.phone)}
              guestEmail={session.contact.email}
              sessionToken={session.token}
              onPaymentComplete={() => {
                if (hasTicketPass(event)) {
                  toast.success('Payment received! Opening your ticket passes...');
                  openTicketAfterSuccess();
                } else {
                  toast.success('Payment received! Your reservation is confirmed 🎉');
                }
              }}
              onViewTickets={hasTicketPass(event) ? () => setShowAnimatedTicketModal(true) : undefined}
            />
          )}
        </div>
      )}

      {/* Animated Ticket Reveal Modal for Guests */}
      {showAnimatedTicketModal && event && hasTicketPass(event) && (
        <AnimatedTicketModal
          isOpen={showAnimatedTicketModal}
          onClose={() => setShowAnimatedTicketModal(false)}
          mode="confirmed"
          event={{
            id: event.id,
            title: event.title,
            startAt: event.startAt,
            endAt: (event as any).endAt,
            date: (event as any).date,
            time: (event as any).time,
            location: (event as any).location,
            venueName: (event as any).venueName,
            venueAddress: (event as any).venueAddress,
            imageUrl: (event as any).imageUrl,
            isOnline: (event as any).isOnline,
            ticketTemplate: (event as any).ticketTemplate,
            ticketCustomMessage: (event as any).ticketCustomMessage,
            pricing: (event as any).pricing,
            description: (event as any).description,
            subtitle: (event as any).subtitle,
          }}
          attendees={confirmedAttendees.length > 0 ? confirmedAttendees : going}
        />
      )}

      {/* Footer support contact */}
      <footer className="pt-6 pb-2 text-center text-xs text-gray-500">
        <p>
          Need help with your RSVP or tickets? Contact us at{' '}
          <a href="mailto:momsfitnessmojo@gmail.com" className="font-semibold text-brand hover:underline">
            momsfitnessmojo@gmail.com
          </a>
        </p>
      </footer>
    </div>
  );
};

export default GuestRSVPPage;
