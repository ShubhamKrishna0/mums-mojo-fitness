import { AnimatePresence, motion } from 'framer-motion';
import {
  Calendar,
  Check,
  Clock,
  Edit,
  Globe,
  Heart,
  MapPin,
  MoreVertical,
  Ticket,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useAttendees } from '../../hooks/useAttendees';
import { EventDoc } from '../../hooks/useEvents';
import { EventCoverImage } from './EventCoverImage';
import { SoldOutStamp } from './SoldOutStamp';
import { eventCoverUrl } from '../../utils/eventPhotos';
import { useUserFollows } from '../../hooks/useUserFollows';
import { SavedEventService } from '../../services/savedEventService';
import { UserFollowService } from '../../services/userFollowService';
import { EventSocialProof } from '../../types/follow';
import { safeFormat } from '../../utils/dateUtils';
import { seatStatus } from '../../utils/eventCapacity';
import { getPerSpotPrice } from '../../utils/stripePricing';
import { stripMarkdownToPlainText } from '../../utils/markdownUtils';

interface EventCardProps {
  event: EventDoc;
  onEdit?: () => void;
  onDelete?: () => void;
  onClick?: () => void;
}

const EventCardNew: React.FC<EventCardProps> = ({ event, onEdit, onDelete, onClick }) => {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const { counts, attendees: userAttendees } = useAttendees(event.id, currentUser?.id || '');
  const { followingIds, mutualIds } = useUserFollows(currentUser?.id);
  const [socialProof, setSocialProof] = useState<EventSocialProof | null>(null);

  const [isSaved, setIsSaved] = useState(false);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);

  // Real-time attending count
  const attendingCount = typeof event.attendingCount === 'number' 
    ? event.attendingCount 
    : (counts?.totalGoing || 0);
  // Sold out while every spot is taken; clears by itself when one opens (the event is listened to live)
  const seats = seatStatus({ ...event, attendingCount });

  // Subscribe to saved/favorite status
  useEffect(() => {
    const unsub = SavedEventService.subscribeToSavedEvent(currentUser?.id, event.id, (saved) => {
      setIsSaved(saved);
    });
    return () => unsub();
  }, [currentUser?.id, event.id]);

  // Handle bookmark / favorite toggle
  const handleToggleFavorite = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const newStatus = await SavedEventService.toggleSaveEvent(currentUser?.id, event.id);
      setIsSaved(newStatus);
      if (newStatus) {
        toast.success('Event saved to your favorites! ❤️');
      } else {
        toast('Removed from saved events', { icon: '🤍' });
      }
    } catch {
      toast.error('Unable to update saved status');
    }
  };

  // Fetch real social proof from user's following list (no fake data)
  useEffect(() => {
    let isCancelled = false;
    if (!currentUser?.id || followingIds.size === 0) {
      setSocialProof(null);
      return;
    }

    UserFollowService.getFollowedAttendeesForEvent(event.id, Array.from(followingIds), mutualIds)
      .then((proof) => {
        if (!isCancelled) setSocialProof(proof);
      })
      .catch((err) => {
        console.warn('Error fetching followed attendees:', err);
      });

    return () => {
      isCancelled = true;
    };
  }, [event.id, currentUser?.id, followingIds, mutualIds]);

  // Close options menu when clicking outside
  useEffect(() => {
    const handleClickOutside = () => setShowOptionsMenu(false);
    if (showOptionsMenu) {
      document.addEventListener('click', handleClickOutside);
      return () => document.removeEventListener('click', handleClickOutside);
    }
  }, [showOptionsMenu]);

  // Determine if event is paid or free
  const isPaid = useMemo(() => {
    if (!event.pricing) return false;
    return !!(
      event.pricing.requiresPayment ||
      (event.pricing.adultPrice && event.pricing.adultPrice > 0) ||
      (event.pricing.eventSupportAmount && event.pricing.eventSupportAmount > 0)
    );
  }, [event.pricing]);

  // Price per spot (admission + event support); the Stripe processing fee is added at checkout
  const formattedPrice = useMemo(() => {
    if (!isPaid) return 'FREE';

    if (event.pricing?.payThere) {
      return 'Pay at Door';
    }

    const { perSpotCents, label } = getPerSpotPrice(event.pricing);
    return perSpotCents > 0 ? label : 'Paid';
  }, [isPaid, event.pricing]);

  // Determine Online vs In-person location
  const isOnline = useMemo(() => {
    if (event.isOnline || event.locationType === 'online') return true;
    const loc = (event.location || event.venueName || event.venueAddress || '').toLowerCase();
    return loc.includes('online') || loc.includes('zoom') || loc.includes('virtual');
  }, [event]);

  const locationText = useMemo(() => {
    if (isOnline) {
      return event.venueName && event.venueName.toLowerCase().includes('zoom') 
        ? event.venueName 
        : 'Online (Zoom)';
    }
    return event.venueAddress || event.venueName || event.location || 'Millburn, NJ';
  }, [isOnline, event]);

  // Check if current logged in user has confirmed attendance / payment
  const isUserConfirmed = useMemo(() => {
    if (!currentUser?.id || !userAttendees || userAttendees.length === 0) return false;
    const userRecords = userAttendees.filter((a) => a.userId === currentUser.id);
    if (userRecords.length === 0) return false;
    const primary =
      userRecords.find(
        (a) => (a.attendeeType === 'primary' || a.relationship === 'self') && a.rsvpStatus === 'going'
      ) || userRecords.find((a) => a.rsvpStatus === 'going') || userRecords[0];
    if (!primary || primary.rsvpStatus !== 'going') return false;
    if (isPaid && !event.pricing?.payThere) {
      return primary.paymentStatus === 'paid' || Boolean(primary.paymentTransactionId);
    }
    return true;
  }, [currentUser?.id, userAttendees, isPaid, event.pricing?.payThere]);

  const isUserWaitlisted = Boolean(
    currentUser?.id && !isUserConfirmed && userAttendees?.some((a) => a.userId === currentUser.id && a.rsvpStatus === 'waitlisted')
  );

  // For unconfirmed users (both guests and logged-in members who haven't completed payment),
  // open the ceremonial Royal Invitation card.
  // For confirmed paid attendees, navigate directly to the event page to view ticket/details.
  const handleCardClick = () => {
    if (!isUserConfirmed && onClick) {
      onClick();
    } else {
      navigate(`/events/${event.id}`);
    }
  };

  return (
    <motion.div
      layout
      whileHover={{ y: -4 }}
      transition={{ duration: 0.2 }}
      onClick={handleCardClick}
      data-event-card
      className="bg-white rounded-2xl border border-slate-100 shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden flex flex-col p-3.5 group cursor-pointer h-full relative"
    >
      {/* Top Image Container */}
      <div className="relative w-full h-44 sm:h-48 overflow-hidden rounded-xl bg-slate-100 flex-shrink-0">
        <EventCoverImage
          src={eventCoverUrl(event)}
          alt={event.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
        />
        <SoldOutStamp show={seats.soldOut} waitlistOpen={seats.waitlistOpen} />

        {/* Top-Left Badges: Price & Visibility */}
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 flex-wrap max-w-[85%]">
          {isUserConfirmed && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-600 text-white shadow-md">
              <Check className="w-3 h-3 stroke-[3]" />
              CONFIRMED
            </span>
          )}

          {isPaid ? (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-purple-100/95 text-purple-700 shadow-sm backdrop-blur-sm border border-purple-200/50">
              PAID
            </span>
          ) : (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-100/95 text-emerald-700 shadow-sm backdrop-blur-sm border border-emerald-200/50">
              FREE
            </span>
          )}

          {event.visibility === 'truly_public' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-tight bg-sky-100/95 text-sky-800 shadow-sm backdrop-blur-sm border border-sky-200/60">
              <Globe className="w-3 h-3 text-sky-600" />
              {currentUser ? 'Public' : 'Guest RSVP'}
            </span>
          )}

          {event.visibility === 'members' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-tight bg-amber-100/95 text-amber-900 shadow-sm backdrop-blur-sm border border-amber-200/60">
              <Users className="w-3 h-3 text-amber-700" />
              Members
            </span>
          )}

          {Boolean(event.isFeatured || (event as any).featured) && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-gradient-to-r from-amber-500 to-[#F25129] text-white shadow-md">
              ★ FEATURED
            </span>
          )}
        </div>

        {/* Top-Right Controls: Heart Favorite & Admin Menu */}
        <div className="absolute top-3 right-3 flex items-center gap-1.5 z-10">
          {/* Favorite Button */}
          <button
            type="button"
            onClick={handleToggleFavorite}
            aria-label={isSaved ? 'Remove from favorites' : 'Save to favorites'}
            className="p-2 bg-white/95 hover:bg-white text-slate-700 hover:text-red-500 rounded-full shadow-sm hover:scale-110 transition active:scale-95 backdrop-blur-sm"
          >
            <Heart
              className={`w-4 h-4 transition-colors ${
                isSaved ? 'text-red-500 fill-red-500' : 'text-slate-600'
              }`}
            />
          </button>

          {/* Admin Menu */}
          {currentUser?.role === 'admin' && (onEdit || onDelete) && (
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowOptionsMenu(!showOptionsMenu);
                }}
                aria-label="Admin options"
                className="p-2 bg-white/95 hover:bg-white text-slate-700 hover:text-[#F25129] rounded-full shadow-sm transition backdrop-blur-sm"
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              <AnimatePresence>
                {showOptionsMenu && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -6 }}
                    className="absolute right-0 mt-1.5 w-40 bg-white rounded-xl shadow-xl border border-slate-100 overflow-hidden z-30"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {onEdit && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowOptionsMenu(false);
                          onEdit();
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-xs font-semibold flex items-center gap-2 hover:bg-orange-50 text-slate-700 hover:text-[#F25129] transition"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        Edit Event
                      </button>
                    )}
                    {onDelete && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowOptionsMenu(false);
                          onDelete();
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-xs font-semibold flex items-center gap-2 hover:bg-red-50 text-red-600 border-t border-slate-100 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Event
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>

      {/* Card Content */}
      <div className="pt-3 pb-1 flex flex-col flex-1">
        {/* Title */}
        <h3 className="text-base font-bold text-slate-900 line-clamp-1 group-hover:text-[#F25129] transition duration-200 mb-1">
          {event.title}
        </h3>

        {/* Description */}
        <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed mb-3 min-h-[32px]">
          {stripMarkdownToPlainText(event.description) || 'Join Moms Fitness Mojo for an invigorating community session designed for moms!'}
        </p>

        {/* Details Grid */}
        <div className="space-y-1.5 text-xs text-slate-600 mb-3">
          {/* Date & Time Row */}
          <div className="flex items-center gap-3 text-slate-600">
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <Calendar className="w-3.5 h-3.5 text-[#F25129]" />
              <span>{safeFormat(event.startAt, 'MMM d, yyyy', 'Date TBD')}</span>
            </div>
            {event.startAt && (
              <div className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#F25129]" />
                <span>
                  {safeFormat(event.startAt, 'h:mm a', '')}
                  {event.endAt ? ` - ${safeFormat(event.endAt, 'h:mm a', '')}` : ''}
                </span>
              </div>
            )}
          </div>

          {/* Location / Online Row */}
          <div className="flex items-center gap-1.5 text-slate-600">
            {isOnline ? (
              <Video className="w-3.5 h-3.5 text-[#F25129] flex-shrink-0" />
            ) : (
              <MapPin className="w-3.5 h-3.5 text-[#F25129] flex-shrink-0" />
            )}
            <span className="truncate">{locationText}</span>
          </div>

          {/* Attendees & Price Row */}
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1.5 text-slate-600">
              <Users className="w-3.5 h-3.5 text-[#F25129]" />
              <span>
                {attendingCount} attending
                {event.maxAttendees ? ` / ${event.maxAttendees} max` : ''}
              </span>
              {seats.soldOut && <span className="font-bold text-rose-600">· Sold out</span>}
            </div>

            {/* Price */}
            <div className="text-right">
              {isPaid ? (
                <span className="text-base font-extrabold text-slate-900 tracking-tight">
                  {formattedPrice}
                </span>
              ) : (
                <span className="text-sm font-extrabold text-emerald-600 tracking-wide">
                  FREE
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Social Proof Row: Followed Connections or Truly Public notice (No Fake Data) */}
        {socialProof?.hasFollowedAttendees ? (
          <div className="flex items-center gap-2 pt-2.5 border-t border-slate-100 text-[11px] text-slate-600 mt-auto">
            <div className="flex -space-x-1.5 overflow-hidden">
              {socialProof.followedAttendees.slice(0, 3).map((user) =>
                user.photoURL ? (
                  <img
                    key={user.uid}
                    src={user.photoURL}
                    alt={user.displayName}
                    className="inline-block h-5 w-5 rounded-full ring-2 ring-white object-cover"
                  />
                ) : (
                  <div
                    key={user.uid}
                    className="inline-flex items-center justify-center h-5 w-5 rounded-full ring-2 ring-white bg-orange-100 text-[#F25129] font-bold text-[9px]"
                  >
                    {user.displayName.charAt(0).toUpperCase()}
                  </div>
                )
              )}
            </div>
            <span className="font-medium text-slate-700 truncate">
              {socialProof.followedAttendees.length === 1
                ? `${socialProof.followedAttendees[0].displayName} is going`
                : socialProof.followedAttendees.length === 2
                ? `${socialProof.followedAttendees[0].displayName} & ${socialProof.followedAttendees[1].displayName} are going`
                : `${socialProof.followedAttendees[0].displayName} +${socialProof.followedAttendees.length - 1} connections going`}
            </span>
          </div>
        ) : !currentUser && event.visibility === 'truly_public' ? (
          <div className="flex items-center gap-1.5 pt-2.5 border-t border-slate-100 text-[11px] text-sky-700 mt-auto">
            <Globe className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <span className="font-medium truncate">Open to all guests • No account required</span>
          </div>
        ) : null}

        {/* Full-width Action Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleCardClick();
          }}
          className={`w-full mt-3 font-bold text-xs py-2.5 px-3 rounded-xl shadow-sm hover:shadow transition-all duration-200 flex items-center justify-center gap-1.5 group/btn active:scale-[0.99] whitespace-nowrap overflow-hidden ${
            isUserConfirmed
              ? 'bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-800 text-white shadow-emerald-600/25'
              : isUserWaitlisted
                ? 'bg-sky-600 hover:bg-sky-700 text-white'
                : seats.soldOut && !seats.waitlistOpen
                  ? 'bg-slate-700 hover:bg-slate-800 text-white'
                  : 'bg-[#F25129] hover:bg-[#E0451F] text-white'
          }`}
        >
          {isUserConfirmed ? (
            <>
              <Ticket className="w-3.5 h-3.5 shrink-0" />
              <span className="whitespace-nowrap">
                <span className="hidden sm:inline">You're going · </span>
                <span>View event</span>
              </span>
            </>
          ) : isUserWaitlisted ? (
            <span className="whitespace-nowrap">You're on the waitlist · View</span>
          ) : seats.soldOut ? (
            <>
              <span className="whitespace-nowrap">{seats.waitlistOpen ? 'Sold out · Join the waitlist' : 'Sold out · View details'}</span>
              <span className="transform group-hover/btn:translate-x-0.5 transition-transform duration-200 shrink-0">
                ➔
              </span>
            </>
          ) : (
            <>
              <span className="whitespace-nowrap">
                <span>RSVP</span>
                <span className="hidden xs:inline"> &amp; Details</span>
              </span>
              <span className="transform group-hover/btn:translate-x-0.5 transition-transform duration-200 shrink-0">
                ➔
              </span>
            </>
          )}
        </button>
      </div>
    </motion.div>
  );
};

export default EventCardNew;
