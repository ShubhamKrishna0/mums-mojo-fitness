import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { EventSocialProof, FollowUserSummary } from '../types/follow';

function getFollowDocId(followerId: string, targetUserId: string): string {
  return `${followerId}_${targetUserId}`;
}

export const UserFollowService = {
  /**
   * Follow a user
   */
  async followUser(followerId: string, targetUserId: string): Promise<void> {
    if (!followerId || !targetUserId || followerId === targetUserId) return;
    const docId = getFollowDocId(followerId, targetUserId);
    const followRef = doc(db, 'follows', docId);

    await setDoc(followRef, {
      followerId,
      targetUserId,
      createdAt: serverTimestamp(),
    });
  },

  /**
   * Unfollow a user
   */
  async unfollowUser(followerId: string, targetUserId: string): Promise<void> {
    if (!followerId || !targetUserId) return;
    const docId = getFollowDocId(followerId, targetUserId);
    const followRef = doc(db, 'follows', docId);
    await deleteDoc(followRef);
  },

  /**
   * Check if user A is following user B
   */
  async isFollowing(followerId: string, targetUserId: string): Promise<boolean> {
    if (!followerId || !targetUserId || followerId === targetUserId) return false;
    try {
      const docId = getFollowDocId(followerId, targetUserId);
      const snap = await getDoc(doc(db, 'follows', docId));
      return snap.exists();
    } catch (err) {
      console.warn('Error checking isFollowing:', err);
      return false;
    }
  },

  /**
   * Subscribe in real-time to the list of user IDs that `userId` is following
   */
  subscribeToFollowing(userId: string, callback: (followingIds: string[]) => void): () => void {
    if (!userId) {
      callback([]);
      return () => {};
    }

    const q = query(collection(db, 'follows'), where('followerId', '==', userId));
    return onSnapshot(
      q,
      (snapshot) => {
        const ids = snapshot.docs.map((d) => d.data().targetUserId as string);
        callback(ids);
      },
      (err) => {
        console.warn('Error subscribing to following:', err);
        callback([]);
      }
    );
  },

  /**
   * Subscribe in real-time to the list of user IDs that follow `userId`
   */
  subscribeToFollowers(userId: string, callback: (followerIds: string[]) => void): () => void {
    if (!userId) {
      callback([]);
      return () => {};
    }

    const q = query(collection(db, 'follows'), where('targetUserId', '==', userId));
    return onSnapshot(
      q,
      (snapshot) => {
        const ids = snapshot.docs.map((d) => d.data().followerId as string);
        callback(ids);
      },
      (err) => {
        console.warn('Error subscribing to followers:', err);
        callback([]);
      }
    );
  },

  /**
   * Fetch hydrated user profiles for a list of user IDs
   */
  async fetchUserSummaries(
    userIds: string[],
    currentFollowingIds: Set<string> = new Set(),
    currentFollowerIds: Set<string> = new Set()
  ): Promise<FollowUserSummary[]> {
    if (!userIds || userIds.length === 0) return [];

    const uniqueIds = Array.from(new Set(userIds)).slice(0, 50);

    const summaries = await Promise.all(
      uniqueIds.map(async (uid) => {
        try {
          const userDoc = await getDoc(doc(db, 'users', uid));
          if (userDoc.exists()) {
            const data = userDoc.data();
            const displayName =
              data.displayName ||
              [data.firstName, data.lastName].filter(Boolean).join(' ') ||
              'Mojo Member';

            const isFollowing = currentFollowingIds.has(uid);
            const isFollower = currentFollowerIds.has(uid);
            const isMutual = isFollowing && isFollower;

            return {
              userId: uid,
              displayName,
              photoURL: data.photoURL || undefined,
              bio: data.about || data.bio || undefined,
              location: data.address?.city || data.location || undefined,
              isMutual,
              isFollowingBack: isFollowing,
            };
          }
        } catch (err) {
          console.warn(`Error fetching user profile ${uid}:`, err);
        }

        return {
          userId: uid,
          displayName: 'Mojo Member',
          isMutual: currentFollowingIds.has(uid) && currentFollowerIds.has(uid),
          isFollowingBack: currentFollowingIds.has(uid),
        };
      })
    );

    return summaries.filter(Boolean) as FollowUserSummary[];
  },

  /**
   * Determine social proof for an event based on real follow relationships
   */
  async getFollowedAttendeesForEvent(
    eventId: string,
    followingUserIds: string[],
    mutualUserIds: Set<string> = new Set()
  ): Promise<EventSocialProof> {
    if (!eventId || !followingUserIds || followingUserIds.length === 0) {
      return {
        hasFollowedAttendees: false,
        followedAttendees: [],
        summaryText: '',
      };
    }

    try {
      const attendeesRef = collection(db, 'events', eventId, 'attendees');
      const q = query(attendeesRef, where('rsvpStatus', '==', 'going'));
      const snap = await getDocs(q);

      const followedGoingIds = new Set<string>();
      snap.docs.forEach((d) => {
        const att = d.data();
        if (att.userId && followingUserIds.includes(att.userId)) {
          followedGoingIds.add(att.userId);
        }
      });

      if (followedGoingIds.size === 0) {
        return {
          hasFollowedAttendees: false,
          followedAttendees: [],
          summaryText: '',
        };
      }

      const summaries = await this.fetchUserSummaries(
        Array.from(followedGoingIds),
        new Set(followingUserIds),
        mutualUserIds
      );

      const count = summaries.length;
      let summaryText = '';
      if (count === 1) {
        summaryText = `${summaries[0].displayName} is going`;
      } else if (count === 2) {
        summaryText = `${summaries[0].displayName} and ${summaries[1].displayName} are going`;
      } else {
        summaryText = `${summaries[0].displayName} and ${count - 1} connections you follow are going`;
      }

      return {
        hasFollowedAttendees: true,
        followedAttendees: summaries,
        summaryText,
      };
    } catch (err) {
      console.warn('Error getting followed attendees for event:', err);
      return {
        hasFollowedAttendees: false,
        followedAttendees: [],
        summaryText: '',
      };
    }
  },
};
