import { Timestamp } from 'firebase/firestore';

export interface FollowRecord {
  id: string; // `${followerId}_${targetUserId}`
  followerId: string;
  targetUserId: string;
  createdAt: Timestamp | Date | any;
}

export interface FollowUserSummary {
  userId: string;
  displayName: string;
  photoURL?: string;
  bio?: string;
  location?: string;
  isMutual?: boolean;
  isFollowingBack?: boolean;
  followedAt?: Date | any;
}

export interface SocialGraphState {
  followingIds: Set<string>;
  followerIds: Set<string>;
  mutualIds: Set<string>;
  following: FollowUserSummary[];
  followers: FollowUserSummary[];
  mutuals: FollowUserSummary[];
  loading: boolean;
}

export interface EventSocialProof {
  hasFollowedAttendees: boolean;
  followedAttendees: Array<{
    userId: string;
    displayName: string;
    photoURL?: string;
    isMutual?: boolean;
  }>;
  summaryText: string;
}
