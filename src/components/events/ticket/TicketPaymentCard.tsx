import React from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Users,
  Sparkles,
  Receipt,
  Check,
} from 'lucide-react';
import { formatAgeGroup, holdsTicket, TicketAttendee } from './ticketUtils';
import { PaymentService } from '../../../services/paymentService';
import { EventPricing } from '../../../types/payment';

export interface PaymentBreakdownInfo {
  totalPaidCents: number;
  subtotalCents: number;
  supportCents: number;
  stripeFeeCents: number;
  currency?: string;
  paymentMethod?: string;
  transactionCount?: number;
  lastPaidAt?: Date | string | null;
}

export interface TicketPaymentCardProps {
  eventId?: string;
  eventTitle: string;
  party: TicketAttendee[];
  paymentInfo?: PaymentBreakdownInfo | null;
  eventPricing?: EventPricing | null;
  onAddMember?: () => void;
  className?: string;
  isCompact?: boolean;
}

export const TicketPaymentCard: React.FC<TicketPaymentCardProps> = ({
  eventId,
  eventTitle,
  party,
  paymentInfo,
  eventPricing,
  className = '',
  isCompact = false,
}) => {
  const totalCents = paymentInfo?.totalPaidCents || 0;
  const subtotalCents = paymentInfo?.subtotalCents || 0;
  const supportCents = paymentInfo?.supportCents || 0;
  const stripeFeeCents = paymentInfo?.stripeFeeCents || 0;
  const txCount = paymentInfo?.transactionCount || 1;

  const formatDollars = (cents: number) => {
    return `$${(cents / 100).toFixed(2)}`;
  };

  // Per-member pricing helper: returns the ticket price in cents for this member
  const getMemberPrice = (member: TicketAttendee): number => {
    if (!eventPricing || eventPricing.isFree) return 0;
    return PaymentService.getPriceForAgeGroup(member.ageGroup || 'adult', eventPricing);
  };

  const isFree = totalCents === 0 && subtotalCents === 0;

  // The receipt covers ticket holders only; unpaid guests are handled on the RSVP page
  const members = party.filter((m) => holdsTicket(m, eventPricing));

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className={`relative w-full rounded-2xl overflow-hidden border border-[#FFD778]/25 bg-gradient-to-b from-white/[0.08] to-black/40 backdrop-blur-md text-[#FFF6E8] ${
        isCompact ? 'p-3.5 sm:p-4' : 'p-5 sm:p-6'
      } shadow-[0_12px_36px_rgba(110,28,6,0.3)] ${className}`}
    >
      {/* Top Header: Stripe / Mojo Verified Badge */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#FFD778]/15">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0 shadow-sm bg-emerald-500/20 border border-emerald-400/40 text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
          </span>
          <div>
            <span className="text-[10px] uppercase font-black tracking-wider flex items-center gap-1 text-emerald-400">
              <span>
                {isFree
                  ? 'RSVP Confirmed'
                  : paymentInfo?.paymentMethod === 'zelle'
                  ? 'Verified Zelle Payment'
                  : 'Verified Stripe Payment'}
              </span>
              <Check className="w-3 h-3 stroke-[3]" />
            </span>
            <span className="text-[11px] text-[#FFEFD2]/70 font-medium block">
              {isFree
                ? 'Official Event Admission'
                : txCount > 1
                ? `Updated across ${txCount} transactions`
                : '100% Guaranteed Official Ticket'}
            </span>
          </div>
        </div>

        {/* Total Amount Pill */}
        <div className="text-right">
          <span className="text-[9.5px] uppercase font-bold tracking-wider text-[#FFEFD2]/60 block">
            {isFree ? 'Admission' : 'Total Paid'}
          </span>
          <span className="text-base sm:text-lg font-black text-[#FFE3A1] font-mono tracking-tight">
            {isFree ? 'Free' : formatDollars(totalCents)}
          </span>
        </div>
      </div>

      {/* Itemized Financial Breakdown (only if paid) */}
      {!isFree && (
        <div className="py-3 space-y-1.5 text-xs border-b border-[#FFD778]/15">
          {/* Per-member ticket breakdown */}
          {eventPricing && members.length > 0 ? (
            <>
              {members.map((member, idx) => {
                const memberPrice = getMemberPrice(member);
                return (
                  <div key={member.attendeeId || member.id || idx} className="flex items-center justify-between text-[#FFEFD2]/80">
                    <span className="flex items-center gap-1.5">
                      <Receipt className="w-3.5 h-3.5 text-[#FFD778]/80" />
                      <span>{member.name} ({formatAgeGroup(member.ageGroup, eventId)})</span>
                    </span>
                    <span className="font-semibold font-mono text-white">
                      {memberPrice > 0 ? formatDollars(memberPrice) : 'Free'}
                    </span>
                  </div>
                );
              })}
            </>
          ) : (
            <div className="flex items-center justify-between text-[#FFEFD2]/80">
              <span className="flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-[#FFD778]/80" />
                <span>Event Tickets Subtotal</span>
              </span>
              <span className="font-semibold text-white font-mono">{formatDollars(subtotalCents)}</span>
            </div>
          )}

          {supportCents > 0 && (
            <div className="flex items-center justify-between text-[#FFEFD2]/80">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#FFE3A1]" />
                <span>Community Event Support</span>
              </span>
              <span className="font-semibold text-[#FFE3A1] font-mono">+{formatDollars(supportCents)}</span>
            </div>
          )}

          {stripeFeeCents > 0 && (
            <div className="flex items-center justify-between text-[#FFEFD2]/70 text-[11px]">
              <span className="flex items-center gap-1.5">
                <CreditCard className="w-3 h-3 text-[#FFD778]/60" />
                <span>Stripe Processing Fee</span>
              </span>
              <span className="font-mono text-[#FFEFD2]/70">+{formatDollars(stripeFeeCents)}</span>
            </div>
          )}
        </div>
      )}

      {/* Covered Attendees List */}
      <div className="pt-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFEFD2]/70 flex items-center gap-1">
            <Users className="w-3 h-3 text-[#FFD778]" />
            <span>Party Members Covered ({members.length})</span>
          </span>
        </div>

        <div className={`space-y-1.5 ${members.length > 3 ? 'max-h-28 overflow-y-auto pr-1' : ''}`}>
          {members.map((member, idx) => {
            return (
              <div
                key={member.attendeeId || member.id || idx}
                className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-[#8E2A12]/30 border border-[#FFD778]/15 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-[#FFD778]/20 text-[#FFE3A1] flex items-center justify-center text-[10px] font-bold shrink-0">
                    {idx + 1}
                  </span>
                  <span className="font-semibold text-white truncate">{member.name}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white/10 text-[#FFEFD2]/80 font-medium">
                    {formatAgeGroup(member.ageGroup, eventId)}
                  </span>
                </div>
                <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1 shrink-0">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Pass Ready</span>
                </span>
              </div>
            );
          })}
        </div>

      </div>

      {/* Verified Status Footer */}
      <div className="mt-3 pt-2.5 border-t border-[#FFD778]/10 flex items-center justify-between text-[10px] text-[#FFEFD2]/60">
        <span>Official Admission Pass Receipt</span>
        <span className="font-mono text-[#FFE3A1]/80 font-medium">Mojo Secured</span>
      </div>
    </motion.div>
  );
};

export default TicketPaymentCard;
