import React, { useEffect, useState } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  ExternalLink,
  Crown,
  Sparkles,
  Award,
  Check,
  X,
  Loader2,
  Image as ImageIcon,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Sponsor, SponsorTier } from '../../types';
import {
  createSponsor,
  updateSponsor,
  deleteSponsor,
  subscribeToSponsors,
} from '../../services/sponsorService';
import { DeviceUploadButton } from '../common/DeviceUploadButton';

export const SponsorsAdminPanel: React.FC = () => {
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);
  const [selectedTier, setSelectedTier] = useState<number | 'all'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSponsor, setEditingSponsor] = useState<Sponsor | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    logo: '',
    description: '',
    tier: 2 as SponsorTier,
    featuredTitle: '',
    featuredImageUrl: '',
    website: '',
    promoTitle: '',
    discountCode: '',
    discountPercentage: 0,
    isActive: true,
  });

  useEffect(() => {
    const unsubscribe = subscribeToSponsors((list) => {
      setSponsors(list);
    });
    return () => unsubscribe();
  }, []);

  const openCreateModal = () => {
    setEditingSponsor(null);
    setFormData({
      name: '',
      logo: '',
      description: '',
      tier: 2,
      featuredTitle: '',
      featuredImageUrl: '',
      website: '',
      promoTitle: '',
      discountCode: '',
      discountPercentage: 0,
      isActive: true,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (sponsor: Sponsor) => {
    setEditingSponsor(sponsor);
    const firstPromo = sponsor.promotions?.[0];
    setFormData({
      name: sponsor.name,
      logo: sponsor.logo,
      description: sponsor.description,
      tier: (sponsor.tier || 2) as SponsorTier,
      featuredTitle: sponsor.featuredTitle || '',
      featuredImageUrl: sponsor.featuredImageUrl || '',
      website: sponsor.website || '',
      promoTitle: firstPromo?.title || '',
      discountCode: firstPromo?.discountCode || '',
      discountPercentage: firstPromo?.discountPercentage || 0,
      isActive: sponsor.isActive ?? true,
    });
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Delete sponsor "${name}"?`)) return;
    try {
      await deleteSponsor(id);
      toast.success(`Sponsor "${name}" deleted`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete sponsor';
      toast.error(msg);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error('Sponsor name is required');
      return;
    }

    setIsSaving(true);
    try {
      const promotions = formData.discountCode
        ? [
            {
              id: editingSponsor?.promotions?.[0]?.id || `promo-${Date.now()}`,
              title: formData.promoTitle || 'Member Discount',
              description: `Exclusive for MFM members: use code ${formData.discountCode}`,
              discountCode: formData.discountCode,
              discountPercentage: Number(formData.discountPercentage) || 0,
              validUntil: new Date('2026-12-31'),
              isActive: true,
            },
          ]
        : [];

      if (editingSponsor) {
        await updateSponsor(editingSponsor.id, {
          name: formData.name,
          logo: formData.logo,
          description: formData.description,
          tier: formData.tier,
          featuredTitle: formData.featuredTitle,
          featuredImageUrl: formData.featuredImageUrl,
          website: formData.website,
          promotions,
          isActive: formData.isActive,
        });
        toast.success('Sponsor updated successfully! 🎉');
      } else {
        await createSponsor({
          name: formData.name,
          logo: formData.logo,
          description: formData.description,
          tier: formData.tier,
          featuredTitle: formData.featuredTitle,
          featuredImageUrl: formData.featuredImageUrl,
          website: formData.website,
          promotions,
          isActive: formData.isActive,
          order: 99,
        });
        toast.success('New sponsor added! 🎉');
      }
      setIsModalOpen(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save sponsor';
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const filteredSponsors = sponsors.filter((s) => {
    if (selectedTier === 'all') return true;
    return s.tier === selectedTier;
  });

  return (
    <div className="space-y-6 text-left">
      {/* Top Banner & Action */}
      <div className="p-6 bg-gradient-to-r from-[#FFF5F0] via-[#FFEFE8] to-[#FFF8F5] rounded-2xl border border-brand/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-black text-slate-900">
              Sponsors & Community Partners
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-brand text-white">
              3-Tier Architecture
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Manage Title & Premier Partners, Community Champions, and Local Supporters visible on Home and /sponsors
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-brand text-white font-bold text-xs sm:text-sm shadow-md hover:bg-brand-dark transition-all flex-shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add New Sponsor</span>
        </button>
      </div>

      {/* Tier Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedTier('all')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
            selectedTier === 'all'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          All Partners ({sponsors.length})
        </button>

        <button
          type="button"
          onClick={() => setSelectedTier(1)}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
            selectedTier === 1
              ? 'bg-brand text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <Crown className="w-3.5 h-3.5" />
          <span>Tier 1: Premier Partners ({sponsors.filter((s) => s.tier === 1).length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedTier(2)}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
            selectedTier === 2
              ? 'bg-brand text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Tier 2: Community Champions ({sponsors.filter((s) => s.tier === 2).length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedTier(3)}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
            selectedTier === 3
              ? 'bg-brand text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <Award className="w-3.5 h-3.5" />
          <span>Tier 3: Local Supporters ({sponsors.filter((s) => s.tier === 3).length})</span>
        </button>
      </div>

      {/* Sponsors Cards Grid / Empty State */}
      {filteredSponsors.length === 0 ? (
        <div className="text-center py-16 px-4 bg-white rounded-3xl border border-dashed border-slate-200">
          <Sparkles className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="font-bold text-base text-slate-800">
            {sponsors.length === 0
              ? 'No Sponsors or Community Partners'
              : 'No partners found for this tier filter'}
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {sponsors.length === 0
              ? 'The partner directory is currently clear. When you onboard a sponsor or brand partner, click "Add New Sponsor" to publish their perk code and link.'
              : 'Try selecting a different tier tab or click "Add New Sponsor" to add one to this tier.'}
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand text-white font-bold text-xs shadow-sm hover:bg-brand-dark transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add New Sponsor</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSponsors.map((sponsor) => {
            const isTier1 = sponsor.tier === 1;
            const isTier2 = sponsor.tier === 2;

            return (
              <div
                key={sponsor.id}
                className={`rounded-2xl border p-5 transition-all flex flex-col justify-between ${
                  isTier1
                    ? 'bg-gradient-to-b from-amber-50/40 to-white border-amber-200 shadow-sm'
                    : isTier2
                    ? 'bg-white border-slate-200 shadow-xs'
                    : 'bg-slate-50/70 border-slate-200'
                }`}
              >
                <div>
                  {/* Header: Badge & Status */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span
                      className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                        isTier1
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : isTier2
                          ? 'bg-[#FFEFE8] text-brand border border-brand/30'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {isTier1 && <Crown className="w-3 h-3" />}
                      {isTier2 && <Sparkles className="w-3 h-3" />}
                      {isTier1 ? 'Tier 1: Premier' : isTier2 ? 'Tier 2: Champion' : 'Tier 3: Supporter'}
                    </span>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        sponsor.isActive
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {sponsor.isActive ? 'Active' : 'Hidden'}
                    </span>
                  </div>

                  {/* Logo & Name */}
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-12 h-12 rounded-xl bg-slate-100 overflow-hidden border border-slate-200 flex items-center justify-center p-1 flex-shrink-0">
                      {sponsor.logo ? (
                        <img
                          src={sponsor.logo}
                          alt={sponsor.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="text-xs font-black text-slate-400">LOGO</span>
                      )}
                    </div>
                    <div>
                      <h3 className="font-bold text-base text-slate-900 leading-tight">
                        {sponsor.name}
                      </h3>
                      {sponsor.featuredTitle && (
                        <p className="text-xs text-brand font-semibold mt-0.5">
                          "{sponsor.featuredTitle}"
                        </p>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2 mb-3">
                    {sponsor.description || 'No description provided.'}
                  </p>

                  {/* Promo Code Pill */}
                  {sponsor.promotions?.[0]?.discountCode && (
                    <div className="p-2 rounded-xl bg-slate-100 border border-slate-200 text-xs flex items-center justify-between mb-3">
                      <span className="text-[11px] text-slate-500 font-medium">Perk Code:</span>
                      <code className="font-mono font-bold text-brand">
                        {sponsor.promotions[0].discountCode} ({sponsor.promotions[0].discountPercentage}% OFF)
                      </code>
                    </div>
                  )}
                </div>

                {/* Actions Footer */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  {sponsor.website ? (
                    <a
                      href={sponsor.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-slate-500 hover:text-brand inline-flex items-center gap-1 font-semibold"
                    >
                      <span>Website</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(sponsor)}
                      className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                      title="Edit Sponsor"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(sponsor.id, sponsor.name)}
                      className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                      title="Delete Sponsor"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-fadeIn">
          <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-gradient-to-r from-[#FFF5F0] via-[#FFEFE8] to-[#FFF8F5] border-b border-brand/15 flex items-center justify-between flex-shrink-0">
              <h3 className="text-base font-black text-slate-900">
                {editingSponsor ? 'Edit Sponsor & Tier' : 'Add New Community Sponsor'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 p-6 space-y-4 text-left">
              {/* Name & Tier */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Brand / Sponsor Name *
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. STANLEY or Lululemon"
                    required
                    className="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 focus:border-brand outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Sponsorship Tier *
                  </label>
                  <select
                    value={formData.tier}
                    onChange={(e) =>
                      setFormData({ ...formData, tier: Number(e.target.value) as SponsorTier })
                    }
                    className="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 focus:border-brand outline-none bg-white font-bold"
                  >
                    <option value={1}>👑 Tier 1: Premier / Title Partner</option>
                    <option value={2}>✨ Tier 2: Community Champion</option>
                    <option value={3}>🤝 Tier 3: Local Supporter</option>
                  </select>
                </div>
              </div>

              {/* Logo URL */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                    <span>Logo Image URL</span>
                  </label>
                  <DeviceUploadButton
                    size="sm"
                    label="Upload Photo"
                    folder="sponsors/logos"
                    onUploaded={(url) => setFormData({ ...formData, logo: url })}
                    title="Upload logo photo from mobile or computer"
                  />
                </div>
                <input
                  type="text"
                  value={formData.logo}
                  onChange={(e) => setFormData({ ...formData, logo: e.target.value })}
                  placeholder="https://..."
                  className="w-full text-xs font-mono px-3 py-2 rounded-xl border border-slate-300 focus:border-brand outline-none"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Description / About Partner
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={2}
                  placeholder="Brief description of how they support moms..."
                  className="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 focus:border-brand outline-none resize-none"
                />
              </div>

              {/* Homepage Card Showcase Fields */}
              <div className="p-3 bg-amber-50/80 rounded-2xl border border-amber-200/80 space-y-3">
                <span className="text-xs font-bold text-amber-900 flex items-center gap-1">
                  <Crown className="w-3.5 h-3.5" />
                  <span>Homepage Card Showcase {formData.tier === 1 ? '(Tier 1 Premier Spotlight)' : '(Optional Photo & Headline)'}</span>
                </span>
                <p className="text-[11px] text-amber-800/80">
                  Featured on the homepage community partner cards. If left blank, your logo will be used automatically.
                </p>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Story Slogan / Headline
                  </label>
                  <input
                    type="text"
                    value={formData.featuredTitle}
                    onChange={(e) => setFormData({ ...formData, featuredTitle: e.target.value })}
                    placeholder="e.g. Fueling Stronger Moms"
                    className="w-full text-xs px-3 py-1.5 rounded-lg border border-slate-300 focus:border-brand outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-700">
                      Lifestyle Photo URL for Spotlight Card
                    </label>
                    <DeviceUploadButton
                      size="sm"
                      label="Upload Photo"
                      folder="sponsors/featured"
                      onUploaded={(url) => setFormData({ ...formData, featuredImageUrl: url })}
                      title="Upload lifestyle photo from mobile or computer"
                    />
                  </div>
                  <input
                    type="text"
                    value={formData.featuredImageUrl}
                    onChange={(e) => setFormData({ ...formData, featuredImageUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full text-xs font-mono px-3 py-1.5 rounded-lg border border-slate-300 focus:border-brand outline-none"
                  />
                </div>
              </div>

              {/* Member Perk / Promotion */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <span className="text-xs font-bold text-slate-700 block">
                  Exclusive Member Perk / Promo (Optional)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-bold text-slate-600 mb-0.5">
                      Promo Code
                    </label>
                    <input
                      type="text"
                      value={formData.discountCode}
                      onChange={(e) => setFormData({ ...formData, discountCode: e.target.value })}
                      placeholder="MOJOMOM20"
                      className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 outline-none uppercase font-mono font-bold"
                    />
                  </div>

                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-bold text-slate-600 mb-0.5">
                      Discount %
                    </label>
                    <input
                      type="number"
                      value={formData.discountPercentage}
                      onChange={(e) => setFormData({ ...formData, discountPercentage: Number(e.target.value) })}
                      placeholder="20"
                      className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 outline-none"
                    />
                  </div>

                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-bold text-slate-600 mb-0.5">
                      Perk Title
                    </label>
                    <input
                      type="text"
                      value={formData.promoTitle}
                      onChange={(e) => setFormData({ ...formData, promoTitle: e.target.value })}
                      placeholder="20% Off"
                      className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Website & Active status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Website URL
                  </label>
                  <input
                    type="url"
                    value={formData.website}
                    onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                    placeholder="https://..."
                    className="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 outline-none"
                  />
                </div>

                <div className="pt-4 flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="isActiveSponsor"
                    checked={formData.isActive}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                    className="w-4 h-4 text-brand rounded accent-brand"
                  />
                  <label htmlFor="isActiveSponsor" className="text-xs font-bold text-slate-700 cursor-pointer">
                    Visible on Website (Active)
                  </label>
                </div>
              </div>

              {/* Modal Buttons */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-6 py-2.5 rounded-xl bg-brand text-white text-xs font-bold shadow-md hover:bg-brand-dark transition-all disabled:opacity-50 inline-flex items-center gap-2"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>{editingSponsor ? 'Update Sponsor' : 'Create Sponsor'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
