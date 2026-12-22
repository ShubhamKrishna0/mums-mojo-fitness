import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Crown,
  Sparkles,
  Award,
  ExternalLink,
  Gift,
  Calendar,
  Copy,
  Check,
  ArrowRight,
  ShieldCheck,
  Maximize2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import { useAuth } from '../contexts/AuthContext';
import { Sponsor } from '../types';
import { subscribeToSponsors } from '../services/sponsorService';
import { StorageImage } from '../components/ui/StorageImage';
import { ImageLightbox, type LightboxImage } from '../components/ui/ImageLightbox';
import { SponsorBrandMark, SponsorFlyerButton } from '../components/sponsors/SponsorFlyer';
import { getSponsorBrandLogo, getSponsorHeroImage, getSponsorTierLabel } from '../utils/sponsorImages';

function formatValidDate(dateInput: unknown): string {
  try {
    if (!dateInput) return 'Dec 31, 2026';
    if (typeof (dateInput as { toDate?: () => Date }).toDate === 'function') {
      return format((dateInput as { toDate: () => Date }).toDate(), 'MMM d, yyyy');
    }
    const d = new Date(dateInput as string | number | Date);
    if (isNaN(d.getTime())) return 'Dec 31, 2026';
    return format(d, 'MMM d, yyyy');
  } catch {
    return 'Dec 31, 2026';
  }
}

const tierOf = (s: Sponsor) => s.tier || 2;

const Sponsors: React.FC = () => {
  const { currentUser } = useAuth();
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  useEffect(() => {
    const unsub = subscribeToSponsors((data) => {
      setSponsors(data);
    });
    return () => unsub();
  }, []);

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    toast.success(`Discount code "${code}" copied! 🎁`);
    setTimeout(() => setCopiedCode(null), 2500);
  };

  // Group sponsors into 3 tiers
  const tier1Sponsors = useMemo(() => sponsors.filter((s) => tierOf(s) === 1), [sponsors]);
  const tier2Sponsors = useMemo(() => sponsors.filter((s) => tierOf(s) === 2), [sponsors]);
  const tier3Sponsors = useMemo(() => sponsors.filter((s) => tierOf(s) === 3), [sponsors]);

  // Every partner picture in page order, so the viewer can step through them all
  const gallery = useMemo(() => {
    const items: LightboxImage[] = [];
    const indexById = new Map<string, number>();
    [...tier1Sponsors, ...tier2Sponsors, ...tier3Sponsors].forEach((s) => {
      const src = getSponsorHeroImage(s);
      if (!src) return;
      const name = s.name.trim();
      indexById.set(s.id, items.length);
      items.push({
        src,
        alt: `${name} flyer`,
        title: name,
        subtitle: getSponsorTierLabel(s.tier),
        href: s.website || undefined,
        hrefLabel: s.website ? `Visit ${name}` : undefined,
      });
    });
    return { items, indexById };
  }, [tier1Sponsors, tier2Sponsors, tier3Sponsors]);

  const openViewer = useCallback(
    (sponsorId: string) => {
      const i = gallery.indexById.get(sponsorId);
      if (i !== undefined) setViewerIndex(i);
    },
    [gallery]
  );
  const closeViewer = useCallback(() => setViewerIndex(null), []);

  return (
    <div className="min-h-screen bg-[#FCFAF8] py-12 sm:py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Page Header */}
        <div className="text-center max-w-3xl mx-auto mb-14 sm:mb-20">
          <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#FFEFE8] border border-[#F25129]/20 text-[#F25129] text-xs font-bold uppercase tracking-wider mb-4">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Curated Community Partners</span>
          </div>

          <h1 className="font-['Playfair_Display',serif] text-3xl sm:text-5xl font-black text-slate-900 leading-tight">
            Our Brand & Community <span className="text-[#F25129]">Partners</span>
          </h1>

          <p className="font-['Caveat',cursive] text-2xl sm:text-3xl text-[#F25129] font-bold mt-2">
            Fueling Stronger Moms & Brighter Families ♡
          </p>

          <p className="text-sm sm:text-base text-slate-600 mt-4 leading-relaxed">
            We partner with leading wellness, family, and activewear brands that share our commitment
            to supporting mothers in every season of life. Enjoy exclusive member perks, discounts, and
            community giveaways.
          </p>
        </div>

        {/* Clean Early-Phase Empty State */}
        {sponsors.length === 0 && (
          <div className="text-center py-14 px-6 bg-white rounded-3xl border border-slate-200/80 shadow-xs mb-16 max-w-2xl mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-[#FFEFE8] text-[#F25129] flex items-center justify-center mx-auto mb-4">
              <Sparkles className="w-6 h-6" />
            </div>
            <h2 className="font-['Playfair_Display',serif] text-2xl font-bold text-slate-900 mb-2">
              Partnerships Curating Soon
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              We are currently in our early phase, curating values-aligned wellness, fitness, and family brands for our moms community. Stay tuned for exclusive member perks and discounts!
            </p>
          </div>
        )}

        {/* ============================================================ */}
        {/* TIER 1: PREMIER TITLE PARTNERS */}
        {/* ============================================================ */}
        {tier1Sponsors.length > 0 && (
          <section className="mb-20" aria-labelledby="premier-partners-heading">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1 mb-8 pb-4 border-b border-slate-200">
              <div>
                <div className="flex items-center gap-2 text-[#F25129] font-bold text-xs uppercase tracking-widest">
                  <Crown className="w-4 h-4 fill-current" />
                  <span>Tier 1 Spotlight</span>
                </div>
                <h2
                  id="premier-partners-heading"
                  className="font-['Playfair_Display',serif] text-2xl sm:text-3xl font-bold text-slate-900 mt-1"
                >
                  Premier Title Partners
                </h2>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                Official headline partners powering MFM events & member experiences
              </p>
            </div>

            <div className="space-y-8">
              {tier1Sponsors.map((sponsor) => {
                const promo = sponsor.promotions?.[0];
                const name = sponsor.name.trim();
                const hero = getSponsorHeroImage(sponsor);
                return (
                  <article
                    key={sponsor.id}
                    className={`overflow-hidden rounded-3xl border border-[#F25129]/15 bg-white shadow-[0_24px_60px_-30px_rgba(242,81,41,0.45)] ${
                      hero ? 'grid md:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)]' : ''
                    }`}
                  >
                    {hero && (
                      <SponsorFlyerButton
                        src={hero}
                        name={name}
                        size="large"
                        eager
                        onOpen={() => openViewer(sponsor.id)}
                        className="aspect-[4/5]"
                      />
                    )}

                    <div className="relative flex flex-col justify-center gap-6 bg-gradient-to-br from-[#FFF7F3] via-white to-white p-6 sm:p-10 lg:p-12">
                      <div className="flex items-center gap-4">
                        <SponsorBrandMark name={name} logo={getSponsorBrandLogo(sponsor)} size="lg" tone="premier" />
                        <div className="min-w-0">
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-slate-900 text-[11px] font-black uppercase tracking-wide shadow-sm">
                            <Crown className="w-3.5 h-3.5 fill-current" />
                            <span>Premier Partner</span>
                          </span>
                          <h3 className="mt-2 font-['Playfair_Display',serif] text-3xl sm:text-4xl font-bold leading-tight text-slate-900 break-words">
                            {name}
                          </h3>
                        </div>
                      </div>

                      {sponsor.featuredTitle && (
                        <p className="font-['Caveat',cursive] text-2xl font-bold text-[#F25129] -mb-2">
                          {sponsor.featuredTitle}
                        </p>
                      )}

                      <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-prose">
                        {sponsor.description?.trim() ||
                          `${name} is a Premier Title Partner of Moms Fitness Mojo, helping power our events and member experiences.`}
                      </p>

                      {/* Member Perk Card */}
                      {promo && (
                        <div className="p-4 rounded-2xl bg-[#FFF7F3] border border-[#F25129]/20 space-y-3 max-w-xl">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                              <Gift className="w-4 h-4 text-[#F25129]" />
                              <span>{promo.title}</span>
                            </span>
                            {promo.discountPercentage ? (
                              <span className="text-xs font-black px-2 py-0.5 rounded-full bg-[#F25129] text-white">
                                {promo.discountPercentage}% OFF
                              </span>
                            ) : null}
                          </div>

                          {promo.description && (
                            <p className="text-xs text-slate-500 leading-relaxed">{promo.description}</p>
                          )}

                          {currentUser ? (
                            <div className="flex items-center justify-between pt-1">
                              {promo.discountCode ? (
                                <button
                                  type="button"
                                  onClick={() => handleCopyCode(promo.discountCode || '')}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#F25129]/30 text-xs font-mono font-bold text-[#F25129] hover:bg-[#FFEFE8] transition-colors shadow-2xs"
                                  title="Click to copy promo code"
                                >
                                  {copiedCode === promo.discountCode ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      <span className="text-emerald-700">COPIED!</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>{promo.discountCode}</span>
                                    </>
                                  )}
                                </button>
                              ) : (
                                <span className="text-xs text-slate-400">Exclusive member perk</span>
                              )}

                              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                <span>Till {formatValidDate(promo.validUntil)}</span>
                              </span>
                            </div>
                          ) : (
                            <div className="pt-2 text-center border-t border-[#F25129]/10">
                              <Link
                                to="/login"
                                className="text-xs font-bold text-[#F25129] hover:underline flex items-center justify-center gap-1"
                              >
                                <span>Login to reveal member code</span>
                                <ArrowRight className="w-3 h-3" />
                              </Link>
                            </div>
                          )}
                        </div>
                      )}

                      {(hero || sponsor.website) && (
                        <div className="flex flex-wrap gap-3">
                          {hero && (
                            <button
                              type="button"
                              onClick={() => openViewer(sponsor.id)}
                              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#F25129] text-white text-sm font-bold shadow-md hover:bg-[#E0451F] hover:shadow-lg transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F25129]/30"
                            >
                              <Maximize2 className="w-4 h-4" />
                              <span>View full flyer</span>
                            </button>
                          )}
                          {sponsor.website && (
                            <a
                              href={sponsor.website}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-900/20"
                            >
                              <span>Visit {name}</span>
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* ============================================================ */}
        {/* TIER 2: COMMUNITY CHAMPIONS */}
        {/* ============================================================ */}
        {tier2Sponsors.length > 0 && (
          <section className="mb-20" aria-labelledby="champion-partners-heading">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1 mb-8 pb-4 border-b border-slate-200">
              <div>
                <div className="flex items-center gap-2 text-indigo-600 font-bold text-xs uppercase tracking-widest">
                  <Award className="w-4 h-4" />
                  <span>Tier 2 Partners</span>
                </div>
                <h2
                  id="champion-partners-heading"
                  className="font-['Playfair_Display',serif] text-2xl sm:text-3xl font-bold text-slate-900 mt-1"
                >
                  Community Champions
                </h2>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                Wellness, nutrition, and lifestyle essentials for everyday motherhood
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {tier2Sponsors.map((sponsor) => {
                const promo = sponsor.promotions?.[0];
                const name = sponsor.name.trim();
                const hero = getSponsorHeroImage(sponsor);
                return (
                  <article
                    key={sponsor.id}
                    className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm hover:shadow-lg transition-shadow duration-300"
                  >
                    {hero && (
                      <SponsorFlyerButton
                        src={hero}
                        name={name}
                        onOpen={() => openViewer(sponsor.id)}
                        className="aspect-[4/5] border-b border-slate-100"
                      />
                    )}

                    <div className="flex flex-1 flex-col gap-4 p-5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <SponsorBrandMark name={name} logo={getSponsorBrandLogo(sponsor)} size="md" tone="champion" />
                          <div className="min-w-0">
                            <h3 className="truncate font-bold text-base text-slate-900" title={name}>
                              {name}
                            </h3>
                            <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">
                              <ShieldCheck className="w-3 h-3" />
                              <span>Champion Partner</span>
                            </span>
                          </div>
                        </div>

                        {sponsor.website && (
                          <a
                            href={sponsor.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 hover:bg-slate-200 transition-colors flex-shrink-0"
                            title={`Visit ${name}`}
                            aria-label={`Visit ${name} website`}
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        )}
                      </div>

                      {sponsor.featuredTitle && (
                        <p className="font-['Caveat',cursive] text-xl font-bold text-[#F25129] -mb-2">
                          {sponsor.featuredTitle}
                        </p>
                      )}

                      {sponsor.description?.trim() && (
                        <p className="text-sm text-slate-600 leading-relaxed line-clamp-4">{sponsor.description}</p>
                      )}

                      {promo && (
                        <div className="mt-auto p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-slate-800">{promo.title}</span>
                            {promo.discountPercentage ? (
                              <span className="text-[11px] font-bold text-[#F25129]">
                                {promo.discountPercentage}% OFF
                              </span>
                            ) : null}
                          </div>

                          {currentUser && promo.discountCode ? (
                            <div className="flex items-center justify-between pt-1">
                              <button
                                type="button"
                                onClick={() => handleCopyCode(promo.discountCode || '')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-mono font-bold text-[#F25129] hover:bg-slate-100"
                              >
                                {copiedCode === promo.discountCode ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600" />
                                    <span className="text-emerald-700">COPIED</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>{promo.discountCode}</span>
                                  </>
                                )}
                              </button>
                              <span className="text-[10px] text-slate-400">
                                Till {formatValidDate(promo.validUntil)}
                              </span>
                            </div>
                          ) : !currentUser ? (
                            <Link
                              to="/login"
                              className="block text-[11px] font-bold text-center text-[#F25129] pt-1"
                            >
                              Login to reveal code
                            </Link>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* ============================================================ */}
        {/* TIER 3: LOCAL SUPPORTERS & PERKS */}
        {/* ============================================================ */}
        {tier3Sponsors.length > 0 && (
          <section className="mb-20" aria-labelledby="local-partners-heading">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1 mb-8 pb-4 border-b border-slate-200">
              <div>
                <div className="flex items-center gap-2 text-emerald-600 font-bold text-xs uppercase tracking-widest">
                  <Sparkles className="w-4 h-4" />
                  <span>Tier 3 Directory</span>
                </div>
                <h2
                  id="local-partners-heading"
                  className="font-['Playfair_Display',serif] text-2xl sm:text-3xl font-bold text-slate-900 mt-1"
                >
                  Local Supporters & Perks
                </h2>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                Local yoga studios, cafes, and mom-owned businesses supporting our chapters
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {tier3Sponsors.map((sponsor) => {
                const name = sponsor.name.trim();
                const hero = getSponsorHeroImage(sponsor);
                return (
                  <article
                    key={sponsor.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs hover:shadow-sm transition-all flex flex-col items-center text-center space-y-2"
                  >
                    {hero ? (
                      <button
                        type="button"
                        onClick={() => openViewer(sponsor.id)}
                        aria-label={`View ${name} image full size`}
                        className="cursor-zoom-in rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/30"
                      >
                        <StorageImage
                          src={hero}
                          size="small"
                          alt={name}
                          className="w-16 h-16 rounded-xl object-cover border border-slate-100 shadow-2xs transition-transform hover:scale-105"
                        />
                      </button>
                    ) : (
                      <SponsorBrandMark name={name} size="lg" tone="local" />
                    )}
                    <h3 className="font-bold text-xs text-slate-900 leading-snug">{name}</h3>
                    {sponsor.description && (
                      <p className="text-[11px] text-slate-500 line-clamp-2">{sponsor.description}</p>
                    )}
                    {sponsor.website && (
                      <a
                        href={sponsor.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-bold text-[#F25129] hover:underline inline-flex items-center gap-1 pt-1"
                      >
                        <span>Visit</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* ============================================================ */}
        {/* BECOME A SPONSOR CTA BANNER */}
        {/* ============================================================ */}
        <div className="relative rounded-3xl overflow-hidden bg-gradient-to-r from-[#F25129] via-[#FF6940] to-[#FFA07A] p-8 sm:p-14 text-white shadow-xl text-center">
          <div className="relative z-10 max-w-2xl mx-auto space-y-4">
            <span className="font-['Caveat',cursive] text-2xl sm:text-3xl font-bold drop-shadow-xs">
              Grow With Us ♡
            </span>

            <h2 className="font-['Playfair_Display',serif] text-2xl sm:text-4xl font-bold leading-tight">
              Want to Partner With Moms Fitness Mojo?
            </h2>

            <p className="text-xs sm:text-sm text-white/90 leading-relaxed font-normal">
              Reach thousands of active, health-conscious mothers who make everyday wellness and
              family purchasing decisions. We offer customized 3-tier sponsorship packages tailored to
              your brand goals.
            </p>

            <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/contact?inquiryType=partnership"
                className="px-7 py-3 rounded-full bg-white text-[#F25129] font-bold text-xs sm:text-sm hover:bg-slate-50 transition-all shadow-lg hover:scale-105 active:scale-95"
              >
                Become a Brand Partner
              </Link>
              <a
                href="mailto:momsfitnessmojo@gmail.com"
                className="px-6 py-3 rounded-full bg-black/20 hover:bg-black/30 text-white font-bold text-xs sm:text-sm transition-all border border-white/30"
              >
                momsfitnessmojo@gmail.com
              </a>
            </div>
          </div>
        </div>
      </div>

      <ImageLightbox
        images={gallery.items}
        index={viewerIndex}
        onClose={closeViewer}
        onIndexChange={setViewerIndex}
      />
    </div>
  );
};

export default Sponsors;
