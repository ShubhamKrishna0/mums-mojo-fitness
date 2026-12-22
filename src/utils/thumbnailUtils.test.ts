import { describe, expect, it } from 'vitest';
import { getResizedPhotoUrl, normalizeMediaThumbnails, publicStorageUrl } from './thumbnailUtils';

const BUCKET = 'demo-mums-mojo-fitness.firebasestorage.app';
const original = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/media%2Fu1%2Fabc%2FIMG_1032.jpeg?alt=media&token=t1`;

describe('getResizedPhotoUrl', () => {
  it('points at the WebP copy the resize extension writes next to the photo', () => {
    expect(getResizedPhotoUrl(original, 'large')).toBe(
      `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/media%2Fu1%2Fabc%2Fthumbnails%2FIMG_1032_1200x1200.webp?alt=media`
    );
    expect(getResizedPhotoUrl(original)).toContain('IMG_1032_800x800.webp');
    expect(getResizedPhotoUrl(original.replace('IMG_1032.jpeg', 'Aina%20Rai.png'), 'small')).toContain('Aina%20Rai_400x400.webp');
  });

  it('leaves videos, resized copies and other sites alone', () => {
    expect(getResizedPhotoUrl(original.replace('IMG_1032.jpeg', 'IMG_1062.mov'))).toBeNull();
    expect(getResizedPhotoUrl(getResizedPhotoUrl(original))).toBeNull();
    expect(getResizedPhotoUrl('https://images.unsplash.com/photo-1?w=800')).toBeNull();
    expect(getResizedPhotoUrl('/images/founder-profile.jpg')).toBeNull();
    expect(getResizedPhotoUrl(undefined)).toBeNull();
  });
});

describe('normalizeMediaThumbnails', () => {
  it('nests the dotted thumbnail fields the thumbnail function writes', () => {
    const doc = { id: 'm1', type: 'image', 'thumbnails.mediumPath': 'media/u1/abc/thumbnails/IMG_1_800x800.webp', 'thumbnails.mediumReady': true };
    expect(normalizeMediaThumbnails(doc).thumbnails).toEqual({ mediumPath: 'media/u1/abc/thumbnails/IMG_1_800x800.webp', mediumReady: true });
  });

  it('fills in the standard copy paths for photos that were never recorded', () => {
    const doc = { id: 'm2', type: 'image', filePath: 'media/u1/abc/IMG_0395.jpeg' };
    expect(normalizeMediaThumbnails(doc).thumbnails).toMatchObject({
      smallPath: 'media/u1/abc/thumbnails/IMG_0395_400x400.webp',
      mediumPath: 'media/u1/abc/thumbnails/IMG_0395_800x800.webp',
      mediumReady: true,
    });
  });

  it('keeps nested thumbnails and leaves videos without copies as they are', () => {
    const nested = { id: 'm3', type: 'image', thumbnails: { mediumPath: 'x', mediumReady: true } };
    expect(normalizeMediaThumbnails(nested).thumbnails).toEqual({ mediumPath: 'x', mediumReady: true });
    const video = { id: 'm4', type: 'video', filePath: 'media/u1/abc/IMG_1062.mov' };
    expect(normalizeMediaThumbnails(video)).toBe(video);
  });
});

it('publicStorageUrl encodes the whole path', () => {
  expect(publicStorageUrl('media/u1/a b/poster_x.jpg', BUCKET)).toBe(
    `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/media%2Fu1%2Fa%20b%2Fposter_x.jpg?alt=media`
  );
});
