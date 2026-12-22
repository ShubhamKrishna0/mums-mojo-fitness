import {
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../config/firebase';

export interface TrustPillar {
  title: string;
  description: string;
}

export interface EventsPageContent {
  /** Show the hero banner at the top of the Events page. Off: the page opens on search and filters. */
  showHero: boolean;
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  heroCursiveText: string;
  heroImageUrl: string;
  ribbonTopText: string;
  ribbonBottomText: string;
  trustPillars: TrustPillar[];
  footerCursiveText: string;
  updatedAt?: any;
  updatedBy?: string;
}

export const DEFAULT_EVENTS_PAGE_CONTENT: EventsPageContent = {
  showHero: false,
  heroBadge: '✨ UPCOMING MOJO EXPERIENCES',
  heroTitle: 'Connect, Move & Grow Together',
  heroSubtitle:
    'Join fun, energizing fitness sessions, workshops, and wellness playdates designed for moms and families. Reserve your spot today!',
  heroCursiveText: 'Stronger Moms Happier Families ♡',
  heroImageUrl: 'https://images.unsplash.com/photo-1544717305-2782549b5136?auto=format&fit=crop&w=1200&q=80',
  ribbonTopText: 'MOVE • CONNECT',
  ribbonBottomText: 'BELONG • THRIVE',
  trustPillars: [
    {
      title: 'All fitness levels welcome',
      description: 'Modifications for every stage of motherhood.',
    },
    {
      title: 'Flexible online + local events',
      description: 'Join from home or at a location near you.',
    },
    {
      title: 'Welcoming community',
      description: 'Real moms. Real support. Real progress.',
    },
  ],
  footerCursiveText: 'More Than Fitness A Brighter You ♡',
};

const EVENTS_PAGE_DOC_REF = doc(db, 'site_content', 'events_page');
const EVENTS_PAGE_CACHE_KEY = 'mfm_cached_events_page_content_v1';

/**
 * The events page content last seen on this device, so the page paints the admin's hero at once
 * instead of the stock default. Null on a first visit or when storage is unavailable.
 */
export function getCachedEventsPageContent(): EventsPageContent | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(EVENTS_PAGE_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? { ...DEFAULT_EVENTS_PAGE_CONTENT, ...parsed } : null;
  } catch {
    return null;
  }
}

function cacheEventsPageContent(content: EventsPageContent): void {
  if (typeof window === 'undefined') return;
  try {
    // updatedAt is a Firestore Timestamp and is not needed to paint the page
    localStorage.setItem(EVENTS_PAGE_CACHE_KEY, JSON.stringify(content, (key, value) => (key === 'updatedAt' ? undefined : value)));
  } catch {
    /* storage full or blocked: the page still loads, just without the instant first paint */
  }
}

/**
 * Fetch the latest events page content from Firestore.
 * Falls back to default content if the document does not exist yet.
 */
export async function getEventsPageContent(): Promise<EventsPageContent> {
  try {
    const snap = await getDoc(EVENTS_PAGE_DOC_REF);
    if (snap.exists()) {
      return {
        ...DEFAULT_EVENTS_PAGE_CONTENT,
        ...(snap.data() as Partial<EventsPageContent>),
      };
    }
  } catch (err) {
    console.warn('⚠️ [SiteContentService] Failed to fetch events page content:', err);
  }
  return DEFAULT_EVENTS_PAGE_CONTENT;
}

/**
 * Real-time subscription to events page content changes in Firestore.
 */
export function subscribeToEventsPageContent(
  callback: (content: EventsPageContent) => void
): () => void {
  try {
    return onSnapshot(
      EVENTS_PAGE_DOC_REF,
      (snap) => {
        if (snap.exists()) {
          const content = {
            ...DEFAULT_EVENTS_PAGE_CONTENT,
            ...(snap.data() as Partial<EventsPageContent>),
          };
          cacheEventsPageContent(content);
          callback(content);
        } else {
          callback(DEFAULT_EVENTS_PAGE_CONTENT);
        }
      },
      (err) => {
        console.warn('⚠️ [SiteContentService] Snapshot error on events page content:', err);
        callback(DEFAULT_EVENTS_PAGE_CONTENT);
      }
    );
  } catch (err) {
    console.warn('⚠️ [SiteContentService] Failed to subscribe to events page content:', err);
    callback(DEFAULT_EVENTS_PAGE_CONTENT);
    return () => {};
  }
}

/**
 * Update the events page content in Firestore (Admin only).
 */
export async function updateEventsPageContent(
  content: Partial<EventsPageContent>,
  userId?: string
): Promise<void> {
  await setDoc(
    EVENTS_PAGE_DOC_REF,
    {
      ...content,
      updatedAt: serverTimestamp(),
      ...(userId ? { updatedBy: userId } : {}),
    },
    { merge: true }
  );
}

/**
 * Reset events page content back to default values.
 */
export async function resetEventsPageContent(userId?: string): Promise<void> {
  await setDoc(
    EVENTS_PAGE_DOC_REF,
    {
      ...DEFAULT_EVENTS_PAGE_CONTENT,
      updatedAt: serverTimestamp(),
      ...(userId ? { updatedBy: userId } : {}),
    }
  );
}
