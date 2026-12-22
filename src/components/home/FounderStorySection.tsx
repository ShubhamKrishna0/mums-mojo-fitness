import React, { useState } from 'react';
import { Play, X } from 'lucide-react';
import { HomePageContent } from '../../services/homeContentService';
import { StorageImage } from '../ui/StorageImage';

interface FounderStorySectionProps {
  content: HomePageContent['founder'];
}

export const FounderStorySection: React.FC<FounderStorySectionProps> = ({ content }) => {
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);

  return (
    <section className="py-12 sm:py-16 bg-[#FFF9F6]/80 border-y border-[#F25129]/10 relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
          {/* Left Column: Video Spotlight Card */}
          <div className="lg:col-span-5 relative">
            {/* Top Floating Handwriting Note */}
            <div className="absolute -top-6 left-4 z-20 pointer-events-none transform -rotate-3">
              <span className="font-['Caveat',cursive] text-xl sm:text-2xl font-bold text-[#F25129] tracking-wide drop-shadow-xs">
                {content.cardCursiveTag}
              </span>
            </div>

            {/* Video Thumbnail Card */}
            <div
              onClick={() => setIsVideoModalOpen(true)}
              className="group cursor-pointer relative rounded-[2rem] overflow-hidden shadow-xl border-4 border-white bg-slate-900 aspect-[16/11] sm:aspect-[4/3] transition-all hover:shadow-2xl"
            >
              <StorageImage
                src={content.videoThumbnailUrl}
                size="large"
                alt="Aina Rai - Founder of Moms Fitness Mojo"
                className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                eager
                fallbackSrc="/images/founder-profile.jpg"
              />

              {/* Dark Vignette Overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-black/10 group-hover:bg-black/30 transition-colors" />

              {/* Center Play Button */}
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white/25 backdrop-blur-md border-2 border-white flex items-center justify-center text-white shadow-lg group-hover:scale-110 group-hover:bg-[#F25129] transition-all">
                  <Play className="w-6 h-6 fill-current ml-1" />
                </div>
              </div>

              {/* Bottom Video Badges */}
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-white text-xs font-bold tracking-wider">
                <span className="px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-xs font-mono text-[11px]">
                  {content.videoDuration}
                </span>
                <span className="uppercase text-[11px] tracking-widest drop-shadow-sm group-hover:text-[#FFC107] transition-colors">
                  {content.videoPlayText}
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Founder Letter & Editorial Content */}
          <div className="lg:col-span-7 space-y-5 text-left relative">
            {/* Slanted Floating Sticker on Right */}
            <div className="hidden sm:block absolute -top-4 right-0 z-10 pointer-events-none transform rotate-3">
              <span className="font-['Caveat',cursive] text-lg sm:text-xl font-bold text-[#F25129] tracking-wide drop-shadow-xs">
                {content.floatingSticker}
              </span>
            </div>

            {/* Headline */}
            <h2 className="font-['Playfair_Display',serif] text-3xl sm:text-4xl font-bold text-slate-900 leading-tight">
              {content.headlineLead}{' '}
              <span className="text-[#F25129]">{content.headlineHighlight}</span>
            </h2>

            {/* Paragraph 1 */}
            <p className="text-sm sm:text-base text-slate-700 leading-relaxed font-normal">
              {content.paragraph1}
            </p>

            {/* Paragraph 2 */}
            <p className="text-sm sm:text-base text-slate-700 leading-relaxed font-normal">
              {content.paragraph2}
            </p>

            {/* Signature Block */}
            <div className="pt-3 flex flex-col items-start">
              <div className="font-['Caveat',cursive] text-3xl sm:text-4xl text-slate-800 font-bold leading-none transform -rotate-1">
                {content.signatureCursive}
              </div>
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mt-1">
                {content.signatureRole}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Video Modal */}
      {isVideoModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-fadeIn">
          <div className="relative w-full max-w-3xl bg-black rounded-2xl overflow-hidden shadow-2xl border border-white/20">
            <button
              onClick={() => setIsVideoModalOpen(false)}
              className="absolute top-3 right-3 z-10 p-2 rounded-full bg-black/60 text-white hover:bg-black/90 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="relative aspect-video w-full">
              {content.videoEmbedUrl ? (
                content.videoEmbedUrl.includes('youtube.com') ||
                content.videoEmbedUrl.includes('youtu.be') ||
                content.videoEmbedUrl.includes('vimeo.com') ? (
                  <iframe
                    src={
                      content.videoEmbedUrl.includes('?')
                        ? `${content.videoEmbedUrl}&autoplay=1`
                        : `${content.videoEmbedUrl}?autoplay=1`
                    }
                    title="Founder Video"
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <video
                    src={content.videoEmbedUrl}
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain bg-black"
                  />
                )
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-white p-6 text-center space-y-3">
                  <Play className="w-12 h-12 text-[#F25129]" />
                  <p className="text-sm text-slate-300">
                    Founder story video is scheduled for release. Check back soon!
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
