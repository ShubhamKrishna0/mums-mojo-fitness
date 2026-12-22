import type { Sponsor, SponsorTier } from '../types';

/** The partner's main picture: the uploaded flyer, else the logo. */
export function getSponsorHeroImage(sponsor: Pick<Sponsor, 'featuredImageUrl' | 'logo'>): string {
  return sponsor.featuredImageUrl?.trim() || sponsor.logo?.trim() || '';
}

/**
 * The file name a Storage upload was made from. The admin panel prefixes every upload with a
 * timestamp ("1794853861819_flyer.png"), so the same picture uploaded as both logo and flyer has
 * two URLs but one name.
 */
function uploadedFileName(url: string): string {
  const match = url.match(/\/o\/([^?#]+)/);
  let path = url.split(/[?#]/)[0];
  if (match) {
    try {
      path = decodeURIComponent(match[1]);
    } catch {
      path = match[1];
    }
  }
  return (path.split('/').pop() || '').replace(/^\d{10,}_/, '').toLowerCase();
}

/**
 * A logo worth showing beside the partner's name: one that is not the flyer itself. Many partners
 * upload their flyer as the logo, and a thumbnail of a poster next to the poster is just noise.
 */
export function getSponsorBrandLogo(sponsor: Pick<Sponsor, 'featuredImageUrl' | 'logo'>): string {
  const logo = sponsor.logo?.trim() || '';
  const hero = getSponsorHeroImage(sponsor);
  if (!logo || logo === hero) return '';
  return uploadedFileName(logo) === uploadedFileName(hero) ? '' : logo;
}

/** Up to two initials for the partner's monogram ("Body Moksha" → "BM", "GameChanger" → "GC"). */
export function getSponsorInitials(name: string): string {
  let words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'MFM';
  if (words.length === 1) words = words[0].split(/(?=[A-Z][a-z])/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export const SPONSOR_TIER_LABEL: Record<SponsorTier, string> = {
  1: 'Premier Partner',
  2: 'Community Champion',
  3: 'Local Supporter',
};

export function getSponsorTierLabel(tier?: SponsorTier): string {
  return SPONSOR_TIER_LABEL[tier || 2];
}
