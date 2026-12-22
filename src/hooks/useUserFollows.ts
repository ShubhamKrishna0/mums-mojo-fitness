import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import { FollowUserSummary, SocialGraphState } from '../types/follow';
import { UserFollowService } from '../services/userFollowService';

export function useUserFollows(targetUserId?: string) {
  const { currentUser } = useAuth();
  const activeUserId = targetUserId || currentUser?.id;

  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [followerIds, setFollowerIds] = useState<string[]>([]);
  const [followingUsers, setFollowingUsers] = useState<FollowUserSummary[]>([]);
  const [followerUsers, setFollowerUsers] = useState<FollowUserSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Subscribe to following list
  useEffect(() => {
    if (!activeUserId) {
      setFollowingIds([]);
      setLoading(false);
      return;
    }

    const unsub = UserFollowService.subscribeToFollowing(activeUserId, (ids) => {
      setFollowingIds(ids);
    });

    return () => unsub();
  }, [activeUserId]);

  // Subscribe to followers list
  useEffect(() => {
    if (!activeUserId) {
      setFollowerIds([]);
      setLoading(false);
      return;
    }

    const unsub = UserFollowService.subscribeToFollowers(activeUserId, (ids) => {
      setFollowerIds(ids);
      setLoading(false);
    });

    return () => unsub();
  }, [activeUserId]);

  // Compute sets
  const followingSet = useMemo(() => new Set(followingIds), [followingIds]);
  const followerSet = useMemo(() => new Set(followerIds), [followerIds]);

  // Mutual IDs: users who are in BOTH following and follower lists
  const mutualIds = useMemo(() => {
    const mutuals = new Set<string>();
    followingIds.forEach((id) => {
      if (followerSet.has(id)) {
        mutuals.add(id);
      }
    });
    return mutuals;
  }, [followingIds, followerSet]);

  // Hydrate user objects when IDs change
  useEffect(() => {
    let isCancelled = false;

    async function hydrate() {
      if (!activeUserId) return;
      try {
        const [followingDetailed, followersDetailed] = await Promise.all([
          UserFollowService.fetchUserSummaries(followingIds, followingSet, followerSet),
          UserFollowService.fetchUserSummaries(followerIds, followingSet, followerSet),
        ]);

        if (!isCancelled) {
          setFollowingUsers(followingDetailed);
          setFollowerUsers(followersDetailed);
        }
      } catch (err) {
        console.warn('Error hydrating social graph users:', err);
      }
    }

    hydrate();

    return () => {
      isCancelled = true;
    };
  }, [activeUserId, followingIds, followerIds]);

  // Mutual users list
  const mutualUsers = useMemo(() => {
    return followingUsers.filter((u) => mutualIds.has(u.userId));
  }, [followingUsers, mutualIds]);

  // Check if current logged-in user is following another user
  const isFollowing = (userId: string) => {
    if (activeUserId === currentUser?.id) {
      return followingSet.has(userId);
    }
    return false;
  };

  // Check if mutual with current user
  const isMutual = (userId: string) => {
    return mutualIds.has(userId);
  };

  // Toggle follow action
  const toggleFollow = async (targetId: string, targetName?: string) => {
    if (!currentUser?.id) {
      toast.error('Please sign in to follow community members');
      return false;
    }
    if (currentUser.id === targetId) {
      toast('You cannot follow yourself', { icon: '👋' });
      return false;
    }

    const currentlyFollowing = followingSet.has(targetId);

    // Optimistic UI update
    if (currentlyFollowing) {
      setFollowingIds((prev) => prev.filter((id) => id !== targetId));
    } else {
      setFollowingIds((prev) => [...prev, targetId]);
    }

    try {
      if (currentlyFollowing) {
        await UserFollowService.unfollowUser(currentUser.id, targetId);
        toast(`Unfollowed ${targetName || 'member'}`, { icon: '👋' });
        return false;
      } else {
        await UserFollowService.followUser(currentUser.id, targetId);
        const willBeMutual = followerSet.has(targetId);
        if (willBeMutual) {
          toast.success(`You and ${targetName || 'this member'} are now mutual connections! ✨`);
        } else {
          toast.success(`Now following ${targetName || 'member'}! ❤️`);
        }
        return true;
      }
    } catch (err) {
      console.error('Error toggling follow:', err);
      toast.error('Unable to update follow status');
      // Revert on error
      if (currentlyFollowing) {
        setFollowingIds((prev) => [...prev, targetId]);
      } else {
        setFollowingIds((prev) => prev.filter((id) => id !== targetId));
      }
      return currentlyFollowing;
    }
  };

  const socialGraphState: SocialGraphState = {
    followingIds: followingSet,
    followerIds: followerSet,
    mutualIds,
    following: followingUsers,
    followers: followerUsers,
    mutuals: mutualUsers,
    loading,
  };

  return {
    ...socialGraphState,
    followingCount: followingIds.length,
    followersCount: followerIds.length,
    mutualsCount: mutualIds.size,
    isFollowing,
    isMutual,
    toggleFollow,
  };
}
