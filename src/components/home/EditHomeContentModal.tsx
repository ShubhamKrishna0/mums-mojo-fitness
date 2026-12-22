import React, { useState } from 'react';
import {
  X,
  Sparkles,
  Image as ImageIcon,
  Check,
  RotateCcw,
  Loader2,
  AlertTriangle,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Layers,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  HomePageContent,
  DEFAULT_HOME_PAGE_CONTENT,
  updateHomePageContent,
  resetHomePageContent,
} from '../../services/homeContentService';
import { useAuth } from '../../contexts/AuthContext';
import { DeviceUploadButton } from '../common/DeviceUploadButton';

interface EditHomeContentModalProps {
  /** 'page' renders inline inside the admin console (no overlay or close button) */
  variant?: 'modal' | 'page';
  isOpen: boolean;
  onClose: () => void;
  currentContent: HomePageContent;
  onSaved?: () => void;
}

type TabType =
  | 'hero'
  | 'founder'
  | 'whatWeDo'
  | 'upcoming'
  | 'inquiries'
  | 'partners'
  | 'stats'
  | 'reviews';

const PRESET_HERO_IMAGES = [
  ...(DEFAULT_HOME_PAGE_CONTENT.hero.heroImages ?? []).map((url, index) => ({
    name: `Community photo ${index + 1}`,
    url,
  })),
  {
    name: '4 Moms Laughing in Sun',
    url: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1200&q=80',
  },
  {
    name: 'Outdoor Community Training',
    url: 'https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=1200&q=80',
  },
];

const PRESET_FOUNDER_IMAGES = [
  {
    name: 'Aina Rai (Founder Photo)',
    url: '/images/_founder-profile.jpg',
  },
  {
    name: 'Founder Profile Card',
    url: '/images/founder-profile.jpg',
  },
  {
    name: 'Founder Smiling Outdoors',
    url: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=1000&q=80',
  },
  {
    name: 'Founder in Athletic Tank',
    url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=1000&q=80',
  },
];

interface CharFieldProps {
  label: string;
  value: string;
  onChange: (val: string) => void;
  maxChars?: number;
  placeholder?: string;
  rows?: number;
  isTextarea?: boolean;
  fontStyle?: 'default' | 'handwriting' | 'serif';
  required?: boolean;
  helpText?: string;
}

const CharField: React.FC<CharFieldProps> = ({
  label,
  value = '',
  onChange,
  maxChars = 60,
  placeholder,
  rows = 3,
  isTextarea = false,
  fontStyle = 'default',
  required = false,
  helpText,
}) => {
  const currentLength = (value || '').length;
  const isApproaching = currentLength >= maxChars * 0.85;
  const isOver = currentLength > maxChars;

  let fontClass = 'text-slate-800';
  if (fontStyle === 'handwriting') fontClass = 'font-["Caveat",cursive] text-lg text-[#F25129] font-bold';
  if (fontStyle === 'serif') fontClass = 'font-["Playfair_Display",serif] text-slate-900 font-bold';

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-bold text-slate-700">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
        <span
          className={`text-[10px] px-1.5 py-0.5 rounded font-mono transition-colors ${
            isOver
              ? 'bg-rose-100 text-rose-700 font-bold'
              : isApproaching
              ? 'bg-amber-100 text-amber-800 font-semibold'
              : 'bg-slate-100 text-slate-500'
          }`}
        >
          {currentLength} / {maxChars} chars
        </span>
      </div>

      {isTextarea ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={rows}
          placeholder={placeholder}
          required={required}
          className={`w-full text-xs sm:text-sm px-3 py-2 rounded-xl border transition-all outline-none bg-white ${fontClass} ${
            isOver
              ? 'border-rose-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
              : 'border-slate-300 focus:border-[#F25129] focus:ring-2 focus:ring-[#F25129]/20'
          }`}
        />
      ) : (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          required={required}
          className={`w-full text-xs sm:text-sm px-3 py-2 rounded-xl border transition-all outline-none bg-white ${fontClass} ${
            isOver
              ? 'border-rose-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
              : 'border-slate-300 focus:border-[#F25129] focus:ring-2 focus:ring-[#F25129]/20'
          }`}
        />
      )}

      {isOver && (
        <p className="text-[11px] text-rose-600 flex items-center gap-1 font-medium">
          <AlertTriangle className="w-3 h-3 flex-shrink-0" />
          <span>Exceeds recommended length. Card copy may wrap or alter layout.</span>
        </p>
      )}

      {helpText && !isOver && (
        <p className="text-[10px] text-slate-400">{helpText}</p>
      )}
    </div>
  );
};

export const EditHomeContentModal: React.FC<EditHomeContentModalProps> = ({
  variant = 'modal',
  isOpen,
  onClose,
  currentContent,
  onSaved,
}) => {
  const { currentUser } = useAuth();
  const [activeTab, setActiveTab] = useState<TabType>('hero');
  const [formData, setFormData] = useState<HomePageContent>({
    ...DEFAULT_HOME_PAGE_CONTENT,
    ...currentContent,
    hero: {
      ...DEFAULT_HOME_PAGE_CONTENT.hero,
      ...(currentContent?.hero || {}),
      heroImages:
        Array.isArray(currentContent?.hero?.heroImages) && currentContent.hero.heroImages.length > 0
          ? currentContent.hero.heroImages
          : DEFAULT_HOME_PAGE_CONTENT.hero.heroImages,
    },
    stats: {
      ...DEFAULT_HOME_PAGE_CONTENT.stats,
      ...(currentContent?.stats || {}),
    },
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [newSlideUrl, setNewSlideUrl] = useState('');

  const currentSlides: string[] =
    Array.isArray(formData.hero.heroImages) && formData.hero.heroImages.length > 0
      ? formData.hero.heroImages
      : formData.hero.heroImageUrl
      ? [formData.hero.heroImageUrl]
      : [];

  const handleAddSlide = (urlToAdd?: string) => {
    const url = (urlToAdd || newSlideUrl).trim();
    if (!url) {
      toast.error('Please enter a valid image URL');
      return;
    }
    const updated = [...currentSlides, url];
    updateField(['hero', 'heroImages'], updated);
    if (!formData.hero.heroImageUrl) {
      updateField(['hero', 'heroImageUrl'], url);
    }
    if (!urlToAdd) setNewSlideUrl('');
    toast.success('Added to hero slideshow! 📸');
  };

  const handleRemoveSlide = (idx: number) => {
    if (currentSlides.length <= 1) {
      toast.error('Keep at least 1 image for the hero slideshow');
      return;
    }
    const updated = currentSlides.filter((_, i) => i !== idx);
    updateField(['hero', 'heroImages'], updated);
    if (idx === 0 && updated.length > 0) {
      updateField(['hero', 'heroImageUrl'], updated[0]);
    }
    toast.success('Slide removed');
  };

  const handleMoveSlide = (idx: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= currentSlides.length) return;
    const updated = [...currentSlides];
    const temp = updated[idx];
    updated[idx] = updated[targetIdx];
    updated[targetIdx] = temp;
    updateField(['hero', 'heroImages'], updated);
    updateField(['hero', 'heroImageUrl'], updated[0]);
  };

  const handleSlideChange = (idx: number, newUrl: string) => {
    const updated = [...currentSlides];
    updated[idx] = newUrl;
    updateField(['hero', 'heroImages'], updated);
    if (idx === 0) {
      updateField(['hero', 'heroImageUrl'], newUrl);
    }
  };

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await updateHomePageContent(formData, currentUser?.id);
      toast.success('Home page updated in real time! 🎉');
      onSaved?.();
      onClose();
    } catch (err: unknown) {
      console.error('Failed to save home content:', err);
      const msg = err instanceof Error ? err.message : 'Failed to save changes';
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    const confirmed = window.confirm(
      'Reset all Home page headlines, cards, photos, and copy back to initial defaults?'
    );
    if (!confirmed) return;

    setIsResetting(true);
    try {
      await resetHomePageContent(currentUser?.id);
      setFormData(DEFAULT_HOME_PAGE_CONTENT);
      toast.success('Home page reset to initial defaults');
      onSaved?.();
      onClose();
    } catch (err: unknown) {
      console.error('Failed to reset content:', err);
      const msg = err instanceof Error ? err.message : 'Failed to reset content';
      toast.error(msg);
    } finally {
      setIsResetting(false);
    }
  };

  // Helper to update deeply nested fields cleanly
  const updateField = (path: string[], value: unknown) => {
    setFormData((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      let current = next;
      for (let i = 0; i < path.length - 1; i++) {
        if (!current[path[i]]) {
          current[path[i]] = {};
        }
        current = current[path[i]];
      }
      current[path[path.length - 1]] = value;
      return next;
    });
  };

  return (
    <div className={variant === 'page' ? 'w-full' : 'fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-fadeIn'}>
      <div className={variant === 'page' ? 'relative w-full bg-white rounded-xl border border-gray-200 overflow-hidden flex flex-col' : 'relative w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[92vh]'}>
        {/* Modal Header (the admin console shows its own page header) */}
        {variant === 'modal' && (
        <div className="relative px-6 py-4 bg-gradient-to-r from-[#FFF5F0] via-[#FFEFE8] to-[#FFF8F5] border-b border-[#F25129]/15 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#F25129] text-white flex items-center justify-center shadow-md shadow-[#F25129]/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 leading-tight">
                Customize Home Page
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Dynamic headlines, copy, photos & word length limits to preserve layout balance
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

        {/* Tab Navigation */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 flex items-center gap-1 overflow-x-auto no-scrollbar flex-shrink-0">
          {[
            { id: 'hero', label: 'Hero Section', icon: '🌟' },
            { id: 'founder', label: 'Founder Story', icon: '👩‍👧' },
            { id: 'whatWeDo', label: 'What We Do', icon: '🏃‍♀️' },
            { id: 'upcoming', label: 'Upcoming Events', icon: '📅' },
            { id: 'inquiries', label: 'Bring MFM Form', icon: '📍' },
            { id: 'partners', label: 'Partners & Sponsors', icon: '🤝' },
            { id: 'stats', label: 'Moms Count & Stats', icon: '📊' },
            { id: 'reviews', label: 'Footer & Copyright', icon: '🖋️' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as TabType)}
              className={`px-3 py-2.5 text-xs font-bold whitespace-nowrap border-b-2 flex items-center gap-1.5 transition-all ${
                activeTab === tab.id
                  ? 'border-[#F25129] text-[#F25129] bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/60'
              }`}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Modal Form Body */}
        <form onSubmit={handleSave} className="overflow-y-auto flex-1 p-6 space-y-6">
          {/* TAB 1: HERO SECTION */}
          {activeTab === 'hero' && (
            <div className="space-y-5">
              <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
                  <span>📌</span>
                  <span>Hero Headlines & Slogans</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <CharField
                    label="Top Handwritten Slogan"
                    value={formData.hero.slogan}
                    onChange={(v) => updateField(['hero', 'slogan'], v)}
                    maxChars={40}
                    fontStyle="handwriting"
                    placeholder="Stronger Moms Brighter Communities"
                    required
                  />

                  <CharField
                    label="Floating Photo Cursive Note"
                    value={formData.hero.heroCursiveDoodle}
                    onChange={(v) => updateField(['hero', 'heroCursiveDoodle'], v)}
                    maxChars={45}
                    fontStyle="handwriting"
                    placeholder="More than workouts We're a village ♡"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <CharField
                    label="Headline Lead (Dark Serif)"
                    value={formData.hero.titleLead}
                    onChange={(v) => updateField(['hero', 'titleLead'], v)}
                    maxChars={25}
                    fontStyle="serif"
                    placeholder="Where Fitness"
                    required
                  />

                  <CharField
                    label="Headline Highlight (Coral Serif)"
                    value={formData.hero.titleHighlight}
                    onChange={(v) => updateField(['hero', 'titleHighlight'], v)}
                    maxChars={25}
                    fontStyle="serif"
                    placeholder="Friendship"
                    required
                  />
                </div>

                <CharField
                  label="Hero Subtitle"
                  value={formData.hero.subtitle}
                  onChange={(v) => updateField(['hero', 'subtitle'], v)}
                  maxChars={115}
                  isTextarea
                  rows={2}
                  placeholder="Fitness, friendship and community for moms in every season of motherhood."
                  required
                />
              </div>

              {/* Hero Image Carousel & Buttons */}
              <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
                    <Layers className="w-4 h-4" />
                    <span>Hero Sliding Carousel (Homepage First Visual)</span>
                  </h4>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] bg-[#FFEFE8] text-[#F25129] px-2.5 py-0.5 rounded-full font-bold">
                      {currentSlides.length} {currentSlides.length === 1 ? 'Slide' : 'Slides'}
                    </span>
                    <label className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                      <span>Speed:</span>
                      <select
                        value={formData.hero.slideDuration || 4}
                        onChange={(e) => updateField(['hero', 'slideDuration'], Number(e.target.value))}
                        className="text-xs bg-white border border-slate-300 rounded-md px-1.5 py-0.5 font-bold text-slate-700 outline-none"
                      >
                        <option value={3}>3 sec</option>
                        <option value={4}>4 sec</option>
                        <option value={5}>5 sec</option>
                        <option value={6}>6 sec</option>
                      </select>
                    </label>
                  </div>
                </div>

                {/* Slides List */}
                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {currentSlides.map((slideUrl, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2.5 bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-xs hover:border-[#F25129]/30 transition-all"
                    >
                      {/* Slide Badge */}
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded-md bg-slate-100 text-slate-700 shrink-0">
                        {idx === 0 ? '#1 (Cover)' : `#${idx + 1}`}
                      </span>

                      {/* Thumbnail Preview */}
                      <div className="w-12 h-9 rounded-lg overflow-hidden bg-slate-200 border border-slate-200 shrink-0">
                        <img
                          src={slideUrl}
                          alt={`Slide ${idx + 1}`}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1200&q=80';
                          }}
                        />
                      </div>

                      {/* URL Input */}
                      <input
                        type="text"
                        value={slideUrl}
                        onChange={(e) => handleSlideChange(idx, e.target.value)}
                        placeholder="Image URL"
                        className="flex-1 min-w-0 text-xs font-mono px-2.5 py-1.5 rounded-lg border border-slate-200 focus:border-[#F25129] outline-none"
                      />

                      {/* Device Replace Button */}
                      <DeviceUploadButton
                        variant="compact"
                        size="sm"
                        label="Replace"
                        folder="homepage/hero"
                        onUploaded={(url) => handleSlideChange(idx, url)}
                        title="Upload photo from mobile or computer to replace this slide"
                      />

                      {/* Reorder and Delete Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMoveSlide(idx, 'up')}
                          disabled={idx === 0}
                          aria-label="Move slide up"
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 disabled:pointer-events-none rounded hover:bg-slate-100"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveSlide(idx, 'down')}
                          disabled={idx === currentSlides.length - 1}
                          aria-label="Move slide down"
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 disabled:pointer-events-none rounded hover:bg-slate-100"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveSlide(idx)}
                          disabled={currentSlides.length <= 1}
                          aria-label="Remove slide"
                          className="p-1 text-red-400 hover:text-red-600 disabled:opacity-30 disabled:pointer-events-none rounded hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add New Slide Row */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                  <div className="flex-1 flex items-center gap-2">
                    <input
                      type="text"
                      value={newSlideUrl}
                      onChange={(e) => setNewSlideUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddSlide();
                        }
                      }}
                      placeholder="Paste image URL to add new slide..."
                      className="flex-1 text-xs font-mono px-3 py-2 rounded-xl border border-slate-300 focus:border-[#F25129] outline-none bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddSlide()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add URL</span>
                    </button>
                  </div>
                  <DeviceUploadButton
                    variant="primary"
                    size="md"
                    label="📸 Upload Photo from Device"
                    folder="homepage/hero"
                    onUploaded={(url) => handleAddSlide(url)}
                    title="Upload photo from your phone or computer to add as slide"
                  />
                </div>

                {/* One-Click Presets from Authentic Community Events */}
                <div className="pt-2 border-t border-slate-200/60">
                  <span className="text-[11px] font-semibold text-slate-500 block mb-1.5">
                    Click to add authentic MFM Community Event photos:
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {PRESET_HERO_IMAGES.map((preset) => {
                      const isAlreadyIn = currentSlides.includes(preset.url);
                      return (
                        <button
                          key={preset.url}
                          type="button"
                          onClick={() => {
                            if (!isAlreadyIn) {
                              handleAddSlide(preset.url);
                            }
                          }}
                          className={`text-[11px] px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1 ${
                            isAlreadyIn
                              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-default'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-[#F25129] hover:text-[#F25129] hover:bg-[#FFEFE8]/30 font-medium'
                          }`}
                        >
                          {!isAlreadyIn && <Plus className="w-3 h-3 text-[#F25129]" />}
                          <span>{preset.name}</span>
                          {isAlreadyIn && <span className="text-[10px] text-emerald-600 font-bold">✓ Added</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200/60">
                  <CharField
                    label="Primary CTA Button Text"
                    value={formData.hero.ctaPrimaryText}
                    onChange={(v) => updateField(['hero', 'ctaPrimaryText'], v)}
                    maxChars={20}
                    placeholder="Join MFM →"
                    required
                  />
                  <CharField
                    label="Primary CTA Link Destination"
                    value={formData.hero.ctaPrimaryLink}
                    onChange={(v) => updateField(['hero', 'ctaPrimaryLink'], v)}
                    maxChars={40}
                    placeholder="/register"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <CharField
                    label="Secondary CTA Button Text"
                    value={formData.hero.ctaSecondaryText}
                    onChange={(v) => updateField(['hero', 'ctaSecondaryText'], v)}
                    maxChars={20}
                    placeholder="Explore Events"
                    required
                  />
                  <CharField
                    label="Secondary CTA Link Destination"
                    value={formData.hero.ctaSecondaryLink}
                    onChange={(v) => updateField(['hero', 'ctaSecondaryLink'], v)}
                    maxChars={40}
                    placeholder="/events"
                    required
                  />
                </div>

                {/* Trust Badges */}
                <div className="pt-3 border-t border-slate-200/60">
                  <span className="block text-xs font-bold text-slate-700 mb-2">
                    Hero Trust Badges (Under Buttons)
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <CharField
                      label="Trust Badge 1"
                      value={formData.hero.trustBadge1}
                      onChange={(v) => updateField(['hero', 'trustBadge1'], v)}
                      maxChars={25}
                      placeholder="Real Connections"
                      required
                    />
                    <CharField
                      label="Trust Badge 2"
                      value={formData.hero.trustBadge2}
                      onChange={(v) => updateField(['hero', 'trustBadge2'], v)}
                      maxChars={25}
                      placeholder="Healthier Happier Moms"
                      required
                    />
                    <CharField
                      label="Trust Badge 3"
                      value={formData.hero.trustBadge3}
                      onChange={(v) => updateField(['hero', 'trustBadge3'], v)}
                      maxChars={25}
                      placeholder="Stronger Communities"
                      required
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: FOUNDER STORY */}
          {activeTab === 'founder' && (
            <div className="space-y-5">
              <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
                  <span>🎥</span>
                  <span>Video Spotlight Card</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
                  <div className="sm:col-span-2 space-y-3">
                    <CharField
                      label="Top Handwritten Script"
                      value={formData.founder.cardCursiveTag}
                      onChange={(v) => updateField(['founder', 'cardCursiveTag'], v)}
                      maxChars={35}
                      fontStyle="handwriting"
                      placeholder="A stronger happier you ♡"
                      required
                    />

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-bold text-slate-700">
                          Video Thumbnail Image URL
                        </label>
                        <DeviceUploadButton
                          size="sm"
                          label="Upload Photo"
                          folder="homepage/founder"
                          onUploaded={(url) => updateField(['founder', 'videoThumbnailUrl'], url)}
                          title="Upload thumbnail photo from mobile or computer"
                        />
                      </div>
                      <input
                        type="text"
                        value={formData.founder.videoThumbnailUrl}
                        onChange={(e) => updateField(['founder', 'videoThumbnailUrl'], e.target.value)}
                        className="w-full text-xs font-mono px-3 py-2 rounded-xl border border-slate-300 focus:border-[#F25129] outline-none"
                        required
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {PRESET_FOUNDER_IMAGES.map((preset) => (
                        <button
                          key={preset.url}
                          type="button"
                          onClick={() => updateField(['founder', 'videoThumbnailUrl'], preset.url)}
                          className={`text-[11px] px-2.5 py-1 rounded-lg border transition-all ${
                            formData.founder.videoThumbnailUrl === preset.url
                              ? 'bg-[#F25129] text-white border-[#F25129] font-bold'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {preset.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="relative rounded-2xl overflow-hidden border-2 border-white shadow-md aspect-video bg-slate-200">
                    <img
                      src={formData.founder.videoThumbnailUrl}
                      alt="Founder Preview"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-2 left-2 bg-black/70 text-white text-[10px] px-2 py-0.5 rounded-full font-mono">
                      {formData.founder.videoDuration}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200/60">
                  <CharField
                    label="Duration Badge"
                    value={formData.founder.videoDuration}
                    onChange={(v) => updateField(['founder', 'videoDuration'], v)}
                    maxChars={10}
                    placeholder="2:36"
                    required
                  />
                  <CharField
                    label="Play Button Text"
                    value={formData.founder.videoPlayText}
                    onChange={(v) => updateField(['founder', 'videoPlayText'], v)}
                    maxChars={15}
                    placeholder="PLAY VIDEO"
                    required
                  />
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-slate-700">
                        Video Embed or File
                      </label>
                      <DeviceUploadButton
                        size="sm"
                        accept="video/*"
                        label="Upload Video"
                        folder="homepage/videos"
                        onUploaded={(url) => updateField(['founder', 'videoEmbedUrl'], url)}
                        title="Upload MP4 or video from mobile or computer"
                      />
                    </div>
                    <input
                      type="text"
                      value={formData.founder.videoEmbedUrl || ''}
                      onChange={(e) => updateField(['founder', 'videoEmbedUrl'], e.target.value)}
                      placeholder="YouTube/Vimeo embed URL or upload MP4/MOV from device"
                      className="w-full text-xs font-mono px-3 py-2 rounded-xl border border-slate-300 focus:border-[#F25129] outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Founder Letter Content */}
              <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
                  <span>✍️</span>
                  <span>Founder Letter & Signature</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <CharField
                    label="Headline Lead (Dark Serif)"
                    value={formData.founder.headlineLead}
                    onChange={(v) => updateField(['founder', 'headlineLead'], v)}
                    maxChars={30}
                    fontStyle="serif"
                    placeholder="Let Me Tell You About"
                    required
                  />
                  <CharField
                    label="Headline Highlight (Coral Serif)"
                    value={formData.founder.headlineHighlight}
                    onChange={(v) => updateField(['founder', 'headlineHighlight'], v)}
                    maxChars={15}
                    fontStyle="serif"
                    placeholder="MFM"
                    required
                  />
                </div>

                <CharField
                  label="Paragraph 1 (Main Bio)"
                  value={formData.founder.paragraph1}
                  onChange={(v) => updateField(['founder', 'paragraph1'], v)}
                  maxChars={280}
                  isTextarea
                  rows={3}
                  placeholder="Hi, I'm the founder of Moms Fitness Mojo..."
                  required
                />

                <CharField
                  label="Paragraph 2 (Invitation to Watch Story)"
                  value={formData.founder.paragraph2}
                  onChange={(v) => updateField(['founder', 'paragraph2'], v)}
                  maxChars={130}
                  isTextarea
                  rows={2}
                  placeholder="Watch the story behind MFM and what we do..."
                  required
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200/60">
                  <CharField
                    label="Signature Script"
                    value={formData.founder.signatureCursive}
                    onChange={(v) => updateField(['founder', 'signatureCursive'], v)}
                    maxChars={25}
                    fontStyle="handwriting"
                    placeholder="xoxo, Jo"
                    required
                  />
                  <CharField
                    label="Signature Role Subtitle"
                    value={formData.founder.signatureRole}
                    onChange={(v) => updateField(['founder', 'signatureRole'], v)}
                    maxChars={35}
                    placeholder="Founder, Moms Fitness Mojo"
                    required
                  />
                  <CharField
                    label="Slanted Right Slogan Sticker"
                    value={formData.founder.floatingSticker}
                    onChange={(v) => updateField(['founder', 'floatingSticker'], v)}
                    maxChars={45}
                    fontStyle="handwriting"
                    placeholder="Real Moms Real Friendship Real Change ♡"
                    required
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: WHAT WE DO (3 PILLARS) */}
          {activeTab === 'whatWeDo' && (
            <div className="space-y-5">
              <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
                  <span>🏃‍♀️</span>
                  <span>Section Header</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <CharField
                    label="Section Headline"
                    value={formData.whatWeDo.title}
                    onChange={(v) => updateField(['whatWeDo', 'title'], v)}
                    maxChars={30}
                    fontStyle="serif"
                    placeholder="What We Do"
                    required
                  />
                  <CharField
                    label="Section Subtitle"
                    value={formData.whatWeDo.subtitle}
                    onChange={(v) => updateField(['whatWeDo', 'subtitle'], v)}
                    maxChars={100}
                    placeholder="Three ways we bring moms together..."
                    required
                  />
                </div>
              </div>

              {/* 3 Pillar Cards */}
              <div className="space-y-4">
                {formData.whatWeDo.pillars.map((pillar, idx) => (
                  <div
                    key={pillar.id || idx}
                    className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase text-[#F25129]">
                        Pillar {idx + 1}: {pillar.title}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        Icon: {pillar.icon}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <CharField
                        label="Pillar Title"
                        value={pillar.title}
                        onChange={(v) => {
                          const updated = [...formData.whatWeDo.pillars];
                          updated[idx] = { ...updated[idx], title: v };
                          updateField(['whatWeDo', 'pillars'], updated);
                        }}
                        maxChars={25}
                        placeholder="Move Together"
                        required
                      />

                      <div className="sm:col-span-2">
                        <CharField
                          label="Description"
                          value={pillar.description}
                          onChange={(v) => {
                            const updated = [...formData.whatWeDo.pillars];
                            updated[idx] = { ...updated[idx], description: v };
                            updateField(['whatWeDo', 'pillars'], updated);
                          }}
                          maxChars={140}
                          placeholder="Community that gets fit together—from group workouts..."
                          required
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200/60">
                      <CharField
                        label="Link Label"
                        value={pillar.linkText}
                        onChange={(v) => {
                          const updated = [...formData.whatWeDo.pillars];
                          updated[idx] = { ...updated[idx], linkText: v };
                          updateField(['whatWeDo', 'pillars'], updated);
                        }}
                        maxChars={30}
                        placeholder="Get Moving →"
                        required
                      />
                      <CharField
                        label="Link URL"
                        value={pillar.linkUrl}
                        onChange={(v) => {
                          const updated = [...formData.whatWeDo.pillars];
                          updated[idx] = { ...updated[idx], linkUrl: v };
                          updateField(['whatWeDo', 'pillars'], updated);
                        }}
                        maxChars={40}
                        placeholder="/events"
                        required
                      />
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-bold text-slate-700">
                            Card Photo URL
                          </label>
                          <DeviceUploadButton
                            size="sm"
                            label="Upload Photo"
                            folder="homepage/pillars"
                            onUploaded={(url) => {
                              const updated = [...formData.whatWeDo.pillars];
                              updated[idx] = { ...updated[idx], imageUrl: url };
                              updateField(['whatWeDo', 'pillars'], updated);
                            }}
                            title="Upload pillar card photo from mobile or computer"
                          />
                        </div>
                        <input
                          type="text"
                          value={pillar.imageUrl}
                          onChange={(e) => {
                            const updated = [...formData.whatWeDo.pillars];
                            updated[idx] = { ...updated[idx], imageUrl: e.target.value };
                            updateField(['whatWeDo', 'pillars'], updated);
                          }}
                          className="w-full text-xs font-mono px-3 py-2 rounded-xl border border-slate-300 outline-none"
                          required
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: UPCOMING EVENTS */}
          {activeTab === 'upcoming' && (
            <div className="space-y-5">
              <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
                  <span>📅</span>
                  <span>Section Header & Links</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <CharField
                    label="Section Title"
                    value={formData.upcomingEvents.title}
                    onChange={(v) => updateField(['upcomingEvents', 'title'], v)}
                    maxChars={30}
                    fontStyle="serif"
                    placeholder="Upcoming at MFM"
                    required
                  />
                  <CharField
                    label="View All Link Text"
                    value={formData.upcomingEvents.viewAllText}
                    onChange={(v) => updateField(['upcomingEvents', 'viewAllText'], v)}
                    maxChars={25}
                    placeholder="View All Events →"
                    required
                  />
                  <CharField
                    label="View All Destination"
                    value={formData.upcomingEvents.viewAllLink}
                    onChange={(v) => updateField(['upcomingEvents', 'viewAllLink'], v)}
                    maxChars={40}
                    placeholder="/events"
                    required
                  />
                </div>
                <p className="text-xs text-slate-500 bg-white p-3 rounded-xl border border-slate-200">
                  ✨ <strong>Live Event Query:</strong> This section automatically pulls scheduled events
                  from your Firestore <code className="text-[#F25129]">events</code> collection using the
                  same real-time service as your Events page. If fewer than 3 events are scheduled, the
                  curated fallback presets below are used so the home cards are always gorgeous!
                </p>
              </div>

              {/* Fallback event presets */}
              <div className="space-y-3">
                <span className="text-xs font-bold text-slate-700">Fallback Event Presets:</span>
                {formData.upcomingEvents.fallbackEvents.map((event, idx) => (
                  <div key={event.id || idx} className="p-3 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <CharField
                      label="Month / Day"
                      value={`${event.month} ${event.day}`}
                      onChange={(v) => {
                        const parts = v.split(' ');
                        const updated = [...formData.upcomingEvents.fallbackEvents];
                        updated[idx] = { ...updated[idx], month: parts[0] || 'APR', day: parts[1] || '12' };
                        updateField(['upcomingEvents', 'fallbackEvents'], updated);
                      }}
                      maxChars={10}
                      placeholder="APR 12"
                      required
                    />
                    <div className="sm:col-span-2">
                      <CharField
                        label="Event Title"
                        value={event.title}
                        onChange={(v) => {
                          const updated = [...formData.upcomingEvents.fallbackEvents];
                          updated[idx] = { ...updated[idx], title: v };
                          updateField(['upcomingEvents', 'fallbackEvents'], updated);
                        }}
                        maxChars={40}
                        placeholder="Moms & Lattes"
                        required
                      />
                    </div>
                    <CharField
                      label="Price Tag"
                      value={event.price}
                      onChange={(v) => {
                        const updated = [...formData.upcomingEvents.fallbackEvents];
                        updated[idx] = { ...updated[idx], price: v };
                        updateField(['upcomingEvents', 'fallbackEvents'], updated);
                      }}
                      maxChars={10}
                      placeholder="FREE or $10"
                      required
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: BRING MFM INQUIRIES */}
          {activeTab === 'inquiries' && (
            <div className="space-y-5">
              <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
                  <span>📍</span>
                  <span>"Bring MFM to Your Area" Lead Capture</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <CharField
                    label="Floating Handwriting Script"
                    value={formData.bringMfm.cursiveTag}
                    onChange={(v) => updateField(['bringMfm', 'cursiveTag'], v)}
                    maxChars={45}
                    fontStyle="handwriting"
                    placeholder="Different Cities Stronger Together ♡"
                    required
                  />
                  <CharField
                    label="Section Headline"
                    value={formData.bringMfm.title}
                    onChange={(v) => updateField(['bringMfm', 'title'], v)}
                    maxChars={35}
                    fontStyle="serif"
                    placeholder="Bring MFM to Your Area"
                    required
                  />
                </div>

                <CharField
                  label="Subtitle Description"
                  value={formData.bringMfm.subtitle}
                  onChange={(v) => updateField(['bringMfm', 'subtitle'], v)}
                  maxChars={150}
                  isTextarea
                  rows={2}
                  placeholder="Help us grow our community! Fill out the form below..."
                  required
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200/60">
                  <CharField
                    label="Submit Button Text"
                    value={formData.bringMfm.buttonText}
                    onChange={(v) => updateField(['bringMfm', 'buttonText'], v)}
                    maxChars={25}
                    placeholder="I'm Interested →"
                    required
                  />
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Background Photo URL
                      </label>
                      <DeviceUploadButton
                        size="sm"
                        label="Upload Photo"
                        folder="homepage/inquiries"
                        onUploaded={(url) => updateField(['bringMfm', 'bgImageUrl'], url)}
                        title="Upload background photo from mobile or computer"
                      />
                    </div>
                    <input
                      type="text"
                      value={formData.bringMfm.bgImageUrl}
                      onChange={(e) => updateField(['bringMfm', 'bgImageUrl'], e.target.value)}
                      className="w-full text-xs font-mono px-3 py-2 rounded-xl border border-slate-300 outline-none"
                      required
                    />
                  </div>
                </div>

                <div className="p-3 bg-white rounded-xl border border-slate-200 text-xs text-slate-600">
                  📩 Inquiries submitted through this form are securely stored in the{' '}
                  <code className="text-[#F25129] font-mono">communityInquiries</code> Firestore collection
                  and instantly accessible to administrators.
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: COMMUNITY PARTNERS */}
          {activeTab === 'partners' && (
            <div className="space-y-5">
              {/* Visibility Switch */}
              <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-200">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
                      Show Community Partners Section on Homepage
                    </h4>
                    <span
                      className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                        formData.partners.enabled
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {formData.partners.enabled ? 'Visible' : 'Hidden'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Turn off while in the early phase without active sponsors. Turn on when ready to feature partner brands.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => updateField(['partners', 'enabled'], !formData.partners.enabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    formData.partners.enabled ? 'bg-[#F25129]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                      formData.partners.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Quick Early Phase Reset */}
              <div className="flex items-center justify-between p-3.5 bg-amber-50/70 rounded-xl border border-amber-200/80 text-xs">
                <span className="text-amber-800 font-medium">
                  Early phase cleanup: remove all placeholder sponsors and logos with 1 click.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    updateField(['partners', 'enabled'], false);
                    updateField(['partners', 'featuredCards'], []);
                    updateField(['partners', 'logos'], []);
                    toast.success('Cleaned up: All partner cards & logos removed. Section hidden.');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-200 hover:bg-amber-300 text-amber-900 font-bold shrink-0 transition-colors"
                >
                  Clear All & Hide Section
                </button>
              </div>

              <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
                  <span>🤝</span>
                  <span>Community Partners Header & CTA</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <CharField
                    label="Section Headline"
                    value={formData.partners.title}
                    onChange={(v) => updateField(['partners', 'title'], v)}
                    maxChars={35}
                    fontStyle="serif"
                    placeholder="Our Community Partners"
                    required
                  />
                  <CharField
                    label="Section Subtitle"
                    value={formData.partners.subtitle}
                    onChange={(v) => updateField(['partners', 'subtitle'], v)}
                    maxChars={80}
                    placeholder="Amazing brands that support and empower moms."
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200/60">
                  <CharField
                    label="Bottom Prompt Message"
                    value={formData.partners.bottomPrompt}
                    onChange={(v) => updateField(['partners', 'bottomPrompt'], v)}
                    maxChars={120}
                    isTextarea
                    rows={2}
                    placeholder="Want to see your brand here? We partner with..."
                    required
                  />
                  <div className="space-y-3">
                    <CharField
                      label="Sponsor Button Text"
                      value={formData.partners.bottomCtaText || formData.partners.ctaText || 'Become a Sponsor →'}
                      onChange={(v) => {
                        updateField(['partners', 'bottomCtaText'], v);
                        updateField(['partners', 'ctaText'], v);
                      }}
                      maxChars={30}
                      placeholder="Become a Sponsor →"
                      required
                    />
                    <CharField
                      label="Sponsor Destination URL"
                      value={formData.partners.bottomCtaLink || formData.partners.ctaLink || '/sponsors'}
                      onChange={(v) => {
                        updateField(['partners', 'bottomCtaLink'], v);
                        updateField(['partners', 'ctaLink'], v);
                      }}
                      maxChars={40}
                      placeholder="/sponsors"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Featured Partner Cards */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    Featured Partner Story Cards ({formData.partners.featuredCards?.length || 0}):
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const newCard = {
                        id: `fc-${Date.now()}`,
                        brand: '',
                        title: '',
                        imageUrl: '',
                        linkUrl: '/sponsors',
                      };
                      updateField(['partners', 'featuredCards'], [...(formData.partners.featuredCards || []), newCard]);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#F25129] hover:text-[#E0451F] bg-orange-50 px-2.5 py-1 rounded-lg border border-orange-200/60"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Partner Card</span>
                  </button>
                </div>

                {(!formData.partners.featuredCards || formData.partners.featuredCards.length === 0) ? (
                  <div className="p-4 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
                    No partner cards added. The section will remain completely clean without any fake placeholders.
                  </div>
                ) : (
                  formData.partners.featuredCards.map((card, idx) => (
                    <div key={card.id || idx} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-200/70">
                        <span className="text-[11px] font-black uppercase text-slate-600">
                          Partner Card #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = formData.partners.featuredCards.filter((_, i) => i !== idx);
                            updateField(['partners', 'featuredCards'], updated);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2 py-0.5 rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Card</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <CharField
                          label="Brand Name"
                          value={card.brand}
                          onChange={(v) => {
                            const updated = [...formData.partners.featuredCards];
                            updated[idx] = { ...updated[idx], brand: v };
                            updateField(['partners', 'featuredCards'], updated);
                          }}
                          maxChars={20}
                          placeholder="Brand Name"
                          required
                        />
                        <CharField
                          label="Story Slogan / Title"
                          value={card.title}
                          onChange={(v) => {
                            const updated = [...formData.partners.featuredCards];
                            updated[idx] = { ...updated[idx], title: v };
                            updateField(['partners', 'featuredCards'], updated);
                          }}
                          maxChars={35}
                          placeholder="Fueling Stronger Moms"
                          required
                        />
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-xs font-bold text-slate-700">
                              Image URL
                            </label>
                            <DeviceUploadButton
                              size="sm"
                              label="Upload Photo"
                              folder="homepage/partners"
                              onUploaded={(url) => {
                                const updated = [...formData.partners.featuredCards];
                                updated[idx] = { ...updated[idx], imageUrl: url };
                                updateField(['partners', 'featuredCards'], updated);
                              }}
                              title="Upload partner photo from mobile or computer"
                            />
                          </div>
                          <input
                            type="text"
                            value={card.imageUrl}
                            onChange={(e) => {
                              const updated = [...formData.partners.featuredCards];
                              updated[idx] = { ...updated[idx], imageUrl: e.target.value };
                              updateField(['partners', 'featuredCards'], updated);
                            }}
                            className="w-full text-xs font-mono px-3 py-2 rounded-xl border border-slate-300 outline-none"
                            required
                          />
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Partner Logo Badges */}
              <div className="space-y-3 pt-3 border-t border-slate-200/70">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    Partner Logo Badges ({formData.partners.logos?.length || 0}):
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const newLogo = {
                        id: `logo-${Date.now()}`,
                        name: 'New Brand',
                        textLabel: 'BRAND NAME',
                      };
                      updateField(['partners', 'logos'], [...(formData.partners.logos || []), newLogo]);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#F25129] hover:text-[#E0451F] bg-orange-50 px-2.5 py-1 rounded-lg border border-orange-200/60"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Logo Brand</span>
                  </button>
                </div>

                {(!formData.partners.logos || formData.partners.logos.length === 0) ? (
                  <div className="p-3 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
                    No logo badges. The partner carousel strip is completely clean.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {formData.partners.logos.map((logo, lIdx) => (
                      <div key={logo.id || lIdx} className="flex items-center gap-2 p-2 bg-slate-50 rounded-xl border border-slate-200">
                        <input
                          type="text"
                          value={logo.textLabel}
                          onChange={(e) => {
                            const updated = [...formData.partners.logos];
                            updated[lIdx] = { ...updated[lIdx], textLabel: e.target.value, name: e.target.value };
                            updateField(['partners', 'logos'], updated);
                          }}
                          placeholder="Brand Logo Text"
                          className="flex-1 text-xs font-bold px-2 py-1 bg-white rounded border border-slate-200 outline-none uppercase"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const updated = formData.partners.logos.filter((_, i) => i !== lIdx);
                            updateField(['partners', 'logos'], updated);
                          }}
                          className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                          title="Delete logo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 7: MOMS COUNT & STATS (PENULTIMATE SECTION) */}
          {activeTab === 'stats' && (
            <div className="space-y-5">
              <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
                    <span>📊</span>
                    <span>Moms Count & Social Proof Bar</span>
                  </h4>
                  <span className="text-[11px] font-semibold text-slate-500 bg-white px-2.5 py-1 rounded-full border border-slate-200">
                    Penultimate row (before Moms' Voices)
                  </span>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Showcase the growing strength of the Moms Fitness Mojo community. Customize metrics, labels, and the floating cursive banner with real-time updates.
                </p>

                <div className="pt-2">
                  <CharField
                    label="Floating Cursive Slogan"
                    value={formData.stats?.cursiveTag || ''}
                    onChange={(v) => updateField(['stats', 'cursiveTag'], v)}
                    maxChars={50}
                    fontStyle="handwriting"
                    placeholder="Every Mom. Every Season. Every Milestone ♡"
                    required
                    helpText="Displayed as a floating, playful handwritten script above the stats cards."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Stat 1: Year Started */}
                <div className="p-4 rounded-2xl bg-white border border-slate-200/80 space-y-3 shadow-xs">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                    <span className="text-lg">💖</span>
                    <span className="text-xs font-black text-slate-800">Stat Card 1: Year Started</span>
                  </div>
                  <CharField
                    label="Metric Count"
                    value={formData.stats?.momsCount || ''}
                    onChange={(v) => updateField(['stats', 'momsCount'], v)}
                    maxChars={15}
                    placeholder="2025"
                    required
                    helpText="e.g. 2025, Founded in 2025"
                  />
                  <CharField
                    label="Metric Description / Subtitle"
                    value={formData.stats?.momsLabel || ''}
                    onChange={(v) => updateField(['stats', 'momsLabel'], v)}
                    maxChars={40}
                    placeholder="Year Started"
                    required
                  />
                </div>

                {/* Stat 2: Active Members */}
                <div className="p-4 rounded-2xl bg-white border border-slate-200/80 space-y-3 shadow-xs">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                    <span className="text-lg">📅</span>
                    <span className="text-xs font-black text-slate-800">Stat Card 2: Active Members</span>
                  </div>
                  <CharField
                    label="Metric Count"
                    value={formData.stats?.eventsCount || ''}
                    onChange={(v) => updateField(['stats', 'eventsCount'], v)}
                    maxChars={15}
                    placeholder="250+"
                    required
                    helpText="e.g. 250+, 500+ Active Members"
                  />
                  <CharField
                    label="Metric Description / Subtitle"
                    value={formData.stats?.eventsLabel || ''}
                    onChange={(v) => updateField(['stats', 'eventsLabel'], v)}
                    maxChars={40}
                    placeholder="Active Members"
                    required
                  />
                </div>

                {/* Stat 3: Current Locations */}
                <div className="p-4 rounded-2xl bg-white border border-slate-200/80 space-y-3 shadow-xs">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                    <span className="text-lg">📍</span>
                    <span className="text-xs font-black text-slate-800">Stat Card 3: Current Locations</span>
                  </div>
                  <CharField
                    label="Metric Count"
                    value={formData.stats?.communitiesCount || ''}
                    onChange={(v) => updateField(['stats', 'communitiesCount'], v)}
                    maxChars={25}
                    placeholder="Locations"
                    required
                    helpText="e.g. Locations, 7+ Towns"
                  />
                  <CharField
                    label="Metric Description / Subtitle"
                    value={formData.stats?.communitiesLabel || ''}
                    onChange={(v) => updateField(['stats', 'communitiesLabel'], v)}
                    maxChars={150}
                    placeholder="Short Hills, Millburn, Livingston, Summit, Springfield, Westfield, Maplewood and expanding"
                    required
                    helpText="List of active chapters and towns"
                  />
                </div>

                {/* Stat 4: Community Rating */}
                <div className="p-4 rounded-2xl bg-white border border-slate-200/80 space-y-3 shadow-xs">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                    <span className="text-lg">⭐</span>
                    <span className="text-xs font-black text-slate-800">Stat Card 4: Community Rating</span>
                  </div>
                  <CharField
                    label="Metric Count"
                    value={formData.stats?.ratingCount || ''}
                    onChange={(v) => updateField(['stats', 'ratingCount'], v)}
                    maxChars={15}
                    placeholder="5.0 ★"
                    required
                    helpText="e.g. 5.0 ★, 4.9 ★"
                  />
                  <CharField
                    label="Metric Description / Subtitle"
                    value={formData.stats?.ratingLabel || ''}
                    onChange={(v) => updateField(['stats', 'ratingLabel'], v)}
                    maxChars={35}
                    placeholder="Community Happiness Rating"
                    required
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 8: FOOTER & ACCENTS */}
          {activeTab === 'reviews' && (
            <div className="space-y-5">
              {/* Informational Notice: Moms' Voices Live Stream */}
              <div className="bg-gradient-to-r from-[#FFF5F0] via-[#FFEFE8] to-[#FFF8F5] rounded-2xl p-4 sm:p-5 border border-brand/20 flex items-start gap-3">
                <span className="text-xl">💬</span>
                <div className="text-left">
                  <h5 className="text-xs font-black uppercase tracking-wider text-slate-900">
                    Moms' Voices is Live & Automated from MFM Stories
                  </h5>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Testimonials on the homepage are automatically streamed in real time from your published <strong>MFM Stories</strong> database. You no longer need to type manual quotes or hardcoded cards here. To approve, edit, or publish reviews submitted by moms, navigate to <strong>Content &gt; Testimonials</strong> in your Admin menu.
                  </p>
                </div>
              </div>

              {/* Footer Accents */}
              <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#F25129] flex items-center gap-1.5">
                  <span>🖋️</span>
                  <span>Footer Accents & Copyright</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <CharField
                    label="Footer Floating Cursive Quote"
                    value={formData.footer.cursiveQuote}
                    onChange={(v) => updateField(['footer', 'cursiveQuote'], v)}
                    maxChars={40}
                    fontStyle="handwriting"
                    placeholder="A Stronger, Brighter You Always ♡"
                    required
                  />
                  <CharField
                    label="Copyright Notice"
                    value={formData.footer.copyrightText}
                    onChange={(v) => updateField(['footer', 'copyrightText'], v)}
                    maxChars={60}
                    placeholder="© 2026 Moms Fitness Mojo. All rights reserved."
                    required
                  />
                </div>
              </div>
            </div>
          )}

          {/* Modal Bottom Actions */}
          <div className="pt-3 flex flex-col-reverse sm:flex-row items-center justify-between gap-3 border-t border-slate-100">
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
