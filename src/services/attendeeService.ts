import type { FirestoreError } from 'firebase/firestore';
import {
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    onSnapshot,
    orderBy,
    query,
    runTransaction,
    serverTimestamp,
    updateDoc,
    where
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { CapacityError, PermissionError } from '../errors';
import type { Attendee, AttendeeCounts, CreateAttendeeData, UpdateAttendeeData } from '../types/attendee';
import { AttendeeStatus } from '../types/attendee';
import { safeStringConversion, sanitizeFirebaseData } from '../utils/dataSanitizer';

// Helper to check if event requires online payment (Stripe/Zelle)
export const isEventPaidOnline = (pricing: any): boolean => {
  if (!pricing) return false;
  if (pricing.isFree || pricing.payThere) return false;
  const totalNetCents = (pricing.adultPrice || 0) + (pricing.eventSupportAmount || 0);
  return Boolean(pricing.requiresPayment || totalNetCents > 0);
};

const getAttendingDelta = (
  previousStatus: AttendeeStatus | null | undefined,
  nextStatus: AttendeeStatus,
  previousPayment?: string | null,
  nextPayment?: string | null,
  isPaidOnline?: boolean
): number => {
  // If the event charges online: an attendee only counts towards capacity if they are 'going' AND their payment is settled/paid.
  // Unpaid spots for paid events do NOT reduce available capacity or count towards attendance.
  const wasPaid = !isPaidOnline || previousPayment === 'paid';
  const isPaid = !isPaidOnline || nextPayment === 'paid';

  const wasGoing = previousStatus === 'going' && wasPaid;
  const isGoing = nextStatus === 'going' && isPaid;

  if (isGoing && !wasGoing) return 1;
  if (!isGoing && wasGoing) return -1;
  return 0;
};

/**
 * Spots an event still has for confirmed attendees (Infinity when it has no limit). The count is the
 * event's attendingCount, read inside the booking transaction, so two people can never both take the
 * last spot: Firestore retries the later transaction with the new count.
 */
export const spotsLeft = (eventData: { maxAttendees?: number } | null | undefined, attendingCount: number): number => {
  const max = Number(eventData?.maxAttendees || 0);
  return max > 0 ? Math.max(0, max - attendingCount) : Infinity;
};

/**
 * Status for someone asking for a spot the event no longer has: the waitlist when the event has one
 * with room left, otherwise a CapacityError (nothing is written).
 */
export const waitlistOrFull = (eventId: string, eventData: any, attendingCount: number): 'waitlisted' => {
  const enabled = Boolean(eventData?.waitlistEnabled);
  const limit = Number(eventData?.waitlistLimit || 0);
  if (enabled && (!limit || Number(eventData?.waitlistCount || 0) < limit)) return 'waitlisted';
  throw new CapacityError(
    enabled ? 'This event and its waitlist are full.' : 'This event is full.',
    eventId,
    attendingCount,
    Number(eventData?.maxAttendees || 0),
    enabled,
    false,
    enabled ? 'waitlist_full' : 'waitlist_disabled'
  );
};

/**
 * Stamped on every move onto the waitlist: the queue runs in join order (src/utils/waitlist.ts,
 * functions/src/autoPromotionService.ts). A position left over from an earlier stay is cleared so
 * nobody rejoins ahead of the people already waiting. Rules only accept server time here.
 */
const waitlistJoinFields = () => ({
  waitlistJoinedAt: serverTimestamp(),
  originalWaitlistJoinedAt: serverTimestamp(),
  waitlistPosition: null,
});

// Create attendee
export const createAttendee = async (
  eventId: string, 
  attendeeData: CreateAttendeeData
): Promise<string> => {
  console.log('dY"? DEBUG: createAttendee called with:', { eventId, attendeeData });
  
  const resolvedAttendeeType = attendeeData.attendeeType || (attendeeData.relationship === 'self' ? 'primary' : 'family_member');
  
  // Validate required fields
  if (!eventId || !attendeeData.userId || !resolvedAttendeeType || !attendeeData.rsvpStatus) {
    throw new Error('Missing required fields for attendee creation');
  }
  
  // Clean the data to ensure no undefined values and proper string handling
  const cleanedData = {
    eventId: safeStringConversion(eventId).trim(),
    userId: safeStringConversion(attendeeData.userId).trim(),
    attendeeType: resolvedAttendeeType,
    relationship: attendeeData.relationship || 'self',
    name: safeStringConversion(attendeeData.name || 'Unknown').trim(),
    ageGroup: attendeeData.ageGroup || 'adult',
    rsvpStatus: attendeeData.rsvpStatus,
    familyMemberId: attendeeData.familyMemberId || null
  };
  
  console.log('dY"? DEBUG: Cleaned attendee data:', cleanedData);
  
  const attendeesRef = collection(db, 'events', eventId, 'attendees');
  const eventRef = doc(db, 'events', eventId);
  const newAttendeeRef = doc(attendeesRef);

  try {
    await runTransaction(db, async (transaction) => {
      // CRITICAL: All reads must happen before all writes in Firestore transactions
      // Read the event document first to get current attendingCount and pricing
      const eventSnap = await transaction.get(eventRef);
      const eventData = eventSnap.exists() ? eventSnap.data() : null;
      const isPaidOnline = isEventPaidOnline(eventData?.pricing);
      const currentCount = eventSnap.exists() ? Number(eventData?.attendingCount || 0) : 0;

      // For paid online events, attendees default to unpaid until payment is completed
      const initialPaymentStatus = (attendeeData as any).paymentStatus || (isPaidOnline ? 'unpaid' : 'paid');

      // Calculate the delta and new count (unpaid registrations do not decrement capacity)
      let rsvpStatus = cleanedData.rsvpStatus;
      let delta = getAttendingDelta(null, rsvpStatus, null, initialPaymentStatus, isPaidOnline);
      // Event full: the waitlist instead of a spot the event does not have
      if (delta > 0 && spotsLeft(eventData, currentCount) < 1) {
        rsvpStatus = waitlistOrFull(eventId, eventData, currentCount);
        delta = 0;
      }
      const newCount = Math.max(0, currentCount + delta);

      const fullAttendeeDoc = {
        ...cleanedData,
        rsvpStatus,
        ...(rsvpStatus === 'waitlisted' ? waitlistJoinFields() : {}),
        paymentStatus: initialPaymentStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      // Now perform all writes (attendee creation and event update)
      transaction.set(newAttendeeRef, fullAttendeeDoc);

      if (delta !== 0) {
        transaction.update(eventRef, {
          attendingCount: newCount,
          updatedAt: serverTimestamp()
        });
      }
    });

    console.log('dY"? DEBUG: Attendee created successfully with ID:', newAttendeeRef.id);
    return newAttendeeRef.id;
  } catch (error) {
    console.error('DEBUG: Failed to create attendee:', error);
    throw error instanceof Error ? error : new Error('Failed to create attendee');
  }
};

// Calculate attendee counts from an array of attendees (used in hooks)
export const calculateAttendeeCounts = (attendees: Attendee[]): AttendeeCounts => {
  const counts: AttendeeCounts = {
    goingCount: 0,
    notGoingCount: 0,
    waitlistedCount: 0,
    totalGoingByAgeGroup: {
      '0-2': 0,
      '3-5': 0,
      '6-10': 0,
      '11+': 0,
      'adult': 0
    },
    totalGoing: 0
  };

  attendees.forEach(attendee => {
    switch (attendee.rsvpStatus) {
      case 'going':
        counts.goingCount++;
        counts.totalGoing++;
        if (attendee.ageGroup && counts.totalGoingByAgeGroup[attendee.ageGroup] !== undefined) {
          counts.totalGoingByAgeGroup[attendee.ageGroup]++;
        }
        break;
      case 'not-going':
        counts.notGoingCount++;
        break;
      case 'waitlisted':
        counts.waitlistedCount++;
        break;
      default:
        // Handle any invalid or legacy status values gracefully
        // Note: 'pending' status is not in current AttendeeStatus type, so we ignore it
        break;
    }
  });

  return counts;
};

// Get all attendees for an event (for current user only)
export const listAttendees = async (eventId: string, userId: string): Promise<Attendee[]> => {
  // Only log in development mode
  if (import.meta.env.DEV) {
    console.log('🔍 listAttendees called with:', { eventId, userId });
  }
  
  const attendeesRef = collection(db, 'events', eventId, 'attendees');
  const q = query(
    attendeesRef,
    where('userId', '==', userId),
    orderBy('createdAt', 'asc')
  );
  
  const snapshot = await getDocs(q);
  const attendees: Attendee[] = [];
  
  snapshot.forEach(doc => {
    try {
      const data = doc.data();
      
      // Safely convert timestamps
      let createdAt: Date | undefined;
      let updatedAt: Date | undefined;
      
      try {
        if (data.createdAt && typeof data.createdAt.toDate === 'function') {
          createdAt = data.createdAt.toDate();
        }
      } catch (e) {
        console.warn('⚠️ Error converting createdAt timestamp:', e);
      }
      
      try {
        if (data.updatedAt && typeof data.updatedAt.toDate === 'function') {
          updatedAt = data.updatedAt.toDate();
        }
      } catch (e) {
        console.warn('⚠️ Error converting updatedAt timestamp:', e);
      }
      
      attendees.push({
        attendeeId: doc.id,
        id: doc.id,
        ...data,
        createdAt,
        updatedAt
      } as Attendee);
    } catch (error) {
      console.error(`❌ Error processing attendee ${doc.id}:`, error);
      // Continue processing other attendees even if one fails
    }
  });
  
  // Only log in development mode
  if (import.meta.env.DEV && attendees.length > 0) {
    console.log('🔍 listAttendees returning:', { count: attendees.length });
  }
  return attendees;
};

// List all attendees for an event (all users) - for admin view
export const listAllAttendees = async (eventId: string): Promise<Attendee[]> => {
  console.log('🔍 listAllAttendees called for eventId:', eventId);
  
  const attendeesRef = collection(db, 'events', eventId, 'attendees');
  const q = query(attendeesRef, orderBy('createdAt', 'asc'));
  const snapshot = await getDocs(q);
  
  const attendees: Attendee[] = [];
  
  snapshot.forEach(doc => {
    try {
      const data = doc.data();
      
      // Safely convert timestamps
      let createdAt: Date | undefined;
      let updatedAt: Date | undefined;
      
      try {
        if (data.createdAt && typeof data.createdAt.toDate === 'function') {
          createdAt = data.createdAt.toDate();
        }
      } catch (e) {
        console.warn('⚠️ Error converting createdAt timestamp:', e);
      }
      
      try {
        if (data.updatedAt && typeof data.updatedAt.toDate === 'function') {
          updatedAt = data.updatedAt.toDate();
        }
      } catch (e) {
        console.warn('⚠️ Error converting updatedAt timestamp:', e);
      }
      
      attendees.push({
        attendeeId: doc.id,
        id: doc.id,
        ...data,
        createdAt,
        updatedAt
      } as Attendee);
    } catch (error) {
      console.error(`❌ Error processing attendee ${doc.id}:`, error);
      // Continue processing other attendees even if one fails
    }
  });
  
  console.log('🔍 listAllAttendees result:', { 
    eventId, 
    attendeeCount: attendees.length
  });
  
  return attendees;
};

// Subscribe to attendees for a specific user
export const subscribeToAttendees = (
  eventId: string,
  userId: string,
  callback: (attendees: Attendee[]) => void
): (() => void) => {
  const attendeesRef = collection(db, 'events', eventId, 'attendees');
  const q = query(attendeesRef, where('userId', '==', userId));
  
  return onSnapshot(q, (snapshot) => {
    try {
      console.log('subscribeToAttendees: Received snapshot with', snapshot.docs.length, 'docs for user:', userId);
      const attendees = snapshot.docs
        .map((doc) => ({
          attendeeId: doc.id,
          id: doc.id,
          ...sanitizeFirebaseData(doc.data())
        } as unknown as Attendee))
        .filter(Boolean) as Attendee[];
      if (typeof callback === 'function') {
        callback(attendees);
      } else {
        console.error('subscribeToAttendees: callback is not a function:', typeof callback, callback);
      }
    } catch (error) {
      console.error('subscribeToAttendees: Error in snapshot handler:', error);
    }
  });
};

// Subscribe to all attendees for an event (visible to community members & guests)
export const subscribeToAllAttendees = (
  eventId: string,
  callback: (attendees: Attendee[]) => void,
  /** e.g. permission-denied when the reader may not see this event's attendees (members-only events) */
  onError?: (error: FirestoreError) => void
): (() => void) => {
  const attendeesRef = collection(db, 'events', eventId, 'attendees');
  
  return onSnapshot(
    attendeesRef,
    (snapshot) => {
      try {
        console.log('subscribeToAllAttendees: Received snapshot with', snapshot.docs.length, 'docs');
        const attendees = snapshot.docs
          .map((doc) => ({
            attendeeId: doc.id,
            id: doc.id,
            ...sanitizeFirebaseData(doc.data())
          } as unknown as Attendee))
          .filter(Boolean) as Attendee[];
        if (typeof callback === 'function') {
          callback(attendees);
        } else {
          console.error('subscribeToAllAttendees: callback is not a function:', typeof callback, callback);
        }
      } catch (error) {
        console.error('subscribeToAllAttendees: Error in snapshot handler:', error);
      }
    },
    (error) => {
      console.warn('subscribeToAllAttendees: Firestore error on snapshot:', error);
      onError?.(error);
    }
  );
};

// Get user attendees (alias for listAttendees)
export const getAttendeesByUserId = listAttendees;

// Get user attendees (alias)
export const getUserAttendees = getAttendeesByUserId;

// Bulk upsert attendees
/** New attendee ids in input order, plus the ids that were put on the waitlist because the event was full */
export type BookedAttendeeIds = string[] & { statuses: AttendeeStatus[]; waitlisted: string[] };

/**
 * Books several people (a member, their family, guests) in one transaction: each 'going' person takes
 * a spot while the event has one, the rest go on the waitlist (or nothing is written and a
 * CapacityError is thrown when the event has no waitlist), and attendingCount moves in the same step.
 */
export const bulkUpsertAttendees = async (
  eventId: string,
  attendeesData: (CreateAttendeeData | UpdateAttendeeData)[]
): Promise<BookedAttendeeIds> => {
  const eventRef = doc(db, 'events', eventId);
  const attendeeRefs = attendeesData.map(() => doc(collection(db, 'events', eventId, 'attendees')));
  let statuses: AttendeeStatus[] = [];

  await runTransaction(db, async (transaction) => {
    const eventSnap = await transaction.get(eventRef);
    const eventData = eventSnap.exists() ? eventSnap.data() : null;
    const isPaidOnline = isEventPaidOnline(eventData?.pricing);
    const startCount = Number(eventData?.attendingCount || 0);
    let count = startCount;
    statuses = [];

    attendeesData.forEach((attendeeData, i) => {
      const data = attendeeData as CreateAttendeeData & { paymentStatus?: string; settledFree?: boolean; price?: number };
      const initialPaymentStatus = data.paymentStatus || (isPaidOnline ? 'unpaid' : 'paid');
      const isPaid = initialPaymentStatus === 'paid' || data.settledFree === true || data.price === 0;
      let rsvpStatus = data.rsvpStatus as AttendeeStatus;
      if (rsvpStatus === 'going' && (!isPaidOnline || isPaid)) {
        if (spotsLeft(eventData, count) < 1) rsvpStatus = waitlistOrFull(eventId, eventData, count);
        else count += 1;
      }
      statuses.push(rsvpStatus);
      transaction.set(attendeeRefs[i], {
        ...attendeeData,
        rsvpStatus,
        ...(rsvpStatus === 'waitlisted' ? waitlistJoinFields() : {}),
        paymentStatus: initialPaymentStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    if (count !== startCount) {
      transaction.update(eventRef, { attendingCount: count, updatedAt: serverTimestamp() });
    }
  });

  const ids = attendeeRefs.map((ref) => ref.id);
  const waitlisted = ids.filter((_, i) => statuses[i] === 'waitlisted' && (attendeesData[i] as CreateAttendeeData).rsvpStatus !== 'waitlisted');
  return Object.assign(ids, { statuses, waitlisted });
};

// Delete attendee
// attendingCount is recalculated server-side by onAttendeeChange whenever an attendee doc is written,
// so this is a plain delete. Touching the event doc here made parallel deletes (cancelling a whole
// household) contend on the same document and abort, leaving cancellations half-applied.
export const deleteAttendee = async (
  eventId: string,
  attendeeId: string
): Promise<void> => {
  await deleteDoc(doc(db, 'events', eventId, 'attendees', attendeeId));
};

// Set attendee status
export const setAttendeeStatus = async (
  eventId: string,
  attendeeId: string,
  status: AttendeeStatus
): Promise<void> => {
  await updateAttendee(eventId, attendeeId, { rsvpStatus: status });
};

// Update attendee
export const updateAttendee = async (
  eventId: string,
  attendeeId: string,
  updateData: UpdateAttendeeData
): Promise<AttendeeStatus | undefined> => {
  let savedStatus: AttendeeStatus | undefined;
  const attendeeRef = doc(db, 'events', eventId, 'attendees', attendeeId);
  const eventRef = doc(db, 'events', eventId);

  const initialSnap = await getDoc(attendeeRef);
  if (!initialSnap.exists()) {
    throw new Error('Attendee not found');
  }

  try {
    await runTransaction(db, async (transaction) => {
      // CRITICAL: All reads must happen before all writes in Firestore transactions
      // Read both attendee and event documents first
      const [attendeeSnap, eventSnap] = await Promise.all([
        transaction.get(attendeeRef),
        transaction.get(eventRef)
      ]);
      if (!attendeeSnap.exists()) {
        throw new Error('Attendee not found');
      }

      const eventData = eventSnap.exists() ? eventSnap.data() : null;
      const isPaidOnline = isEventPaidOnline(eventData?.pricing);
      const currentData = attendeeSnap.data() as Attendee;
      const currentStatus = currentData.rsvpStatus as AttendeeStatus;
      const nextStatus = (updateData.rsvpStatus ?? currentStatus) as AttendeeStatus;
      const currentPayment = currentData.paymentStatus;
      const nextPayment = (updateData as any).paymentStatus !== undefined ? (updateData as any).paymentStatus : currentPayment;
      let delta = getAttendingDelta(currentStatus, nextStatus, currentPayment, nextPayment, isPaidOnline);

      const currentCount = eventSnap.exists() ? Number(eventData?.attendingCount || 0) : 0;

      // Now perform all writes (attendee update and event update)
      // Synchronize both rsvpStatus and status to guarantee consistency across all queries & components
      const writePayload: Record<string, any> = {
        ...updateData,
        updatedAt: serverTimestamp(),
      };
      let nextStatusVal = updateData.rsvpStatus || (updateData as any).status;
      // Switching back to 'going' needs a free spot; a full event puts them on the waitlist instead.
      // (Payment-only changes of someone already going are never moved.)
      if (delta > 0 && currentStatus !== 'going' && nextStatus === 'going' && spotsLeft(eventData, currentCount) < 1) {
        nextStatusVal = waitlistOrFull(eventId, eventData, currentCount);
        delta = 0;
      }
      if (nextStatusVal === 'waitlisted' && currentStatus !== 'waitlisted') Object.assign(writePayload, waitlistJoinFields());
      if (nextStatusVal) {
        writePayload.rsvpStatus = nextStatusVal;
        writePayload.status = nextStatusVal;
      }
      savedStatus = (nextStatusVal || currentStatus) as AttendeeStatus;
      transaction.update(attendeeRef, writePayload);

      if (delta !== 0) {
        const newCount = Math.max(0, currentCount + delta);
        transaction.update(eventRef, {
          attendingCount: newCount,
          updatedAt: serverTimestamp()
        });
      }
    });
    return savedStatus;
  } catch (error: unknown) {
    // If transaction failed and status is 'not-going' (cancellation) or general update,
    // attempt direct attendee document update as fallback.
    // Cloud Functions automatically recalculate attendingCount on document write.
    const targetStatus = updateData.rsvpStatus || (updateData as any).status;
    if (targetStatus === 'not-going') {
      console.warn('Transaction failed for cancellation, attempting direct update fallback:', error);
      try {
        await updateDoc(attendeeRef, {
          ...updateData,
          rsvpStatus: 'not-going',
          status: 'not-going',
          updatedAt: serverTimestamp(),
        });
        console.log(`✅ Direct attendee cancellation fallback succeeded for ${attendeeId}`);
        return 'not-going';
      } catch (fallbackError) {
        console.error('Direct update fallback also failed:', fallbackError);
      }
    }

    const firestoreError = error as { code?: string; message?: string } | null;

    if (error instanceof CapacityError) throw error;

    // Wrap Firestore permission errors with capacity context
    if (firestoreError?.code === 'permission-denied' && updateData.rsvpStatus === 'going') {
      try {
        const eventSnap = await getDoc(doc(db, 'events', eventId));
        
        // Existence check - if event doesn't exist, use generic permission error
        if (!eventSnap.exists()) {
          throw new PermissionError('Permission denied', 'unknown');
        }
        
        // Extract event data (concise extraction style)
        const e = eventSnap.data() || {};
        const at = e.attendingCount || 0;
        const max = e.maxAttendees || 0;
        const wlEnabled = !!e.waitlistEnabled;
        const wlLimit = e.waitlistLimit;
        const wlCount = e.waitlistCount || 0;
        const canWl = wlEnabled && (!wlLimit || wlCount < wlLimit);

        // Handle CapacityError (event is full)
        const isFull = max > 0 && at >= max;
        if (isFull) {
          const reason = wlEnabled
            ? (canWl ? 'Event full. Join the waitlist to be notified if spots open up.' : 'Event and waitlist are completely full.')
            : 'Event has reached maximum capacity and waitlist is not available.';
          const capacityError = new CapacityError(
            reason,
            eventId,
            at,
            max,
            wlEnabled,
            canWl
          );
          console.log('DEBUG: Throwing CapacityError:', {
            message: capacityError.message,
            eventId,
            currentCount: at,
            maxAttendees: max,
            waitlistEnabled: wlEnabled,
            canWaitlist: canWl,
            reason,
            isCapacityError: capacityError instanceof CapacityError
          });
          throw capacityError;
        }
      } catch (eventReadError) {
        // If event read fails or event doesn't exist, fallback to generic permission error
        if (eventReadError instanceof CapacityError || eventReadError instanceof PermissionError) {
          throw eventReadError;
        }
        throw new PermissionError('Permission denied', 'unknown');
      }
    }
    
    // Handle other transaction errors
    if (error?.code === 'aborted') {
      throw new Error('Transaction conflict. Please try again.');
    }
    if (error?.code === 'unavailable') {
      throw new Error('Service temporarily unavailable. Please try again.');
    }
    
    // Re-throw other errors as-is
    throw error;
  }
};

// Upsert attendee (update or create)
export const upsertAttendee = async (
  eventId: string, 
  attendeeData: CreateAttendeeData | UpdateAttendeeData,
  attendeeId?: string
): Promise<string> => {
  if (attendeeId) {
    await updateAttendee(eventId, attendeeId, attendeeData as UpdateAttendeeData);
    return attendeeId;
  } else {
    return await createAttendee(eventId, attendeeData as CreateAttendeeData);
  }
};
