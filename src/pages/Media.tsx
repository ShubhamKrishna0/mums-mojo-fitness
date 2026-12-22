import { ArrowLeft, Filter, FolderOpen, Grid, Image, Sparkles, Upload, Video } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// import { Video as VideoIcon } from 'lucide-react'; // PHASE 2: Re-enable live camera functionality
import { deleteDoc, doc, limit, orderBy, where } from 'firebase/firestore';
import MediaUploadModal from '../components/media/MediaUploadModal';
import { useAuth } from '../contexts/AuthContext';
import { useFirestore } from '../hooks/useFirestore';
// import { LiveMediaUpload } from '../components/media/LiveMediaUpload'; // PHASE 2: Re-enable live camera functionality
import toast from 'react-hot-toast';
import MediaCard from '../components/media/MediaCard';
import MediaLightbox from '../components/media/MediaLightbox';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';
import { db } from '../config/firebase';
import { useLightbox } from '../hooks/useLightbox';
import { batchResolveThumbnailUrls, extractThumbnailPaths } from '../utils/batchThumbnailResolver';
import { normalizeMediaThumbnails, publicStorageUrl } from '../utils/thumbnailUtils';
import { StorageImage } from '../components/ui/StorageImage';
import { isUserApproved } from '../utils/userUtils';
import { logAnalyticsEvent } from '../services/analyticsService';

const Media: React.FC = () => {
  const { currentUser } = useAuth();
  const { useRealtimeCollection } = useFirestore();
  
  // Media component loaded successfully

  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  // const [isLiveUploadOpen, setIsLiveUploadOpen] = useState(false); // PHASE 2: Re-enable live camera functionality

  // Debug logging for modal state - PHASE 2: Re-enable live camera functionality
  // useEffect(() => {
  //   console.log('🎬 Media: isLiveUploadOpen changed to:', isLiveUploadOpen);
  //   if (isLiveUploadOpen) {
  //     console.log('🎬 Media: Modal should be open now');
  //   } else {
  //     console.log('🎬 Media: Modal closed');
  //   }
  // }, [isLiveUploadOpen]);

  // State declarations
  const [filterType, setFilterType] = useState<'all' | 'image' | 'video'>('all');
  const [selectedEvent, setSelectedEvent] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState<string>('');
  const [eventSearchQuery, setEventSearchQuery] = useState<string>('');
  const [debouncedEventSearchQuery, setDebouncedEventSearchQuery] = useState<string>('');
  const [showEventSuggestions, setShowEventSuggestions] = useState<boolean>(false);
  const isAdmin = currentUser?.role === 'admin';
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [displayedCount, setDisplayedCount] = useState(12); // Initial load: 12 items (4 rows of 3 columns)
  const ITEMS_PER_PAGE = 12; // Load 12 items at a time for better performance
  // Gallery view mode: 'albums' = event folder view (default), 'all' = flat grid
  const [viewMode, setViewMode] = useState<'albums' | 'all'>('albums');
  // When in albums view, track which event folder is open (null = showing folder list)
  const [selectedAlbumEventId, setSelectedAlbumEventId] = useState<string | null>(null);


  // Debounce search queries (300ms delay)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedEventSearchQuery(eventSearchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [eventSearchQuery]);

  // Media: Query with pagination support
  // Note: Firestore has a maximum limit of 500 items per query.
  // If your library grows beyond 500 items, older media won't be visible.
  // Consider implementing cursor-based pagination or query pagination if needed.
  // For now, we use the maximum allowed limit (500).
  const mediaQueryConstraints = useMemo(
    () => [orderBy('createdAt', 'desc'), limit(500)], // Firestore maximum limit
    []
  );

  const { data: mediaFiles, loading: mediaLoading } =
    useRealtimeCollection('media', mediaQueryConstraints);

  // Events: Query only public events for the filter dropdown to avoid permission issues
  // We explicitly filter by 'visibility' == 'public' to ensure the query works for all users
  // This is safe because public events are accessible to everyone (including non-approved users)
  // Memoize event query constraints to prevent unnecessary re-subscriptions
  const eventsQueryConstraints = useMemo(
    () => [where('visibility', '==', 'public'), orderBy('startAt', 'desc')],
    []
  );

  const { data: events } =
    useRealtimeCollection('events', eventsQueryConstraints);

  // Sort events client-side (DESC) by startAt (preferred), falling back to date.
  const eventsForFilter = useMemo(() => {
    const toMillis = (v: any) =>
      v instanceof Date ? v.getTime() : (typeof v?.toDate === 'function' ? v.toDate().getTime() : 0);

    return [...events].sort((a: any, b: any) => {
      const aMs = toMillis(a?.startAt) || toMillis(a?.date);
      const bMs = toMillis(b?.startAt) || toMillis(b?.date);
      return bMs - aMs; // DESC
    });
  }, [events]);

  // Ensure selections stay in sync with live data and permissions
  useEffect(() => {
    if (!selectionMode) return;
    const mediaFilesArray = Array.isArray(mediaFiles) ? mediaFiles : [];
    setSelectedIds((prev) =>
      prev.filter((id) => mediaFilesArray.some((item: any) => item.id === id))
    );
  }, [selectionMode, mediaFiles]);

  useEffect(() => {
    if (isAdmin) return;
    setSelectionMode(false);
    setSelectedIds([]);
  }, [isAdmin]);

  // Apply UI filters to media (client-side filtering on loaded items)
  // Note: For better scalability, consider server-side filtering with Firestore where() clauses
  // Thumbnails as the nested object the gallery reads, so cards load resized copies, not originals
  const mediaFilesArray = useMemo(() => (Array.isArray(mediaFiles) ? mediaFiles.map(normalizeMediaThumbnails) : []), [mediaFiles]);

  const filteredMedia = useMemo(() => {
    const out = mediaFilesArray.filter((m: any) => {
      // Hotfix: skip share-card documents until payload includes required gallery fields
      if (m?.shareCard) {
        return false;
      }

      const typeOk = filterType === 'all' || m.type === filterType;
      const eventOk =
        selectedEvent === 'all' ||
        m.eventId === selectedEvent ||
        (!m.eventId && selectedEvent === 'no-event');
      
      // Search functionality - search in title, description, and tags (using debounced query)
      const searchOk = debouncedSearchQuery === '' || 
        (m.title && m.title.toLowerCase().includes(debouncedSearchQuery.toLowerCase())) ||
        (m.description && m.description.toLowerCase().includes(debouncedSearchQuery.toLowerCase())) ||
        (m.tags && Array.isArray(m.tags) && m.tags.some((tag: string) => 
          tag.toLowerCase().includes(debouncedSearchQuery.toLowerCase())
        ));
      
      return typeOk && eventOk && searchOk;
    });
    return out.slice().sort((a: any, b: any) => +new Date(b.mediaDate || b.createdAt) - +new Date(a.mediaDate || a.createdAt));
  }, [mediaFilesArray, filterType, selectedEvent, debouncedSearchQuery]);

  // Slice media array to show only up to displayedCount items
  const displayedMedia = filteredMedia.slice(0, displayedCount);

  // Build event album folders from all media (for album/folder view)
  const eventAlbums = useMemo(() => {
    const allMedia = mediaFilesArray.filter((m: any) => !m?.shareCard);
    // Group by eventId (or 'uncategorized' if none)
    const albumMap = new Map<string, { eventId: string; eventTitle: string; coverUrl: string; coverRank: number; coverPortrait: boolean; count: number; mediaDate: any }>();
    // Cover: the newest wide photo, else the newest photo of any shape, else a video's poster frame
    // (an <img> cannot show the video file). Lower rank wins; items arrive newest first.
    const coverRankOf = (m: { type?: string; dimensions?: { width?: number; height?: number } }) => {
      if (m.type === 'video') return 3;
      const { width, height } = m.dimensions || {};
      if (!width || !height) return 1;
      return height > width * 1.05 ? 2 : 0;
    };
    const coverOf = (m: { type?: string; url?: string; imageUrl?: string; thumbnailPath?: string; thumbnails?: { mediumPath?: string } }): string => {
      if (m.type === 'video') {
        const poster = m.thumbnails?.mediumPath || m.thumbnailPath;
        return typeof poster === 'string' && poster ? (poster.startsWith('http') ? poster : publicStorageUrl(poster)) : '';
      }
      return m.url || m.imageUrl || '';
    };

    allMedia.forEach((m: any) => {
      const key = m.eventId || 'uncategorized';
      const existing = albumMap.get(key);
      const eventTitle = m.eventTitle || eventsForFilter.find((e: any) => e.id === m.eventId)?.title || (key === 'uncategorized' ? 'General Photos' : 'Event Photos');
      const coverUrl = coverOf(m);
      const coverRank = coverUrl ? coverRankOf(m) : 4;
      const coverPortrait = coverRank === 2;

      if (!existing) {
        albumMap.set(key, { eventId: key, eventTitle, coverUrl, coverRank, coverPortrait, count: 1, mediaDate: m.mediaDate || m.createdAt });
      } else {
        existing.count += 1;
        if (coverRank < existing.coverRank) {
          existing.coverUrl = coverUrl;
          existing.coverRank = coverRank;
          existing.coverPortrait = coverPortrait;
        }
        // Keep the latest date
        const existingMs = +new Date(existing.mediaDate || 0);
        const currentMs = +new Date(m.mediaDate || m.createdAt || 0);
        if (currentMs > existingMs) existing.mediaDate = m.mediaDate || m.createdAt;
      }
    });

    // Sort: uncategorized last, then by date desc
    return Array.from(albumMap.values()).sort((a, b) => {
      if (a.eventId === 'uncategorized') return 1;
      if (b.eventId === 'uncategorized') return -1;
      return +new Date(b.mediaDate || 0) - +new Date(a.mediaDate || 0);
    });
  }, [mediaFilesArray, eventsForFilter]);

  // Media within the currently selected album (for drill-down in album view)
  const albumMedia = useMemo(() => {
    if (!selectedAlbumEventId) return [];
    return mediaFilesArray
      .filter((m: any) => {
        if (m?.shareCard) return false;
        if (selectedAlbumEventId === 'uncategorized') return !m.eventId;
        return m.eventId === selectedAlbumEventId;
      })
      .sort((a: any, b: any) => +new Date(b.mediaDate || b.createdAt) - +new Date(a.mediaDate || a.createdAt));
  }, [mediaFilesArray, selectedAlbumEventId]);



  // Reset displayedCount when filters change
  useEffect(() => {
    setDisplayedCount(12);
  }, [filterType, selectedEvent, debouncedSearchQuery]);

  // Infinite scroll handler
  const handleLoadMore = useCallback(() => {
    setDisplayedCount(prev => Math.min(prev + ITEMS_PER_PAGE, filteredMedia.length));
  }, [filteredMedia.length]);

  // OPTIMIZATION: Batch resolve thumbnail URLs for visible items upfront
  // This reduces the waterfall effect of sequential getDownloadURL() calls
  useEffect(() => {
    if (mediaLoading || !Array.isArray(displayedMedia) || displayedMedia.length === 0) return;

    // Resolve thumbnails for all items on current page (max 9 items)
    const thumbnailPaths = extractThumbnailPaths(displayedMedia);

    if (thumbnailPaths.length === 0) return;

    // Batch resolve in background (don't block render)
    const resolveUrls = async () => {
      try {
        await batchResolveThumbnailUrls(thumbnailPaths, 9); // Resolve all 9 concurrently
      } catch (error) {
        console.warn('⚠️ Batch thumbnail resolution failed:', error);
      }
    };

    // Use requestIdleCallback to avoid blocking render
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      (window as any).requestIdleCallback(resolveUrls, { timeout: 1000 });
    } else {
      setTimeout(resolveUrls, 50);
    }
  }, [displayedMedia, mediaLoading, displayedCount]); // Re-run when displayedCount changes

  // Image preloading: when new items arrive, prefetch their thumbnails (optimized)
  // - Only preload resolved URLs (http)
  // - Limit count to avoid saturating network
  // - Use requestIdleCallback so it doesn't compete with initial render
  // - NO <link rel="prefetch"> tags (causes "preloaded but not used" warnings)
  const prevLoadedCountRef = useRef(0);

  useEffect(() => {
    if (mediaLoading) return;
    if (!Array.isArray(mediaFiles) || mediaFiles.length === 0) {
      prevLoadedCountRef.current = 0;
      return;
    }

    const prevCount = prevLoadedCountRef.current;
    const currentCount = mediaFiles.length;

    // Only preload newly fetched items
    if (currentCount <= prevCount) return;

    const newlyFetched = mediaFiles.slice(prevCount, currentCount);

    // Extract image thumbnails that are already URLs (not storage paths)
    // Limit to 12 items to avoid network saturation
    const imagesToPreload = newlyFetched
      .filter((m: any) => m?.type === 'image')
      .slice(0, 12) // Limit to 12 items max
      .map((m: any) => {
        // Only use resolved HTTP thumbnail URLs - NEVER fall back to originals
        // Preloading originals would saturate network and make page feel slower
        const url = m?.thumbnailUrl || 
                   m?.thumbnails?.mediumUrl || 
                   m?.thumbnails?.smallUrl || 
                   m?.thumbnails?.largeUrl;
        
        // Only preload if it's a full URL (starts with http) - skip if not resolved yet
        if (typeof url === 'string' && url.startsWith('http')) {
          return url;
        }
        return null;
      })
      .filter(Boolean) as string[];

    if (imagesToPreload.length === 0) {
      prevLoadedCountRef.current = currentCount;
      return;
    }

    // Deduplicate URLs and limit to 10 items to avoid network saturation
    const uniqueUrls = Array.from(new Set(imagesToPreload)).slice(0, 10);

    // Use requestIdleCallback to avoid competing with render-critical work
    const preloadImages = () => {
      uniqueUrls.forEach((url: string) => {
        const img = new window.Image();
        img.decoding = 'async';
        img.src = url;
      });
    };

    // Schedule preloading during idle time (or after 1.5s timeout)
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      (window as any).requestIdleCallback(preloadImages, { timeout: 1500 });
    } else {
      setTimeout(preloadImages, 0);
    }

    prevLoadedCountRef.current = currentCount;
  }, [mediaFiles, mediaLoading]);

  // Filter events for autocomplete (using debounced query)
  const filteredEvents = useMemo(() => {
    if (debouncedEventSearchQuery === '') return eventsForFilter;
    return eventsForFilter.filter((event: any) => 
      (event.title && event.title.toLowerCase().includes(debouncedEventSearchQuery.toLowerCase())) ||
      (event.description && event.description.toLowerCase().includes(debouncedEventSearchQuery.toLowerCase())) ||
      (event.location && event.location.toLowerCase().includes(debouncedEventSearchQuery.toLowerCase())) ||
      (event.time && event.time.toLowerCase().includes(debouncedEventSearchQuery.toLowerCase()))
    );
  }, [eventsForFilter, debouncedEventSearchQuery]);

  // Lightbox functionality — separate instances per view so album drill-down
  // indices never resolve against the flat "All Photos" list (previous bug:
  // opening photo #3 in an album could show photo #3 of the global list).
  // Albums view navigates within albumMedia; All Photos view uses displayedMedia.
  const allPhotosLightbox = useLightbox(displayedMedia, { loop: true });
  const albumLightbox = useLightbox(albumMedia, { loop: true });
  const activeLightbox = viewMode === 'albums' && selectedAlbumEventId ? albumLightbox : allPhotosLightbox;
  const activeLightboxItems = viewMode === 'albums' && selectedAlbumEventId ? albumMedia : displayedMedia;
  const lastLoggedMediaRef = useRef<string | null>(null);

  useEffect(() => {
    if (activeLightbox.index === null || activeLightbox.index === undefined) {
      lastLoggedMediaRef.current = null;
      return;
    }

    const item = activeLightboxItems[activeLightbox.index];
    if (!item?.id) return;
    if (lastLoggedMediaRef.current === item.id) return;
    lastLoggedMediaRef.current = item.id;

    logAnalyticsEvent({
      eventType: 'media_open',
      mediaId: item.id,
      page: window.location.pathname,
      userId: currentUser?.id,
      userType: currentUser?.role || (currentUser ? 'member' : 'guest'),
      metadata: {
        mediaTitle: item.title,
        mediaType: item.type,
        eventId: item.eventId,
        eventTitle: item.eventTitle,
        source: 'lightbox',
      },
    });
  }, [activeLightbox.index, activeLightboxItems, currentUser?.id, currentUser?.role]);

  const toggleSelectionMode = useCallback(() => {
    setSelectionMode((prev) => {
      if (prev) {
        setSelectedIds([]);
      }
      return !prev;
    });
  }, []);

  const handleToggleSelect = useCallback((mediaId: string) => {
    setSelectedIds((prev) =>
      prev.includes(mediaId)
        ? prev.filter((id) => id !== mediaId)
        : [...prev, mediaId]
    );
  }, []);

  const handleBulkDelete = useCallback(async () => {
    if (!isAdmin || !selectedIds.length || isBulkDeleting) return;

    const confirmed = window.confirm(
      `Delete ${selectedIds.length} media item${selectedIds.length === 1 ? '' : 's'}? This cannot be undone.`
    );
    if (!confirmed) return;

    setIsBulkDeleting(true);
    try {
      // Use Promise.allSettled to handle partial failures gracefully
      const results = await Promise.allSettled(
        selectedIds.map((id) => deleteDoc(doc(db, 'media', id)))
      );

      const succeeded = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;

      if (failed > 0) {
        console.error('Some deletions failed:', results.filter(r => r.status === 'rejected'));
        toast.error(
          `Deleted ${succeeded} of ${selectedIds.length} media item${selectedIds.length === 1 ? '' : 's'}. ${failed} failed.`
        );
      } else {
        toast.success(
          `Deleted ${selectedIds.length} media item${selectedIds.length === 1 ? '' : 's'}.`
        );
      }

      // Clear selection regardless of partial failures
      setSelectedIds([]);
      setSelectionMode(false);
    } catch (error: any) {
      console.error('Failed to delete selected media:', error);
      toast.error(error?.message ?? 'Failed to delete selected media.');
    } finally {
      setIsBulkDeleting(false);
    }
  }, [isAdmin, selectedIds, isBulkDeleting]);

  return (
    <div className="min-h-screen bg-[#FCFAF8]">
      {/* ── Page Header ─────────────────────────────────────── */}
      <div className="relative bg-gradient-to-b from-[#FFF5F0] via-[#FFF9F6] to-[#FCFAF8] border-b border-[#FFE8DF]/80 pt-8 pb-8 sm:pt-10 sm:pb-10 px-4 sm:px-6 lg:px-8 overflow-hidden">
        {/* Subtle decorative warm background blurs */}
        <div className="absolute top-0 right-1/4 w-80 h-80 bg-[#FFEFE8]/60 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-10 left-10 w-64 h-64 bg-[#FFF0EA]/70 rounded-full blur-2xl pointer-events-none" />

        <div className="max-w-7xl mx-auto relative z-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            {/* Title Block */}
            <div className="text-left">
              {/* Eyebrow Pill */}
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFEFE8] border border-[#F25129]/15 text-[#F25129] text-[11px] font-bold tracking-wider uppercase mb-2.5 shadow-2xs">
                <Sparkles className="w-3 h-3 text-[#F25129]" />
                <span>Community Memories</span>
              </div>

              {/* Main Headline */}
              <h1 className="font-['Playfair_Display',serif] text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
                Photo Gallery
              </h1>

              {/* Subtitle */}
              <p className="text-slate-500 text-sm sm:text-base mt-2 max-w-xl font-normal leading-relaxed">
                Relive the laughter, workouts, picnics, and celebrations from our events.
              </p>
            </div>

            {/* Actions Bar */}
            <div className="flex items-center gap-3 flex-wrap">
              {/* View Toggle: Refined Segmented Control */}
              <div className="flex items-center bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-2xl p-1.5 shadow-sm">
                <button
                  type="button"
                  onClick={() => { setViewMode('albums'); setSelectedAlbumEventId(null); }}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer ${
                    viewMode === 'albums'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                  }`}
                >
                  <FolderOpen className={`w-3.5 h-3.5 ${viewMode === 'albums' ? 'text-[#FF825C]' : ''}`} />
                  <span>Albums</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setViewMode('all'); setSelectedAlbumEventId(null); }}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer ${
                    viewMode === 'all'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                  }`}
                >
                  <Grid className={`w-3.5 h-3.5 ${viewMode === 'all' ? 'text-[#FF825C]' : ''}`} />
                  <span>All Photos</span>
                </button>
              </div>

              {/* Upload Button */}
              {currentUser && isUserApproved(currentUser) && (
                <button
                  type="button"
                  onClick={() => setIsUploadModalOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-[#F25129] to-[#FF825C] text-white text-xs sm:text-sm font-bold rounded-2xl shadow-md hover:shadow-lg hover:from-[#E0451F] hover:to-[#F25129] transition-all duration-200 active:scale-95 cursor-pointer"
                >
                  <Upload className="w-4 h-4 strokeWidth={2.5}" />
                  <span>Upload Photos</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── ALBUMS VIEW ─────────────────────────────────────── */}
        {viewMode === 'albums' && (
          <>
            {/* Loading */}
            {mediaLoading && eventAlbums.length === 0 && (
              <div className="flex items-center justify-center py-20">
                <LoadingSpinner size="lg" text="Loading albums..." />
              </div>
            )}

            {/* Drill-down: inside a specific event folder */}
            {selectedAlbumEventId ? (
              <>
                {/* Back Button & Album Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-200/80">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedAlbumEventId(null)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:text-[#F25129] hover:border-[#F25129]/30 shadow-xs transition-all cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back to Albums</span>
                    </button>
                    <div>
                      <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-tight">
                        {eventAlbums.find(a => a.eventId === selectedAlbumEventId)?.eventTitle || 'Event Photos'}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">{albumMedia.length} photos & videos</p>
                    </div>
                  </div>
                </div>

                {/* Photo grid for selected album */}
                {albumMedia.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {albumMedia.map((media: any, index: number) => (
                      <MediaCard
                        key={media.id}
                        media={media}
                        onOpen={selectionMode ? undefined : () => {
                          albumLightbox.open(index);
                        }}
                        selectionMode={isAdmin && selectionMode}
                        selected={selectedIds.includes(media.id)}
                        onToggleSelect={isAdmin && selectionMode ? handleToggleSelect : undefined}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-20 text-slate-400">
                    <FolderOpen className="w-12 h-12 mx-auto mb-3 opacity-40" />
                    <p className="font-medium">No photos in this album yet</p>
                  </div>
                )}
              </>
            ) : (
              /* Album folder grid */
              <>
                {eventAlbums.length > 0 && (
                  <div className="flex items-center justify-between mb-6 pb-2 border-b border-slate-200/60">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      {eventAlbums.length} Event Album{eventAlbums.length !== 1 ? 's' : ''}
                    </p>
                    <span className="text-xs text-slate-400 font-medium hidden sm:inline">Click any album to view full event photos</span>
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
                  {eventAlbums.map((album) => (
                    <button
                      key={album.eventId}
                      onClick={() => setSelectedAlbumEventId(album.eventId)}
                      // self-start: a button centres its content, so cards in a row with a two-line title sat lower
                      className="group self-start text-left focus:outline-none"
                    >
                      {/* Cover Image */}
                      <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-slate-200 mb-2.5 shadow-sm group-hover:shadow-md transition-shadow">
                        {album.coverUrl ? (
                          <StorageImage
                            src={album.coverUrl}
                            size="medium"
                            alt={album.eventTitle}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-400"
                            // A tall photo in the wide frame keeps its top third, where the faces are
                            style={album.coverPortrait ? { objectPosition: 'center 20%' } : undefined}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200">
                            <FolderOpen className="w-10 h-10 text-slate-300" />
                          </div>
                        )}
                        {/* Photo count badge */}
                        <div className="absolute bottom-2 right-2 bg-black/60 text-white text-[11px] font-bold px-2 py-0.5 rounded-full backdrop-blur-sm">
                          {album.count} {album.count === 1 ? 'photo' : 'photos'}
                        </div>
                        {/* Hover overlay */}
                        <div className="absolute inset-0 bg-[#F25129]/0 group-hover:bg-[#F25129]/10 transition-colors duration-300 rounded-2xl" />
                      </div>
                      {/* Album title + date (folder style, like reference gallery) */}
                      <p className="text-sm font-bold text-slate-800 group-hover:text-[#F25129] transition-colors leading-tight line-clamp-2">
                        {album.eventTitle}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5 font-medium">
                        {album.mediaDate ? new Date(album.mediaDate?.toDate?.() || album.mediaDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''}
                        {album.mediaDate ? ' • ' : ''}{album.count} {album.count === 1 ? 'photo' : 'photos'}
                      </p>
                    </button>
                  ))}
                </div>

                {/* Empty state */}
                {!mediaLoading && eventAlbums.length === 0 && (
                  <div className="text-center py-20">
                    <FolderOpen className="w-14 h-14 text-slate-300 mx-auto mb-4" />
                    <h3 className="text-lg font-bold text-slate-600 mb-1">No albums yet</h3>
                    <p className="text-sm text-slate-400 mb-5">Upload photos from events to create albums</p>
                    {currentUser && isUserApproved(currentUser) && (
                      <button
                        onClick={() => setIsUploadModalOpen(true)}
                        className="px-6 py-2.5 bg-gradient-to-r from-[#F25129] to-[#FF825C] text-white text-sm font-bold rounded-full shadow-md hover:shadow-lg transition-all"
                      >
                        Upload Photos
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* ── ALL PHOTOS VIEW (flat grid with filters) ──────────── */}
        {viewMode === 'all' && (
          <>
            {/* Filters */}
            <div className="flex flex-row gap-2 mb-6">
              {/* Type Filter */}
              <div className="flex space-x-1 bg-gray-100 p-1 rounded-lg flex-shrink-0">
                {[
                  { key: 'all', label: 'All', mobileLabel: 'All', icon: <Filter className="w-3 h-3" /> },
                  { key: 'image', label: 'Images', mobileLabel: '📷', icon: <Image className="w-3 h-3" /> },
                  { key: 'video', label: 'Videos', mobileLabel: '🎥', icon: <Video className="w-3 h-3" /> },
                ].map((f) => (
                  <button
                    key={f.key}
                    onClick={() => setFilterType(f.key as any)}
                    className={`flex items-center px-2 py-1.5 rounded-md font-medium transition-all duration-200 text-xs ${
                      filterType === f.key ? 'bg-white text-[#F25129] shadow-sm' : 'text-gray-600 hover:text-[#F25129]'
                    }`}
                  >
                    <span className="md:hidden">{f.mobileLabel}</span>
                    <span className="hidden md:inline">{f.icon}</span>
                    <span className="hidden md:inline ml-1">{f.label}</span>
                  </button>
                ))}
              </div>

              {/* Search */}
              <div className="flex-1 relative min-w-0 max-w-xs">
                <input
                  type="text"
                  placeholder="🔍 Search titles, tags..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent bg-white text-xs placeholder-gray-400"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs">✕</button>
                )}
              </div>

              {/* Event Filter */}
              <div className="relative flex-1 min-w-0 max-w-48">
                <input
                  type="text"
                  placeholder="🎯 Filter by event..."
                  value={eventSearchQuery}
                  onChange={(e) => {
                    setEventSearchQuery(e.target.value);
                    setShowEventSuggestions(true);
                    if (e.target.value === '') setSelectedEvent('all');
                  }}
                  onFocus={() => setShowEventSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowEventSuggestions(false), 200)}
                  className="w-full px-3 py-1.5 rounded-lg border border-gray-300 focus:ring-2 focus:ring-[#F25129] focus:border-transparent bg-white text-xs placeholder-gray-400"
                />
                {eventSearchQuery && (
                  <button onClick={() => { setEventSearchQuery(''); setSelectedEvent('all'); }} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs">✕</button>
                )}
                {showEventSuggestions && filteredEvents.length > 0 && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-300 rounded-lg shadow-lg z-20 max-h-48 overflow-y-auto">
                    <div onClick={() => { setSelectedEvent('all'); setEventSearchQuery(''); setShowEventSuggestions(false); }} className="px-3 py-2 text-xs hover:bg-gray-50 cursor-pointer border-b border-gray-100">
                      <span className="text-gray-500">All Events</span>
                    </div>
                    {filteredEvents.map((event: any) => (
                      <div key={event.id} onClick={() => { setSelectedEvent(event.id); setEventSearchQuery(event.title); setShowEventSuggestions(false); }} className="px-3 py-2 text-xs hover:bg-gray-50 cursor-pointer">
                        {event.title}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Admin Controls */}
            {isAdmin && (
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <button
                    onClick={toggleSelectionMode}
                    className={`px-3 py-2 rounded-full text-sm font-medium transition-colors border ${selectionMode ? 'bg-[#F25129] text-white border-[#F25129]' : 'bg-white text-gray-700 border-gray-300 hover:border-[#F25129] hover:text-[#F25129]'}`}
                  >
                    {selectionMode ? 'Cancel multi-select' : 'Select multiple'}
                  </button>
                  {selectionMode && <span className="text-sm text-gray-600">{selectedIds.length} selected</span>}
                </div>
                {selectionMode && (
                  <button onClick={handleBulkDelete} disabled={!selectedIds.length || isBulkDeleting} className="px-3 py-2 rounded-full text-sm font-semibold bg-red-500 text-white hover:bg-red-600 transition-colors disabled:opacity-60">
                    {isBulkDeleting ? 'Deleting…' : `Delete selected (${selectedIds.length})`}
                  </button>
                )}
              </div>
            )}

            {/* Loading */}
            {mediaLoading && displayedMedia.length === 0 && (
              <div className="flex items-center justify-center py-12">
                <LoadingSpinner size="lg" text="Loading media..." />
              </div>
            )}

            {/* Photo Grid */}
            {(!mediaLoading || displayedMedia.length > 0) && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4 mb-8">
                  {displayedMedia.map((media: any, index: number) => (
                    <MediaCard
                      key={media.id}
                      media={media}
                      onOpen={selectionMode ? undefined : () => allPhotosLightbox.open(index)}
                      selectionMode={isAdmin && selectionMode}
                      selected={selectedIds.includes(media.id)}
                      onToggleSelect={isAdmin && selectionMode ? handleToggleSelect : undefined}
                    />
                  ))}
                </div>
                {displayedCount < filteredMedia.length && (
                  <div className="flex justify-center py-6">
                    <button onClick={handleLoadMore} className="px-6 py-3 bg-gradient-to-r from-[#F25129] to-[#FFC107] text-white rounded-full font-medium hover:shadow-lg transition-all">
                      Load More ({filteredMedia.length - displayedCount} remaining)
                    </button>
                  </div>
                )}
              </>
            )}

            {/* Empty State */}
            {!mediaLoading && filteredMedia.length === 0 && (
              <div className="border-2 border-dashed border-gray-300 rounded-2xl p-12 text-center">
                <Upload className="w-10 h-10 text-gray-400 mx-auto mb-3" />
                <h3 className="text-lg font-medium text-gray-500 mb-2">No media yet</h3>
                <p className="text-gray-400 text-sm mb-4">Tap the upload button to share your fitness moments!</p>
                {currentUser && isUserApproved(currentUser) && (
                  <button onClick={() => setIsUploadModalOpen(true)} className="px-6 py-3 bg-gradient-to-r from-[#F25129] to-[#FFC107] text-white font-semibold rounded-full hover:shadow-lg transition-all">
                    Upload Media
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Upload Modal */}
      {isUploadModalOpen && (
        <MediaUploadModal
          events={eventsForFilter}
          onClose={() => setIsUploadModalOpen(false)}
          onMediaUploaded={() => setIsUploadModalOpen(false)}
        />
      )}

      {/* Lightbox – view-aware: album drill-down navigates within albumMedia,
          All Photos navigates within displayedMedia */}
      {activeLightbox.index !== null && (
        <MediaLightbox
          item={activeLightboxItems[activeLightbox.index]}
          nextItem={activeLightboxItems[activeLightbox.index + 1]}
          prevItem={activeLightboxItems[activeLightbox.index - 1]}
          onPrev={activeLightbox.prev}
          onNext={activeLightbox.next}
          onClose={activeLightbox.close}
          autoPlay={true}
          intervalMs={3500}
          pauseOnHover={true}
          autoAdvanceVideos={true}
        />
      )}
    </div>
  );
};

export default Media;

