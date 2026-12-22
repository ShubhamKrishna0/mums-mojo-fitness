/**
 * An event's photos are one ordered list (`galleryImages`); the first photo is the cover shown on
 * event cards, the featured spotlight and the top of the event page. `imageUrl` is always saved as
 * a copy of that first photo for everything that reads it (SEO, notifications, teasers).
 */

/** Most photos an admin can add from the event form (events saved earlier with more keep them) */
export const MAX_EVENT_PHOTOS = 6;

interface EventPhotoSource {
  imageUrl?: string | null;
  galleryImages?: (string | null | undefined)[] | null;
}

function clean(url: unknown): string {
  return typeof url === 'string' ? url.trim() : '';
}

function unique(urls: string[]): string[] {
  return Array.from(new Set(urls.filter(Boolean)));
}

/** The event's photos in display order, cover first */
export function eventPhotoUrls(event?: EventPhotoSource | null): string[] {
  if (!event) return [];
  const gallery = unique((event.galleryImages || []).map(clean));
  const main = clean(event.imageUrl);
  // Events saved before the gallery existed only have imageUrl; it stays their cover
  if (main && !gallery.includes(main)) return [main, ...gallery];
  return gallery.length > 0 ? gallery : main ? [main] : [];
}

/** The cover photo, or null when the admin added none */
export function eventCoverUrl(event?: EventPhotoSource | null): string | null {
  return eventPhotoUrls(event)[0] ?? null;
}

/** What to store for an ordered list of photo URLs */
export function eventPhotoFields(urls: string[]): { imageUrl: string | null; galleryImages: string[] } {
  const galleryImages = unique(urls.map(clean));
  return { imageUrl: galleryImages[0] ?? null, galleryImages };
}

/** A pasted photo link that can be stored: http(s) only */
export function isValidPhotoUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}
