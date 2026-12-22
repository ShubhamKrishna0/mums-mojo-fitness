import React from 'react';
import { Maximize2 } from 'lucide-react';
import { StorageImage } from '../ui/StorageImage';
import type { ResizedSize } from '../../utils/thumbnailUtils';
import { getSponsorInitials } from '../../utils/sponsorImages';

interface SponsorFlyerButtonProps {
  src: string;
  name: string;
  onOpen: () => void;
  /** Resized copy to show: medium for grid cards, large for the spotlight. */
  size?: ResizedSize;
  className?: string;
  eager?: boolean;
}

/**
 * A partner's flyer shown whole (never cropped), on a soft blurred copy of itself, that opens the
 * full-size viewer when clicked.
 */
export const SponsorFlyerButton: React.FC<SponsorFlyerButtonProps> = ({
  src,
  name,
  onOpen,
  size = 'medium',
  className = '',
  eager = false,
}) => (
  <button
    type="button"
    onClick={onOpen}
    aria-label={`View ${name} flyer full size`}
    className={`group/flyer relative block w-full cursor-zoom-in overflow-hidden bg-slate-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#F25129]/50 ${className}`}
  >
    <StorageImage
      src={src}
      size={size}
      eager={eager}
      alt=""
      aria-hidden="true"
      className="absolute inset-0 h-full w-full scale-125 object-cover blur-2xl"
    />
    <StorageImage
      src={src}
      size={size}
      eager={eager}
      alt={`${name} flyer`}
      className="relative h-full w-full object-contain transition-transform duration-500 ease-out group-hover/flyer:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover/flyer:scale-100"
    />
    <span className="pointer-events-none absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900/75 px-3 py-1.5 text-[11px] font-semibold text-white shadow-lg backdrop-blur-sm transition-opacity duration-200 group-focus-visible/flyer:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/flyer:opacity-100">
      <Maximize2 className="h-3.5 w-3.5" />
      <span>View flyer</span>
    </span>
  </button>
);

const MARK_SIZES = {
  sm: 'h-10 w-10 rounded-xl text-sm',
  md: 'h-12 w-12 rounded-xl text-base',
  lg: 'h-14 w-14 rounded-2xl text-lg',
} as const;

const MARK_TONES = {
  premier: 'from-amber-300 to-[#F25129] text-white',
  champion: 'from-indigo-400 to-indigo-600 text-white',
  local: 'from-emerald-400 to-emerald-600 text-white',
} as const;

interface SponsorBrandMarkProps {
  name: string;
  /** A real logo (not the flyer). Without one the partner's initials are shown. */
  logo?: string;
  size?: keyof typeof MARK_SIZES;
  tone?: keyof typeof MARK_TONES;
}

export const SponsorBrandMark: React.FC<SponsorBrandMarkProps> = ({ name, logo, size = 'md', tone = 'champion' }) =>
  logo ? (
    <StorageImage
      src={logo}
      size="small"
      alt={`${name} logo`}
      className={`${MARK_SIZES[size]} flex-shrink-0 border border-slate-100 bg-white object-contain p-1 shadow-sm`}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`${MARK_SIZES[size]} ${MARK_TONES[tone]} inline-flex flex-shrink-0 select-none items-center justify-center bg-gradient-to-br font-black tracking-wide shadow-sm`}
    >
      {getSponsorInitials(name)}
    </span>
  );
