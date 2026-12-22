import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink, Loader2, X } from 'lucide-react';
import { getResizedPhotoUrl } from '../../utils/thumbnailUtils';

export interface LightboxImage {
  /** Full-size image. A Firebase Storage original falls back to its resized copy if it fails. */
  src: string;
  alt: string;
  title?: string;
  subtitle?: string;
  /** Optional call to action under the image: a site path ("/sponsors") or a full URL. */
  href?: string;
  hrefLabel?: string;
}

interface ImageLightboxProps {
  images: LightboxImage[];
  /** Index of the open image, or null when closed. */
  index: number | null;
  onClose: () => void;
  /** Enables previous/next (buttons, arrow keys, swipe) when there is more than one image. */
  onIndexChange?: (index: number) => void;
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
const SWIPE_MIN_PX = 50;

const isExternal = (href: string) => /^https?:\/\//i.test(href);

/** The 800px copy of a Firebase Storage upload (the size cards show, so usually cached), else the original. */
const previewOf = (src: string) => getResizedPhotoUrl(src, 'medium') || src;

/**
 * Shows the 800px copy at once, then swaps in the original when it has downloaded. Both have
 * the same proportions, so the swap only sharpens the picture.
 */
const LightboxPicture: React.FC<{ image: LightboxImage }> = ({ image }) => {
  const preview = useMemo(() => previewOf(image.src), [image.src]);
  const [shown, setShown] = useState(preview);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (preview === image.src) return;
    let cancelled = false;
    const full = new Image();
    full.onload = () => {
      if (!cancelled) setShown(image.src);
    };
    full.src = image.src;
    return () => {
      cancelled = true;
      full.onload = null;
    };
  }, [image.src, preview]);

  if (failed || !shown) {
    return <p className="pointer-events-auto px-6 text-center text-sm text-white/80">This image could not be loaded.</p>;
  }

  return (
    <>
      {!loaded && (
        <Loader2 className="absolute h-8 w-8 animate-spin text-white/70" aria-label="Loading image" />
      )}
      <img
        src={shown}
        alt={image.alt}
        draggable={false}
        decoding="async"
        onLoad={() => setLoaded(true)}
        // No resized copy yet (e.g. a brand-new upload): fall back to the original
        onError={() => (shown !== image.src ? setShown(image.src) : setFailed(true))}
        className={`pointer-events-auto max-h-full max-w-full select-none rounded-xl object-contain shadow-2xl shadow-black/50 transition-opacity duration-300 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </>
  );
};

/**
 * Full-screen image viewer: close button, Escape, click outside, arrow keys and swipe between
 * images, focus kept inside while open and returned to the opener on close.
 */
export const ImageLightbox: React.FC<ImageLightboxProps> = ({ images, index, onClose, onIndexChange }) => {
  const count = images.length;
  const isOpen = index !== null && index >= 0 && index < count;
  const current = isOpen ? images[index] : null;
  const canNavigate = isOpen && count > 1 && !!onIndexChange;
  const reduceMotion = useReducedMotion();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const go = useCallback(
    (delta: number) => {
      if (!canNavigate || index === null || !onIndexChange) return;
      onIndexChange((index + delta + count) % count);
    },
    [canNavigate, index, count, onIndexChange]
  );

  // Keyboard: Escape closes, arrows navigate, Tab stays inside the dialog
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        go(-1);
      } else if (e.key === 'ArrowRight') {
        go(1);
      } else if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (!dialogRef.current.contains(active) || (e.shiftKey && active === first)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, go, onClose]);

  // Lock page scroll without the page jumping sideways when the scrollbar disappears
  useEffect(() => {
    if (!isOpen) return;
    const html = document.documentElement;
    const body = document.body;
    const scrollbar = window.innerWidth - html.clientWidth;
    const prevOverflow = html.style.overflow;
    const prevPadding = body.style.paddingRight;
    html.style.overflow = 'hidden';
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    return () => {
      html.style.overflow = prevOverflow;
      body.style.paddingRight = prevPadding;
    };
  }, [isOpen]);

  // Move focus into the dialog and give it back to whatever opened it
  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, [isOpen]);

  // Warm the neighbours so next/previous show instantly
  useEffect(() => {
    if (!canNavigate || index === null) return;
    [images[(index + 1) % count], images[(index - 1 + count) % count]].forEach((img) => {
      if (img?.src) new Image().src = previewOf(img.src);
    });
  }, [canNavigate, index, count, images]);

  const onTouchStart = (e: React.TouchEvent) => {
    touchStart.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  };

  const duration = reduceMotion ? 0 : 0.2;
  const navButton =
    'pointer-events-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/20 transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';

  const cta = current?.href ? (
    isExternal(current.href) ? (
      <a
        href={current.href}
        target="_blank"
        rel="noopener noreferrer"
        className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-900 shadow-lg transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25129]"
      >
        <span>{current.hrefLabel || 'Visit website'}</span>
        <ExternalLink className="h-3.5 w-3.5" />
      </a>
    ) : (
      <Link
        to={current.href}
        onClick={onClose}
        className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-900 shadow-lg transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25129]"
      >
        <span>{current.hrefLabel || 'Learn more'}</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    )
  ) : null;

  return createPortal(
    <AnimatePresence>
      {isOpen && current && (
        <motion.div
          key="image-lightbox"
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={current.title ? `${current.title} image` : current.alt}
          className="fixed inset-0 z-[100] flex flex-col"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration }}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {/* Backdrop: a click anywhere outside the image and controls closes */}
          <div
            className="absolute inset-0 cursor-zoom-out bg-slate-950/90 backdrop-blur-md"
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Top bar */}
          <div className="pointer-events-none relative flex items-center justify-between gap-3 px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5">
            <span className="text-xs font-semibold tabular-nums tracking-wide text-white/70" aria-live="polite">
              {count > 1 ? `${(index ?? 0) + 1} / ${count}` : ''}
            </span>
            <div className="flex items-center gap-2">
              <a
                href={current.src}
                target="_blank"
                rel="noopener noreferrer"
                className={navButton}
                aria-label="Open full-size image in a new tab"
                title="Open full size"
              >
                <ExternalLink className="h-5 w-5" />
              </a>
              <button ref={closeRef} type="button" onClick={onClose} className={navButton} aria-label="Close" title="Close (Esc)">
                <X className="h-6 w-6" />
              </button>
            </div>
          </div>

          {/* Image */}
          <div className="pointer-events-none relative flex min-h-0 flex-1 items-center justify-center px-3 sm:px-20">
            <motion.div
              key={current.src}
              className="flex h-full w-full items-center justify-center"
              initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration }}
            >
              <LightboxPicture key={current.src} image={current} />
            </motion.div>

            {canNavigate && (
              <>
                <button
                  type="button"
                  onClick={() => go(-1)}
                  className={`${navButton} absolute left-4 top-1/2 hidden -translate-y-1/2 sm:inline-flex`}
                  aria-label="Previous image"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={() => go(1)}
                  className={`${navButton} absolute right-4 top-1/2 hidden -translate-y-1/2 sm:inline-flex`}
                  aria-label="Next image"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}
          </div>

          {/* Caption */}
          <div className="pointer-events-none relative flex items-center justify-center gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
            {canNavigate && (
              <button type="button" onClick={() => go(-1)} className={`${navButton} sm:hidden`} aria-label="Previous image">
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}
            {(current.title || current.subtitle || cta) && (
              <div className="flex min-w-0 flex-col items-center gap-2 text-center sm:flex-row sm:gap-4 sm:text-left">
                {(current.title || current.subtitle) && (
                  <div className="min-w-0">
                    {current.subtitle && (
                      <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300">{current.subtitle}</p>
                    )}
                    {current.title && <p className="truncate text-base font-semibold text-white">{current.title}</p>}
                  </div>
                )}
                {cta}
              </div>
            )}
            {canNavigate && (
              <button type="button" onClick={() => go(1)} className={`${navButton} sm:hidden`} aria-label="Next image">
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

export default ImageLightbox;
