import React from 'react';
import { PricingTier } from '../../utils/pricingTiers';

interface TieredPricingDisplayProps {
  tiers: PricingTier[];
  /** 'light' on the event page, 'royal' on the saffron-and-gold invitation */
  variant?: 'light' | 'royal';
  className?: string;
}

const STYLES = {
  light: {
    cell: 'bg-orange-50/60 border-orange-100',
    label: 'text-slate-600',
    price: 'text-slate-900',
    free: 'text-emerald-600',
  },
  royal: {
    cell: 'bg-black/20 border-[#FFD778]/25',
    label: 'text-[#FFEFD2]/80',
    price: 'text-[#FFE3A1]',
    free: 'text-white',
  },
} as const;

/**
 * Admission per age group in a two-column grid. Each label sits above its price so cells never
 * overflow on narrow phones; with an odd number of tiers the last one spans both columns.
 */
export const TieredPricingDisplay: React.FC<TieredPricingDisplayProps> = ({ tiers, variant = 'light', className = '' }) => {
  if (tiers.length === 0) return null;
  const s = STYLES[variant];
  return (
    <ul className={`grid grid-cols-2 gap-2 ${className}`} aria-label="Ticket prices by age">
      {tiers.map((tier) => (
        <li key={tier.key} className={`min-w-0 rounded-xl border px-3 py-2 last:odd:col-span-2 ${s.cell}`}>
          <span className={`block truncate text-[11px] font-semibold leading-tight ${s.label}`}>{tier.label}</span>
          <span className={`block mt-0.5 text-base font-black leading-tight ${tier.isFree ? s.free : s.price}`}>
            {tier.priceLabel}
          </span>
        </li>
      ))}
    </ul>
  );
};

export default TieredPricingDisplay;
