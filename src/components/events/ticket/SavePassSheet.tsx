import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Download, Share2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { PassImage, canSharePassFiles } from './ticketImage';

interface SavePassSheetProps {
  passes: PassImage[];
  eventTitle: string;
  onClose: () => void;
}

/**
 * The pass images, ready to keep. Share opens the phone's share sheet (Save Image / Save to Files /
 * Print on iOS), Download saves the PNG, and pressing and holding an image works everywhere else,
 * including in-app browsers where neither of those is available.
 */
export const SavePassSheet: React.FC<SavePassSheetProps> = ({ passes, eventTitle, onClose }) => {
  const files = passes.map((p) => p.file);
  const canShare = canSharePassFiles(files);
  const [sharing, setSharing] = useState(false);

  const handleShare = async () => {
    setSharing(true);
    try {
      await navigator.share({ files });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        toast.error('Could not open sharing. Press and hold the pass to save it.');
      }
    } finally {
      setSharing(false);
    }
  };

  const plural = passes.length > 1;

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm overflow-y-auto overscroll-contain flex justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Save your pass for ${eventTitle}`}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm my-auto flex flex-col items-center gap-3 text-white"
      >
        <div className="w-full flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold">{plural ? `Your ${passes.length} passes are ready` : 'Your pass is ready'}</h3>
            <p className="text-xs text-white/70 mt-0.5">
              {canShare
                ? `Tap Save to Photos, or press and hold ${plural ? 'a pass' : 'the pass'} to save it.`
                : `Press and hold ${plural ? 'a pass' : 'the pass'}, then choose Save Image or Download Image.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 shrink-0 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="w-full flex gap-2">
          {canShare && (
            <button
              type="button"
              onClick={handleShare}
              disabled={sharing}
              className="flex-1 py-2.5 rounded-xl bg-[#FFD778] text-slate-950 text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-70"
            >
              <Share2 className="w-4 h-4" />
              <span>Save to Photos</span>
            </button>
          )}
          {passes.length === 1 && (
            <a
              href={passes[0].url}
              download={passes[0].file.name}
              className={`flex-1 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 ${
                canShare ? 'bg-white/10 border border-white/15 text-white' : 'bg-[#FFD778] text-slate-950'
              }`}
            >
              <Download className="w-4 h-4" />
              <span>Download</span>
            </a>
          )}
        </div>

        {passes.map((p) => (
          <figure key={p.url} className="w-full">
            <img
              src={p.url}
              alt={`Admission pass for ${p.name}`}
              className="w-full h-auto rounded-2xl shadow-2xl select-auto"
              style={{ WebkitTouchCallout: 'default' }}
            />
            {plural && (
              <figcaption className="mt-1.5 flex items-center justify-between text-xs text-white/80">
                <span className="font-semibold truncate">{p.name}</span>
                <a href={p.url} download={p.file.name} className="flex items-center gap-1 font-semibold text-[#FFE3A1] shrink-0">
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
              </figcaption>
            )}
          </figure>
        ))}
      </motion.div>
    </div>
  );
};

export default SavePassSheet;
