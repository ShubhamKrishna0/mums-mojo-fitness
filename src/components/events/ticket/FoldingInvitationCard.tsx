import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Calendar,
  Clock,
  MapPin,
  Sparkles,
  Share2,
  Check,

  ArrowRight,
  ExternalLink,
  Crown,
  Ticket,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { TicketTheme } from './ticketThemes';
import {
  TicketEventInfo,
  eventTimeLabels,
  venueLabel,
  googleCalendarUrl,
  mapsUrl,
  buzz,
} from './ticketUtils';

import { TicketPaymentCard, PaymentBreakdownInfo } from './TicketPaymentCard';
import { TicketAttendee, isDiwaliEvent } from './ticketUtils';
import { AnimatedRangoliStrip } from './AnimatedRangoliStrip';
import { RoyalScroll } from './RoyalScroll';
import { DailyEventReveal } from './DailyEventReveal';
import { DailyEventBanner } from './DailyEventBanner';
import { TieredPricingDisplay } from '../TieredPricingDisplay';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { EventPricing } from '../../../types/payment';
import { getEventPricingTiers } from '../../../utils/pricingTiers';

interface FoldingInvitationCardProps {
  theme: TicketTheme;
  event: TicketEventInfo & {
    pricing?: {
      isFree?: boolean;
      adultPrice?: number;
      payThere?: boolean;
      requiresPayment?: boolean;
      eventSupportAmount?: number;
      paymentMethod?: string;
    };
    maxAttendees?: number;
    currentAttendees?: number;
    attendingCount?: number;
    visibility?: 'public' | 'members';
    ticketCustomMessage?: string;
    cursiveQuote?: string;
    description?: string;
    highlights?: (string | { title?: string; description?: string; icon?: string })[];
  };
  party?: TicketAttendee[];
  paymentInfo?: PaymentBreakdownInfo | null;
  priceInfo: { label: string; perSpotCents: number; isPaidOnline: boolean; isFree: boolean };
  spotsLeft: number | null;
  spotsCount: number;
  onSpotsChange: (spots: number) => void;
  onAcceptInvitation: () => void;
  onViewDetails: () => void;
  isConfirmed?: boolean;
  playKey?: number;
  /** Show the card already open (no envelope animation), e.g. inline on the event page */
  startOpen?: boolean;
  /** Replaces the main button text (e.g. "View my ticket" for someone already booked) */
  acceptLabel?: string;
}

// ---------------------------------------------------------------------------
// Festive Living Diya / Flame (for Diwali celebrations)
// ---------------------------------------------------------------------------
function LivingDiyaFlame({ color = '#f5c35b' }: { color?: string }) {
  return (
    <div className="relative flex flex-col items-center justify-center">
      {/* Outer pulsing glow */}
      <motion.div
        animate={{
          scale: [1, 1.25, 0.95, 1.2, 1],
          opacity: [0.45, 0.75, 0.4, 0.7, 0.45],
        }}
        transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -top-3 w-10 h-10 rounded-full blur-md pointer-events-none"
        style={{ background: 'radial-gradient(circle, #ffa238 0%, #ff5722 60%, transparent 80%)' }}
      />
      {/* Living Flickering Teardrop Flame */}
      <motion.div
        animate={{
          scaleY: [1, 1.18, 0.92, 1.12, 1],
          scaleX: [1, 0.92, 1.08, 0.94, 1],
          rotate: [-2, 3, -3, 2, -2],
        }}
        transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
        className="relative w-4 h-6 rounded-full origin-bottom"
        style={{
          background: 'linear-gradient(to top, #ff3d00 0%, #ff9100 45%, #ffea00 85%, #ffffff 100%)',
          boxShadow: '0 0 14px rgba(255, 179, 0, 0.85), 0 0 28px rgba(255, 87, 34, 0.5)',
        }}
      />
      {/* Brass / Terracotta Diya Base */}
      <div
        className="w-8 h-3 rounded-b-full border-t border-amber-300/40 -mt-1 shadow-md flex items-center justify-center"
        style={{
          background: 'linear-gradient(180deg, #d4af37 0%, #8b5a1a 80%, #54330a 100%)',
        }}
      >
        <span className="w-1.5 h-1 rounded-full bg-amber-200/60" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sparkles Burst — 3 cascading waves
// ---------------------------------------------------------------------------
const BURST_WAVES = [
  { delay: 0, count: 24, radius: 120, spread: 120, size: 'w-1.5 h-1.5', colors: ['#ffd54f', '#ffab40'] },
  { delay: 0.7, count: 30, radius: 160, spread: 160, size: 'w-2 h-2', colors: ['#ffca28', '#ff9100', '#ffe082'] },
  { delay: 1.5, count: 20, radius: 200, spread: 200, size: 'w-2.5 h-2.5', colors: ['#ffe082', '#ffd54f', '#ffb300'] },
] as const;

const FITNESS_BURST_WAVES = [
  { delay: 0, count: 24, radius: 120, spread: 120, size: 'w-1.5 h-1.5', colors: ['#FFD166', '#F25129', '#06D6A0'] },
  { delay: 0.7, count: 30, radius: 160, spread: 160, size: 'w-2 h-2', colors: ['#FF9A6B', '#F25129', '#FFD166'] },
  { delay: 1.5, count: 20, radius: 200, spread: 200, size: 'w-2.5 h-2.5', colors: ['#06D6A0', '#4EA8DE', '#FFD166'] },
] as const;

function GoldenSparks({ burstKey, compact = false, isFitness = false }: { burstKey: number; compact?: boolean; isFitness?: boolean }) {
  if (burstKey === 0) return null;
  const scale = compact ? 0.6 : 1;
  const waves = isFitness ? FITNESS_BURST_WAVES : BURST_WAVES;
  return (
    <div
      aria-hidden
      className={`absolute inset-0 pointer-events-none z-50 overflow-visible flex justify-center ${
        compact ? 'items-start pt-64' : 'items-center'
      }`}
    >
      {waves.map((wave, wi) =>
        Array.from({ length: compact ? Math.ceil(wave.count / 2) : wave.count }).map((_, i, all) => {
          const angle = (i / all.length) * Math.PI * 2 + wi * 0.3;
          const dist = (wave.radius + Math.random() * wave.spread) * scale;
          const x = Math.cos(angle) * dist;
          const y = Math.sin(angle) * dist - 30;
          return (
            <motion.span
              key={`${burstKey}-${wi}-${i}`}
              initial={{ scale: 0, x: 0, y: 0, opacity: 1 }}
              animate={{
                scale: [0, 1.3, 0],
                x: [0, x * 0.65, x],
                y: [0, y * 0.65, y + 50],
                opacity: [1, 0.95, 0],
              }}
              transition={{
                duration: 1.3 + wi * 0.15,
                ease: [0.16, 1, 0.3, 1],
                delay: wave.delay + Math.random() * 0.18,
              }}
              className={`absolute ${wave.size} rounded-full`}
              style={{
                background: wave.colors[i % wave.colors.length],
                boxShadow: `0 0 ${8 + wi * 3}px ${wave.colors[0]}`,
              }}
            />
          );
        })
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Golden Corner Filigree (for Diwali)
// ---------------------------------------------------------------------------
function CornerFiligree({ position }: { position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' }) {
  const transform =
    position === 'top-right'
      ? 'scaleX(-1)'
      : position === 'bottom-left'
      ? 'scaleY(-1)'
      : position === 'bottom-right'
      ? 'scale(-1)'
      : undefined;

  const posClass =
    position === 'top-left'
      ? 'top-2.5 left-2.5'
      : position === 'top-right'
      ? 'top-2.5 right-2.5'
      : position === 'bottom-left'
      ? 'bottom-2.5 left-2.5'
      : 'bottom-2.5 right-2.5';

  return (
    <div aria-hidden className={`absolute ${posClass} w-8 h-8 pointer-events-none opacity-75`} style={{ transform }}>
      <svg viewBox="0 0 40 40" fill="none" className="w-full h-full text-[#FFE3A1]">
        <path
          d="M2 38V12C2 6.47715 6.47715 2 12 2H38"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M6 34V14C6 9.58172 9.58172 6 14 6H34"
          stroke="currentColor"
          strokeWidth="0.8"
          strokeOpacity="0.55"
        />
        <circle cx="12" cy="12" r="2.5" fill="currentColor" />
        <path
          d="M2 20C7 20 12 15 12 2"
          stroke="currentColor"
          strokeWidth="0.9"
          strokeLinecap="round"
          strokeOpacity="0.7"
        />
      </svg>
    </div>
  );
}

export const FoldingInvitationCard: React.FC<FoldingInvitationCardProps> = ({
  theme,
  event,
  party,
  paymentInfo,
  priceInfo,
  spotsLeft,
  spotsCount,
  onSpotsChange,
  onAcceptInvitation,
  onViewDetails,
  isConfirmed = false,
  playKey = 0,
  startOpen = false,
  acceptLabel,
}) => {
  const reduceMotion = useReducedMotion();
  // On phones the two wings stack into one tall column, so the scroll unrolls top-down (portrait)
  // with the closed scroll and seal in view, instead of sideways from the middle of the card.
  const isPhone = useMediaQuery('(max-width: 767px)');
  const [sparkBurstKey, setSparkBurstKey] = useState(0);
  const [copied, setCopied] = useState(false);

  // Time & Venue helpers
  const labels = useMemo(() => eventTimeLabels(event), [event]);
  const venue = useMemo(() => venueLabel(event), [event]);

  const isDiwali = isDiwaliEvent(event) || theme.id === 'diwali_diya';
  const ScrollComponent = isDiwali ? RoyalScroll : DailyEventReveal;

  // Admission per age group when the organizer set family pricing; otherwise the single price
  const pricingTiers = useMemo(
    () => getEventPricingTiers(event.pricing as Partial<EventPricing> | undefined, event.id),
    [event.pricing, event.id]
  );
  const tiered = !priceInfo.isFree && pricingTiers.tiers.length > 0;

  // Only the organizer's own highlights (none are made up); tiered pricing needs the room, so one row
  const highlightChips = (event.highlights || [])
    .map((h) =>
      typeof h === 'string'
        ? { icon: '✨', title: h.trim(), description: '' }
        : { icon: h.icon || '✨', title: (h.title || '').trim(), description: h.description || '' }
    )
    .filter((h) => h.title)
    .slice(0, tiered ? 2 : 4);

  const availabilityText =
    spotsLeft === null
      ? 'Community Open'
      : spotsLeft === 0
      ? 'Fully Booked'
      : spotsLeft <= 6
      ? `🔥 Only ${spotsLeft} spots left`
      : `${spotsLeft} spots available`;
  const availabilityClass = spotsLeft !== null && spotsLeft <= 6 ? 'text-[#FFE3A1] font-black' : 'text-white';

  // Hand-written invitation note: the organizer's quote or ticket message, else none
  const handNote = (event.cursiveQuote || event.ticketCustomMessage || '').trim();

  // Gold dust and a light haptic once the scroll has fully unrolled — fires 3 cascading bursts
  const handleUnrolled = () => {
    setSparkBurstKey((k) => k + 1);
    buzz([20, 40, 20]);
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/events/${event.id}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: event.title,
          text: `You're cordially invited to ${event.title} with Moms Fitness Mojo!`,
          url,
        });
        return;
      } catch {
        // user cancelled or fallback
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Invitation link copied! 💌');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast.error('Could not copy link');
    }
  };

  const handleAddToCalendar = () => {
    const details = `${event.ticketCustomMessage ? `${event.ticketCustomMessage}\n\n` : ''}Moms Fitness Mojo — where fitness meets friendship.`;
    window.open(googleCalendarUrl(event, details), '_blank', 'noopener');
  };

  return (
    <div
      role="region"
      aria-label={`${isDiwali ? 'Ceremonial' : 'Fitness'} Invitation for ${event.title}`}
      className="relative w-full max-w-4xl mx-auto select-none"
    >
      {/* Screen Reader Live Announcement */}
      <div className="sr-only" aria-live="polite">
        Invitation to {event.title}. Scheduled for {labels.dateLong} at {labels.time}. Location:{' '}
        {venue}. Admission is {priceInfo.isFree ? 'free' : tiered ? pricingTiers.summary : `${priceInfo.label} per person`}.{' '}
        {spotsLeft !== null ? `${spotsLeft} spots available.` : ''} Press Tab to select spots and accept
        invitation.
      </div>

      <GoldenSparks burstKey={sparkBurstKey} compact={isPhone} isFitness={!isDiwali} />

      <AnimatePresence mode="wait">
        {(
          <motion.div
            key="card-phase"
            initial={startOpen ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="w-full"
          >
            <ScrollComponent
              playKey={playKey}
              startOpen={startOpen}
              reduceMotion={!!reduceMotion}
              orientation={isPhone ? 'portrait' : 'landscape'}
              onOpened={handleUnrolled}
              theme={theme}
            >
            {/* Main card, printed on silk brocade for Diwali, or theme-specific finish for normal events */}
            <div
              className={`relative w-full rounded-[28px] overflow-hidden transition-all duration-300 ${
                isDiwali
                  ? 'shadow-[0_25px_70px_rgba(110,28,6,0.45)] border border-[#FFD778]/30'
                  : theme.id === 'golden_vip'
                  ? 'shadow-[0_25px_70px_rgba(0,0,0,0.85)] border border-[#d9b25f]/40'
                  : theme.id === 'holiday_envelope'
                  ? 'shadow-[0_25px_70px_rgba(6,28,19,0.7)] border border-[#e8c26a]/35'
                  : 'shadow-[0_25px_70px_rgba(242,81,41,0.35)] border border-amber-300/35'
              }`}
              style={{
                background: isDiwali
                  ? 'linear-gradient(165deg, #F7934F 0%, #E4572E 42%, #C23B1B 78%, #9E2E14 100%)'
                  : theme.id === 'golden_vip'
                  ? 'linear-gradient(160deg, #22201c 0%, #141311 50%, #0b0b0a 100%)'
                  : theme.id === 'holiday_envelope'
                  ? 'linear-gradient(165deg, #134a34 0%, #0b3322 55%, #061c13 100%)'
                  : 'linear-gradient(165deg, #FF7A45 0%, #F25129 40%, #D43818 75%, #8B1B06 100%)',
              }}
            >
        {/* Pattern overlays */}
        {isDiwali ? (
          <>
            <div
              aria-hidden
              className="absolute inset-0 pointer-events-none"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(0deg, rgba(255,240,210,0.06) 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, rgba(60,12,2,0.07) 0 1px, transparent 1px 3px)',
              }}
            />
            <div
              aria-hidden
              className="absolute inset-0 pointer-events-none opacity-[0.16]"
              style={{ backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64' viewBox='0 0 64 64'><g fill='none' stroke='%23FFE3A1' stroke-width='0.8' opacity='0.9'><path d='M32 8 C38 18 38 26 32 32 C26 26 26 18 32 8 Z'/><path d='M32 56 C38 46 38 38 32 32 C26 38 26 46 32 56 Z'/><path d='M8 32 C18 26 26 26 32 32 C26 38 18 38 8 32 Z'/><path d='M56 32 C46 26 38 26 32 32 C38 38 46 38 56 32 Z'/><circle cx='32' cy='32' r='2.2'/><circle cx='0' cy='0' r='1.4'/><circle cx='64' cy='0' r='1.4'/><circle cx='0' cy='64' r='1.4'/><circle cx='64' cy='64' r='1.4'/></g></svg>\")", backgroundSize: '64px 64px' }}
            />
          </>
        ) : (
          <>
            {/* Clean subtle modern texture */}
            <div
              aria-hidden
              className="absolute inset-0 pointer-events-none opacity-[0.06]"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 10px 10px, rgba(255,255,255,0.4) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
              }}
            />
          </>
        )}
        <div
          aria-hidden
          className="absolute inset-0 pointer-events-none"
          style={{ background: 'linear-gradient(115deg, transparent 30%, rgba(255,240,215,0.08) 46%, rgba(255,255,255,0.03) 52%, transparent 68%)' }}
        />
        <div
          aria-hidden
          className="absolute inset-[6px] rounded-[22px] pointer-events-none"
          style={{
            boxShadow: isDiwali
              ? 'inset 0 0 0 2px rgba(255,215,120,0.75), inset 0 0 0 4px rgba(122,31,12,0.45), inset 0 0 0 5px rgba(255,227,161,0.45)'
              : theme.id === 'golden_vip'
              ? 'inset 0 0 0 1px rgba(217, 178, 95, 0.28)'
              : theme.id === 'holiday_envelope'
              ? 'inset 0 0 0 1px rgba(232, 194, 106, 0.25)'
              : 'inset 0 0 0 1px rgba(255, 255, 255, 0.2)',
          }}
        />

        {/* Ambient Top Glow */}
        <div
          aria-hidden
          className="absolute -top-24 inset-x-0 h-48 pointer-events-none blur-3xl opacity-30"
          style={{
            background: isDiwali
              ? 'radial-gradient(ellipse at top, #f59e0b 0%, #b45309 50%, transparent 80%)'
              : theme.id === 'golden_vip'
              ? 'radial-gradient(ellipse at top, #d9b25f 0%, #8c6d23 50%, transparent 80%)'
              : theme.id === 'holiday_envelope'
              ? 'radial-gradient(ellipse at top, #e8c26a 0%, #0d4a31 50%, transparent 80%)'
              : 'radial-gradient(ellipse at top, #f59e0b 0%, #b45309 50%, transparent 80%)',
          }}
        />

        {/* ===================================================================== */}
        {/* INTERIOR SPREAD: PANORAMIC TWO-PANEL SPREAD (No vertical scrolling!)  */}
        {/* ===================================================================== */}
        <div className={`relative z-10 w-full grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x ${
          isDiwali
            ? 'divide-[#FFD778]/20'
            : theme.id === 'golden_vip'
            ? 'divide-amber-400/20'
            : theme.id === 'holiday_envelope'
            ? 'divide-emerald-400/20'
            : 'divide-white/15'
        }`}>
          {/* ----------------------------------------------------------------- */}
          {/* LEFT WING: THE INVITATION FOLIO                                    */}
          {/* ----------------------------------------------------------------- */}
          <div className="relative p-6 sm:p-7 md:p-8 flex flex-col justify-between overflow-hidden">
            {/* Corner Filigree for Diwali only */}
            {isDiwali && (
              <>
                <CornerFiligree position="top-left" />
                <CornerFiligree position="top-right" />
                <CornerFiligree position="bottom-left" />
                <CornerFiligree position="bottom-right" />
              </>
            )}

            {/* Top Auspicious / Theme Emblem */}
            <div className="relative flex flex-col items-center text-center">
              <div className="mb-2">
                {isDiwali ? (
                  <LivingDiyaFlame color={theme.accent} />
                ) : (
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center shadow-md border ${
                      theme.id === 'golden_vip'
                        ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
                        : theme.id === 'holiday_envelope'
                        ? 'bg-emerald-400/15 border-emerald-400/40 text-emerald-300'
                        : 'bg-white/15 border-white/30 text-white'
                    }`}
                  >
                    {theme.id === 'golden_vip' ? (
                      <Crown className="w-5 h-5 text-amber-300" />
                    ) : theme.id === 'holiday_envelope' ? (
                      <Sparkles className="w-5 h-5 text-emerald-300" />
                    ) : (
                      <Zap className="w-5 h-5 text-amber-300" />
                    )}
                  </div>
                )}
              </div>

              {isDiwali ? (
                <div className="inline-flex flex-wrap items-center justify-center max-w-full gap-x-1.5 sm:gap-x-2 px-2.5 sm:px-3 py-1 rounded-full bg-[#FFD778]/10 border border-[#FFD778]/30 text-[#FFE3A1] text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.12em] sm:tracking-[0.2em] shadow-xs">
                  <span>शुभ दीपावली</span>
                  <span className="w-1 h-1 rounded-full bg-[#FFD778]" />
                  <span>Festive Celebration</span>
                </div>
              ) : theme.id === 'golden_vip' ? (
                <div className="inline-flex flex-wrap items-center justify-center max-w-full gap-x-2 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/35 text-amber-200 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.16em] shadow-xs">
                  <Crown className="w-3.5 h-3.5 text-amber-300" />
                  <span>VIP SPOTLIGHT EVENT</span>
                  <span className="w-1 h-1 rounded-full bg-amber-400" />
                  <span>Moms Fitness Mojo</span>
                </div>
              ) : theme.id === 'holiday_envelope' ? (
                <div className="inline-flex flex-wrap items-center justify-center max-w-full gap-x-2 px-3 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/35 text-emerald-200 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.16em] shadow-xs">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
                  <span>HOLIDAY CELEBRATION</span>
                  <span className="w-1 h-1 rounded-full bg-emerald-400" />
                  <span>Moms Fitness Mojo</span>
                </div>
              ) : (
                <div className="inline-flex flex-wrap items-center justify-center max-w-full gap-x-2 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-white text-[10px] sm:text-[11px] font-black uppercase tracking-[0.16em] shadow-xs">
                  <Zap className="w-3.5 h-3.5 text-amber-300" />
                  <span>COMMUNITY EVENT</span>
                  <span className="w-1 h-1 rounded-full bg-amber-300" />
                  <span>Fitness & Fun</span>
                </div>
              )}

              <p className={`mt-3 text-[11px] sm:text-xs uppercase tracking-[0.25em] font-semibold ${
                theme.id === 'golden_vip' ? 'text-amber-200/80' : 'text-[#FFEFD2]/75'
              }`}>
                Moms Fitness Mojo
              </p>

              <p className={`text-[12px] sm:text-[13px] font-medium -mt-0.5 text-balance ${
                theme.id === 'golden_vip' ? 'text-amber-100/80 italic' : 'text-[#FFF6E8]/80 italic'
              }`}>
                {isDiwali
                  ? 'Cordially requests the honor of your presence to celebrate'
                  : theme.id === 'golden_vip'
                  ? 'Warmly invites you to an exclusive experience at'
                  : 'Invites you to move, celebrate & glow together at'}
              </p>

              {/* Event Title */}
              <h1 className={`mt-2.5 text-2xl sm:text-3xl lg:text-[32px] leading-tight font-bold line-clamp-3 break-words [overflow-wrap:anywhere] text-balance ${
                isDiwali
                  ? "font-['Playfair_Display',serif] text-transparent bg-clip-text bg-gradient-to-r from-[#FFF6E8] via-[#FFE3A1] to-[#F4C35A] drop-shadow-[0_2px_3px_rgba(110,28,6,0.45)]"
                  : theme.id === 'golden_vip'
                  ? "font-serif text-transparent bg-clip-text bg-gradient-to-r from-[#FFF6E8] via-[#FFE3A1] to-[#d9b25f] drop-shadow-sm"
                  : "font-sans font-black tracking-tight text-white drop-shadow-sm"
              }`}>
                {event.title}
              </h1>

              {/* The organizer's photo caption (event form → "Photo caption"): handwritten on Diwali cards */}
              {isDiwali && handNote && (
                <p className="mt-3 text-xl sm:text-2xl font-['Great_Vibes',cursive] text-[#FFE3A1] leading-snug px-4 -rotate-1 drop-shadow-[0_1px_2px_rgba(110,28,6,0.4)] text-balance">
                  “{handNote}”
                </p>
              )}

              {/* Invitation note for non-Diwali cards */}
              {!isDiwali && handNote && (
                <div className={`mt-3.5 px-4 py-2.5 rounded-2xl border text-balance max-w-md mx-auto ${
                  theme.id === 'golden_vip'
                    ? 'bg-white/[0.04] border-amber-400/20 text-amber-100/90'
                    : theme.id === 'holiday_envelope'
                    ? 'bg-white/[0.05] border-emerald-400/20 text-emerald-100/90'
                    : 'bg-black/15 border-white/15 text-white/95'
                }`}>
                  <p className="text-xs sm:text-sm font-medium italic leading-relaxed text-center">
                    “{handNote}”
                  </p>
                </div>
              )}
            </div>

            {/* Date, Time & Venue */}
            <div className={`mt-6 pt-5 border-t space-y-3 ${
              isDiwali
                ? 'border-[#FFD778]/20 text-[#FFF6E8]'
                : theme.id === 'golden_vip'
                ? 'border-amber-400/20 text-[#f6ecd4]'
                : theme.id === 'holiday_envelope'
                ? 'border-emerald-400/20 text-[#f2f7ef]'
                : 'border-white/15 text-[#FFF6E8]'
            }`}>
              <div className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl border ${
                isDiwali
                  ? 'bg-[#8E2A12]/25 border-[#FFD778]/20'
                  : theme.id === 'golden_vip'
                  ? 'bg-[#181613]/85 border-amber-400/20'
                  : theme.id === 'holiday_envelope'
                  ? 'bg-[#0a271b]/80 border-emerald-400/25'
                  : 'bg-[#8E2A12]/25 border-white/15'
              }`}>
                <div className={`w-11 h-11 rounded-xl border flex flex-col items-center justify-center text-center shrink-0 ${
                  isDiwali
                    ? 'bg-[#FFD778]/20 border-[#FFD778]/40'
                    : theme.id === 'golden_vip'
                    ? 'bg-amber-400/15 border-amber-400/30'
                    : theme.id === 'holiday_envelope'
                    ? 'bg-emerald-400/15 border-emerald-400/30'
                    : 'bg-white/15 border-white/30'
                }`}>
                  <span className={`text-[9px] uppercase font-black tracking-wider leading-none ${
                    theme.id === 'golden_vip' ? 'text-amber-300' : 'text-[#FFE3A1]'
                  }`}>
                    {labels.month}
                  </span>
                  <span className="text-lg font-black leading-none text-white font-['Playfair_Display',serif]">
                    {labels.day}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">{labels.dateLong}</p>
                  <p className="text-xs text-white/75 font-medium mt-0.5 flex items-center gap-1.5">
                    <Clock className="w-3 h-3 text-[#FFD778] shrink-0" />
                    <span className="truncate">{labels.time}</span>
                  </p>
                </div>
              </div>

              {/* Venue Row with clickable Maps link */}
              <a
                href={mapsUrl(event)}
                target="_blank"
                rel="noopener noreferrer"
                className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl border transition group text-left ${
                  isDiwali
                    ? 'bg-[#8E2A12]/25 border-[#FFD778]/20 hover:border-[#FFD778]/50 hover:bg-[#8E2A12]/35'
                    : theme.id === 'golden_vip'
                    ? 'bg-[#181613]/85 border-amber-400/20 hover:border-amber-400/40 hover:bg-[#201d19]'
                    : theme.id === 'holiday_envelope'
                    ? 'bg-[#0a271b]/80 border-emerald-400/25 hover:border-emerald-400/45 hover:bg-[#0e3323]'
                    : 'bg-[#8E2A12]/25 border-white/15 hover:border-white/30 hover:bg-[#8E2A12]/35'
                }`}
                title="View location in Google Maps"
              >
                <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                  isDiwali
                    ? 'bg-[#FFD778]/20 border-[#FFD778]/40'
                    : theme.id === 'golden_vip'
                    ? 'bg-amber-400/15 border-amber-400/30'
                    : theme.id === 'holiday_envelope'
                    ? 'bg-emerald-400/15 border-emerald-400/30'
                    : 'bg-white/15 border-white/30'
                }`}>
                  <MapPin className="w-5 h-5 text-[#FFE3A1] group-hover:scale-110 transition-transform" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white group-hover:text-[#FFE3A1] transition-colors flex items-center gap-1">
                    <span className="truncate">{event.venueName || 'Venue'}</span>
                    <ExternalLink className="w-3 h-3 opacity-60 shrink-0" />
                  </p>
                  <p className="text-xs text-white/75 font-medium mt-0.5 truncate">{venue}</p>
                </div>
              </a>
            </div>

            {/* Signature footer */}
            <div className={`mt-6 pt-4 border-t text-center ${
              isDiwali
                ? 'border-[#FFD778]/20'
                : theme.id === 'golden_vip'
                ? 'border-amber-400/20'
                : theme.id === 'holiday_envelope'
                ? 'border-emerald-400/20'
                : 'border-white/15'
            }`}>
              {isDiwali ? (
                <p className="font-['Great_Vibes',cursive] text-lg leading-none text-[#FFE3A1]">
                  Together We Shine ♡
                </p>
              ) : (
                <p className="font-sans text-xs sm:text-sm font-semibold tracking-wide text-amber-200">
                  Sweat · Smile · Shine Together ♡
                </p>
              )}
              <p className="mt-2 flex max-[359px]:flex-col items-center justify-center gap-x-2 gap-y-1 text-[10px] text-white/60 font-semibold uppercase tracking-wider">
                <span className="whitespace-nowrap">Moms Fitness Mojo</span>
                <span className="w-1 h-1 rounded-full bg-amber-400/60 max-[359px]:hidden" aria-hidden />
                <span className="whitespace-nowrap inline-flex items-center gap-1 text-amber-300">
                  <Sparkles className="w-3 h-3" />
                  {isDiwali ? 'Official Celebration' : theme.id === 'golden_vip' ? 'Exclusive Spotlight' : 'Community Fitness'}
                </span>
              </p>
            </div>
          </div>

          {/* ----------------------------------------------------------------- */}
          {/* RIGHT WING: THE PROGRAM & RESERVATION HUB                        */}
          {/* ----------------------------------------------------------------- */}
          <div className={`relative p-6 sm:p-7 md:p-8 flex flex-col justify-between md:backdrop-blur-xl ${
            isDiwali
              ? 'bg-[#8E2A12]/30'
              : theme.id === 'golden_vip'
              ? 'bg-[#141311]/75'
              : theme.id === 'holiday_envelope'
              ? 'bg-[#072418]/75'
              : 'bg-[#8E2A12]/30'
          }`}>
            {/* Program Highlights or Payment Card */}
            {isConfirmed ? (
              <div className="mb-4">
                <TicketPaymentCard
                  eventId={event.id}
                  eventTitle={event.title}
                  party={party && party.length > 0 ? party : [{ name: 'Member', ageGroup: 'adult' }]}
                  paymentInfo={paymentInfo}
                  eventPricing={event.pricing as any}
                  isCompact
                />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black uppercase tracking-[0.16em] text-[#FFD778] flex items-center gap-1.5 whitespace-nowrap">
                    <Sparkles className="w-3.5 h-3.5 text-[#FFE3A1]" />
                    {isDiwali ? 'Celebration Experience' : theme.id === 'golden_vip' ? 'VIP Perks & Highlights' : 'Event & Fitness Perks'}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFD778]/15 text-[#FFE3A1] border border-[#FFD778]/30 whitespace-nowrap">
                    {event.visibility === 'members' ? 'Members Exclusive' : 'Open to Community'}
                  </span>
                </div>

                {/* Highlights cards */}
                {highlightChips.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5">
                  {highlightChips.map((h, idx) => (
                    <div
                      key={idx}
                      className={`min-w-0 p-2.5 rounded-xl bg-white/[0.04] border ${
                        theme.id === 'golden_vip'
                          ? 'border-amber-400/20'
                          : theme.id === 'holiday_envelope'
                          ? 'border-emerald-400/20'
                          : isDiwali
                          ? 'border-[#FFD778]/20'
                          : 'border-white/10'
                      }`}
                    >
                      <span className="text-base block mb-1">{h.icon}</span>
                      <span className="text-xs font-bold text-white block line-clamp-2 break-words">{h.title}</span>
                      {h.description && (
                        <span className="text-[10px] text-white/70 block leading-tight mt-0.5 line-clamp-2">
                          {h.description}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                )}

                {tiered ? (
                  /* Admission per age group & Spots Left */
                  <div className={`p-3 rounded-2xl border ${
                    isDiwali
                      ? 'bg-[#FFD778]/10 border-[#FFD778]/30'
                      : theme.id === 'golden_vip'
                      ? 'bg-amber-400/[0.08] border-amber-400/25'
                      : theme.id === 'holiday_envelope'
                      ? 'bg-emerald-400/[0.08] border-emerald-400/25'
                      : 'bg-white/10 border-white/20'
                  }`}>
                    <div className="flex items-baseline justify-between gap-3 mb-2.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFEFD2]/75 shrink-0">
                        Admission
                      </span>
                      <span className={`text-xs font-bold text-right min-w-0 ${availabilityClass}`}>{availabilityText}</span>
                    </div>
                    <TieredPricingDisplay tiers={pricingTiers.tiers} variant="royal" />
                  </div>
                ) : (
                  /* Pricing & Spots Left Pill */
                  <div className={`flex items-center justify-between gap-3 p-3 rounded-2xl border ${
                    isDiwali
                      ? 'bg-[#FFD778]/10 border-[#FFD778]/30'
                      : theme.id === 'golden_vip'
                      ? 'bg-amber-400/[0.08] border-amber-400/25'
                      : theme.id === 'holiday_envelope'
                      ? 'bg-emerald-400/[0.08] border-emerald-400/25'
                      : 'bg-white/10 border-white/20'
                  }`}>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFEFD2]/75 block">
                        Admission
                      </span>
                      <span className="text-base font-black text-[#FFE3A1]">
                        {priceInfo.isFree ? 'Free Admission' : `${priceInfo.label} / Person`}
                      </span>
                    </div>
                    <div className="text-right min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFEFD2]/75 block">
                        Availability
                      </span>
                      <span className={`text-xs font-bold ${availabilityClass}`}>{availabilityText}</span>
                    </div>
                  </div>
                )}

                {/* Centerpiece: Ceremonial Rangoli for Diwali, or Sleek Daily Event Banner for Normal Events */}
                {isDiwali ? <AnimatedRangoliStrip /> : <DailyEventBanner theme={theme} />}
              </div>
            )}

            {/* Action Buttons Hub */}
            <div className="space-y-2.5 pt-5">
              {/* Primary Button on Top: Event Details & RSVP */}
              <button
                type="button"
                onClick={isConfirmed ? onAcceptInvitation : onViewDetails}
                className="w-full py-3.5 px-5 rounded-2xl font-black text-sm tracking-wide flex items-center justify-center gap-2 text-slate-950 shadow-[0_10px_25px_rgba(245,195,91,0.45)] hover:shadow-[0_12px_30px_rgba(245,195,91,0.6)] transition-all duration-200 active:scale-[0.98] cursor-pointer"
                style={{
                  background: theme.id === 'golden_vip'
                    ? 'linear-gradient(135deg, #f7df9c 0%, #d4af37 50%, #b8860b 100%)'
                    : 'linear-gradient(135deg, #ffd768 0%, #f5b027 50%, #e67e17 100%)',
                }}
              >
                {acceptLabel ? (
                  <>
                    <Ticket className="w-4 h-4 stroke-[2.5]" />
                    <span>{acceptLabel}</span>
                  </>
                ) : isConfirmed ? (
                  <>
                    <Ticket className="w-4 h-4 stroke-[2.5]" />
                    <span>View my ticket 🎟️</span>
                  </>
                ) : spotsLeft === 0 ? (
                  <>
                    <span>Event Details & Waitlist</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <span>Event Details & RSVP</span>
                    <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </>
                )}
              </button>

              {/* Secondary Button on Bottom: Go to Checkout */}
              <button
                type="button"
                onClick={isConfirmed ? onViewDetails : onAcceptInvitation}
                className={`w-full py-2.5 px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border ${
                  theme.id === 'golden_vip'
                    ? 'border-amber-400/25 hover:border-amber-400/45'
                    : isDiwali
                    ? 'border-[#FFD778]/25 hover:border-[#FFD778]/45'
                    : 'border-white/20 hover:border-white/40'
                } hover:shadow-[0_4px_12px_rgba(245,195,91,0.15)] text-xs font-bold text-white transition-all text-center cursor-pointer flex items-center justify-center gap-1.5 active:scale-[0.98]`}
              >
                {isConfirmed ? (
                  <>
                    <span>View Event Details</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                ) : spotsLeft === 0 ? (
                  <>
                    <span>Join Waitlist</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    <span>Go to Checkout</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>

              {/* Utility Row: Calendar & Share */}
              <div className={`!mt-4 pt-3 border-t grid grid-cols-2 gap-2 ${
                theme.id === 'golden_vip'
                  ? 'border-amber-400/20 text-[#f6ecd4]'
                  : isDiwali
                  ? 'border-[#FFD778]/20 text-[#FFEFD2]/80'
                  : 'border-white/15 text-white/80'
              }`}>
                <button
                  type="button"
                  onClick={handleAddToCalendar}
                  className={`py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border ${
                    theme.id === 'golden_vip' ? 'border-amber-400/20' : 'border-white/15'
                  } text-[11px] font-semibold flex items-center justify-center gap-1.5 transition text-white whitespace-nowrap`}
                >
                  <Calendar className="w-3.5 h-3.5 text-[#FFD778] shrink-0" />
                  <span className="sm:hidden">Calendar</span>
                  <span className="hidden sm:inline">Add to Calendar</span>
                </button>

                <button
                  type="button"
                  onClick={handleShare}
                  className={`py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border ${
                    theme.id === 'golden_vip' ? 'border-amber-400/20' : 'border-white/15'
                  } text-[11px] font-semibold flex items-center justify-center gap-1.5 transition text-white whitespace-nowrap`}
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5 text-[#FFD778] shrink-0" />
                  )}
                  {copied ? (
                    'Copied!'
                  ) : (
                    <>
                      <span className="sm:hidden">Share</span>
                      <span className="hidden sm:inline">Share Invitation</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

      </div>
            </ScrollComponent>
    </motion.div>
  )}
</AnimatePresence>
</div>
);
};

export default FoldingInvitationCard;
