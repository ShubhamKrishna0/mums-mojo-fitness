import { deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase';

const LOCAL_STORAGE_KEY = 'mfm_saved_events';

function getLocalSavedEvents(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function setLocalSavedEvents(events: string[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(events));
  } catch (err) {
    console.error('Error saving to localStorage:', err);
  }
}

export const SavedEventService = {
  /**
   * Check whether an event is saved by a given user
   */
  async isEventSaved(userId: string | undefined, eventId: string): Promise<boolean> {
    const local = getLocalSavedEvents();
    if (local.includes(eventId)) return true;

    if (!userId) return false;

    try {
      const docRef = doc(db, 'users', userId, 'savedEvents', eventId);
      const snap = await getDoc(docRef);
      return snap.exists();
    } catch (err) {
      console.warn('Firestore isEventSaved fallback to local:', err);
      return local.includes(eventId);
    }
  },

  /**
   * Toggle saved status of an event
   * Returns new saved status (true = saved, false = removed)
   */
  async toggleSaveEvent(userId: string | undefined, eventId: string): Promise<boolean> {
    const local = getLocalSavedEvents();
    const isCurrentlySaved = local.includes(eventId);
    const nextState = !isCurrentlySaved;

    // Update local storage first (instant responsiveness)
    if (nextState) {
      if (!local.includes(eventId)) local.push(eventId);
    } else {
      const idx = local.indexOf(eventId);
      if (idx > -1) local.splice(idx, 1);
    }
    setLocalSavedEvents(local);

    // If user is authenticated, sync with Firestore
    if (userId) {
      try {
        const docRef = doc(db, 'users', userId, 'savedEvents', eventId);
        if (nextState) {
          await setDoc(docRef, {
            eventId,
            savedAt: serverTimestamp(),
          });
        } else {
          await deleteDoc(docRef);
        }
      } catch (err) {
        console.warn('Firestore toggleSaveEvent fallback:', err);
      }
    }

    return nextState;
  },

  /**
   * Real-time subscription to saved event status
   */
  subscribeToSavedEvent(userId: string | undefined, eventId: string, callback: (isSaved: boolean) => void): () => void {
    // Initial check from local
    const local = getLocalSavedEvents();
    callback(local.includes(eventId));

    if (!userId) {
      return () => {};
    }

    try {
      const docRef = doc(db, 'users', userId, 'savedEvents', eventId);
      const unsubscribe = onSnapshot(
        docRef,
        (snap) => {
          callback(snap.exists());
        },
        (err) => {
          console.warn('SavedEvent subscription notice:', err);
        }
      );
      return unsubscribe;
    } catch {
      return () => {};
    }
  },
};
