import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../config/firebase';
import type { Attendee } from '../types/attendee';
import { sanitizeFirebaseData } from '../utils/dataSanitizer';
import { waitlistQueue, type WaitlistPlace } from '../utils/waitlist';

/**
 * An event's waitlist in the order people move up, live. Pass '' to skip the listener (for example
 * when the viewer has nobody waiting). If the reader may not list the waitlist, the queue stays empty
 * and pages show "on the waitlist" without a number.
 */
export function useWaitlistQueue(eventId: string): WaitlistPlace[] {
  const [queue, setQueue] = useState<WaitlistPlace[]>([]);
  useEffect(() => {
    if (!eventId) {
      setQueue([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'events', eventId, 'attendees'), where('rsvpStatus', '==', 'waitlisted')),
      (snap) =>
        setQueue(
          waitlistQueue(snap.docs.map((d) => ({ ...sanitizeFirebaseData(d.data()), attendeeId: d.id, id: d.id }) as Attendee))
        ),
      () => setQueue([])
    );
  }, [eventId]);
  return queue;
}
