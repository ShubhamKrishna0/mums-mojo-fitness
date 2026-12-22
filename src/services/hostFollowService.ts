import { deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase';

const LOCAL_STORAGE_KEY = 'mfm_following_hosts';

function getLocalFollowingHosts(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function setLocalFollowingHosts(hosts: string[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(hosts));
  } catch (err) {
    console.error('Error saving following hosts to localStorage:', err);
  }
}

export const HostFollowService = {
  /**
   * Check whether user is following a host
   */
  async isFollowingHost(userId: string | undefined, hostId: string): Promise<boolean> {
    const local = getLocalFollowingHosts();
    if (local.includes(hostId)) return true;

    if (!userId) return false;

    try {
      const docRef = doc(db, 'users', userId, 'followingHosts', hostId);
      const snap = await getDoc(docRef);
      return snap.exists();
    } catch (err) {
      console.warn('Firestore isFollowingHost fallback to local:', err);
      return local.includes(hostId);
    }
  },

  /**
   * Toggle following a host
   * Returns new following status
   */
  async toggleFollowHost(userId: string | undefined, hostId: string): Promise<boolean> {
    const local = getLocalFollowingHosts();
    const isCurrentlyFollowing = local.includes(hostId);
    const nextState = !isCurrentlyFollowing;

    if (nextState) {
      if (!local.includes(hostId)) local.push(hostId);
    } else {
      const idx = local.indexOf(hostId);
      if (idx > -1) local.splice(idx, 1);
    }
    setLocalFollowingHosts(local);

    if (userId) {
      try {
        const docRef = doc(db, 'users', userId, 'followingHosts', hostId);
        if (nextState) {
          await setDoc(docRef, {
            hostId,
            followedAt: serverTimestamp(),
          });
        } else {
          await deleteDoc(docRef);
        }
      } catch (err) {
        console.warn('Firestore toggleFollowHost fallback:', err);
      }
    }

    return nextState;
  },

  /**
   * Subscribe to following status in real time
   */
  subscribeToFollowingHost(userId: string | undefined, hostId: string, callback: (isFollowing: boolean) => void): () => void {
    const local = getLocalFollowingHosts();
    callback(local.includes(hostId));

    if (!userId) {
      return () => {};
    }

    try {
      const docRef = doc(db, 'users', userId, 'followingHosts', hostId);
      const unsubscribe = onSnapshot(
        docRef,
        (snap) => {
          callback(snap.exists());
        },
        (err) => {
          console.warn('Following host subscription notice:', err);
        }
      );
      return unsubscribe;
    } catch {
      return () => {};
    }
  },
};
