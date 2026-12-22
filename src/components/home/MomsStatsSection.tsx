import React from 'react';
import { Heart, Calendar, MapPin, Star } from 'lucide-react';
import { HomePageContent } from '../../services/homeContentService';

interface MomsStatsSectionProps {
  content?: HomePageContent['stats'];
}

export const MomsStatsSection: React.FC<MomsStatsSectionProps> = ({ content }) => {
  const stats = content || {
    momsCount: '2025',
    momsLabel: 'Year Started',
    eventsCount: '250+',
    eventsLabel: 'Active Members',
    communitiesCount: 'Locations',
    communitiesLabel: 'Short Hills, Millburn, Livingston, Summit, Springfield, Westfield, Maplewood and expanding',
    ratingCount: '5.0 ★',
    ratingLabel: 'Community Happiness Rating',
    cursiveTag: 'Every Mom. Every Season. Every Milestone ♡',
  };

  return (
    <section className="py-10 sm:py-16 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative rounded-[2.5rem] bg-gradient-to-r from-[#FFF5F0] via-[#FFEFE8] to-[#FFF8F5] border border-[#F25129]/15 p-8 sm:p-12 shadow-sm overflow-hidden text-center">
          {/* Subtle Heart Graphic Watermark */}
          <div className="absolute -top-10 -right-10 w-48 h-48 opacity-10 pointer-events-none text-[#F25129]">
            <svg viewBox="0 0 24 24" className="w-full h-full fill-current">
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
            </svg>
          </div>

          {/* Top Floating Cursive Slogan */}
          <div className="mb-6 sm:mb-8 transform -rotate-1">
            <span className="font-['Caveat',cursive] text-2xl sm:text-3xl font-bold text-[#F25129] tracking-wide drop-shadow-xs">
              {stats.cursiveTag || 'Every Mom. Every Season. Every Milestone ♡'}
            </span>
          </div>

          {/* 4 Stats Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8 relative z-10 items-stretch">
            {/* Stat 1: Year Started */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/70 backdrop-blur-xs border border-white shadow-2xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-full bg-[#FFEFE8] text-[#F25129] mx-auto flex items-center justify-center mb-3">
                  <Heart className="w-5 h-5 fill-current" />
                </div>
                <div className="font-['Playfair_Display',serif] text-3xl sm:text-4xl lg:text-5xl font-black text-[#F25129] leading-tight">
                  {stats.momsCount}
                </div>
              </div>
              <p className="text-xs sm:text-sm font-bold text-slate-700 mt-2">
                {stats.momsLabel}
              </p>
            </div>

            {/* Stat 2: Active Members */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/70 backdrop-blur-xs border border-white shadow-2xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-full bg-[#FFEFE8] text-[#F25129] mx-auto flex items-center justify-center mb-3">
                  <Calendar className="w-5 h-5" />
                </div>
                <div className="font-['Playfair_Display',serif] text-3xl sm:text-4xl lg:text-5xl font-black text-slate-900 leading-tight">
                  {stats.eventsCount}
                </div>
              </div>
              <p className="text-xs sm:text-sm font-bold text-slate-700 mt-2">
                {stats.eventsLabel}
              </p>
            </div>

            {/* Stat 3: Current Locations */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/70 backdrop-blur-xs border border-white shadow-2xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-full bg-[#FFEFE8] text-[#F25129] mx-auto flex items-center justify-center mb-3">
                  <MapPin className="w-5 h-5" />
                </div>
                <div className="font-['Playfair_Display',serif] text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 leading-tight">
                  {stats.communitiesCount}
                </div>
              </div>
              <p className="text-[11px] sm:text-xs font-semibold text-slate-700 mt-2 leading-relaxed">
                {stats.communitiesLabel}
              </p>
            </div>

            {/* Stat 4: Community Rating */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/70 backdrop-blur-xs border border-white shadow-2xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-full bg-[#FFEFE8] text-[#F25129] mx-auto flex items-center justify-center mb-3">
                  <Star className="w-5 h-5 fill-current" />
                </div>
                <div className="font-['Playfair_Display',serif] text-3xl sm:text-4xl lg:text-5xl font-black text-[#F25129] leading-tight">
                  {stats.ratingCount}
                </div>
              </div>
              <p className="text-xs sm:text-sm font-bold text-slate-700 mt-2">
                {stats.ratingLabel}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
