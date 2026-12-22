import { AnimatePresence, motion } from 'framer-motion';
import { Check, Search, Sparkles, UserCheck, UserMinus, UserPlus, Users, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { FollowUserSummary } from '../../types/follow';

interface SocialConnectionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'following' | 'followers' | 'mutuals';
  following: FollowUserSummary[];
  followers: FollowUserSummary[];
  mutuals: FollowUserSummary[];
  currentUserId?: string;
  isFollowing: (userId: string) => boolean;
  isMutual: (userId: string) => boolean;
  onToggleFollow: (userId: string, name?: string) => Promise<boolean | void>;
}

export const SocialConnectionsModal: React.FC<SocialConnectionsModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'following',
  following,
  followers,
  mutuals,
  currentUserId,
  isFollowing,
  isMutual,
  onToggleFollow,
}) => {
  const [activeTab, setActiveTab] = useState<'following' | 'followers' | 'mutuals'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // Filter list based on search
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

  if (!isOpen) return null;

  const handleActionClick = async (targetUser: FollowUserSummary) => {
    setActionLoadingId(targetUser.userId);
    try {
      await onToggleFollow(targetUser.userId, targetUser.displayName);
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.2 }}
          className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-100 flex flex-col max-h-[85vh]"
        >
          {/* Header */}
          <div className="px-6 pt-6 pb-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-orange-50 text-[#F25129] flex items-center justify-center font-bold">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">Connections</h3>
                <p className="text-xs text-slate-500 font-medium">Your authentic community network</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 hover:text-slate-800 hover:bg-slate-200 transition flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation Tabs */}
          <div className="px-6 pt-3 flex gap-2 border-b border-slate-100 bg-slate-50/50">
            <button
              onClick={() => setActiveTab('following')}
              className={`pb-3 text-xs font-extrabold transition-all relative ${
                activeTab === 'following'
                  ? 'text-[#F25129]'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Following ({following.length})
              {activeTab === 'following' && (
                <motion.div
                  layoutId="tabUnderline"
                  className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#F25129] rounded-full"
                />
              )}
            </button>

            <button
              onClick={() => setActiveTab('followers')}
              className={`pb-3 text-xs font-extrabold transition-all relative ${
                activeTab === 'followers'
                  ? 'text-[#F25129]'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Followers ({followers.length})
              {activeTab === 'followers' && (
                <motion.div
                  layoutId="tabUnderline"
                  className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#F25129] rounded-full"
                />
              )}
            </button>

            <button
              onClick={() => setActiveTab('mutuals')}
              className={`pb-3 text-xs font-extrabold transition-all relative flex items-center gap-1.5 ${
                activeTab === 'mutuals'
                  ? 'text-[#F25129]'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Mutual ({mutuals.length})</span>
              {activeTab === 'mutuals' && (
                <motion.div
                  layoutId="tabUnderline"
                  className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#F25129] rounded-full"
                />
              )}
            </button>
          </div>

          {/* Search Box */}
          <div className="px-6 py-3 border-b border-slate-100">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search connections by name or city..."
                className="w-full bg-slate-50 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F25129]/20 border border-slate-200"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Users List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {currentList.length === 0 ? (
              <div className="py-12 text-center px-4 space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                  <Users className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-bold text-slate-700">
                  {searchQuery
                    ? 'No matching members found'
                    : activeTab === 'following'
                    ? 'You are not following anyone yet'
                    : activeTab === 'followers'
                    ? 'No followers yet'
                    : 'No mutual connections yet'}
                </h4>
                <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
                  {activeTab === 'following'
                    ? 'Follow friends and fellow moms to see when they attend events.'
                    : activeTab === 'followers'
                    ? 'When other moms follow you, they will appear here.'
                    : 'Mutual connections occur when you and another mom follow each other.'}
                </p>
              </div>
            ) : (
              currentList.map((user) => {
                const followingThisUser = isFollowing(user.userId);
                const mutualThisUser = isMutual(user.userId);
                const isMe = currentUserId === user.userId;
                const isLoading = actionLoadingId === user.userId;

                return (
                  <div
                    key={user.userId}
                    className="flex items-center justify-between p-3 rounded-2xl bg-white border border-slate-100 hover:border-slate-200 hover:shadow-xs transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {user.photoURL ? (
                        <img
                          src={user.photoURL}
                          alt={user.displayName}
                          className="w-10 h-10 rounded-full object-cover shrink-0 ring-1 ring-slate-100"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-orange-400 to-[#F25129] text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-xs">
                          {user.displayName.charAt(0).toUpperCase()}
                        </div>
                      )}

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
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
                          <p className="text-[11px] text-slate-500 truncate">{user.location}</p>
                        )}
                      </div>
                    </div>

                    {!isMe && (
                      <button
                        onClick={() => handleActionClick(user)}
                        disabled={isLoading}
                        className={`ml-3 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 ${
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
                    )}
                  </div>
                );
              })
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
