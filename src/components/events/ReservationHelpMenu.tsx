import { Lock, Mail, MoreHorizontal, XCircle } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

interface ReservationHelpMenuProps {
  /** Whether this member may cancel; when not, the menu says the booking is non-refundable */
  canCancel: boolean;
  onCancel: () => void;
  disabled?: boolean;
  className?: string;
}

/**
 * The "⋯" menu for someone with a reservation: Help first, cancellation under it. This is the one
 * place a reservation is cancelled from, so cancelling is deliberate and never repeated on a page.
 */
export const ReservationHelpMenu: React.FC<ReservationHelpMenuProps> = ({
  canCancel,
  onCancel,
  disabled = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Help and reservation options"
        aria-haspopup="menu"
        aria-expanded={open}
        className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-black/5 transition-colors"
      >
        <MoreHorizontal className="w-5 h-5" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1.5 z-30 w-64 max-w-[calc(100vw-2rem)] rounded-2xl bg-white border border-slate-200 shadow-xl p-1.5 text-left"
        >
          <p className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Help</p>
          <a
            role="menuitem"
            href="mailto:momsfitnessmojo@gmail.com"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Mail className="w-4 h-4 text-slate-500 shrink-0" />
            <span>Email organizers</span>
          </a>
          <Link
            role="menuitem"
            to="/contact"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Mail className="w-4 h-4 text-slate-500 shrink-0" />
            <span>Contact form</span>
          </Link>

          <div className="my-1 border-t border-slate-100" />

          {canCancel ? (
            <button
              role="menuitem"
              type="button"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                onCancel();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 transition-colors"
            >
              <XCircle className="w-4 h-4 shrink-0" />
              <span>Cancel reservation</span>
            </button>
          ) : (
            <p className="flex items-start gap-2.5 px-3 py-2.5 text-xs text-slate-500 leading-relaxed">
              <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-px" />
              <span>Non-refundable booking. Cancellation isn't available for this event.</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default ReservationHelpMenu;
