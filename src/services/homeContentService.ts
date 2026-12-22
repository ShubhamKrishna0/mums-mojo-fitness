import {
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../config/firebase';

export interface PillarItem {
  id: string;
  title: string;
  description: string;
  linkText: string;
  linkUrl: string;
  imageUrl: string;
  icon: 'dumbbell' | 'coffee' | 'sprout' | 'heart' | 'users';
}

export interface FallbackEventItem {
  id: string;
  month: string;
  day: string;
  title: string;
  dateTime: string;
  location: string;
  price: string;
  imageUrl: string;
  eventLink: string;
}

export interface PartnerLogo {
  id: string;
  name: string;
  logoUrl?: string;
  textLabel: string;
}

export interface FeaturedPartnerCard {
  id: string;
  brand: string;
  title: string;
  imageUrl: string;
  linkUrl: string;
}

export interface HomeTestimonial {
  id: string;
  quote: string;
  author: string;
  location: string;
  avatarUrl: string;
}

export interface HomePageContent {
  // 1. Hero
  hero: {
    slogan: string;
    titleLead: string;
    titleHighlight: string;
    subtitle: string;
    ctaPrimaryText: string;
    ctaPrimaryLink: string;
    ctaSecondaryText: string;
    ctaSecondaryLink: string;
    trustBadge1: string;
    trustBadge2: string;
    trustBadge3: string;
    heroImageUrl: string;
    heroImages?: string[];
    slideDuration?: number;
    heroCursiveDoodle: string;
  };

  // 2. Founder Story
  founder: {
    cardCursiveTag: string;
    videoThumbnailUrl: string;
    videoDuration: string;
    videoPlayText: string;
    videoEmbedUrl?: string;
    headlineLead: string;
    headlineHighlight: string;
    paragraph1: string;
    paragraph2: string;
    signatureCursive: string;
    signatureRole: string;
    floatingSticker: string;
  };

  // 3. What We Do
  whatWeDo: {
    title: string;
    subtitle: string;
    pillars: PillarItem[];
  };

  // 4. Upcoming at MFM
  upcomingEvents: {
    title: string;
    viewAllText: string;
    viewAllLink: string;
    fallbackEvents?: FallbackEventItem[];
  };

  // 5. Bring MFM to Your Area
  bringMfm: {
    cursiveTag: string;
    title: string;
    subtitle: string;
    buttonText: string;
    bgImageUrl: string;
  };

  // 6. Community Partners
  partners: {
    enabled?: boolean; // When false, the partners section is hidden
    title: string;
    subtitle: string;
    ctaText: string;
    ctaLink: string;
    bottomPrompt: string;
    bottomCtaText: string;
    bottomCtaLink: string;
    logos: PartnerLogo[];
    featuredCards: FeaturedPartnerCard[];
  };

  // 7. Moms' Voices
  momsVoices: {
    title: string;
    subtitle: string;
    cursiveTag: string;
    testimonials: HomeTestimonial[];
    reviewsLinkText?: string;
    reviewsLinkUrl?: string;
  };

  // 8. Stats & Social Proof (Penultimate Section)
  stats: {
    momsCount: string;
    momsLabel: string;
    eventsCount: string;
    eventsLabel: string;
    communitiesCount: string;
    communitiesLabel: string;
    ratingCount: string;
    ratingLabel: string;
    cursiveTag: string;
  };

  // 9. Footer Accent
  footer: {
    cursiveQuote: string;
    copyrightText: string;
  };

  updatedAt?: unknown;
  updatedBy?: string;
}

export const DEFAULT_HOME_PAGE_CONTENT: HomePageContent = {
  hero: {
    slogan: 'Stronger Moms Brighter Communities',
    titleLead: 'Where Fitness',
    titleHighlight: 'Friendship',
    subtitle: 'Fitness, friendship and community for moms in every season of motherhood.',
    ctaPrimaryText: 'Join MFM →',
    ctaPrimaryLink: '/register',
    ctaSecondaryText: 'Explore Events',
    ctaSecondaryLink: '/events',
    trustBadge1: 'Real Connections',
    trustBadge2: 'Healthier Happier Moms',
    trustBadge3: 'Stronger Communities',
    heroImageUrl: '/assets/hero-images/001.jpeg',
    heroImages: [
      '/assets/hero-images/001.jpeg',
      '/assets/hero-images/002.JPG',
      '/assets/hero-images/003.jpg',
      '/assets/hero-images/004.JPG',
      '/assets/hero-images/005.jpeg',
      '/assets/hero-images/006.JPG',
      '/assets/hero-images/007.jpeg',
      '/assets/hero-images/008.JPG',
    ],
    slideDuration: 4,
    heroCursiveDoodle: "More than workouts We're a village ♡",
  },
  founder: {
    cardCursiveTag: 'A stronger happier you ♡',
    videoThumbnailUrl:
      '/images/founder-profile.jpg',
    videoDuration: '2:36',
    videoPlayText: 'PLAY VIDEO',
    videoEmbedUrl:
      '',
    headlineLead: 'Let Me Tell You About',
    headlineHighlight: 'MFM',
    paragraph1:
      "Hi, I'm the founder of Moms Fitness Mojo! MFM started from a simple belief — moms are stronger together. This community is about so much more than workouts. It's about finding your people, feeling your best, and creating a support system that lifts you up through every season of motherhood.",
    paragraph2: 'Watch the story behind MFM and what we do.',
    signatureCursive: 'Aina Rai',
    signatureRole: 'Founder, Moms Fitness Mojo',
    floatingSticker: 'Real Moms Real Friendship Real Change ♡',
  },
  whatWeDo: {
    title: 'What We Do',
    subtitle: 'Three ways we bring moms together for a healthier, happier, brighter life.',
    pillars: [
      {
        id: 'move',
        title: 'Move Together',
        description: 'Community that gets fit together—from group workouts, hikes to dance sessions, and play sports.',
        linkText: 'Get Moving →',
        linkUrl: '/events',
        imageUrl: 'https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=800&q=80',
        icon: 'dumbbell',
      },
      {
        id: 'connect',
        title: 'Connect Together',
        description: 'Coffee meetups, social events and real friendships.',
        linkText: 'Find Your People →',
        linkUrl: '/events',
        imageUrl: 'https://images.unsplash.com/photo-1543269865-cbf427effbad?auto=format&fit=crop&w=800&q=80',
        icon: 'coffee',
      },
      {
        id: 'grow',
        title: 'Grow Together',
        description: 'Motivation, encouragement and a community that lifts you up.',
        linkText: 'Be Part of Something Bigger →',
        linkUrl: '/register',
        imageUrl: 'https://images.unsplash.com/photo-1506126613408-eca07ce68773?auto=format&fit=crop&w=800&q=80',
        icon: 'sprout',
      },
    ],
  },
  upcomingEvents: {
    title: 'Upcoming at MFM',
    viewAllText: 'View All Events →',
    viewAllLink: '/events',
    fallbackEvents: [],
  },
  bringMfm: {
    cursiveTag: 'Different Cities Stronger Together ♡',
    title: 'Bring MFM to Your Area',
    subtitle: "Help us grow our community! Fill out the form below to let us know you're interested in starting an MFM group in your area.",
    buttonText: "I'm Interested →",
    bgImageUrl: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1200&q=80',
  },
  partners: {
    enabled: false, // Early phase: hidden until active sponsors are onboarded
    title: 'Our Community Partners',
    subtitle: 'Amazing brands that support and empower moms.',
    ctaText: 'Become a Sponsor',
    ctaLink: '/sponsors',
    bottomPrompt: 'Want to see your brand here? We partner with brands that believe in stronger, healthier, happier moms.',
    bottomCtaText: 'Go to Sponsor Page →',
    bottomCtaLink: '/sponsors',
    logos: [
      { id: 'lulu', name: 'Lululemon', textLabel: 'lululemon' },
      { id: 'stanley', name: 'Stanley', textLabel: 'STANLEY' },
      { id: 'thrive', name: 'Thrive Market', textLabel: 'THRIVE — MARKET —' },
      { id: 'momcozy', name: 'Momcozy', textLabel: 'momcozy' },
    ],
    featuredCards: [
      {
        id: 'fc-1',
        brand: 'STANLEY',
        title: 'Fueling Stronger Moms',
        imageUrl: 'https://images.unsplash.com/photo-1577705998148-6da4f3963bc8?auto=format&fit=crop&w=600&q=80',
        linkUrl: '/sponsors',
      },
      {
        id: 'fc-2',
        brand: 'LULULEMON',
        title: 'Good Moms Brighter Days',
        imageUrl: 'https://images.unsplash.com/photo-1518310383802-640c2de311b2?auto=format&fit=crop&w=600&q=80',
        linkUrl: '/sponsors',
      },
      {
        id: 'fc-3',
        brand: 'MOMCOZY',
        title: "Self care isn't selfish.",
        imageUrl: 'https://images.unsplash.com/photo-1555252333-9f8e92e65df9?auto=format&fit=crop&w=600&q=80',
        linkUrl: '/sponsors',
      },
    ],
  },
  momsVoices: {
    title: "Moms' Voices",
    subtitle: 'Real stories. Real connections. Real change.',
    cursiveTag: 'Stronger Moms Happier Futures ♡',
    reviewsLinkText: 'View All Reviews & Stories →',
    reviewsLinkUrl: '/mfmstories',
    testimonials: [],
  },
  stats: {
    momsCount: '2025',
    momsLabel: 'Year Started',
    eventsCount: '250+',
    eventsLabel: 'Active Members',
    communitiesCount: 'Locations',
    communitiesLabel: 'Short Hills, Millburn, Livingston, Summit, Springfield, Westfield, Maplewood and expanding',
    ratingCount: '5.0 ★',
    ratingLabel: 'Community Happiness Rating',
    cursiveTag: 'Every Mom. Every Season. Every Milestone ♡',
  },
  footer: {
    cursiveQuote: 'A Stronger, Brighter You Always ♡',
    copyrightText: '© 2026 Moms Fitness Mojo. All rights reserved.',
  },
};

const HOME_PAGE_DOC_REF = doc(db, 'site_content', 'home_page');

function deepMerge<T extends Record<string, unknown>>(target: T, source?: Record<string, unknown>): T {
  if (!source) return target;
  const output: Record<string, unknown> = { ...target };
  for (const key of Object.keys(source)) {
    const sourceVal = source[key];
    const targetVal = output[key];
    if (
      sourceVal &&
      typeof sourceVal === 'object' &&
      !Array.isArray(sourceVal) &&
      targetVal &&
      typeof targetVal === 'object' &&
      !Array.isArray(targetVal)
    ) {
      output[key] = deepMerge(targetVal as Record<string, unknown>, sourceVal as Record<string, unknown>);
    } else if (sourceVal !== undefined) {
      output[key] = sourceVal;
    }
  }
  return output as T;
}

const CACHE_KEY = 'mfm_cached_home_page_content_v4';

/**
 * Synchronously retrieves cached home page content from localStorage if available,
 * otherwise falls back to DEFAULT_HOME_PAGE_CONTENT.
 * This guarantees zero layout shift and no stock image flashes on initial paint.
 */
export function getCachedHomePageContent(): HomePageContent {
  if (typeof window === 'undefined') return DEFAULT_HOME_PAGE_CONTENT;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.hero && parsed.founder) {
        return deepMerge(DEFAULT_HOME_PAGE_CONTENT, parsed);
      }
    }
  } catch (err) {
    console.warn('⚠️ [HomeContentService] Could not read cached home content:', err);
  }
  return DEFAULT_HOME_PAGE_CONTENT;
}

/**
 * Persists the latest home page content into localStorage for instant synchronous loading on next refresh.
 */
export function setCachedHomePageContent(content: HomePageContent): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(content));
  } catch (err) {
    console.warn('⚠️ [HomeContentService] Could not cache home content:', err);
  }
}

/**
 * Fetch home page content from Firestore with default fallback
 */
export async function getHomePageContent(): Promise<HomePageContent> {
  try {
    const snap = await getDoc(HOME_PAGE_DOC_REF);
    if (snap.exists()) {
      const merged = deepMerge(DEFAULT_HOME_PAGE_CONTENT, snap.data());
      setCachedHomePageContent(merged);
      return merged;
    }
  } catch (err) {
    console.warn('⚠️ [HomeContentService] Failed to fetch home content:', err);
  }
  return getCachedHomePageContent();
}

/**
 * Subscribe to real-time changes to home page content
 */
export function subscribeToHomePageContent(
  callback: (content: HomePageContent) => void
): () => void {
  try {
    return onSnapshot(
      HOME_PAGE_DOC_REF,
      (snap) => {
        if (snap.exists()) {
          const merged = deepMerge(DEFAULT_HOME_PAGE_CONTENT, snap.data());
          setCachedHomePageContent(merged);
          callback(merged);
        } else {
          callback(DEFAULT_HOME_PAGE_CONTENT);
        }
      },
      (err) => {
        console.warn('⚠️ [HomeContentService] Snapshot error:', err);
        callback(getCachedHomePageContent());
      }
    );
  } catch (err) {
    console.warn('⚠️ [HomeContentService] Failed to subscribe:', err);
    callback(getCachedHomePageContent());
    return () => {};
  }
}

/**
 * Update home page content in Firestore (Admin only)
 */
export async function updateHomePageContent(
  content: Partial<HomePageContent>,
  userId?: string
): Promise<void> {
  await setDoc(
    HOME_PAGE_DOC_REF,
    {
      ...content,
      updatedAt: serverTimestamp(),
      ...(userId ? { updatedBy: userId } : {}),
    },
    { merge: true }
  );
}

/**
 * Reset home page content back to initial defaults
 */
export async function resetHomePageContent(userId?: string): Promise<void> {
  await setDoc(
    HOME_PAGE_DOC_REF,
    {
      ...DEFAULT_HOME_PAGE_CONTENT,
      updatedAt: serverTimestamp(),
      ...(userId ? { updatedBy: userId } : {}),
    }
  );
}
