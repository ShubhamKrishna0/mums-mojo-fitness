import { collection, collectionGroup, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import CreateEventModal from '../components/events/CreateEventModal';
import { FamilyMemberList } from '../components/family/FamilyMemberList';
import { UserBlockModal } from '../components/user/UserBlockModal';
import { db, storage } from '../config/firebase';
import { useAuth } from '../contexts/AuthContext';
import { NJ_CITIES } from '../data/nj-cities';
import { useUserBlocking } from '../hooks/useUserBlocking';
import { sanitizeFirebaseData } from '../utils/dataSanitizer';
import { normalizeEvent } from '../utils/normalizeEvent';
import { ProfileContentTab } from './ProfileContentTab';
import { ProfileEventsTab } from './ProfileEventsTab';
import { ProfileNotificationsTab } from './ProfileNotificationsTab';
import { ProfilePersonalTab } from './ProfilePersonalTab';
import { SocialConnectionsModal } from '../components/profile/SocialConnectionsModal';
import { SocialConnectionsTab } from '../components/profile/SocialConnectionsTab';
import { useUserFollows } from '../hooks/useUserFollows';
import { Sparkles, Users } from 'lucide-react';

type Address = {
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
};
type SocialLinks = {
  instagram?: string;
  facebook?: string;
  twitter?: string;
  tiktok?: string;
  youtube?: string;
  website?: string;
};

interface Event {
  id: string;
  title: string;
  description: string;
  startAt: any;
  endAt?: any;
  location: string;
  createdBy: string;
  attendingCount: number;
  maxAttendees?: number;
  imageUrl?: string;
}

interface Notification {
  id: string;
  userId: string;
  message: string;
  createdAt: any;
  read: boolean;
  eventId?: string;
}

function normalizeTag(input: string): string | null {
  let t = (input || '').trim();
  if (!t) return null;
  if (!t.startsWith('#')) t = `#${t}`;
  t = t.toLowerCase().replace(/\s+/g, '-').replace(/[^#a-z0-9_-]/g, '');
  return t.length > 1 ? t : null;
}

type ProfileMode = 'profile' | 'admin';
type TabKey = 'personal' | 'events' | 'social' | 'rsvp' | 'admin' | 'family' | 'knowledge' | 'notifications' | 'content';

interface ProfileProps {
  mode?: ProfileMode;
}

const Profile: React.FC<ProfileProps> = ({ mode = 'profile' }) => {
  const { currentUser, listenersReady } = useAuth();
  const {
    following,
    followers,
    mutuals,
    followingCount,
    followersCount,
    mutualsCount,
    isFollowing,
    isMutual,
    toggleFollow,
  } = useUserFollows(currentUser?.id);

  const [connectionsModalOpen, setConnectionsModalOpen] = useState(false);
  const [connectionsModalInitialTab, setConnectionsModalInitialTab] = useState<'following' | 'followers' | 'mutuals'>('following');

  const defaultTab: TabKey = 'personal';
  const [activeTab, setActiveTab] = useState<TabKey>(defaultTab);

  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [photoURL, setPhotoURL] = useState<string | undefined>(undefined);
  const [about, setAbout] = useState('');
  const [address, setAddress] = useState<Address>({ state: '' });
  const [zipStatus, setZipStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const zipAbortRef = useRef<AbortController | null>(null);
  const [zipSuggestions, setZipSuggestions] = useState<string[]>([]);
  const [cityStatus, setCityStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const cityAbortRef = useRef<AbortController | null>(null);
  const [interests, setInterests] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [social, setSocial] = useState<SocialLinks>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [rsvpedEvents, setRsvpedEvents] = useState<Event[]>([]);
  const [userEvents, setUserEvents] = useState<Event[]>([]);
  const allEvents: Event[] = [];
  const [userNames, setUserNames] = useState<{ [userId: string]: string }>({});
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [eventToEdit, setEventToEdit] = useState<Event | null>(null);
  const [notificationsPage, setNotificationsPage] = useState(1);
  const [eventsPage, setEventsPage] = useState(0);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [notificationFilter, setNotificationFilter] = useState<'all' | 'unread'>('all');
  const [showBlockModal, setShowBlockModal] = useState(false);
  const [userToBlock, setUserToBlock] = useState<any>(null);
  const PAGE_SIZE = 10;

  const isAdmin = currentUser?.role === 'admin';

  const tabConfigs = useMemo(
    () => [
      { key: 'personal' as TabKey, label: 'Personal', show: mode === 'profile' },
      {
        key: 'social' as TabKey,
        label: `Connections (${followingCount})`,
        show: mode === 'profile',
      },
      {
        key: 'events' as TabKey,
        label: isAdmin ? 'My Events' : "Events I'm Attending",
        show: mode === 'profile',
      },
      { key: 'notifications' as TabKey, label: 'Notifications', show: mode === 'profile' },
      { key: 'content' as TabKey, label: 'My Content', show: mode === 'profile' },
      { key: 'family' as TabKey, label: 'Family Management', show: mode === 'profile' },
    ],
    [isAdmin, mode]
  );

  const availableTabs = useMemo(() => tabConfigs.filter(tab => tab.show), [tabConfigs]);

  useEffect(() => {
    if (!availableTabs.some(tab => tab.key === activeTab)) {
      if (availableTabs.length > 0) {
        setActiveTab(availableTabs[0].key);
      }
    }
  }, [availableTabs, activeTab]);

  // Enhanced user blocking system
  const {
    blockUser,
    unblockUser: unblockUserEnhanced,
    isBlocked,
    canInteractWith
  } = useUserBlocking();

  // Load user profile and RSVPs
  useEffect(() => {
    if (!currentUser || !listenersReady) return;

    let active = true;

    // Load all user profile fields from currentUser
    setFirstName(currentUser.firstName || '');
    setLastName(currentUser.lastName || '');
    setDisplayName(currentUser.displayName || '');
    setEmail(currentUser.email || '');
    setPhoneNumber(currentUser.phoneNumber || '');
    setPhotoURL(currentUser.photoURL);
    setLoadingEvents(true);

    const applyEvents = (events: Event[]) => {
      if (!active) return;
      setRsvpedEvents(events);
      fetchUserNames(events.map(e => ({ id: e.createdBy })));
      setLoadingEvents(false);
    };

    const loadFallback = async () => {
      try {
        const userAttendeeQuery = query(
          collection(db, 'users', currentUser.id, 'attendances'),
          where('rsvpStatus', '==', 'going'),
          orderBy('updatedAt', 'desc')
        );
        const userAttendeeSnap = await getDocs(userAttendeeQuery);
        if (userAttendeeSnap.docs.length > 0) {
          const eventIds = userAttendeeSnap.docs
            .map(doc => doc.data().eventId)
            .filter(Boolean) as string[];
          if (eventIds.length) {
            const events: Event[] = [];
            const chunkSize = 10;
            for (let i = 0; i < eventIds.length; i += chunkSize) {
              const chunk = eventIds.slice(i, i + chunkSize);
              const eventsQuery = query(collection(db, 'events'), where('__name__', 'in', chunk));
              const eventsSnap = await getDocs(eventsQuery);
              const chunkEvents = eventsSnap.docs.map(d =>
                normalizeEvent({ id: d.id, ...sanitizeFirebaseData(d.data()) })
              );
              events.push(...chunkEvents);
            }
            events.sort((a, b) => {
              const aTime = a.startAt instanceof Date ? a.startAt.getTime() : 0;
              const bTime = b.startAt instanceof Date ? b.startAt.getTime() : 0;
              return bTime - aTime;
            });
            applyEvents(events);
            return;
          }
        }
      } catch (userAttendeeError) {
        console.log('⚠️ Profile: User attendee collection approach failed:', userAttendeeError);
      }

      console.log('ℹ️ Profile: No mirrored RSVPs available; skipping public event queries.');
      applyEvents([]);
    };

    const loadPrimary = async () => {
      try {
        const cg = query(
          collectionGroup(db, 'attendees'),
          where('userId', '==', currentUser.id),
          where('rsvpStatus', '==', 'going')
        );
        const cgSnap = await getDocs(cg);
        const eventIds = cgSnap.docs
          .map(d => d.ref.parent.parent?.id)
          .filter(Boolean) as string[];

        if (eventIds.length) {
          const events: Event[] = [];
          for (const id of eventIds) {
            const snap = await getDoc(doc(db, 'events', id));
            if (snap.exists()) {
              const sanitizedData = sanitizeFirebaseData(snap.data());
              events.push(normalizeEvent({ id: snap.id, ...sanitizedData }));
            }
          }
          applyEvents(events);
          return;
        }
      } catch (error) {
        console.log('Profile: collectionGroup attendees failed, falling back', error);
      }

      await loadFallback();
    };

    loadPrimary();

    return () => {
      active = false;
    };
  }, [currentUser, listenersReady]);

  // Load user-created and all events (for admins)
  useEffect(() => {
    if (!currentUser || !listenersReady) return; // Wait for listeners to be ready
    
    // Add a small delay to prevent race conditions
    const timer = setTimeout(() => {
      // User-created events
      const userQ = query(
        collection(db, 'events'),
        where('createdBy', '==', currentUser.id),
        orderBy('startAt', 'desc'),
        limit(eventsPage > 0 ? Math.max(1, PAGE_SIZE * eventsPage) : PAGE_SIZE)
      );
      console.log('🔍 Profile: Setting up user events onSnapshot listener');
      const unsubUser = onSnapshot(userQ, (snap) => {
        console.log('🔍 Profile: User events onSnapshot callback fired', {
          docCount: snap.docs.length,
          hasData: snap.docs.length > 0
        });
        const events = snap.docs.map(d => {
          const rawData = d.data();
          const sanitizedData = sanitizeFirebaseData(rawData);
          return normalizeEvent({ id: d.id, ...sanitizedData });
        });
        setUserEvents(events);
        fetchUserNames(events.map(e => ({ id: e.createdBy })));
      }, (e) => {
        console.error('🚨 Profile: User events onSnapshot error:', {
          error: e,
          errorCode: e?.code,
          errorMessage: e?.message,
          errorStack: e?.stack
        });
        toast.error(e?.code === 'permission-denied' ? 'Events access denied' : 'Failed to load user events');
      });

      return () => {
        unsubUser();
      };
    }, 400); // 400ms delay (slightly more than RSVPed events)

    return () => clearTimeout(timer);
  }, [currentUser, listenersReady, eventsPage]); // Add listenersReady dependency


  // Redirect non-admin users from RSVP tab to events tab
  useEffect(() => {
    if (mode === 'profile' && currentUser && currentUser.role !== 'admin' && activeTab === 'rsvp') {
      setActiveTab('events');
    }
  }, [currentUser, activeTab, mode]);

  // Listen for enhanced blocking modal requests
  useEffect(() => {
    const handleOpenBlockModal = (event: CustomEvent) => {
      setUserToBlock(event.detail.user);
      setShowBlockModal(true);
    };

    window.addEventListener('openBlockModal', handleOpenBlockModal as EventListener);
    
    return () => {
      window.removeEventListener('openBlockModal', handleOpenBlockModal as EventListener);
    };
  }, []);

  const isAuthed = !!currentUser;
  const initialsForAvatar = useMemo(() => {
    const name = displayName || [firstName, lastName].filter(Boolean).join(' ') || 'Member';
    const parts = name.trim().split(/\s+/).slice(0, 2);
    return parts.map(p => p[0]?.toUpperCase() || '').join('') || 'MM';
  }, [displayName, firstName, lastName]);

  // Avatar upload
  const onUploadAvatar = async (file: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file (JPEG/PNG/WebP).');
      return;
    }
    const tempUrl = URL.createObjectURL(file);
    setPhotoURL(tempUrl);
    try {
      setUploading(true);
      const ext =
        file.type === 'image/png' ? 'png' :
        file.type === 'image/webp' ? 'webp' :
        file.type === 'image/gif' ? 'gif' : 'jpg';
      const ts = Date.now();
      const avatarRef = ref(storage, `profiles/${currentUser!.id}/avatar_${ts}.${ext}`);
      await uploadBytes(avatarRef, file, {
        contentType: file.type,
        cacheControl: 'public, max-age=3600',
      });
      const url = await getDownloadURL(avatarRef);
      URL.revokeObjectURL(tempUrl);
      setPhotoURL(url);
      await updateDoc(doc(db, 'users', currentUser!.id), {
        photoURL: url,
        avatarUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      toast.success('Profile photo updated');
    } catch (e: any) {
      console.error('Failed to upload avatar:', e);
      toast.error(e?.message || 'Failed to upload avatar');
    } finally {
      setUploading(false);
    }
  };

  // ZIP lookup
  const lookupZip = async (zip: string) => {
    if (!/^\d{5}$/.test(zip)) return;
    zipAbortRef.current?.abort();
    const ctrl = new AbortController();
    zipAbortRef.current = ctrl;
    setZipStatus('loading');
    try {
      const res = await fetch(`https://api.zippopotam.us/us/${zip}`, { signal: ctrl.signal });
      if (!res.ok) throw new Error('not found');
      const data = await res.json();
      const place = data?.places?.[0];
      const city = place?.['place name'] || '';
      const state = place?.['state abbreviation'] || '';
      if (city && state) {
        setAddress(a => ({ ...a, city, state }));
        setZipStatus('ok');
      } else {
        setZipStatus('error');
      }
    } catch {
      setZipStatus('error');
    }
  };

  // City to ZIP lookup
  const lookupCity = async (city: string, state: string = 'NJ') => {
    if (!city || city.length < 3) {
      setZipSuggestions([]);
      setCityStatus('idle');
      return;
    }
    
    cityAbortRef.current?.abort();
    const ctrl = new AbortController();
    cityAbortRef.current = ctrl;
    setCityStatus('loading');
    
    try {
      // Use a different API for city-to-ZIP lookup
      const res = await fetch(`https://api.zippopotam.us/us/${state}/${city}`, { signal: ctrl.signal });
      if (!res.ok) throw new Error('not found');
      const data = await res.json();
      const places = data?.places || [];
      const zips = places.map((place: any) => place['post code']).filter(Boolean);
      setZipSuggestions(zips);
      setCityStatus(zips.length > 0 ? 'ok' : 'error');
    } catch {
      setZipSuggestions([]);
      setCityStatus('error');
    }
  };

  // Interests
  const addTag = (raw: string) => {
    const t = normalizeTag(raw);
    if (!t) return;
    if (interests.includes(t)) return;
    setInterests(prev => [...prev, t]);
  };

  const removeTag = (t: string) => setInterests(prev => prev.filter(x => x !== t));

  const onTagKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(tagInput);
      setTagInput('');
    }
  };

  // Save profile
  const onSave = async () => {
    const hasAnyAddress =
      !!address.street || !!address.city || !!address.state || !!address.postalCode;
    if (hasAnyAddress && (!address.city || !address.state)) {
      toast.error('If you add an address, City and State are required.');
      return;
    }
    const nameParts = [firstName, lastName].filter(Boolean);
    const computedDisplay = nameParts.length > 0 ? nameParts.join(' ') : (displayName || 'Member');
    try {
      setSaving(true);
      // Clean social links - remove empty strings to avoid validation issues
      const cleanSocial = Object.fromEntries(
        Object.entries(social).filter(([key, value]) => value && value.trim())
      );
      
      const updateData: any = {
        firstName: firstName || '',
        lastName: lastName || '',
        displayName: computedDisplay,
        email: email || '',
        social: cleanSocial,
        interests,
        about: (about || '').trim(),
        updatedAt: serverTimestamp(),
      };
      
      // Only include address if there's actual address data
      if (hasAnyAddress) {
        updateData.address = {
          street: address.street || '',
          city: address.city || '',
          state: address.state || 'NJ',
          postalCode: address.postalCode || '',
        };
      }
      
      await updateDoc(doc(db, 'users', currentUser!.id), updateData);
      setDisplayName(computedDisplay);
      toast.success('Profile saved');
    } catch (e: any) {
      console.error('Failed to save profile:', e);
      toast.error(e?.message || 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  // Mark notification as read
  const markNotificationAsRead = async (notificationId: string) => {
    try {
      await updateDoc(doc(db, 'notifications', notificationId), {
        read: true,
        updatedAt: serverTimestamp(),
      });
      toast.success('Notification marked as read');
    } catch (e: any) {
      console.error('Failed to mark notification as read:', e);
      toast.error(e?.message || 'Failed to mark notification as read');
    }
  };

  // Mark all notifications as read
  const markAllNotificationsAsRead = async () => {
    try {
      const batch = writeBatch(db);
      notifications.forEach(n => {
        if (!n.read) {
          batch.update(doc(db, 'notifications', n.id), { read: true, updatedAt: serverTimestamp() });
        }
      });
      await batch.commit();
      toast.success('All notifications marked as read');
    } catch (e: any) {
      console.error('Failed to mark all notifications as read:', e);
      toast.error(e?.message || 'Failed to mark all notifications as read');
    }
  };







  // Fetch user names
  const fetchUserNames = async (items: any[]) => {
    const newUserNames: { [userId: string]: string } = {};
    const userIdsToFetch = [...new Set(items
      .map(item => item.id)
      .filter(userId => !userNames[userId] && userId))];
    if (userIdsToFetch.length === 0) return;
    try {
      const userDocs = await Promise.all(
        userIdsToFetch.map(userId =>
          getDoc(doc(db, 'users', userId)).then(snap => {
            if (snap.exists()) {
              const rawData = snap.data();
              const sanitizedData = sanitizeFirebaseData(rawData);
              return {
                userId,
                displayName: sanitizedData.displayName || [sanitizedData.firstName, sanitizedData.lastName].filter(Boolean).join(' ') || 'Unknown User'
              };
            }
            return {
              userId,
              displayName: 'Unknown User'
            };
          })
        )
      );
      userDocs.forEach(({ userId, displayName }) => {
        newUserNames[userId] = displayName;
      });
      setUserNames(prev => ({ ...prev, ...newUserNames }));
    } catch (e) {
      console.error('Error fetching user names:', e);
      toast.error('Failed to fetch user names');
    }
  };




  // Share event
  const shareEvent = async (event: Event) => {
    const shareData = { title: event.title, url: `${window.location.origin}/events/${event.id}` };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(shareData.url);
        toast.success('Event link copied to clipboard');
      }
    } catch (e: any) {
      console.error('Failed to share event:', e);
      toast.error(e?.message || 'Failed to share event');
    }
  };


  const cityOptions = useMemo(() => NJ_CITIES, []);

  const containerWidthClass = mode === 'admin' ? 'max-w-6xl' : 'max-w-3xl';
  const headingText = mode === 'admin' ? 'Admin Console' : 'My Profile';

  if (!isAuthed) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="rounded-xl border bg-white p-8">
          <h1 className="text-2xl font-semibold">Profile</h1>
          <p className="mt-4 text-gray-600">Please sign in to view your profile.</p>
            </div>
          </div>
    );
  }

  return (
    <div className={`${containerWidthClass} mx-auto px-4 py-12`}>
      <div className="rounded-2xl border bg-white p-8 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <h1 className="text-2xl font-semibold text-slate-900">{headingText}</h1>
          {mode === 'profile' && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setConnectionsModalInitialTab('following');
                  setConnectionsModalOpen(true);
                }}
                className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-slate-50 hover:bg-orange-50 hover:text-[#F25129] border border-slate-200 transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <span className="text-slate-900 font-extrabold">{followingCount}</span>
                <span className="text-slate-500 font-medium">Following</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setConnectionsModalInitialTab('followers');
                  setConnectionsModalOpen(true);
                }}
                className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-slate-50 hover:bg-orange-50 hover:text-[#F25129] border border-slate-200 transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <span className="text-slate-900 font-extrabold">{followersCount}</span>
                <span className="text-slate-500 font-medium">Followers</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setConnectionsModalInitialTab('mutuals');
                  setConnectionsModalOpen(true);
                }}
                className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span className="font-extrabold">{mutualsCount}</span>
                <span className="font-medium">Mutual</span>
              </button>
            </div>
          )}
        </div>
        {/* Tabs */}
        <div className="flex flex-wrap gap-1 mb-8 bg-gray-100 p-1 rounded-lg">
          {availableTabs.map(tab => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-6 py-2 rounded-md font-medium transition-all duration-200 ${
                activeTab === tab.key ? 'bg-white text-[#F25129] shadow-sm' : 'text-gray-600 hover:text-[#F25129]'
              }`}
              aria-selected={activeTab === tab.key}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {/* Content */}
        {activeTab === 'personal' && (
          <ProfilePersonalTab
            firstName={firstName}
            setFirstName={setFirstName}
            lastName={lastName}
            setLastName={setLastName}
            displayName={displayName}
            setDisplayName={setDisplayName}
            email={email}
            setEmail={setEmail}
            phoneNumber={phoneNumber}
            photoURL={photoURL}
            about={about}
            setAbout={setAbout}
            address={address}
            setAddress={setAddress}
            zipStatus={zipStatus}
            setZipStatus={setZipStatus}
            interests={interests}
            tagInput={tagInput}
            setTagInput={setTagInput}
            social={social}
            setSocial={setSocial}
            saving={saving}
            uploading={uploading}
            cityOptions={cityOptions}
            onUploadAvatar={onUploadAvatar}
            lookupZip={lookupZip}
            lookupCity={lookupCity}
            zipSuggestions={zipSuggestions}
            setZipSuggestions={setZipSuggestions}
            cityStatus={cityStatus}
            setCityStatus={setCityStatus}
            addTag={addTag}
            removeTag={removeTag}
            onTagKeyDown={onTagKeyDown}
            onSave={onSave}
            initialsForAvatar={initialsForAvatar}
          />
        )}
        {activeTab === 'social' && (
          <SocialConnectionsTab
            following={following}
            followers={followers}
            mutuals={mutuals}
            currentUserId={currentUser?.id}
            isFollowing={isFollowing}
            isMutual={isMutual}
            onToggleFollow={toggleFollow}
          />
        )}
        {activeTab === 'events' && (
          <ProfileEventsTab
            notifications={notifications}
            markNotificationAsRead={markNotificationAsRead}
            markAllNotificationsAsRead={markAllNotificationsAsRead}
            rsvpedEvents={rsvpedEvents}
            userEvents={userEvents}
            allEvents={allEvents}
            userNames={userNames}
            shareEvent={shareEvent}
            setIsCreateModalOpen={setIsCreateModalOpen}
            setEventToEdit={setEventToEdit}
            notificationsPage={notificationsPage}
            setNotificationsPage={setNotificationsPage}
            eventsPage={eventsPage}
            setEventsPage={setEventsPage}
            PAGE_SIZE={PAGE_SIZE}
            notificationFilter={notificationFilter}
            setNotificationFilter={setNotificationFilter}
            loadingNotifications={loadingNotifications}
            loadingEvents={loadingEvents}
            currentUser={currentUser}
          />
        )}
        {activeTab === 'notifications' && currentUser && (
          <ProfileNotificationsTab userId={currentUser.id} />
        )}
        {activeTab === 'content' && currentUser && (
          <ProfileContentTab />
        )}
        {activeTab === 'family' && (
          <div className="space-y-6">
            <div className="border-b border-gray-200 pb-4">
              <h2 className="text-xl font-semibold text-gray-900 mb-2">Family Member Management</h2>
              <p className="text-gray-600">
                Manage your family members to streamline RSVP processes and event planning.
              </p>
            </div>
            <FamilyMemberList />
          </div>
        )}
        </div>
      {/* Create/Edit Event Modal */}
      {isCreateModalOpen && (
        <CreateEventModal
          onClose={() => {
            setIsCreateModalOpen(false);
            setEventToEdit(null);
          }}
          onEventCreated={() => {
            setIsCreateModalOpen(false);
            setEventToEdit(null);
          }}
          eventToEdit={eventToEdit}
        />
      )}

      {/* Enhanced User Blocking Modal */}
      {showBlockModal && userToBlock && (
        <UserBlockModal
          isOpen={showBlockModal}
          onClose={() => {
            setShowBlockModal(false);
            setUserToBlock(null);
          }}
          targetUser={userToBlock}
          onBlock={async (targetUserId, reason, category, description, expiresAt) => {
            try {
              await blockUser(targetUserId, reason, category, description, expiresAt);
            } catch (error) {
              console.error('Failed to block user:', error);
            }
          }}
        />
      )}

      {/* Social Connections Modal (Following, Followers, Mutuals) */}
      <SocialConnectionsModal
        isOpen={connectionsModalOpen}
        onClose={() => setConnectionsModalOpen(false)}
        initialTab={connectionsModalInitialTab}
        following={following}
        followers={followers}
        mutuals={mutuals}
        currentUserId={currentUser?.id}
        isFollowing={isFollowing}
        isMutual={isMutual}
        onToggleFollow={toggleFollow}
      />
    </div>
  );
};

export default Profile;


