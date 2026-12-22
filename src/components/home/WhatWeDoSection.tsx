import React from 'react';
import { Link } from 'react-router-dom';
import { Dumbbell, Coffee, Sprout, Heart, Users } from 'lucide-react';
import { HomePageContent, PillarItem } from '../../services/homeContentService';
import { StorageImage } from '../ui/StorageImage';

interface WhatWeDoSectionProps {
  content: HomePageContent['whatWeDo'];
}

export const WhatWeDoSection: React.FC<WhatWeDoSectionProps> = ({ content }) => {
  const getIcon = (iconName: PillarItem['icon']) => {
    switch (iconName) {
      case 'dumbbell':
        return <Dumbbell className="w-5 h-5" />;
      case 'coffee':
        return <Coffee className="w-5 h-5" />;
      case 'sprout':
        return <Sprout className="w-5 h-5" />;
      case 'heart':
        return <Heart className="w-5 h-5" />;
      default:
        return <Users className="w-5 h-5" />;
    }
  };

  return (
    <section className="py-14 sm:py-20 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-14">
          <h2 className="font-['Playfair_Display',serif] text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            {content.title}
          </h2>
          <p className="text-sm sm:text-base text-slate-500 mt-2 font-normal">
            {content.subtitle}
          </p>
        </div>

        {/* 3 Pillar Cards Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">
          {content.pillars.map((pillar) => (
            <div
              key={pillar.id}
              className="group bg-white rounded-3xl border border-slate-200/90 shadow-xs hover:shadow-lg transition-all duration-300 overflow-hidden flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch"
            >
              {/* Photo Half */}
              <div className="w-full sm:w-2/5 lg:w-full xl:w-2/5 h-48 sm:h-auto lg:h-48 xl:h-auto relative overflow-hidden bg-slate-100 flex-shrink-0">
                <StorageImage
                  src={pillar.imageUrl}
                  size="medium"
                  alt={pillar.title}
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                  fallbackSrc="https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=800&q=80"
                />
              </div>

              {/* Text & Action Half */}
              <div className="p-5 sm:p-6 lg:p-5 xl:p-6 flex flex-col justify-between flex-1 text-left">
                <div>
                  {/* Pink Circle Icon Badge */}
                  <div className="w-10 h-10 rounded-full bg-[#FFEFE8] text-[#F25129] flex items-center justify-center mb-3">
                    {getIcon(pillar.icon)}
                  </div>

                  {/* Title */}
                  <h3 className="font-bold text-lg text-slate-900 mb-1.5 leading-snug">
                    {pillar.title}
                  </h3>

                  {/* Description */}
                  <p className="text-xs sm:text-sm text-slate-600 font-normal leading-relaxed">
                    {pillar.description}
                  </p>
                </div>

                {/* Arrow Link */}
                <div className="pt-4 mt-2">
                  <Link
                    to={pillar.linkUrl}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#F25129] group-hover:text-[#E0451F] group-hover:translate-x-1 transition-all"
                  >
                    <span>{pillar.linkText}</span>
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
