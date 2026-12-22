import React, { useMemo } from 'react';
import { MandalaCorner } from './DiwaliOrnaments';
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { Crown, Flame, Gift, Heart, Lock } from 'lucide-react';
import { TicketTheme } from './ticketThemes';
import { TicketAttendee, TicketEventInfo, eventTimeLabels, formatAgeGroup, venueLabel } from './ticketUtils';
import { useMediaQuery } from '../../../hooks/useMediaQuery';

export const STUB_HEIGHT = 128;
const NOTCH = 13;

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.6 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const notchMask = `radial-gradient(circle at 0 calc(100% - ${STUB_HEIGHT}px), transparent ${NOTCH}px, #000 ${NOTCH + 0.5}px), radial-gradient(circle at 100% calc(100% - ${STUB_HEIGHT}px), transparent ${NOTCH}px, #000 ${NOTCH + 0.5}px)`;

export function ThemeEmblem({ theme, className = 'w-4 h-4' }: { theme: TicketTheme; className?: string }) {
  switch (theme.reveal) {
    case 'doors':
      return <Flame className={className} />;
    case 'seal':
      return <Crown className={className} />;
    case 'envelope':
      return <Gift className={className} />;
    default:
      return <Heart className={`${className} fill-current`} />;
  }
}

/** Rubber stamp that thumps onto the ticket once it is revealed */
function ConfirmStamp({
  theme,
  label,
  stamped,
  isConfirmed = true,
  isPaid = true,
}: {
  theme: TicketTheme;
  label: string;
  stamped: boolean;
  isConfirmed?: boolean;
  isPaid?: boolean;
}) {
  const id = useMemo(() => `stamp-arc-${Math.random().toString(36).slice(2, 8)}`, []);
  const stampColor = isPaid ? theme.stamp : '#f59e0b';
  return (
    <motion.div
      aria-hidden
      initial={false}
      animate={
        stamped
          ? { opacity: 0.88, scale: 1, rotate: -14 }
          : { opacity: 0, scale: 2.2, rotate: -28 }
      }
      transition={stamped ? { type: 'spring', stiffness: 520, damping: 18, mass: 0.9 } : { duration: 0 }}
      className="absolute pointer-events-none"
      style={{ right: 18, top: '47%', width: 96, height: 96, mixBlendMode: theme.dark ? 'screen' : 'multiply' }}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full" style={{ color: stampColor }}>
        <defs>
          <path id={id} d="M50,50 m-36,0 a36,36 0 1,1 72,0 a36,36 0 1,1 -72,0" />
          <filter id={`${id}-rough`}>
            <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="1" result="t" />
            <feDisplacementMap in="SourceGraphic" in2="t" scale="1.6" />
          </filter>
        </defs>
        <g filter={`url(#${id}-rough)`} fill="none" stroke="currentColor">
          <circle cx="50" cy="50" r="46" strokeWidth="2.5" />
          <circle cx="50" cy="50" r="27" strokeWidth="1.5" />
          <text fontSize="10.5" fontWeight="800" letterSpacing="3.2" fill="currentColor" stroke="none">
            <textPath href={`#${id}`} startOffset="2%">
              {isPaid
                ? (isConfirmed ? 'CONFIRMED • MOJO • CONFIRMED •' : 'OFFICIAL • MOJO • INVITATION •')
                : 'PENDING PAYMENT • PASS LOCKED •'}
            </textPath>
          </text>
          <text x="50" y="47" textAnchor="middle" fontSize={isPaid ? 9 : 8} fontWeight="800" fill="currentColor" stroke="none" letterSpacing="1">
            {isPaid ? 'ADMIT' : 'UNPAID'}
          </text>
          <text x="50" y="59" textAnchor="middle" fontSize={isPaid ? 8 : 7} fontWeight="700" fill="currentColor" stroke="none" letterSpacing="0.8">
            {isPaid ? label : 'LOCKED'}
          </text>
        </g>
      </svg>
    </motion.div>
  );
}

export interface TicketPassProps {
  theme: TicketTheme;
  event: TicketEventInfo;
  attendee: TicketAttendee;
  serial: string;
  qrUrl?: string | null;
  note?: string;
  passIndex?: number;
  passTotal?: number;
  stamped?: boolean;
  interactive?: boolean;
  width?: number;
  className?: string;
  isConfirmed?: boolean;
  isPaid?: boolean;
}

export const TicketPass: React.FC<TicketPassProps> = ({
  theme,
  event,
  attendee,
  serial,
  qrUrl,
  note,
  passIndex = 0,
  passTotal = 1,
  stamped = true,
  interactive = true,
  width = 340,
  className = '',
  isConfirmed = true,
  isPaid,
}) => {
  const isPaidEvent = Boolean(
    event.pricing && (event.pricing.requiresPayment || (event.pricing.adultPrice && event.pricing.adultPrice > 0))
  );
  const isAttendeePaid =
    isPaid !== undefined
      ? isPaid
      : (!isPaidEvent || attendee.paymentStatus === 'paid' || Boolean(attendee.paymentTransactionId) || attendee.price === 0);

  const reduceMotion = useReducedMotion();
  const labels = useMemo(() => eventTimeLabels(event), [event]);
  const venue = useMemo(() => venueLabel(event), [event]);

  // Pointer-driven tilt + foil sheen
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const sx = useSpring(px, { stiffness: 180, damping: 18 });
  const sy = useSpring(py, { stiffness: 180, damping: 18 });
  const rotateY = useTransform(sx, [0, 1], [-9, 9]);
  const rotateX = useTransform(sy, [0, 1], [8, -8]);
  const foilX = useTransform(sx, [0, 1], ['-40%', '40%']);
  const foilOpacity = useTransform(sx, [0, 0.5, 1], [0.9, 0.35, 0.9]);

  // Tilt follows a hovering mouse. On touch screens it would fight the swipe between passes, and its
  // 3D context under the reveal's clip-path animation makes iOS Safari flicker, so it is off there.
  const finePointer = useMediaQuery('(hover: hover) and (pointer: fine)');
  const canTilt = interactive && !reduceMotion && finePointer;

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canTilt) return;
    const rect = e.currentTarget.getBoundingClientRect();
    px.set((e.clientX - rect.left) / rect.width);
    py.set((e.clientY - rect.top) / rect.height);
  };
  const handleLeave = () => {
    px.set(0.5);
    py.set(0.5);
  };

  const relationship =
    attendee.relationship && attendee.relationship !== 'self' ? attendee.relationship : null;
  const handNote = note?.trim() || theme.defaultNote;

  return (
    <motion.div
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={{
        width,
        rotateX: canTilt ? rotateX : 0,
        rotateY: canTilt ? rotateY : 0,
        transformStyle: canTilt ? 'preserve-3d' : undefined,
        filter: `drop-shadow(0 24px 40px rgba(110,28,6,${theme.dark ? 0.45 : 0.25})) drop-shadow(0 4px 10px rgba(110,28,6,0.18))`,
      }}
      className={`relative select-none ${className}`}
    >
      <div
        className="relative overflow-hidden rounded-[26px]"
        style={{
          background: theme.paper,
          color: theme.ink,
          WebkitMaskImage: notchMask,
          maskImage: notchMask,
          WebkitMaskComposite: 'source-in',
          maskComposite: 'intersect',
        }}
      >
        {/* Paper grain */}
        <div
          aria-hidden
          className="absolute inset-0 pointer-events-none"
          style={{ backgroundImage: GRAIN, opacity: theme.dark ? 0.16 : 0.1, mixBlendMode: 'overlay' }}
        />
        {/* Inner printed frame */}
        <div
          aria-hidden
          className="absolute inset-[9px] rounded-[20px] pointer-events-none"
          style={{ border: `1px solid ${theme.rule}`, bottom: STUB_HEIGHT + 9 }}
        />

        {/* Festival of Lights: foil mandalas and a second gold frame, like foil-stamped stationery */}
        {theme.festiveDecor && (
          <>
            <MandalaCorner className="absolute -top-14 -right-14 opacity-25 pointer-events-none" size={170} />
            <MandalaCorner className="absolute -left-16 opacity-15 pointer-events-none" size={190} />
            <div
              aria-hidden
              className="absolute inset-[14px] rounded-[16px] pointer-events-none"
              style={{ border: `1px dashed ${theme.rule}`, bottom: STUB_HEIGHT + 14, opacity: 0.7 }}
            />
          </>
        )}

        {/* ---------- BODY ---------- */}
        <div className="relative px-6 pt-6 pb-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                style={{ background: theme.accent, color: theme.dark ? '#7A2A0C' : '#fff' }}
              >
                <ThemeEmblem theme={theme} />
              </span>
              <div className="min-w-0 leading-tight">
                <span className="block text-[9.5px] font-extrabold uppercase tracking-[0.22em]" style={{ color: theme.muted }}>
                  Moms Fitness Mojo
                </span>
                <span className="block text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: theme.accent }}>
                  {theme.passLabel}
                </span>
              </div>
            </div>
            <div className="text-right shrink-0 leading-tight">
              <span className="block text-[8.5px] font-bold uppercase tracking-[0.2em]" style={{ color: theme.muted }}>
                No.
              </span>
              <span className="block font-mono text-[11px] font-semibold tracking-wider">{serial}</span>
            </div>
          </div>

          {/* Date block + title */}
          <div className="mt-6 flex items-start gap-4">
            <div className="shrink-0 text-center leading-none pr-4" style={{ borderRight: `1px solid ${theme.rule}` }}>
              <span className="block text-[10px] font-bold uppercase tracking-[0.2em]" style={{ color: theme.accent }}>
                {labels.month}
              </span>
              <span className="block font-['Playfair_Display',serif] text-[44px] font-semibold -mt-0.5">{labels.day}</span>
              <span className="block text-[9.5px] font-semibold uppercase tracking-[0.14em]" style={{ color: theme.muted }}>
                {labels.weekday.slice(0, 3)}
              </span>
            </div>
            <h2 className="font-['Playfair_Display',serif] text-[22px] leading-[1.15] font-semibold line-clamp-3 break-words [overflow-wrap:anywhere] pt-1">
              {event.title}
            </h2>
          </div>

          <div className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[12px]">
            <span className="font-bold uppercase tracking-[0.16em] text-[9.5px] pt-0.5" style={{ color: theme.muted }}>
              When
            </span>
            <span className="font-semibold">{labels.time || labels.dateLong}</span>
            <span className="font-bold uppercase tracking-[0.16em] text-[9.5px] pt-0.5" style={{ color: theme.muted }}>
              Where
            </span>
            <span className="font-semibold line-clamp-2 break-words">{venue}</span>
          </div>

          <div className="mt-5 pt-4 pr-24" style={{ borderTop: `1px solid ${theme.rule}` }}>
            <span
              className="block text-[9.5px] font-bold uppercase tracking-[0.2em]"
              style={{ color: isAttendeePaid ? theme.muted : '#f59e0b' }}
            >
              {isAttendeePaid ? 'Admit' : 'Pending Payment'}
            </span>
            <p className="text-[19px] font-bold leading-tight truncate mt-0.5">{attendee.name}</p>
            <p className="text-[11px] font-medium mt-0.5 capitalize" style={{ color: theme.muted }}>
              {formatAgeGroup(attendee.ageGroup, event.id)}
              {relationship ? ` · ${relationship}` : ''}
              {passTotal > 1 ? ` · ${passIndex + 1} of ${passTotal}` : ''}
            </p>
            {!isAttendeePaid && (
              <div className="mt-2.5 px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center gap-1.5 text-xs text-amber-200 font-bold">
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Pass Inactive — Complete Payment</span>
              </div>
            )}
          </div>

          <p
            className="mt-4 font-['Caveat',cursive] text-[19px] leading-snug -rotate-[1.5deg] origin-left"
            style={{ color: theme.accent }}
          >
            “{handNote}”
          </p>

          <ConfirmStamp
            theme={theme}
            label={labels.month ? `${labels.month.toUpperCase()} ${labels.day}` : 'ONE'}
            stamped={stamped}
            isConfirmed={isConfirmed}
            isPaid={isAttendeePaid}
          />
        </div>

        {/* ---------- STUB ---------- */}
        <div className="relative" style={{ height: STUB_HEIGHT, background: theme.stub }}>
          <div
            aria-hidden
            className="absolute top-0 left-[18px] right-[18px]"
            style={{ borderTop: `2px dashed ${theme.rule}` }}
          />
          <div className="h-full flex items-center justify-between gap-4 px-6">
            <div className="min-w-0 leading-tight">
              <span
                className="block text-[9.5px] font-bold uppercase tracking-[0.2em]"
                style={{ color: isAttendeePaid ? theme.muted : '#f59e0b' }}
              >
                {isAttendeePaid
                  ? (isConfirmed ? 'Scan at the door' : 'Official Pass')
                  : '⚠️ Pass Inactive'}
              </span>
              <span className="block font-mono text-[13px] font-semibold tracking-wider mt-1">
                {isAttendeePaid ? serial : 'NO ADMISSION'}
              </span>
              <span className="block text-[11px] mt-1.5" style={{ color: theme.muted }}>
                {isAttendeePaid ? labels.dateShort : 'Payment required to activate pass'}
              </span>
            </div>
            <div className="bg-white p-1.5 rounded-xl shrink-0 shadow-sm">
              {isAttendeePaid && qrUrl ? (
                <img src={qrUrl} alt="Check-in QR code" className="w-[84px] h-[84px] block" draggable={false} />
              ) : (
                <div className="w-[84px] h-[84px] flex flex-col items-center justify-center bg-amber-50 rounded-lg text-amber-800 p-1 text-center">
                  <Lock className="w-6 h-6 mb-1 text-amber-600" />
                  <span className="text-[9px] font-extrabold uppercase leading-tight">Pass Locked</span>
                  <span className="text-[8px] text-amber-600 leading-tight">No QR</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Foil sheen */}
        {interactive && !reduceMotion && (
          <motion.div
            aria-hidden
            className="absolute inset-0 pointer-events-none"
            style={{ backgroundImage: theme.foil, x: foilX, opacity: foilOpacity, mixBlendMode: theme.dark ? 'screen' : 'soft-light', scale: 1.6 }}
          />
        )}
      </div>
    </motion.div>
  );
};

export default TicketPass;
