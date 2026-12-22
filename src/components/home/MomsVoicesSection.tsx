import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { HomePageContent } from '../../services/homeContentService';
import { useTestimonials } from '../../hooks/useTestimonials';

interface MomsVoicesSectionProps {
  content: HomePageContent['momsVoices'];
}

function getInitials(name?: string) {
  if (!name) return 'MM';
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() || '').join('') || 'MM';
}

export const MomsVoicesSection: React.FC<MomsVoicesSectionProps> = ({ content }) => {
  const [currentIndex, setCurrentIndex] = useState(0);

  // Fetch real published stories from MFM Stories (Firestore 'testimonials' collection)
  const { testimonials: liveStories } = useTestimonials({
    statuses: ['published'],
    limit: 12,
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });

  const testimonials = React.useMemo(() => {
    if (liveStories && liveStories.length > 0) {
      return liveStories.map((t) => ({
        id: t.id,
        quote: t.quote,
        author: t.displayName || 'MFM Member',
        location: (t as any).location || t.toneLabel || 'Community Mom',
        avatarUrl: (t as any).userAvatar || (t as any).avatarUrl || '',
        rating: t.rating || 5,
      }));
    }
    return [];
  }, [liveStories]);

  const handlePrev = () => {
    if (testimonials.length <= 3) return;
    setCurrentIndex((prev) => (prev === 0 ? Math.max(0, testimonials.length - 1) : prev - 1));
  };

  const handleNext = () => {
    if (testimonials.length <= 3) return;
    setCurrentIndex((prev) => (prev >= testimonials.length - 1 ? 0 : prev + 1));
  };

  const displayTestimonials = React.useMemo(() => {
    if (testimonials.length <= 3) return testimonials;
    const list = [];
    for (let i = 0; i < 3; i++) {
      list.push(testimonials[(currentIndex + i) % testimonials.length]);
    }
    return list;
  }, [testimonials, currentIndex]);

  return (
    <section className="py-14 sm:py-20 bg-[#FAF8F5]/80 border-t border-[#F25129]/10 relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-12">
          <h2 className="font-['Playfair_Display',serif] text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            {content.title || "Moms' Voices"}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 font-normal">
            {content.subtitle || "Real stories. Real connections. Real change."}
          </p>
        </div>

        {testimonials.length === 0 ? (
          <div className="text-center py-12 px-6 bg-white rounded-3xl border border-slate-200/80 shadow-xs max-w-lg mx-auto">
            <p className="font-['Caveat',cursive] text-2xl font-bold text-[#F25129] mb-2">
              Every Mom Has a Story ♡
            </p>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-4">
              Be the first mom to share your fitness journey, friendships made, and moments of strength with Moms Fitness Mojo.
            </p>
            <Link
              to="/share-your-story"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#F25129] text-white font-bold text-xs shadow-sm hover:bg-[#E0451F] transition-all"
            >
              Share Your Story →
            </Link>
          </div>
        ) : (
          /* Testimonials Carousel Container with Left/Right Chevrons */
          <div className="relative flex items-center justify-center gap-2 sm:gap-4">
            {/* Left Arrow (only if more than 3 stories) */}
            {testimonials.length > 3 && (
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous Testimonials"
                className="hidden sm:flex w-9 h-9 rounded-full bg-white border border-slate-200 text-slate-600 items-center justify-center shadow-xs hover:bg-[#FFEFE8] hover:text-[#F25129] transition-colors flex-shrink-0"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            {/* Cards Grid */}
            <div
              className={`flex-1 grid gap-4 sm:gap-6 ${
                testimonials.length === 1
                  ? 'grid-cols-1 max-w-md mx-auto'
                  : testimonials.length === 2
                  ? 'grid-cols-1 md:grid-cols-2 max-w-3xl mx-auto'
                  : 'grid-cols-1 md:grid-cols-3'
              }`}
            >
              {displayTestimonials.map((item) => (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between text-left"
                >
                  <div>
                    {/* Rating Stars */}
                    <div className="flex items-center gap-0.5 mb-2.5">
                      {Array.from({ length: item.rating || 5 }).map((_, i) => (
                        <Star key={i} className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      ))}
                    </div>

                    {/* Quote */}
                    <p className="text-xs sm:text-sm text-slate-700 font-normal leading-relaxed italic line-clamp-4">
                      "{item.quote}"
                    </p>
                  </div>

                  {/* Author Info */}
                  <div className="flex items-center gap-3 mt-4 pt-3.5 border-t border-slate-100">
                    {item.avatarUrl ? (
                      <img
                        src={item.avatarUrl}
                        alt={item.author}
                        className="w-9 h-9 rounded-full object-cover ring-2 ring-[#FFEFE8] flex-shrink-0"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#F25129] to-[#FF8C66] text-white font-bold text-xs flex items-center justify-center ring-2 ring-[#FFEFE8] shrink-0 shadow-2xs">
                        {getInitials(item.author)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h4 className="font-bold text-xs text-slate-900 leading-snug truncate">
                        {item.author}
                      </h4>
                      <span className="text-[11px] text-slate-400 block truncate">
                        {item.location}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Right Arrow (only if more than 3 stories) */}
            {testimonials.length > 3 && (
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next Testimonials"
                className="hidden sm:flex w-9 h-9 rounded-full bg-white border border-slate-200 text-slate-600 items-center justify-center shadow-xs hover:bg-[#FFEFE8] hover:text-[#F25129] transition-colors flex-shrink-0"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        )}

        {/* Bottom Row: Reviews Page Link & Slanted Cursive Sticker */}
        <div className="mt-8 sm:mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 px-2 sm:px-4">
          <Link
            to={content.reviewsLinkUrl || '/mfmstories'}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-white border border-[#F25129]/30 text-[#F25129] font-bold text-xs sm:text-sm shadow-xs hover:bg-[#F25129] hover:text-white hover:shadow-md hover:-translate-y-0.5 transition-all group"
          >
            <span>{content.reviewsLinkText || 'View All Reviews & Stories →'}</span>
          </Link>

          <span className="font-['Caveat',cursive] text-lg sm:text-xl font-bold text-[#F25129] transform rotate-3 drop-shadow-xs">
            {content.cursiveTag}
          </span>
        </div>
      </div>
    </section>
  );
};
