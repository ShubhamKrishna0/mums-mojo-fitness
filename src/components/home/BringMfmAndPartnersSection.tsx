import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Loader2, CheckCircle2, Maximize2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { HomePageContent } from '../../services/homeContentService';
import { submitCommunityInquiry } from '../../services/communityInquiryService';
import { Sponsor } from '../../types';
import { subscribeToSponsors } from '../../services/sponsorService';
import { StorageImage } from '../ui/StorageImage';
import { ImageLightbox, type LightboxImage } from '../ui/ImageLightbox';
import { getSponsorHeroImage, getSponsorTierLabel } from '../../utils/sponsorImages';

const CARD_FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1518310383802-640c2de311b2?auto=format&fit=crop&w=600&q=80';

const LOGO_GRID_COLS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
};

interface BringMfmAndPartnersSectionProps {
  bringMfmContent: HomePageContent['bringMfm'];
  partnersContent: HomePageContent['partners'];
}

export const BringMfmAndPartnersSection: React.FC<BringMfmAndPartnersSectionProps> = ({
  bringMfmContent,
  partnersContent,
}) => {
  // Sponsors subscription for live updates from admin console
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);

  useEffect(() => {
    const unsub = subscribeToSponsors((list) => {
      setSponsors(list);
    });
    return () => unsub();
  }, []);

  // Form State
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    location: '',
    zipcode: '',
    phone: '',
    email: '',
    reason: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  // Partners logo carousel scroll offset
  const [logoPage, setLogoPage] = useState(0);

  const DEFAULT_CARD_IMAGES = React.useMemo(
    () => [
      'https://images.unsplash.com/photo-1577705998148-6da4f3963bc8?auto=format&fit=crop&w=600&q=80',
      'https://images.unsplash.com/photo-1518310383802-640c2de311b2?auto=format&fit=crop&w=600&q=80',
      'https://images.unsplash.com/photo-1555252333-9f8e92e65df9?auto=format&fit=crop&w=600&q=80',
    ],
    []
  );

  const DEFAULT_FEATURED_CARDS = React.useMemo(
    () => [
      {
        id: 'fc-1',
        brand: 'STANLEY',
        title: 'Fueling Stronger Moms',
        imageUrl: 'https://images.unsplash.com/photo-1577705998148-6da4f3963bc8?auto=format&fit=crop&w=600&q=80',
        linkUrl: '/sponsors',
        discount: 15,
        discountCode: 'MFM15',
      },
      {
        id: 'fc-2',
        brand: 'LULULEMON',
        title: 'Good Moms Brighter Days',
        imageUrl: 'https://images.unsplash.com/photo-1518310383802-640c2de311b2?auto=format&fit=crop&w=600&q=80',
        linkUrl: '/sponsors',
        discount: 20,
        discountCode: 'MFM20',
      },
      {
        id: 'fc-3',
        brand: 'MOMCOZY',
        title: "Self care isn't selfish.",
        imageUrl: 'https://images.unsplash.com/photo-1555252333-9f8e92e65df9?auto=format&fit=crop&w=600&q=80',
        linkUrl: '/sponsors',
        discount: 10,
        discountCode: 'MFM10',
      },
    ],
    []
  );

  const DEFAULT_PARTNER_LOGOS = React.useMemo(
    () => [
      { id: 'lulu', textLabel: 'lululemon' },
      { id: 'stanley', textLabel: 'STANLEY' },
      { id: 'thrive', textLabel: 'THRIVE — MARKET —' },
      { id: 'momcozy', textLabel: 'momcozy' },
    ],
    []
  );

  // Live sponsors, Tier 1 premier first, then Tier 2, then Tier 3, then custom order
  const liveSponsors = React.useMemo(
    () =>
      sponsors
        .filter((s) => s.isActive !== false)
        .sort((a, b) => (a.tier || 2) - (b.tier || 2) || (a.order || 99) - (b.order || 99)),
    [sponsors]
  );

  const effectiveLogos = React.useMemo(() => {
    if (liveSponsors.length > 0) {
      return liveSponsors.map((s) => ({
        id: s.id,
        textLabel: s.name.trim(),
      }));
    }
    if (partnersContent.logos && partnersContent.logos.length > 0) {
      return partnersContent.logos;
    }
    return DEFAULT_PARTNER_LOGOS;
  }, [liveSponsors, partnersContent.logos, DEFAULT_PARTNER_LOGOS]);

  const displayLogos = React.useMemo(() => {
    if (effectiveLogos.length <= 4) return effectiveLogos;
    const list = [];
    for (let i = 0; i < 4; i++) {
      list.push(effectiveLogos[(logoPage + i) % effectiveLogos.length]);
    }
    return list;
  }, [effectiveLogos, logoPage]);

  // Partner cards: live sponsors (any tier), fallback to configured cards or presets.
  // All of them can be browsed in the full-size viewer; the first three are shown as cards.
  const allCards = React.useMemo(() => {
    // 1. Live sponsors from database take top priority
    if (liveSponsors.length > 0) {
      return liveSponsors.map((s, idx) => {
        const tierLabel = getSponsorTierLabel(s.tier);
        return {
          id: s.id,
          brand: s.name.trim(),
          title: s.featuredTitle || s.description || tierLabel,
          tierLabel: tierLabel as string | undefined,
          imageUrl: getSponsorHeroImage(s) || DEFAULT_CARD_IMAGES[idx % DEFAULT_CARD_IMAGES.length],
          linkUrl: s.website || '/sponsors',
          discount: s.promotions?.[0]?.discountPercentage,
          discountCode: s.promotions?.[0]?.discountCode,
        };
      });
    }

    // 2. Explicitly configured cards from Home Content admin
    if (partnersContent.featuredCards && partnersContent.featuredCards.length > 0) {
      return partnersContent.featuredCards.map((c, idx) => ({
        ...c,
        tierLabel: undefined as string | undefined,
        imageUrl: c.imageUrl || DEFAULT_CARD_IMAGES[idx % DEFAULT_CARD_IMAGES.length],
        linkUrl: c.linkUrl || '/sponsors',
        discount: undefined as number | undefined,
        discountCode: undefined as string | undefined,
      }));
    }

    // 3. Fallback to default featured cards so the section UI is always full and gorgeous
    return DEFAULT_FEATURED_CARDS.map((c) => ({ ...c, tierLabel: undefined as string | undefined }));
  }, [liveSponsors, partnersContent.featuredCards, DEFAULT_CARD_IMAGES, DEFAULT_FEATURED_CARDS]);

  const displayCards = React.useMemo(() => allCards.slice(0, 3), [allCards]);

  // Full-size flyer viewer
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const closeViewer = React.useCallback(() => setViewerIndex(null), []);
  const viewerImages = React.useMemo<LightboxImage[]>(
    () =>
      allCards.map((card) => {
        const external = /^https?:\/\//i.test(card.linkUrl);
        return {
          src: card.imageUrl,
          alt: `${card.brand} flyer`,
          title: card.brand,
          subtitle: card.tierLabel,
          href: card.linkUrl,
          hrefLabel: external ? `Visit ${card.brand}` : card.linkUrl === '/sponsors' ? 'See all partners' : 'Learn more',
        };
      }),
    [allCards]
  );
  const cardIndexById = React.useMemo(() => new Map(allCards.map((c, i) => [c.id, i])), [allCards]);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await submitCommunityInquiry(formData);
      setIsSubmitted(true);
      toast.success("Thank you! We've received your interest and will be in touch! 🎉");
      setFormData({
        firstName: '',
        lastName: '',
        location: '',
        zipcode: '',
        phone: '',
        email: '',
        reason: '',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to submit inquiry. Please try again.';
      console.error('Inquiry submission error:', err);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Check if community partners should be displayed
  const isPartnersVisible = Boolean(partnersContent.enabled);

  return (
    <section className="py-14 sm:py-20 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className={isPartnersVisible ? "grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start" : "max-w-2xl mx-auto"}>
          {/* LEFT COLUMN: BRING MFM TO YOUR AREA */}
          <div className={`${isPartnersVisible ? "lg:col-span-6" : "w-full"} relative`}>
            {/* Top Cursive Annotation */}
            <div className="absolute -top-7 left-2 z-10 pointer-events-none transform -rotate-3">
              <span className="font-['Caveat',cursive] text-xl sm:text-2xl font-bold text-[#F25129] tracking-wide drop-shadow-xs">
                {bringMfmContent.cursiveTag}
              </span>
            </div>

            {/* Form Container with Warm Tinted Border */}
            <div className="relative rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm overflow-hidden">
              {/* Subtle background photo watermark in bottom-left */}
              <div className="absolute -bottom-6 -left-6 w-44 h-44 opacity-[0.06] rounded-full overflow-hidden pointer-events-none">
                <StorageImage src={bringMfmContent.bgImageUrl} size="large" alt="Watermark" className="w-full h-full object-cover" />
              </div>

              {/* Header */}
              <div className="space-y-1.5 mb-6 text-left">
                <h2 className="font-['Playfair_Display',serif] text-2xl sm:text-3xl font-bold text-slate-900 leading-snug">
                  {bringMfmContent.title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 font-normal leading-relaxed">
                  {bringMfmContent.subtitle}
                </p>
              </div>

              {/* Form */}
              {isSubmitted ? (
                <div className="py-12 px-4 text-center space-y-3 bg-[#FFF9F6] rounded-2xl border border-[#F25129]/20">
                  <div className="w-12 h-12 rounded-full bg-[#F25129]/15 text-[#F25129] mx-auto flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    You're On The List!
                  </h3>
                  <p className="text-xs text-slate-600 max-w-sm mx-auto">
                    We’ve received your chapter inquiry. Our team will reach out soon to discuss bringing MFM to your city.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsSubmitted(false)}
                    className="text-xs text-[#F25129] font-bold hover:underline pt-2"
                  >
                    Submit another response
                  </button>
                </div>
              ) : (
                <form onSubmit={handleFormSubmit} className="space-y-3.5 text-left">
                  {/* First Name / Last Name */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="inquiry_first_name" className="block text-[11px] font-bold text-slate-600 mb-1">
                        First Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="inquiry_first_name"
                        name="firstName"
                        type="text"
                        value={formData.firstName}
                        onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                        placeholder="First Name"
                        required
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#F25129] focus:ring-1 focus:ring-[#F25129]/20 outline-none transition-all placeholder:text-slate-400"
                      />
                    </div>
                    <div>
                      <label htmlFor="inquiry_last_name" className="block text-[11px] font-bold text-slate-600 mb-1">
                        Last Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="inquiry_last_name"
                        name="lastName"
                        type="text"
                        value={formData.lastName}
                        onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                        placeholder="Last Name"
                        required
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#F25129] focus:ring-1 focus:ring-[#F25129]/20 outline-none transition-all placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  {/* Location / Zipcode */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="inquiry_location" className="block text-[11px] font-bold text-slate-600 mb-1">
                        Location <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="inquiry_location"
                        name="location"
                        type="text"
                        value={formData.location}
                        onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                        placeholder="City, State"
                        required
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#F25129] focus:ring-1 focus:ring-[#F25129]/20 outline-none transition-all placeholder:text-slate-400"
                      />
                    </div>
                    <div>
                      <label htmlFor="inquiry_zipcode" className="block text-[11px] font-bold text-slate-600 mb-1">
                        Zipcode <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="inquiry_zipcode"
                        name="zipcode"
                        type="text"
                        value={formData.zipcode}
                        onChange={(e) => setFormData({ ...formData, zipcode: e.target.value })}
                        placeholder="Zipcode"
                        required
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#F25129] focus:ring-1 focus:ring-[#F25129]/20 outline-none transition-all placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  {/* Phone / Email */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="inquiry_phone" className="block text-[11px] font-bold text-slate-600 mb-1">
                        Phone # <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="inquiry_phone"
                        name="phone"
                        type="tel"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        placeholder="(123) 456-7890"
                        required
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#F25129] focus:ring-1 focus:ring-[#F25129]/20 outline-none transition-all placeholder:text-slate-400"
                      />
                    </div>
                    <div>
                      <label htmlFor="inquiry_email" className="block text-[11px] font-bold text-slate-600 mb-1">
                        Email Address <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="inquiry_email"
                        name="email"
                        type="email"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder="you@example.com"
                        required
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#F25129] focus:ring-1 focus:ring-[#F25129]/20 outline-none transition-all placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  {/* Reason Textarea */}
                  <div>
                    <label htmlFor="inquiry_reason" className="block text-[11px] font-bold text-slate-600 mb-1">
                      Why do you want to start the group in your area? <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      id="inquiry_reason"
                      name="reason"
                      value={formData.reason}
                      onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                      placeholder="Tell us your why..."
                      rows={2}
                      required
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#F25129] focus:ring-1 focus:ring-[#F25129]/20 outline-none transition-all placeholder:text-slate-400 resize-none"
                    />
                  </div>

                  {/* Submit Button */}
                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full sm:w-auto min-w-[200px] mx-auto block px-7 py-3 rounded-full bg-[#F25129] text-white font-bold text-xs sm:text-sm shadow-md hover:bg-[#E0451F] hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0 transition-all disabled:opacity-60"
                    >
                      {isSubmitting ? (
                        <span className="flex items-center justify-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Submitting...</span>
                        </span>
                      ) : (
                        <span>{bringMfmContent.buttonText}</span>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: OUR COMMUNITY PARTNERS */}
          {isPartnersVisible && (
            <div className="lg:col-span-6 space-y-5 text-left">
              {/* Top Row: Headline + Subtitle */}
              <div>
                <h2 className="font-['Playfair_Display',serif] text-2xl sm:text-3xl font-bold text-slate-900">
                  {partnersContent.title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 font-normal mt-0.5">
                  {partnersContent.subtitle}
                </p>
              </div>

              {/* Logo Carousel Strip */}
              {displayLogos.length > 0 && (
                <div className="relative rounded-2xl border border-slate-200/90 bg-[#FAF9F7] p-2 sm:p-3 flex items-center justify-between gap-2">
                  {effectiveLogos.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setLogoPage((p) => (p - 1 + effectiveLogos.length) % effectiveLogos.length)}
                      className="w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-600 flex items-center justify-center hover:bg-slate-50 transition-colors flex-shrink-0"
                      aria-label="Previous partners"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}

                  <div
                    className={`flex-1 grid gap-2 items-center text-center ${
                      LOGO_GRID_COLS[displayLogos.length] || 'grid-cols-2 sm:grid-cols-4'
                    }`}
                  >
                    {displayLogos.map((logo) => {
                      const cardIndex = cardIndexById.get(logo.id);
                      const chipClass =
                        'h-12 w-full min-w-0 bg-white rounded-xl border border-slate-200/70 shadow-2xs flex items-center justify-center px-2 select-none';
                      const label = (
                        <span className="font-extrabold text-[11px] sm:text-xs tracking-wider leading-tight text-slate-800 uppercase line-clamp-2 break-words">
                          {logo.textLabel}
                        </span>
                      );
                      return cardIndex !== undefined ? (
                        <button
                          key={logo.id}
                          type="button"
                          onClick={() => setViewerIndex(cardIndex)}
                          title={`View ${logo.textLabel} flyer`}
                          className={`${chipClass} cursor-zoom-in transition-colors hover:border-[#F25129]/40 hover:bg-[#FFF9F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25129]/40`}
                        >
                          {label}
                        </button>
                      ) : (
                        <div key={logo.id} className={chipClass} title={logo.textLabel}>
                          {label}
                        </div>
                      );
                    })}
                  </div>

                  {effectiveLogos.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setLogoPage((p) => (p + 1) % effectiveLogos.length)}
                      className="w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-600 flex items-center justify-center hover:bg-slate-50 transition-colors flex-shrink-0"
                      aria-label="Next partners"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}

              {/* Featured Partner Story Cards */}
              {displayCards.length > 0 && (
                <div
                  className={`grid gap-3.5 ${
                    displayCards.length === 1
                      ? 'grid-cols-1 max-w-sm'
                      : displayCards.length === 2
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-1 sm:grid-cols-3'
                  }`}
                >
                  {displayCards.map((card, idx) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setViewerIndex(idx)}
                      aria-label={`View ${card.brand} flyer full size`}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white text-left shadow-xs transition-all duration-300 hover:-translate-y-1 hover:shadow-lg cursor-zoom-in focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F25129]/30 motion-reduce:hover:translate-y-0"
                    >
                      {/* Whole flyer, never cropped or covered by text */}
                      <div className="relative aspect-[4/5] w-full overflow-hidden bg-slate-100">
                        <StorageImage
                          src={card.imageUrl}
                          size="medium"
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 h-full w-full scale-125 object-cover blur-xl"
                          fallbackSrc={CARD_FALLBACK_IMAGE}
                        />
                        <StorageImage
                          src={card.imageUrl}
                          size="medium"
                          alt={`${card.brand} flyer`}
                          className="relative h-full w-full object-contain transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none"
                          fallbackSrc={CARD_FALLBACK_IMAGE}
                        />

                        {/* Top Right Perk Pill Badge */}
                        {(card.discountCode || card.discount) && (
                          <div className="absolute top-2.5 right-2.5 z-10">
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F25129] text-white shadow-md">
                              🎁 {card.discount ? `${card.discount}% OFF` : 'Perk'}
                            </span>
                          </div>
                        )}

                        {/* Zoom hint */}
                        <span
                          aria-hidden="true"
                          className="absolute bottom-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/70 text-white shadow-md backdrop-blur-sm transition-colors group-hover:bg-[#F25129]"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      {/* Caption */}
                      <div className="flex-1 px-3 py-2.5">
                        <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-[#F25129]">
                          <span aria-hidden="true">★</span>
                          <span className="truncate">{card.brand}</span>
                        </span>
                        <p className="mt-0.5 text-xs font-semibold leading-snug text-slate-800 line-clamp-2">
                          {card.title}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Bottom Sponsor Callout Row */}
              <div className="p-4 rounded-2xl bg-[#FFF9F6] border border-[#F25129]/15 flex flex-col sm:flex-row items-center justify-between gap-3">
                <p className="text-xs text-slate-600 text-center sm:text-left leading-relaxed">
                  {partnersContent.bottomPrompt}
                </p>
                <Link
                  to={partnersContent.bottomCtaLink}
                  className="whitespace-nowrap px-5 py-2.5 rounded-full bg-[#F25129] text-white font-bold text-xs shadow-xs hover:bg-[#E0451F] transition-all flex-shrink-0"
                >
                  {partnersContent.bottomCtaText}
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>

      {isPartnersVisible && (
        <ImageLightbox
          images={viewerImages}
          index={viewerIndex}
          onClose={closeViewer}
          onIndexChange={setViewerIndex}
        />
      )}
    </section>
  );
};
