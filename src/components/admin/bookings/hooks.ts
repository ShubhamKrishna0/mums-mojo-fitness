import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { db } from '../../../config/firebase';
import type { EventDoc } from '../../../hooks/useEvents';
import type { Attendee } from '../../../types/attendee';
import type { PaymentTransaction } from '../../../types/payment';
import { sanitizeFirebaseData } from '../../../utils/dataSanitizer';

/**
 * Live data for the admin bookings dashboard. Listeners are scoped to what is on screen:
 * the events list, the one event being viewed, and the refund queue. Nothing loads per event
 * in the background.
 */

interface LiveState<T> {
  data: T;
  loading: boolean;
  error: string | null;
}

const toDate = (v: any) => (v?.toDate ? v.toDate() : v instanceof Date ? v : v ? new Date(v) : null);

/** Newest 100 events, live. */
export function useAdminEvents(): LiveState<EventDoc[]> {
  const [state, setState] = useState<LiveState<EventDoc[]>>({ data: [], loading: true, error: null });
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'events'), orderBy('startAt', 'desc'), limit(100)),
        (snap) =>
          setState({
            data: snap.docs.map((d) => {
              const data = d.data();
              return { ...data, id: d.id, startAt: toDate(data.startAt), endAt: toDate(data.endAt) } as EventDoc;
            }),
            loading: false,
            error: null,
          }),
        (err) => setState((s) => ({ ...s, loading: false, error: err.message }))
      ),
    []
  );
  return state;
}

/** Attendees and payments of one event, live. */
export function useEventBookings(eventId: string | null) {
  const [attendees, setAttendees] = useState<LiveState<Attendee[]>>({ data: [], loading: true, error: null });
  const [payments, setPayments] = useState<LiveState<PaymentTransaction[]>>({ data: [], loading: true, error: null });

  useEffect(() => {
    if (!eventId) {
      setAttendees({ data: [], loading: false, error: null });
      setPayments({ data: [], loading: false, error: null });
      return;
    }
    setAttendees((s) => ({ ...s, loading: true }));
    setPayments((s) => ({ ...s, loading: true }));
    const offAttendees = onSnapshot(
      collection(db, 'events', eventId, 'attendees'),
      (snap) =>
        setAttendees({
          data: snap.docs.map((d) => {
            const data = d.data();
            return { ...data, id: d.id, attendeeId: d.id, createdAt: toDate(data.createdAt), updatedAt: toDate(data.updatedAt) } as Attendee;
          }),
          loading: false,
          error: null,
        }),
      (err) => setAttendees((s) => ({ ...s, loading: false, error: err.message }))
    );
    const offPayments = onSnapshot(
      query(collection(db, 'payment_transactions'), where('eventId', '==', eventId)),
      (snap) =>
        setPayments({
          data: snap.docs.map((d) => ({ ...d.data(), id: d.id }) as PaymentTransaction),
          loading: false,
          error: null,
        }),
      (err) => setPayments((s) => ({ ...s, loading: false, error: err.message }))
    );
    return () => {
      offAttendees();
      offPayments();
    };
  }, [eventId]);

  return {
    attendees: attendees.data,
    payments: payments.data,
    loading: attendees.loading || payments.loading,
    error: attendees.error || payments.error,
  };
}

/** Every cancelled payment across events (refund queue), newest first, live. */
export function useRefundQueue(): LiveState<PaymentTransaction[]> {
  const [state, setState] = useState<LiveState<PaymentTransaction[]>>({ data: [], loading: true, error: null });
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'payment_transactions'), where('status', '==', 'cancelled')),
        (snap) => {
          const millis = (t: any) => (t?.toMillis ? t.toMillis() : 0);
          const data = snap.docs
            .map((d) => ({ ...d.data(), id: d.id }) as PaymentTransaction)
            .sort((a, b) => millis(b.cancelledAt) - millis(a.cancelledAt));
          setState({ data, loading: false, error: null });
        },
        (err) => setState((s) => ({ ...s, loading: false, error: err.message }))
      ),
    []
  );
  return state;
}

export interface Person {
  name: string;
  email: string;
  phone: string;
}

/** Contact details for booking users, fetched once per user and cached for the session. */
const peopleCache = new Map<string, Person>();

export function usePeople(userIds: string[]): Record<string, Person> {
  const [people, setPeople] = useState<Record<string, Person>>({});
  const requested = useRef(new Set<string>());
  const key = [...new Set(userIds.filter(Boolean))].sort().join('|');

  useEffect(() => {
    const ids = key ? key.split('|') : [];
    const cached: Record<string, Person> = {};
    ids.forEach((id) => {
      const hit = peopleCache.get(id);
      if (hit) cached[id] = hit;
    });
    if (Object.keys(cached).length) setPeople((p) => ({ ...p, ...cached }));

    const missing = ids.filter((id) => !peopleCache.has(id) && !requested.current.has(id) && !id.startsWith('guest_') && !id.startsWith('unassigned_'));
    missing.forEach((id) => requested.current.add(id));
    if (missing.length === 0) return;
    let active = true;
    Promise.all(
      missing.map(async (id) => {
        try {
          const snap = await getDoc(doc(db, 'users', id));
          const u: any = snap.exists() ? sanitizeFirebaseData(snap.data()) : {};
          const person: Person = {
            name: u.displayName || `${u.firstName || ''} ${u.lastName || ''}`.trim() || '',
            email: u.email || '',
            phone: u.phoneNumber || u.phone || '',
          };
          peopleCache.set(id, person);
          return [id, person] as const;
        } catch {
          return [id, { name: '', email: '', phone: '' }] as const;
        }
      })
    ).then((entries) => {
      if (active) setPeople((p) => ({ ...p, ...Object.fromEntries(entries) }));
    });
    return () => {
      active = false;
    };
  }, [key]);

  return people;
}

/** Paid payments across events (for revenue per event), live. */
export function usePaidPayments(): LiveState<PaymentTransaction[]> {
  const [state, setState] = useState<LiveState<PaymentTransaction[]>>({ data: [], loading: true, error: null });
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'payment_transactions'), where('status', '==', 'paid')),
        (snap) => setState({ data: snap.docs.map((d) => ({ ...d.data(), id: d.id }) as PaymentTransaction), loading: false, error: null }),
        (err) => setState((s) => ({ ...s, loading: false, error: err.message }))
      ),
    []
  );
  return state;
}
