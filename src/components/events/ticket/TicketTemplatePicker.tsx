import React from 'react';
import { motion } from 'framer-motion';
import { Check, Slash, QrCode } from 'lucide-react';
import { TicketTemplateId } from '../../../types';
import { TICKET_THEMES, TICKET_THEME_ORDER } from './ticketThemes';
import { TicketPass } from './TicketPass';
import { TicketEventInfo } from './ticketUtils';

const MINI_SCALE = 0.42;
const FULL_WIDTH = 340;

interface TicketTemplatePickerProps {
  value: TicketTemplateId;
  onChange: (id: TicketTemplateId) => void;
  sample: TicketEventInfo;
  attendeeName: string;
  note?: string;
}

/** Admin picker: select an animated pass design or standard None flow */
export const TicketTemplatePicker: React.FC<TicketTemplatePickerProps> = ({ value, onChange, sample, attendeeName, note }) => (
  <div role="radiogroup" aria-label="Ticket design" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
    {/* Option 0: None / Standard RSVP Flow (No Card Presentation or Pass Reveal) */}
    <motion.button
      type="button"
      role="radio"
      aria-checked={value === 'none'}
      onClick={() => onChange('none')}
      initial="rest"
      animate="rest"
      whileHover="hover"
      whileTap={{ scale: 0.98 }}
      className={`group relative text-left rounded-2xl border-2 overflow-hidden bg-white transition-all ${
        value === 'none'
          ? 'border-[#F25129] shadow-[0_8px_24px_-8px_rgba(242,81,41,0.45)] ring-1 ring-[#F25129]/30'
          : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      {/* Miniature Visual */}
      <div className="relative h-[168px] overflow-hidden flex flex-col items-center justify-center p-4 bg-gradient-to-br from-slate-50 via-slate-100 to-slate-200/70 border-b border-slate-100">
        <div className="w-full max-w-[250px] rounded-xl bg-white/95 backdrop-blur-xs border border-slate-200/90 shadow-xs p-3.5 flex flex-col items-center text-center">
          <div className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center mb-1.5 shadow-2xs">
            <Slash className="w-4 h-4 text-slate-500" />
          </div>
          <span className="text-xs font-black text-slate-800 tracking-tight">Standard RSVP</span>
          <span className="text-[10px] font-medium text-slate-500 leading-tight mt-0.5">
            Direct RSVP confirmation · Venue check-in QR
          </span>
          <div className="mt-2.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100/90 border border-slate-200/70 text-[9px] font-bold text-slate-600">
            <QrCode className="w-3 h-3 text-slate-500" />
            <span>No animated pass or card</span>
          </div>
        </div>

        {value === 'none' && (
          <motion.span
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-[#F25129] text-white flex items-center justify-center shadow-md"
          >
            <Check className="w-3.5 h-3.5" strokeWidth={3} />
          </motion.span>
        )}
      </div>

      {/* Copy */}
      <div className="p-3.5 border-t border-slate-100">
        <div className="flex items-baseline justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900">None (Standard Flow)</h4>
          <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full whitespace-nowrap">Default</span>
        </div>
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600 line-clamp-2">
          No card presentation or animated ticket pass. Attendees experience the clean, normal event page and RSVP check-in.
        </p>
      </div>
    </motion.button>
    {TICKET_THEME_ORDER.map((id) => {
      const theme = TICKET_THEMES[id];
      const selected = value === id;
      return (
        <motion.button
          key={id}
          type="button"
          role="radio"
          aria-checked={selected}
          onClick={() => onChange(id)}
          initial="rest"
          animate="rest"
          whileHover="hover"
          whileTap={{ scale: 0.98 }}
          className={`group relative text-left rounded-2xl border-2 overflow-hidden bg-white transition-colors ${
            selected ? 'border-[#F25129] shadow-[0_8px_24px_-8px_rgba(242,81,41,0.45)]' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          {/* Miniature */}
          <div
            className="relative h-[168px] overflow-hidden"
            style={{
              background: theme.dark
                ? `radial-gradient(circle at 50% 30%, ${theme.glow}, transparent 70%), #151210`
                : `radial-gradient(circle at 50% 30%, ${theme.glow}, transparent 70%), #fff7f2`,
            }}
          >
            <motion.div
              className="absolute pointer-events-none"
              style={{ left: '50%', top: 18, width: FULL_WIDTH, marginLeft: -FULL_WIDTH / 2, transformOrigin: 'top center' }}
              variants={{
                rest: { scale: MINI_SCALE, y: 0, rotate: -2 },
                hover: { scale: MINI_SCALE, y: -10, rotate: 0 },
              }}
              transition={{ type: 'spring', stiffness: 300, damping: 22 }}
            >
              <TicketPass
                theme={theme}
                event={sample}
                attendee={{ name: attendeeName, ageGroup: 'adult', relationship: 'self' }}
                serial={`${theme.serialPrefix}-24816`}
                note={note}
                interactive={false}
                stamped={selected}
                width={FULL_WIDTH}
              />
            </motion.div>
            {selected && (
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-[#F25129] text-white flex items-center justify-center shadow-md"
              >
                <Check className="w-3.5 h-3.5" strokeWidth={3} />
              </motion.span>
            )}
          </div>

          {/* Copy */}
          <div className="p-3.5 border-t border-slate-100">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900">{theme.name}</h4>
              <span className="text-[10px] font-semibold text-slate-400 whitespace-nowrap">{theme.mood}</span>
            </div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600 line-clamp-2">{theme.story}</p>
          </div>
        </motion.button>
      );
    })}
  </div>
);

export default TicketTemplatePicker;
