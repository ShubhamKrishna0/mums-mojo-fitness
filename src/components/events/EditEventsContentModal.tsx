import React, { useState } from 'react';
import { X, Sparkles, Image, Check, RotateCcw, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  EventsPageContent,
  DEFAULT_EVENTS_PAGE_CONTENT,
  updateEventsPageContent,
  resetEventsPageContent,
} from '../../services/siteContentService';
import { useAuth } from '../../contexts/AuthContext';
import { DeviceUploadButton } from '../common/DeviceUploadButton';

interface EditEventsContentModalProps {
  /** 'page' renders inline inside the admin console (no overlay or close button) */
  variant?: 'modal' | 'page';
  isOpen: boolean;
  onClose: () => void;
  currentContent: EventsPageContent;
  onSaved?: () => void;
}

const PRESET_HERO_IMAGES = [
  {
    name: 'Mom & Daughter Yoga (Default)',
    url: 'https://images.unsplash.com/photo-1544717305-2782549b5136?w=1200&auto=format&fit=crop&q=80',
  },
  {
    name: 'Fitness Training Outdoors',
    url: 'https://images.unsplash.com/photo-1518611012118-696072aa579a?w=1200&auto=format&fit=crop&q=80',
  },
  {
    name: 'Mom & Baby Stroller Workout',
    url: 'https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=1200&auto=format&fit=crop&q=80',
  },
  {
    name: 'Community Group Fitness',
    url: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=1200&auto=format&fit=crop&q=80',
  },
];

export const EditEventsContentModal: React.FC<EditEventsContentModalProps> = ({
  variant = 'modal',
  isOpen,
  onClose,
  currentContent,
  onSaved,
}) => {
  const { currentUser } = useAuth();
  const [formData, setFormData] = useState<EventsPageContent>({
    ...currentContent,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  if (!isOpen) return null;

  const handlePillarChange = (
    index: number,
    field: 'title' | 'description',
    value: string
  ) => {
    setFormData((prev) => {
      const updatedPillars = [...(prev.trustPillars || [])];
      updatedPillars[index] = {
        ...updatedPillars[index],
        [field]: value,
      };
      return { ...prev, trustPillars: updatedPillars };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await updateEventsPageContent(formData, currentUser?.id);
      toast.success('Events page content updated! 🎉');
      onSaved?.();
      onClose();
    } catch (err: any) {
      console.error('Failed to save content:', err);
      toast.error(err?.message || 'Failed to save changes');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    const confirmed = window.confirm(
      'Reset all Events page text, images, and pillars back to the initial defaults?'
    );
    if (!confirmed) return;

    setIsResetting(true);
    try {
      await resetEventsPageContent(currentUser?.id);
      setFormData(DEFAULT_EVENTS_PAGE_CONTENT);
      toast.success('Content reset to initial defaults');
      onSaved?.();
      onClose();
    } catch (err: any) {
      console.error('Failed to reset content:', err);
      toast.error('Failed to reset content');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className={variant === 'page' ? 'w-full' : 'fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-fadeIn'}>
      <div className={variant === 'page' ? 'relative w-full bg-white rounded-xl border border-gray-200 overflow-hidden flex flex-col' : 'relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]'}>
        {/* Modal Header (the admin console shows its own page header) */}
        {variant === 'modal' && (
        <div className="relative px-6 py-5 bg-gradient-to-r from-[#FFF5F0] via-[#FFEFE8] to-[#FFF8F5] border-b border-[#F25129]/15 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#F25129] text-white flex items-center justify-center shadow-md shadow-[#F25129]/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg sm:text-xl font-black text-slate-900 leading-tight">
                Customize Events Page
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Optional hero banner, trust pillars and footer
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-white/80 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        )}

        {/* Modal Form Body */}
        <form onSubmit={handleSave} className="overflow-y-auto flex-1 p-6 space-y-6">
          {/* Hero banner on/off: the hero wording and photo below are kept either way */}
          <label className="flex items-start justify-between gap-4 bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/70 cursor-pointer">
            <span>
              <span className="block text-sm font-bold text-slate-900">Show hero banner on the Events page</span>
              <span className="block text-xs text-slate-500 mt-0.5">
                Off: the page opens on search and filters. The hero wording and photo below are saved either way, so it can be switched back on any time.
              </span>
            </span>
            <input
              type="checkbox"
              checked={formData.showHero}
              onChange={(e) => setFormData({ ...formData, showHero: e.target.checked })}
              className="mt-1 h-5 w-5 shrink-0 accent-[#F25129] cursor-pointer"
            />
          </label>

          {/* Section 1: Hero Headlines */}
          <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
            <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
              <span>📌</span>
              <span>Hero Titles & Subtitles</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Hero Top Badge
                </label>
                <input
                  type="text"
                  value={formData.heroBadge}
                  onChange={(e) =>
                    setFormData({ ...formData, heroBadge: e.target.value })
                  }
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-[#F25129] focus:ring-2 focus:ring-[#F25129]/20 transition-all outline-none bg-white"
                  placeholder="e.g. ✨ UPCOMING MOJO EXPERIENCES"
                  required={formData.showHero}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Floating Handwritten Script
                </label>
                <input
                  type="text"
                  value={formData.heroCursiveText}
                  onChange={(e) =>
                    setFormData({ ...formData, heroCursiveText: e.target.value })
                  }
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-[#F25129] focus:ring-2 focus:ring-[#F25129]/20 transition-all outline-none bg-white font-['Caveat',cursive] text-base text-slate-800"
                  placeholder="e.g. Stronger Moms Happier Families ♡"
                  required={formData.showHero}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Main Hero Headline
              </label>
              <input
                type="text"
                value={formData.heroTitle}
                onChange={(e) =>
                  setFormData({ ...formData, heroTitle: e.target.value })
                }
                className="w-full text-sm sm:text-base font-bold px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-[#F25129] focus:ring-2 focus:ring-[#F25129]/20 transition-all outline-none bg-white text-slate-900"
                placeholder="e.g. Connect, Move & Grow Together"
                required={formData.showHero}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Hero Subtitle Description
              </label>
              <textarea
                value={formData.heroSubtitle}
                onChange={(e) =>
                  setFormData({ ...formData, heroSubtitle: e.target.value })
                }
                rows={2}
                className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-[#F25129] focus:ring-2 focus:ring-[#F25129]/20 transition-all outline-none bg-white text-slate-700"
                placeholder="Description encouraging moms to reserve spots..."
                required={formData.showHero}
              />
            </div>
          </div>

          {/* Section 2: Hero Visual & Sticker Badge */}
          <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
            <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
              <span>🖼️</span>
              <span>Hero Image & Ribbon Badges</span>
            </h4>

            {/* Image Preview & URL input */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
              <div className="sm:col-span-2 space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700 flex items-center gap-1">
                      <Image className="w-3.5 h-3.5 text-slate-400" />
                      <span>Hero Image URL</span>
                    </label>
                    <DeviceUploadButton
                      size="sm"
                      label="Upload Photo"
                      folder="events/hero"
                      onUploaded={(url) =>
                        setFormData({ ...formData, heroImageUrl: url })
                      }
                      title="Upload photo from mobile or computer"
                    />
                  </div>
                  <input
                    type="text"
                    value={formData.heroImageUrl}
                    onChange={(e) =>
                      setFormData({ ...formData, heroImageUrl: e.target.value })
                    }
                    className="w-full text-xs font-mono px-3.5 py-2 rounded-xl border border-slate-300 focus:border-[#F25129] focus:ring-2 focus:ring-[#F25129]/20 transition-all outline-none bg-white"
                    placeholder="https://... or /assets/..."
                    required={formData.showHero}
                  />
                </div>

                {/* Preset Picker */}
                <div>
                  <span className="text-[11px] font-semibold text-slate-500 block mb-1.5">
                    Or select from curated presets:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_HERO_IMAGES.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() =>
                          setFormData({ ...formData, heroImageUrl: preset.url })
                        }
                        className={`text-[11px] px-2.5 py-1 rounded-lg border transition-all ${
                          formData.heroImageUrl === preset.url
                            ? 'bg-[#F25129] text-white border-[#F25129] font-bold shadow-sm'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Preview Thumbnail */}
              <div className="relative rounded-2xl overflow-hidden border-2 border-white shadow-md aspect-video bg-slate-200">
                <img
                  src={formData.heroImageUrl}
                  alt="Preview"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src =
                      'https://images.unsplash.com/photo-1544717305-2782549b5136?w=1200&auto=format&fit=crop&q=80';
                  }}
                />
                <div className="absolute bottom-1 right-1 bg-black/60 text-white text-[9px] px-1.5 py-0.5 rounded backdrop-blur-xs font-mono">
                  Preview
                </div>
              </div>
            </div>

            {/* Coral Ribbon Sticker */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200/60">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ribbon Top Text (Small)
                </label>
                <input
                  type="text"
                  value={formData.ribbonTopText}
                  onChange={(e) =>
                    setFormData({ ...formData, ribbonTopText: e.target.value })
                  }
                  className="w-full text-xs font-bold uppercase tracking-wider px-3.5 py-2 rounded-xl border border-slate-300 focus:border-[#F25129] focus:ring-2 focus:ring-[#F25129]/20 transition-all outline-none bg-white"
                  placeholder="MOVE • CONNECT"
                  required={formData.showHero}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ribbon Bottom Text (Bold)
                </label>
                <input
                  type="text"
                  value={formData.ribbonBottomText}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      ribbonBottomText: e.target.value,
                    })
                  }
                  className="w-full text-xs font-bold uppercase tracking-wider px-3.5 py-2 rounded-xl border border-slate-300 focus:border-[#F25129] focus:ring-2 focus:ring-[#F25129]/20 transition-all outline-none bg-white"
                  placeholder="BELONG • THRIVE"
                  required={formData.showHero}
                />
              </div>
            </div>
          </div>

          {/* Section 3: Trust Pillars & Footer Cursive */}
          <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
            <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
              <span>🌟</span>
              <span>Trust Banner & Pillars (Bottom Section)</span>
            </h4>

            <div className="space-y-3">
              {(formData.trustPillars || []).map((pillar, idx) => (
                <div
                  key={idx}
                  className="p-3 bg-white rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3"
                >
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-bold text-slate-600 mb-0.5">
                      Pillar {idx + 1} Title
                    </label>
                    <input
                      type="text"
                      value={pillar.title}
                      onChange={(e) =>
                        handlePillarChange(idx, 'title', e.target.value)
                      }
                      className="w-full text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-200 focus:border-[#F25129] focus:ring-1 focus:ring-[#F25129]/20 outline-none"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 mb-0.5">
                      Pillar {idx + 1} Description
                    </label>
                    <input
                      type="text"
                      value={pillar.description}
                      onChange={(e) =>
                        handlePillarChange(idx, 'description', e.target.value)
                      }
                      className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 focus:border-[#F25129] focus:ring-1 focus:ring-[#F25129]/20 outline-none text-slate-600"
                      required
                    />
                  </div>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Bottom Signature Script
              </label>
              <input
                type="text"
                value={formData.footerCursiveText}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    footerCursiveText: e.target.value,
                  })
                }
                className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-[#F25129] focus:ring-2 focus:ring-[#F25129]/20 transition-all outline-none bg-white font-['Caveat',cursive] text-base text-[#F25129] font-bold"
                placeholder="More Than Fitness A Brighter You ♡"
                required
              />
            </div>
          </div>

          {/* Modal Actions */}
          <div className="pt-2 flex flex-col-reverse sm:flex-row items-center justify-between gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={handleReset}
              disabled={isResetting || isSaving}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to Defaults</span>
            </button>

            <div className="w-full sm:w-auto flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#F25129] to-[#FF825C] text-white text-xs font-bold shadow-md hover:shadow-lg hover:from-[#E0451F] hover:to-[#F25129] transition-all disabled:opacity-50"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving Changes...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>Save & Publish Changes</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
