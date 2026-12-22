import React, { useCallback, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { useAuth } from '../contexts/AuthContext';
import { useEvents } from '../hooks/useEvents';
import { SEO_CONFIG } from '../config/seo';
import { logAnalyticsEvent } from '../services/analyticsService';
import {
  HomePageContent,
  DEFAULT_HOME_PAGE_CONTENT,
  getCachedHomePageContent,
  subscribeToHomePageContent,
} from '../services/homeContentService';
import { HomeHero } from '../components/home/HomeHero';
import { FounderStorySection } from '../components/home/FounderStorySection';
import { WhatWeDoSection } from '../components/home/WhatWeDoSection';
import { UpcomingEventsHomeSection } from '../components/home/UpcomingEventsHomeSection';
import { BringMfmAndPartnersSection } from '../components/home/BringMfmAndPartnersSection';
import { MomsStatsSection } from '../components/home/MomsStatsSection';
import { MomsVoicesSection } from '../components/home/MomsVoicesSection';
import { JoinCommunitySection } from '../components/home/JoinCommunitySection';

const isBrowser = typeof window !== 'undefined';

const HelmetWrapper: React.FC<React.PropsWithChildren> = ({ children }) => {
  if (!isBrowser) return <>{children}</>;
  return <Helmet>{children}</Helmet>;
};

const Home: React.FC = () => {
  const { currentUser } = useAuth();
  const [content, setContent] = useState<HomePageContent>(getCachedHomePageContent);

  // Subscribe to real-time home page content from Firestore
  useEffect(() => {
    const unsubscribe = subscribeToHomePageContent((newContent) => {
      setContent(newContent);
    });
    return () => unsubscribe();
  }, []);

  // Fetch live upcoming events for Section 4
  const { upcomingEvents, loading: eventsLoading } = useEvents();

  const trackCta = useCallback(
    (label: string, destination: string) => {
      logAnalyticsEvent({
        eventType: 'cta_click',
        page: '/',
        userId: currentUser?.id,
        userType: currentUser?.role || (currentUser ? 'member' : 'guest'),
        metadata: {
          label,
          section: 'home',
          destination,
          action: 'cta_click',
          source: 'home',
        },
      });
    },
    [currentUser]
  );

  return (
    <div className="relative min-h-screen bg-white">
      <HelmetWrapper>
        <title>Moms Fitness Mojo | Where Fitness Meets Friendship</title>
        <meta
          name="description"
          content="Fitness, friendship and community for moms in every season of motherhood. Join outdoor workouts, coffee meetups, and local events."
        />
        <link rel="canonical" href={SEO_CONFIG.baseUrl} />

        {/* Open Graph */}
        <meta property="og:type" content="website" />
        <meta
          property="og:title"
          content="Moms Fitness Mojo | Where Fitness Meets Friendship"
        />
        <meta
          property="og:description"
          content="Fitness, friendship and community for moms in every season of motherhood. Join our supportive village for workouts, social coffee meetups, and wellness."
        />
        <meta property="og:url" content={SEO_CONFIG.baseUrl} />
        <meta property="og:image" content={content.hero.heroImageUrl} />
      </HelmetWrapper>

      {/* 1. Hero Section */}
      <HomeHero content={content.hero} onCtaClick={trackCta} />

      {/* 2. Founder Story Spotlight */}
      <FounderStorySection content={content.founder} />

      {/* 3. What We Do (3 Pillars) */}
      <WhatWeDoSection content={content.whatWeDo} />

      {/* 4. Upcoming at MFM (Live Events) */}
      <UpcomingEventsHomeSection
        content={content.upcomingEvents}
        events={upcomingEvents}
        loading={eventsLoading}
      />

      {/* 5. Bring MFM to Your Area (Form) + Community Partners (Logos & Cards) */}
      <BringMfmAndPartnersSection
        bringMfmContent={content.bringMfm}
        partnersContent={content.partners}
      />

      {/* 6. Moms' Stats & Community Count (Penultimate Row) */}
      <MomsStatsSection content={content.stats} />

      {/* 7. Moms' Voices (Testimonials) */}
      <MomsVoicesSection content={content.momsVoices} />

      {/* 8. Join Community Conversion Invitation */}
      <JoinCommunitySection onCtaClick={trackCta} />
    </div>
  );
};

export default Home;
