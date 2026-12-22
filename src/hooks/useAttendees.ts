import { useCallback, useEffect, useState } from 'react';
import { CapacityError, PermissionError } from '../errors';
import {
    bulkUpsertAttendees,
    calculateAttendeeCounts,
    deleteAttendee,
    listAllAttendees,
    listAttendees,
    setAttendeeStatus,
    subscribeToAllAttendees,
    subscribeToAttendees,
    updateAttendee,
    upsertAttendee,
    type BookedAttendeeIds
} from '../services/attendeeService';
import {
    Attendee,
    AttendeeCounts,
    AttendeeStatus,
    CreateAttendeeData,
    UpdateAttendeeData
} from '../types/attendee';

interface UseAttendeesReturn {
  attendees: Attendee[];
  counts: AttendeeCounts;
  loading: boolean;
  error: string | null;
  addAttendee: (attendeeData: CreateAttendeeData) => Promise<string>;
  /** Resolves with the status saved: 'waitlisted' when someone asked for 'going' but the event was full */
  updateAttendee: (attendeeId: string, updateData: UpdateAttendeeData) => Promise<AttendeeStatus | undefined>;
  removeAttendee: (attendeeId: string) => Promise<void>;
  setAttendeeStatus: (attendeeId: string, status: AttendeeStatus) => Promise<void>;
  /** New ids in order; `.waitlisted` lists the ones put on the waitlist because the event was full */
  bulkAddAttendees: (attendees: CreateAttendeeData[]) => Promise<BookedAttendeeIds>;
  getUserAttendees: (userId: string) => Attendee[];
  refreshAttendees: () => Promise<void>;
}


/**
 * Optimistic add that never duplicates: the live listener often delivers the new document before
 * the write resolves, so appending blindly showed the same person twice until a refresh.
 */
const mergeById = (prev: Attendee[], added: Attendee[]): Attendee[] => {
  const known = new Set(prev.map((a) => a.attendeeId || a.id));
  return [...prev, ...added.filter((a) => !known.has(a.attendeeId || a.id))];
};

export const useAttendees = (eventId: string, userId: string, isAdmin: boolean = false): UseAttendeesReturn => {
  const emptyCounts: AttendeeCounts = {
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
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [counts, setCounts] = useState<AttendeeCounts>(emptyCounts);
  const [loading, setLoading] = useState(Boolean(eventId && userId));
  const [error, setError] = useState<string | null>(null);

  // Load attendees on mount
  useEffect(() => {
    if (!eventId || !userId) {
      setAttendees([]);
      setCounts(emptyCounts);
      setError(null);
      setLoading(false);
      return;
    }

    const loadAttendees = async () => {
      try {
        setLoading(true);
        setError(null);
        // Use listAllAttendees for admins, listAttendees for regular users
        const eventAttendees = isAdmin 
          ? await listAllAttendees(eventId)
          : await listAttendees(eventId, userId);
        setAttendees(eventAttendees);
        
        const eventCounts = calculateAttendeeCounts(eventAttendees);
        setCounts(eventCounts);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load attendees');
        console.error('Error loading attendees:', err);
      } finally {
        setLoading(false);
      }
    };

    loadAttendees();
  }, [eventId, userId, isAdmin]);

  // Set up real-time listener
  useEffect(() => {
    if (!eventId || !userId) return;

    const unsubscribe = isAdmin 
      ? subscribeToAllAttendees(eventId, (eventAttendees) => {
          setAttendees(eventAttendees);
          const eventCounts = calculateAttendeeCounts(eventAttendees);
          setCounts(eventCounts);
        })
      : subscribeToAttendees(eventId, userId, (eventAttendees) => {
          setAttendees(eventAttendees);
          const eventCounts = calculateAttendeeCounts(eventAttendees);
          setCounts(eventCounts);
        });

    return () => unsubscribe();
  }, [eventId, userId, isAdmin]);

  // Add single attendee
  const addAttendee = useCallback(async (attendeeData: CreateAttendeeData): Promise<string> => {
    try {
      setError(null);
      const attendeeId = await upsertAttendee(eventId, attendeeData);
      
      // Optimistic update
      const newAttendee: Attendee = {
        attendeeId,
        ...attendeeData,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      
      setAttendees(prev => mergeById(prev, [newAttendee]));
      return attendeeId;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to add attendee';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  }, [eventId]);

  // Update attendee
  const updateAttendeeData = useCallback(async (attendeeId: string, updateData: UpdateAttendeeData): Promise<AttendeeStatus | undefined> => {
    // Store original data for potential rollback
    let originalAttendee: Attendee | undefined;
    
    try {
      setError(null);
      
      // Optimistic update - update local state immediately
      setAttendees(prev => {
        originalAttendee = prev.find(a => a.attendeeId === attendeeId);
        return prev.map(attendee => 
          attendee.attendeeId === attendeeId 
            ? { ...attendee, ...updateData, updatedAt: new Date() }
            : attendee
        );
      });
      
      // Then sync with Firestore
      const savedStatus = await updateAttendee(eventId, attendeeId, updateData);
      if (savedStatus && updateData.rsvpStatus && savedStatus !== updateData.rsvpStatus) {
        // The event was full: show what was actually saved
        setAttendees(prev => prev.map(attendee => (attendee.attendeeId === attendeeId ? { ...attendee, rsvpStatus: savedStatus } : attendee)));
      }
      return savedStatus;
      
    } catch (err) {
      // If Firestore update fails, revert to original data
      if (originalAttendee) {
        setAttendees(prev => prev.map(attendee => 
          attendee.attendeeId === attendeeId 
            ? originalAttendee!
            : attendee
        ));
      }
      
      // Preserve custom error types (CapacityError, PermissionError) instead of converting to generic Error
      console.log('DEBUG: useAttendees caught error:', {
        errorType: err?.constructor?.name,
        isCapacityError: err instanceof CapacityError,
        isPermissionError: err instanceof PermissionError,
        message: err instanceof Error ? err.message : String(err),
        code: (err as any)?.code
      });
      
      if (err instanceof CapacityError || err instanceof PermissionError) {
        // Don't set error state for capacity conflicts (handled by UI)
        const errorMessage = err.message;
        const lower = errorMessage.toLowerCase();
        const capacityConflict = lower.includes('over capacity') || lower.includes('cannot change status to "going"') || lower.includes('event is full') || err instanceof CapacityError;

        if (!capacityConflict) {
          setError(errorMessage);
        }

        // Re-throw the original error to preserve type information
        console.log('DEBUG: Re-throwing custom error:', err.constructor.name);
        throw err;
      }

      // For other errors, use legacy handling
      const errorMessage = err instanceof Error ? err.message : 'Failed to update attendee';
      const lower = errorMessage.toLowerCase();
      const capacityConflict = lower.includes('over capacity') || lower.includes('cannot change status to "going"') || lower.includes('event is full');

      if (!capacityConflict) {
        setError(errorMessage);
      }

      throw new Error(errorMessage);
    }
  }, [eventId]);

  // Remove attendee
  const removeAttendee = useCallback(async (attendeeId: string): Promise<void> => {
    try {
      setError(null);
      await deleteAttendee(eventId, attendeeId);
      
      // Optimistic update
      setAttendees(prev => prev.filter(attendee => attendee.attendeeId !== attendeeId));
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to remove attendee';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  }, [eventId]);

  // Set attendee status
  const setAttendeeStatusData = useCallback(async (attendeeId: string, status: AttendeeStatus): Promise<void> => {
    try {
      setError(null);
      
      // Optimistic update - update local state immediately for instant UI feedback
      setAttendees(prev => prev.map(attendee => 
        (attendee.attendeeId === attendeeId || attendee.id === attendeeId)
          ? { ...attendee, rsvpStatus: status, updatedAt: new Date() }
          : attendee
      ));
      
      // Then sync with Firestore
      await setAttendeeStatus(eventId, attendeeId, status);
      
    } catch (err) {
      // If Firestore update fails, revert the optimistic update
      setAttendees(prev => prev.map(attendee => 
        (attendee.attendeeId === attendeeId || attendee.id === attendeeId)
          ? { ...attendee, updatedAt: new Date() }
          : attendee
      ));
      
      const errorMessage = err instanceof Error ? err.message : 'Failed to update attendee status';
      const lower = errorMessage.toLowerCase();
      const capacityConflict = lower.includes('over capacity') || lower.includes('cannot change status to "going"') || lower.includes('event is full');

      if (!capacityConflict) {
        setError(errorMessage);
      }

      throw new Error(errorMessage);
    }
  }, [eventId]);

  // Bulk add attendees
  const bulkAddAttendees = useCallback(async (attendeesData: CreateAttendeeData[]): Promise<BookedAttendeeIds> => {
    try {
      setError(null);
      const attendeeIds = await bulkUpsertAttendees(eventId, attendeesData);
      
      // Optimistic update with the statuses actually saved (waitlisted when the event was full)
      const newAttendees: Attendee[] = attendeesData.map((data, index) => ({
        attendeeId: attendeeIds[index],
        ...data,
        rsvpStatus: attendeeIds.statuses[index] || data.rsvpStatus,
        createdAt: new Date(),
        updatedAt: new Date()
      }));
      
      setAttendees(prev => mergeById(prev, newAttendees));
      return attendeeIds;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to bulk add attendees';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  }, [eventId]);

  // Get attendees by user
  const getUserAttendeesData = useCallback((userId: string): Attendee[] => {
    return attendees.filter(attendee => attendee.userId === userId);
  }, [attendees]);

  // Refresh attendees
  const refreshAttendees = useCallback(async (): Promise<void> => {
    if (!eventId || !userId) {
      setAttendees([]);
      setCounts(emptyCounts);
      setError(null);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      // Use listAllAttendees for admins, listAttendees for regular users
      const eventAttendees = isAdmin 
        ? await listAllAttendees(eventId)
        : await listAttendees(eventId, userId);
      setAttendees(eventAttendees);
      
      const eventCounts = calculateAttendeeCounts(eventAttendees);
      setCounts(eventCounts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh attendees');
      console.error('Error refreshing attendees:', err);
    } finally {
      setLoading(false);
    }
  }, [eventId, userId, isAdmin]);

  return {
    attendees,
    counts,
    loading,
    error,
    addAttendee,
    updateAttendee: updateAttendeeData,
    removeAttendee,
    setAttendeeStatus: setAttendeeStatusData,
    bulkAddAttendees,
    getUserAttendees: getUserAttendeesData,
    refreshAttendees
  };
};
