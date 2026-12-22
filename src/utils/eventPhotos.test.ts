import { describe, expect, it } from 'vitest';
import { eventCoverUrl, eventPhotoFields, eventPhotoUrls, isValidPhotoUrl } from './eventPhotos';

describe('eventPhotoUrls', () => {
  it('keeps the saved order, so the first photo the admin added stays the cover', () => {
    expect(eventPhotoUrls({ imageUrl: 'a', galleryImages: ['a', 'b', 'c'] })).toEqual(['a', 'b', 'c']);
  });

  it('follows the gallery when imageUrl points further down the list', () => {
    expect(eventPhotoUrls({ imageUrl: 'b', galleryImages: ['a', 'b'] })).toEqual(['a', 'b']);
  });

  it('puts an older imageUrl that is missing from the gallery first', () => {
    expect(eventPhotoUrls({ imageUrl: 'poster', galleryImages: ['a', 'b'] })).toEqual(['poster', 'a', 'b']);
  });

  it('handles an event with only imageUrl or only a gallery', () => {
    expect(eventPhotoUrls({ imageUrl: 'only' })).toEqual(['only']);
    expect(eventPhotoUrls({ galleryImages: ['g1', 'g2'] })).toEqual(['g1', 'g2']);
  });

  it('drops blanks, nulls, padding and repeats', () => {
    expect(eventPhotoUrls({ imageUrl: ' a ', galleryImages: [' a', '', null, undefined, 'b', 'b ', '  '] })).toEqual(['a', 'b']);
  });

  it('is empty when there are no photos', () => {
    expect(eventPhotoUrls({})).toEqual([]);
    expect(eventPhotoUrls({ imageUrl: '', galleryImages: [] })).toEqual([]);
    expect(eventPhotoUrls(null)).toEqual([]);
  });
});

describe('eventCoverUrl', () => {
  it('is the first photo, or null', () => {
    expect(eventCoverUrl({ imageUrl: 'a', galleryImages: ['a', 'b'] })).toBe('a');
    expect(eventCoverUrl({})).toBeNull();
  });
});

describe('eventPhotoFields', () => {
  it('stores imageUrl as the first photo', () => {
    expect(eventPhotoFields(['a', 'b'])).toEqual({ imageUrl: 'a', galleryImages: ['a', 'b'] });
  });

  it('stores no cover when the list is empty', () => {
    expect(eventPhotoFields([])).toEqual({ imageUrl: null, galleryImages: [] });
    expect(eventPhotoFields(['', '  '])).toEqual({ imageUrl: null, galleryImages: [] });
  });

  it('round-trips with eventPhotoUrls', () => {
    const saved = eventPhotoFields(['x', 'y', 'x']);
    expect(eventPhotoUrls(saved)).toEqual(['x', 'y']);
  });
});

describe('isValidPhotoUrl', () => {
  it('accepts http(s) links only', () => {
    expect(isValidPhotoUrl('https://example.com/a.jpg')).toBe(true);
    expect(isValidPhotoUrl(' http://example.com/a.jpg ')).toBe(true);
    expect(isValidPhotoUrl('javascript:alert(1)')).toBe(false);
    expect(isValidPhotoUrl('data:image/png;base64,AAAA')).toBe(false);
    expect(isValidPhotoUrl('not a url')).toBe(false);
  });
});
