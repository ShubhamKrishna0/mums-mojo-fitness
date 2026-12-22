import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Users, Heart, Sun, ChevronLeft, ChevronRight } from 'lucide-react';
import { HomePageContent } from '../../services/homeContentService';
import { useAuth } from '../../contexts/AuthContext';
import { StorageImage } from '../ui/StorageImage';

interface HomeHeroProps {
  content: HomePageContent['hero'];
  onCtaClick?: (label: string, destination: string) => void;
}

export const HomeHero: React.FC<HomeHeroProps> = ({ content, onCtaClick }) => {
  const { currentUser } = useAuth();
  // Slides array from content.heroImages or fallback to heroImageUrl
  const slides = React.useMemo(() => {
    if (Array.isArray(content.heroImages) && content.heroImages.length > 0) {
      return content.heroImages.filter((url) => typeof url === 'string' && url.trim().length > 0);
    }
    return [content.heroImageUrl];
  }, [content.heroImages, content.heroImageUrl]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  // Auto-slide effect
  useEffect(() => {
    if (slides.length <= 1 || isPaused) return;

    const duration = (content.slideDuration || 4) * 1000;
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % slides.length);
    }, duration);

    return () => clearInterval(timer);
  }, [slides.length, isPaused, content.slideDuration]);

  // Keep index in bounds if slides change
  useEffect(() => {
    if (currentIndex >= slides.length) {
      setCurrentIndex(0);
    }
  }, [slides.length, currentIndex]);

  const handlePrev = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setCurrentIndex((prev) => (prev === 0 ? slides.length - 1 : prev - 1));
  };

  const handleNext = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setCurrentIndex((prev) => (prev + 1) % slides.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartX.current - touchEndX;
    if (Math.abs(diff) > 40) {
      if (diff > 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
    touchStartX.current = null;
  };

  return (
    <section className="relative overflow-hidden pt-8 sm:pt-14 pb-14 sm:pb-20 bg-gradient-to-b from-[#FFF5F0] via-[#FFF9F6] to-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Column: Headlines & CTAs */}
          <div className="lg:col-span-6 space-y-6 sm:space-y-7 text-left">
            {/* Top Cursive Slogan */}
            <div className="inline-block transform -rotate-2">
              <span className="font-['Caveat',cursive] text-2xl sm:text-3xl font-bold text-[#F25129] tracking-wide">
                {content.slogan}
              </span>
            </div>

            {/* Bold Display Headline */}
            <h1 className="font-['Playfair_Display',serif] text-4xl sm:text-5xl lg:text-6xl font-black text-slate-900 leading-[1.08] tracking-tight">
              {content.titleLead}{' '}
              <span className="block sm:inline">
                Meets{' '}
                <span className="text-[#F25129] italic font-bold">
                  {content.titleHighlight}
                </span>
              </span>
            </h1>

            {/* Subtitle */}
            <p className="text-base sm:text-lg text-slate-600 font-normal leading-relaxed max-w-xl">
              {content.subtitle}
            </p>

            {/* CTA Buttons: members are already in, so they get Explore Events instead of Join */}
            <div className="flex flex-wrap items-center gap-3.5 sm:gap-4 pt-1">
              {currentUser ? (
                <>
                  <Link
                    to={content.ctaSecondaryLink}
                    onClick={() => onCtaClick?.('Explore Events', content.ctaSecondaryLink)}
                    className="inline-flex items-center justify-center px-7 sm:px-8 py-3.5 rounded-full bg-[#F25129] text-white font-bold text-sm sm:text-base shadow-lg shadow-[#F25129]/25 hover:shadow-xl hover:bg-[#E0451F] hover:-translate-y-0.5 active:translate-y-0 transition-all group"
                  >
                    <span>{content.ctaSecondaryText}</span>
                  </Link>

                  <Link
                    to="/profile"
                    onClick={() => onCtaClick?.('My Profile', '/profile')}
                    className="inline-flex items-center justify-center px-7 sm:px-8 py-3.5 rounded-full border-2 border-[#F25129] text-[#F25129] bg-white/80 backdrop-blur-xs font-bold text-sm sm:text-base hover:bg-[#F25129]/5 hover:-translate-y-0.5 active:translate-y-0 transition-all"
                  >
                    <span>My Profile</span>
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    to={content.ctaPrimaryLink}
                    onClick={() => onCtaClick?.('Join MFM', content.ctaPrimaryLink)}
                    className="inline-flex items-center justify-center px-7 sm:px-8 py-3.5 rounded-full bg-[#F25129] text-white font-bold text-sm sm:text-base shadow-lg shadow-[#F25129]/25 hover:shadow-xl hover:bg-[#E0451F] hover:-translate-y-0.5 active:translate-y-0 transition-all group"
                  >
                    <span>{content.ctaPrimaryText}</span>
                  </Link>

                  <Link
                    to={content.ctaSecondaryLink}
                    onClick={() => onCtaClick?.('Explore Events', content.ctaSecondaryLink)}
                    className="inline-flex items-center justify-center px-7 sm:px-8 py-3.5 rounded-full border-2 border-[#F25129] text-[#F25129] bg-white/80 backdrop-blur-xs font-bold text-sm sm:text-base hover:bg-[#F25129]/5 hover:-translate-y-0.5 active:translate-y-0 transition-all"
                  >
                    <span>{content.ctaSecondaryText}</span>
                  </Link>
                </>
              )}
            </div>

            {/* Trust Badges - aligned in single line */}
            <div className="pt-4 border-t border-[#F25129]/15 flex items-center gap-3 sm:gap-4 md:gap-5 xl:gap-6 flex-nowrap overflow-x-auto sm:overflow-visible text-xs sm:text-xs md:text-sm font-semibold text-slate-600 pb-1 sm:pb-0">
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 whitespace-nowrap">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#FFEFE8] text-[#F25129] flex items-center justify-center flex-shrink-0">
                  <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
                <span>{content.trustBadge1}</span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 whitespace-nowrap">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#FFEFE8] text-[#F25129] flex items-center justify-center flex-shrink-0">
                  <Heart className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
                <span>{content.trustBadge2}</span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 whitespace-nowrap">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#FFEFE8] text-[#F25129] flex items-center justify-center flex-shrink-0">
                  <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
                <span>{content.trustBadge3}</span>
              </div>
            </div>
          </div>

          {/* Right Column: Hero Photo Carousel & Cursive Doodles */}
          <div className="lg:col-span-6 relative">
            {/* Top Right Floating Cursive Note */}
            <div className="absolute -top-6 sm:-top-8 right-2 sm:right-6 z-20 pointer-events-none transform rotate-3">
              <span className="font-['Caveat',cursive] text-xl sm:text-2xl font-bold text-[#F25129] tracking-wide drop-shadow-xs">
                {content.heroCursiveDoodle}
              </span>
            </div>

            {/* Main Visual Carousel Card */}
            <div
              className="relative rounded-[2rem] sm:rounded-[2.5rem] overflow-hidden shadow-2xl border-4 border-white bg-slate-900 aspect-[4/3] sm:aspect-[16/11] group select-none"
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              {/* Slides Container */}
              {slides.map((url, idx) => {
                const isActive = idx === currentIndex;
                return (
                  <div
                    key={`${url}-${idx}`}
                    className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
                      isActive ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
                    }`}
                  >
                    <StorageImage
                      src={url}
                      size="large"
                      alt={`Moms Fitness Mojo Community - slide ${idx + 1}`}
                      className="w-full h-full object-cover object-center"
                      eager={idx === 0}
                      fallbackSrc="/assets/hero-images/001.jpeg"
                    />
                  </div>
                );
              })}

              {/* Subtle Warm Gradient Overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10 z-20 pointer-events-none" />

              {/* Navigation Chevrons (visible on hover or focus) */}
              {slides.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="Previous slide"
                    className="absolute left-3 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center backdrop-blur-xs transition-all opacity-0 group-hover:opacity-100 hover:scale-105 active:scale-95 shadow-md"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="Next slide"
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center backdrop-blur-xs transition-all opacity-0 group-hover:opacity-100 hover:scale-105 active:scale-95 shadow-md"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}

              {/* Pagination Dots */}
              {slides.length > 1 && (
                <div className="absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/30 backdrop-blur-xs">
                  {slides.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setCurrentIndex(idx)}
                      aria-label={`Go to slide ${idx + 1}`}
                      className={`h-2 rounded-full transition-all duration-300 ${
                        idx === currentIndex
                          ? 'w-6 bg-[#F25129] shadow-xs'
                          : 'w-2 bg-white/70 hover:bg-white'
                      }`}
                    />
                  ))}
                </div>
              )}

              {/* Hand-drawn white heart doodle in bottom right */}
              <div className="absolute bottom-3 right-4 z-20 text-white/90 drop-shadow-md pointer-events-none transform rotate-12">
                <svg className="w-7 h-7 sm:w-8 sm:h-8 stroke-current fill-transparent stroke-2" viewBox="0 0 24 24">
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                </svg>
              </div>
            </div>

            {/* Link to Photo Gallery Page */}
            <div className="mt-3 text-center sm:text-right pr-2">
              <Link
                to="/media"
                onClick={() => onCtaClick?.('View Picture Gallery', '/media')}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#F25129] hover:text-[#E0451F] hover:translate-x-1 transition-all group"
              >
                <span>View Picture Gallery</span>
                <span className="text-base leading-none transition-transform group-hover:translate-x-1">→</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

