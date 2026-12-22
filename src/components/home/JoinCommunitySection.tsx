import React from 'react';
import { Link } from 'react-router-dom';
import { Heart, Sparkles, ArrowRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

interface JoinCommunitySectionProps {
  onCtaClick?: (label: string, destination: string) => void;
}

export const JoinCommunitySection: React.FC<JoinCommunitySectionProps> = ({ onCtaClick }) => {
  const { currentUser } = useAuth();
  return (
    <section className="py-14 sm:py-20 bg-gradient-to-b from-white via-[#FFF7F4] to-[#FFEFE8] border-t border-[#F25129]/15 relative overflow-hidden text-center">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Top Floating Cursive Sticker */}
        <div className="inline-block transform -rotate-2 mb-4">
          <span className="font-['Caveat',cursive] text-2xl sm:text-3xl font-bold text-[#F25129] tracking-wide drop-shadow-xs">
            You don't have to do motherhood alone ♡
          </span>
        </div>

        {/* Big Display Headline */}
        <h2 className="font-['Playfair_Display',serif] text-3xl sm:text-5xl font-black text-slate-900 leading-tight">
          Ready to Find Your <span className="text-[#F25129]">Mojo</span> & Your Village?
        </h2>

        {/* Subtitle */}
        <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto mt-4 leading-relaxed font-normal">
          Join thousands of local moms discovering fitness, friendship, and authentic support through Moms Fitness Mojo. No judgment. No expectations. Just real moms moving together.
        </p>

        {/* CTAs */}
        <div className="flex flex-wrap items-center justify-center gap-4 pt-8">
          {/* Members are already in the community */}
          {!currentUser && (
            <Link
              to="/register"
              onClick={() => onCtaClick?.('Join Village Bottom CTA', '/register')}
              className="inline-flex items-center gap-2 px-8 py-4 rounded-full bg-[#F25129] text-white font-bold text-sm sm:text-base shadow-xl shadow-[#F25129]/30 hover:bg-[#E0451F] hover:shadow-2xl hover:-translate-y-0.5 active:translate-y-0 transition-all group"
            >
              <span>Join the Community ♡</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </Link>
          )}

          <Link
            to="/events"
            onClick={() => onCtaClick?.('Explore Events Bottom CTA', '/events')}
            className="inline-flex items-center gap-2 px-7 py-4 rounded-full border-2 border-[#F25129] text-[#F25129] bg-white font-bold text-sm sm:text-base hover:bg-[#F25129]/5 hover:-translate-y-0.5 active:translate-y-0 transition-all shadow-sm"
          >
            <span>Explore Upcoming Events</span>
          </Link>
        </div>

        {/* Micro Trust Pills — removed the "100% Free Member Community" claim:
            this is not a 100% free community (some events are paid) */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-slate-500">
          <span className="flex items-center gap-1.5">
            <Heart className="w-3.5 h-3.5 text-[#F25129] fill-current" />
            Supportive Member Community
          </span>
          <span>•</span>
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            Exclusive Partner Perks & Giveaways
          </span>
          <span>•</span>
          <span>All Fitness Levels Welcome</span>
        </div>
      </div>
    </section>
  );
};
