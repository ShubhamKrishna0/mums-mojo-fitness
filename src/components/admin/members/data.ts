import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { useCallback, useEffect, useState } from 'react';
import { db } from '../../../config/firebase';
import type { EventDoc } from '../../../hooks/useEvents';
import { toMember, type Member, type SignInInfo } from './model';

/** Data and actions for Admin → Members. Account changes run on the server (functions/src/adminAccounts.ts). */

const callable = <In, Out>(name: string) => httpsCallable<In, Out>(getFunctions(undefined, 'us-east1'), name);
const readable = (err: any, fallback: string) => new Error(err?.message?.replace(/^.*?:\s*/, '') || fallback);

/** Every member profile, live (a few hundred documents). */
export function useMembers() {
  const [state, setState] = useState<{ members: Member[]; loading: boolean; error: string | null }>({ members: [], loading: true, error: null });
  useEffect(
    () =>
      onSnapshot(
        collection(db, 'users'),
        (snap) => setState({ members: snap.docs.map((d) => toMember(d.id, d.data())), loading: false, error: null }),
        (err) => setState((s) => ({ ...s, loading: false, error: err.message }))
      ),
    []
  );
  return state;
}

/** Sign-in state and last sign-in per member (from Firebase Auth); reload after a change. */
export function useSignInInfo() {
  const [info, setInfo] = useState<Record<string, SignInInfo>>({});
  const reload = useCallback(async () => {
    try {
      const { data } = await callable<void, { accounts: SignInInfo[] }>('adminListAccounts')();
      setInfo(Object.fromEntries(data.accounts.map((a) => [a.uid, a])));
    } catch (err) {
      console.warn('Sign-in details could not load:', err); // the page works without them
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  return { info, reload };
}

export interface AccountAction {
  id: string;
  userId: string;
  action: 'deactivated' | 'reactivated' | 'deleted';
  name: string;
  byName: string;
  reason?: string;
  at: Date | null;
  cancelledBookings?: Array<{ title: string; people: number; refundDueCents: number }>;
}

/** The latest account changes, live. */
export function useAccountActions(count = 15) {
  const [actions, setActions] = useState<AccountAction[]>([]);
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'account_actions'), orderBy('at', 'desc'), limit(count)),
        (snap) =>
          setActions(
            snap.docs.map((d) => {
              const a = d.data();
              return { id: d.id, ...a, at: a.at?.toDate ? a.at.toDate() : null } as AccountAction;
            })
          ),
        () => setActions([])
      ),
    [count]
  );
  return actions;
}

export interface UpcomingBooking {
  eventId: string;
  title: string;
  startAt: Date | null;
  people: number;
  paid: boolean;
}

/** A member's bookings for events that have not started (shown before deactivating them). */
export async function upcomingBookingsOf(userId: string, events: EventDoc[]): Promise<UpcomingBooking[]> {
  const now = Date.now();
  const upcoming = events.filter((e) => e.startAt instanceof Date && e.startAt.getTime() >= now);
  const found = await Promise.all(
    upcoming.map(async (e): Promise<UpcomingBooking | null> => {
      const snap = await getDocs(query(collection(db, 'events', e.id, 'attendees'), where('userId', '==', userId)));
      const going = snap.docs.map((d) => d.data()).filter((a) => a.rsvpStatus === 'going' || a.rsvpStatus === 'waitlisted');
      if (!going.length) return null;
      const paid = going.some((a) => a.paymentStatus === 'paid' && Boolean(a.paymentTransactionId));
      return { eventId: e.id, title: e.title || 'Event', startAt: e.startAt as Date, people: going.length, paid };
    })
  );
  return found.filter((b): b is UpcomingBooking => b !== null).sort((x, y) => +(x.startAt || 0) - +(y.startAt || 0));
}

export interface AccountChangeResult {
  status: string;
  cancelledBookings: Array<{ eventId: string; title: string; people: number; refundDueCents: number }>;
}

export async function setAccountActive(userId: string, active: boolean, opts: { reason?: string; cancelUpcoming?: boolean } = {}) {
  try {
    return (await callable<object, AccountChangeResult>('adminSetAccountActive')({ userId, active, ...opts })).data;
  } catch (err) {
    throw readable(err, active ? 'The account could not be reactivated.' : 'The account could not be deactivated.');
  }
}

export async function deleteAccount(userId: string, confirmName: string) {
  try {
    return (await callable<object, { deleted: boolean; cancelledBookings: AccountChangeResult['cancelledBookings'] }>('adminDeleteAccount')({ userId, confirmName })).data;
  } catch (err) {
    throw readable(err, 'The account could not be deleted.');
  }
}

export async function setRsvpBlocked(userId: string, blocked: boolean) {
  await updateDoc(doc(db, 'users', userId), { blockedFromRsvp: blocked, updatedAt: serverTimestamp() });
}

export async function setPostsNeedApproval(userId: string, required: boolean) {
  await updateDoc(doc(db, 'users', userId), {
    moderationSettings: { requireApproval: required, autoModerate: true, updatedAt: serverTimestamp() },
    updatedAt: serverTimestamp(),
  });
}
