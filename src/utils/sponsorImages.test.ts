import { describe, it, expect } from 'vitest';
import { getSponsorBrandLogo, getSponsorHeroImage, getSponsorInitials, getSponsorTierLabel } from './sponsorImages';

const storageUrl = (path: string) =>
  `https://firebasestorage.googleapis.com/v0/b/demo.firebasestorage.app/o/${encodeURIComponent(path)}?alt=media&token=abc`;

describe('sponsorImages', () => {
  it('uses the flyer as the hero, else the logo', () => {
    expect(getSponsorHeroImage({ featuredImageUrl: 'flyer.png', logo: 'logo.png' })).toBe('flyer.png');
    expect(getSponsorHeroImage({ featuredImageUrl: '', logo: 'logo.png' })).toBe('logo.png');
    expect(getSponsorHeroImage({ featuredImageUrl: '  ', logo: '' })).toBe('');
  });

  it('hides the logo when it is the flyer itself', () => {
    const flyer = storageUrl('media/u1/sponsors/logos/1794854938373_flyer.jpeg');
    expect(getSponsorBrandLogo({ logo: flyer, featuredImageUrl: '' })).toBe('');
    expect(getSponsorBrandLogo({ logo: flyer, featuredImageUrl: flyer })).toBe('');
  });

  it('hides the logo when the same picture was uploaded as both logo and flyer', () => {
    expect(
      getSponsorBrandLogo({
        logo: storageUrl('media/u1/sponsors/logos/1794853861819_Screenshot_2026.png'),
        featuredImageUrl: storageUrl('media/u1/sponsors/featured/1794858779506_Screenshot_2026.png'),
      })
    ).toBe('');
  });

  it('keeps a real logo that differs from the flyer', () => {
    const logo = storageUrl('media/u1/sponsors/logos/1794853861819_brand-mark.png');
    expect(
      getSponsorBrandLogo({ logo, featuredImageUrl: storageUrl('media/u1/sponsors/featured/1794858779506_offer.png') })
    ).toBe(logo);
  });

  it('builds initials and tier labels', () => {
    expect(getSponsorInitials('Body Moksha')).toBe('BM');
    expect(getSponsorInitials(' Degree wellness ')).toBe('DW');
    expect(getSponsorInitials('GameChanger')).toBe('GC');
    expect(getSponsorInitials('lululemon')).toBe('LU');
    expect(getSponsorInitials('MFM')).toBe('MF');
    expect(getSponsorInitials('')).toBe('MFM');
    expect(getSponsorTierLabel(1)).toBe('Premier Partner');
    expect(getSponsorTierLabel(undefined)).toBe('Community Champion');
    expect(getSponsorTierLabel(3)).toBe('Local Supporter');
  });
});
