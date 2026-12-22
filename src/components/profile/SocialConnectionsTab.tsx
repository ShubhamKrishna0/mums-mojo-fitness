import { motion } from 'framer-motion';
import { Search, Sparkles, UserCheck, UserPlus, Users, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { FollowUserSummary } from '../../types/follow';

interface SocialConnectionsTabProps {
  following: FollowUserSummary[];
  followers: FollowUserSummary[];
  mutuals: FollowUserSummary[];
  currentUserId?: string;
  isFollowing: (userId: string) => boolean;
  isMutual: (userId: string) => boolean;
  onToggleFollow: (userId: string, name?: string) => Promise<boolean | void>;
}

export const SocialConnectionsTab: React.FC<SocialConnectionsTabProps> = ({
  following,
  followers,
  mutuals,
  currentUserId,
  isFollowing,
  isMutual,
  onToggleFollow,
}) => {
  const [activeTab, setActiveTab] = useState<'following' | 'followers' | 'mutuals'>('following');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const currentList = useMemo(() => {
    let source: FollowUserSummary[] = [];
    if (activeTab === 'following') source = following;
    else if (activeTab === 'followers') source = followers;
    else source = mutuals;

    if (!searchQuery.trim()) return source;

    const q = searchQuery.toLowerCase();
    return source.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        (u.location && u.location.toLowerCase().includes(q)) ||
        (u.bio && u.bio.toLowerCase().includes(q))
    );
  }, [activeTab, following, followers, mutuals, searchQuery]);

  const handleActionClick = async (targetUser: FollowUserSummary) => {
    setActionLoadingId(targetUser.userId);
    try {
      await onToggleFollow(targetUser.userId, targetUser.displayName);
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <button
          type="button"
          onClick={() => setActiveTab('following')}
          className={`p-4 rounded-2xl border text-left transition-all ${
            activeTab === 'following'
              ? 'bg-orange-50/50 border-[#F25129] shadow-xs'
              : 'bg-white border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="text-2xl font-black text-slate-900">{following.length}</div>
          <div className="text-xs font-bold text-slate-500 mt-0.5">Following</div>
          <p className="text-[11px] text-slate-400 mt-1">Moms you stay connected with</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('followers')}
          className={`p-4 rounded-2xl border text-left transition-all ${
            activeTab === 'followers'
              ? 'bg-orange-50/50 border-[#F25129] shadow-xs'
              : 'bg-white border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="text-2xl font-black text-slate-900">{followers.length}</div>
          <div className="text-xs font-bold text-slate-500 mt-0.5">Followers</div>
          <p className="text-[11px] text-slate-400 mt-1">Moms following your journey</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('mutuals')}
          className={`p-4 rounded-2xl border text-left transition-all ${
            activeTab === 'mutuals'
              ? 'bg-amber-50/50 border-amber-400 shadow-xs'
              : 'bg-white border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <span className="text-2xl font-black text-slate-900">{mutuals.length}</span>
            <Sparkles className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xs font-bold text-slate-500 mt-0.5">Mutual Connections</div>
          <p className="text-[11px] text-slate-400 mt-1">Moms who follow each other</p>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={`Search ${
            activeTab === 'following'
              ? 'following'
              : activeTab === 'followers'
              ? 'followers'
              : 'mutual connections'
          } by name or location...`}
          className="w-full bg-slate-50 rounded-2xl pl-11 pr-10 py-3 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F25129]/20 border border-slate-200"
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery('')}
            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* User Cards Grid */}
      <div className="space-y-3">
        {currentList.length === 0 ? (
          <div className="py-16 text-center px-4 bg-slate-50/50 rounded-3xl border border-dashed border-slate-200 space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-white text-slate-400 flex items-center justify-center mx-auto shadow-xs">
              <Users className="w-7 h-7" />
            </div>
            <h4 className="text-base font-bold text-slate-800">
              {searchQuery
                ? 'No matching connections found'
                : activeTab === 'following'
                ? 'You are not following any members yet'
                : activeTab === 'followers'
                ? 'No followers yet'
                : 'No mutual connections yet'}
            </h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
              {activeTab === 'following'
                ? 'Explore community events and member stories to connect with local moms!'
                : activeTab === 'followers'
                ? 'When other moms follow you, you will see them here.'
                : 'When you and another mom follow each other, you form a mutual connection.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {currentList.map((user) => {
              const followingThisUser = isFollowing(user.userId);
              const mutualThisUser = isMutual(user.userId);
              const isMe = currentUserId === user.userId;
              const isLoading = actionLoadingId === user.userId;

              return (
                <div
                  key={user.userId}
                  className="p-4 rounded-2xl bg-white border border-slate-200/80 hover:border-slate-300 shadow-xs flex flex-col justify-between transition-all"
                >
                  <div className="flex items-start gap-3.5">
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName}
                        className="w-12 h-12 rounded-full object-cover shrink-0 ring-1 ring-slate-100"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-gradient-to-br from-orange-400 to-[#F25129] text-white flex items-center justify-center font-bold text-base shrink-0 shadow-xs">
                        {user.displayName.charAt(0).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4 className="text-sm font-extrabold text-slate-900 truncate">
                          {user.displayName}
                        </h4>
                        {mutualThisUser && (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200/60 shrink-0">
                            <Sparkles className="w-2.5 h-2.5 text-amber-500" />
                            Mutual
                          </span>
                        )}
                      </div>

                      {user.location && (
                        <p className="text-xs text-slate-500 mt-0.5 truncate">{user.location}</p>
                      )}

                      {user.bio && (
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                          {user.bio}
                        </p>
                      )}
                    </div>
                  </div>

                  {!isMe && (
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-end">
                      <button
                        onClick={() => handleActionClick(user)}
                        disabled={isLoading}
                        className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                          followingThisUser
                            ? 'bg-slate-100 text-slate-700 hover:bg-rose-50 hover:text-rose-600 border border-slate-200'
                            : 'bg-[#F25129] text-white hover:bg-[#E0451F] shadow-xs'
                        }`}
                      >
                        {isLoading ? (
                          <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        ) : followingThisUser ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Following</span>
                          </>
                        ) : (
                          <>
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>Follow</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
