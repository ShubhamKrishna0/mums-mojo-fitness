import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Sparkles, Users, Zap, Heart, CheckCircle2 } from 'lucide-react';
import { TicketTheme } from './ticketThemes';
import { buzz } from './ticketUtils';

interface DailyEventBannerProps {
  theme?: TicketTheme;
  className?: string;
}

const HIGHLIGHT_MESSAGES = [
  {
    tag: 'COMMUNITY SPIRIT',
    title: 'Sweat, Smile & Connect',
    subtitle: 'A warm, uplifting space for every fitness level',
    icon: Users,
  },
  {
    tag: 'HIGH MOJO ENERGY',
    title: 'Move at Your Own Pace',
    subtitle: 'Invigorating workouts led with encouragement',
    icon: Zap,
  },
  {
    tag: 'EMPOWERMENT',
    title: 'Feel Strong & Recharged',
    subtitle: 'Leave energized with renewed strength & joy',
    icon: Sparkles,
  },
  {
    tag: 'FRIENDSHIP & FUN',
    title: 'Stronger Together',
    subtitle: 'Celebrate personal wins with supportive moms',
    icon: Heart,
  },
];

export const DailyEventBanner: React.FC<DailyEventBannerProps> = ({
  theme,
  className = '',
}) => {
  const reduceMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [tapKey, setTapKey] = useState(0);

  // Cycle highlights smoothly
  React.useEffect(() => {
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % HIGHLIGHT_MESSAGES.length);
    }, 3800);
    return () => clearInterval(timer);
  }, []);

  const handleTap = () => {
    setTapKey((k) => k + 1);
    setActiveIndex((prev) => (prev + 1) % HIGHLIGHT_MESSAGES.length);
    buzz([15, 25]);
  };

  const isGolden = theme?.id === 'golden_vip';
  const isHoliday = theme?.id === 'holiday_envelope';

  // Theme-tailored styles
  const containerStyle = useMemo(() => {
    if (isGolden) {
      return {
        background: 'linear-gradient(135deg, rgba(28, 26, 23, 0.75) 0%, rgba(14, 13, 11, 0.85) 100%)',
        borderColor: 'rgba(217, 178, 95, 0.35)',
        boxShadow: 'inset 0 1px 1px rgba(255, 255, 255, 0.08), 0 8px 24px rgba(0, 0, 0, 0.4)',
      };
    }
    if (isHoliday) {
      return {
        background: 'linear-gradient(135deg, rgba(14, 46, 32, 0.7) 0%, rgba(6, 28, 19, 0.85) 100%)',
        borderColor: 'rgba(232, 194, 106, 0.3)',
        boxShadow: 'inset 0 1px 1px rgba(255, 255, 255, 0.08), 0 8px 24px rgba(6, 28, 19, 0.4)',
      };
    }
    return {
      background: 'linear-gradient(135deg, rgba(242, 81, 41, 0.22) 0%, rgba(142, 42, 18, 0.35) 100%)',
      borderColor: 'rgba(255, 209, 102, 0.3)',
      boxShadow: 'inset 0 1px 1px rgba(255, 255, 255, 0.1), 0 8px 24px rgba(142, 42, 18, 0.3)',
    };
  }, [isGolden, isHoliday]);

  const accentColor = isGolden ? '#d9b25f' : isHoliday ? '#e8c26a' : '#FFD166';
  const tagColor = isGolden ? '#f3d88e' : isHoliday ? '#f2f7ef' : '#FFE3A1';

  const current = HIGHLIGHT_MESSAGES[activeIndex];
  const Icon = current.icon;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleTap}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleTap();
        }
      }}
      aria-label="Community event perk spotlight. Tap to see more."
      className={`relative w-full rounded-2xl border p-3.5 sm:p-4 select-none cursor-pointer overflow-hidden transition-all duration-300 hover:border-amber-300/50 active:scale-[0.99] group ${className}`}
      style={containerStyle}
    >
      {/* Background Ambient Wave Glow */}
      <motion.div
        aria-hidden
        animate={
          reduceMotion
            ? undefined
            : {
                opacity: [0.15, 0.35, 0.15],
                scale: [0.95, 1.05, 0.95],
              }
        }
        transition={{ duration: 3.5, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -right-8 -top-8 w-44 h-44 rounded-full blur-2xl pointer-events-none"
        style={{
          background: `radial-gradient(circle, ${accentColor} 0%, transparent 70%)`,
        }}
      />

      <div className="relative z-10 flex items-center justify-between gap-3">
        {/* Left: Icon in glowing rounded container */}
        <div
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 border transition-transform duration-300 group-hover:scale-105"
          style={{
            background: isGolden
              ? 'rgba(217, 178, 95, 0.15)'
              : isHoliday
              ? 'rgba(232, 194, 106, 0.15)'
              : 'rgba(255, 209, 102, 0.18)',
            borderColor: isGolden
              ? 'rgba(217, 178, 95, 0.4)'
              : isHoliday
              ? 'rgba(232, 194, 106, 0.4)'
              : 'rgba(255, 209, 102, 0.45)',
          }}
        >
          <motion.div
            key={`icon-${activeIndex}-${tapKey}`}
            initial={reduceMotion ? false : { scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 350, damping: 20 }}
          >
            <Icon className="w-5 h-5" style={{ color: accentColor }} />
          </motion.div>
        </div>

        {/* Center: Dynamic Community Highlight Text */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 mb-0.5">
            <span
              className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.14em]"
              style={{ color: tagColor }}
            >
              {current.tag}
            </span>
            <span className="w-1 h-1 rounded-full opacity-60" style={{ backgroundColor: accentColor }} />
            <span className="text-[9px] text-white/50 font-medium">Tap to explore</span>
          </div>

          <motion.p
            key={`title-${activeIndex}-${tapKey}`}
            initial={reduceMotion ? false : { y: 4, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.28, ease: 'easeOut' }}
            className="text-xs sm:text-sm font-bold text-white truncate"
          >
            {current.title}
          </motion.p>

          <p className="text-[10px] sm:text-[11px] text-white/70 truncate mt-0.5">
            {current.subtitle}
          </p>
        </div>

        {/* Right: Modern mini indicators */}
        <div className="flex flex-col items-end gap-1.5 shrink-0 pl-1">
          <div className="flex items-center gap-1">
            {HIGHLIGHT_MESSAGES.map((_, i) => (
              <span
                key={i}
                className="w-1.5 h-1.5 rounded-full transition-all duration-300"
                style={{
                  backgroundColor: i === activeIndex ? accentColor : 'rgba(255, 255, 255, 0.2)',
                  transform: i === activeIndex ? 'scale(1.25)' : 'scale(1)',
                }}
              />
            ))}
          </div>
          <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-emerald-400">
            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
            <span>Inclusive</span>
          </span>
        </div>
      </div>
    </div>
  );
};

export default DailyEventBanner;
