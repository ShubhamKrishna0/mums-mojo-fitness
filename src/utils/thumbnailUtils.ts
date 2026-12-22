/**
 * Utility functions for generating thumbnail URLs from Firebase Storage URLs
 * This leverages the Firebase Extensions that automatically generate thumbnails
 */

/**
 * Generate a thumbnail URL from a Firebase Storage URL
 * Firebase Extensions create thumbnails in the format: originalPath/thumbnails/filename_{size}.ext
 * Available sizes: 400x400 (small), 800x800 (medium), 1200x1200 (large)
 */
export function getThumbnailUrl(originalUrl: string, size: 'small' | 'medium' | 'large' = 'medium'): string {
  if (!originalUrl) return originalUrl;
  
  try {
    // Parse the Firebase Storage URL
    const url = new URL(originalUrl);
    
    // Extract bucket name from pathname: /v0/b/{bucket}/o/{path}
    // This is more reliable than extracting from hostname
    const bucketMatch = url.pathname.match(/\/v0\/b\/([^/]+)\/o\/(.+)$/);
    if (!bucketMatch) {
      // Fallback: try extracting from hostname if pathname format doesn't match
      const hostnameParts = url.hostname.split('.');
      if (hostnameParts.length >= 2 && hostnameParts[1] === 'firebasestorage') {
        const bucketName = hostnameParts[0];
        const pathMatch = url.pathname.match(/\/o\/(.+)$/);
        if (pathMatch) {
          const encodedPath = pathMatch[1];
          const decodedPath = decodeURIComponent(encodedPath);
          
          // Extract filename and directory
          const pathParts = decodedPath.split('/');
          const fileName = pathParts.pop();
          const directory = pathParts.join('/');
          
          if (fileName) {
            const lastDotIndex = fileName.lastIndexOf('.');
            if (lastDotIndex !== -1) {
              const baseName = fileName.substring(0, lastDotIndex);
              const extension = fileName.substring(lastDotIndex);
              
              const sizeMap = {
                small: '400x400',
                medium: '800x800',
                large: '1200x1200'
              };
              
              const thumbnailSize = sizeMap[size];
              const thumbnailFileName = `${baseName}_${thumbnailSize}${extension}`;
              const thumbnailPath = `${directory}/thumbnails/${thumbnailFileName}`;
              const encodedThumbnailPath = encodeURIComponent(thumbnailPath);
              
              return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodedThumbnailPath}?alt=media`;
            }
          }
        }
      }
      return originalUrl;
    }
    
    const bucketName = bucketMatch[1];
    const encodedPath = bucketMatch[2];
    const decodedPath = decodeURIComponent(encodedPath);
    
    // Extract filename and directory
    const pathParts = decodedPath.split('/');
    const fileName = pathParts.pop();
    const directory = pathParts.join('/');
    
    if (!fileName) return originalUrl;
    
    // Extract base name and extension
    const lastDotIndex = fileName.lastIndexOf('.');
    if (lastDotIndex === -1) return originalUrl;
    
    const baseName = fileName.substring(0, lastDotIndex);
    const extension = fileName.substring(lastDotIndex);
    
    // Generate thumbnail path based on size
    // Updated to match Firebase Extension config: 400x400, 800x800, 1200x1200
    const sizeMap = {
      small: '400x400',   // Mobile, list views
      medium: '800x800',  // Tablet, current default
      large: '1200x1200'  // Desktop, retina displays, wide layouts
    };
    
    const thumbnailSize = sizeMap[size];
    const thumbnailFileName = `${baseName}_${thumbnailSize}${extension}`;
    const thumbnailPath = `${directory}/thumbnails/${thumbnailFileName}`;
    
    // Reconstruct the Firebase Storage URL with correct bucket name
    const encodedThumbnailPath = encodeURIComponent(thumbnailPath);
    const thumbnailUrl = `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodedThumbnailPath}?alt=media`;
    
    return thumbnailUrl;
  } catch (error) {
    console.warn('Failed to generate thumbnail URL:', error);
    return originalUrl;
  }
}

/**
 * Generate multiple thumbnail URLs for different sizes
 */
export function getThumbnailUrls(originalUrl: string) {
  return {
    small: getThumbnailUrl(originalUrl, 'small'),
    medium: getThumbnailUrl(originalUrl, 'medium'),
    large: getThumbnailUrl(originalUrl, 'large'),
    original: originalUrl
  };
}

/**
 * Check if a URL is a Firebase Storage URL
 */
export function isFirebaseStorageUrl(url: string): boolean {
  return url.includes('firebasestorage.googleapis.com');
}

/**
 * Generate a responsive image srcSet for thumbnails
 */
export function getResponsiveThumbnailSrcSet(originalUrl: string): string {
  if (!isFirebaseStorageUrl(originalUrl)) {
    return originalUrl;
  }
  
  const small = getThumbnailUrl(originalUrl, 'small');
  const medium = getThumbnailUrl(originalUrl, 'medium');
  const large = getThumbnailUrl(originalUrl, 'large');
  
  // Updated widths to match actual thumbnail sizes: 400px, 800px, 1200px
  return `${small} 400w, ${medium} 800w, ${large} 1200w`;
}

/**
 * Get the best thumbnail URL for a given container size
 */
export function getBestThumbnailUrl(originalUrl: string, containerWidth: number): string {
  if (!isFirebaseStorageUrl(originalUrl)) {
    return originalUrl;
  }
  
  // Updated breakpoints to match new thumbnail sizes
  if (containerWidth <= 400) {
    return getThumbnailUrl(originalUrl, 'small');
  } else if (containerWidth <= 800) {
    return getThumbnailUrl(originalUrl, 'medium');
  } else {
    return getThumbnailUrl(originalUrl, 'large');
  }
}

const RESIZED_SIZES = { small: '400x400', medium: '800x800', large: '1200x1200' } as const;
export type ResizedSize = keyof typeof RESIZED_SIZES;
const PHOTO_EXTENSION = /^(jpe?g|png|webp|heic|heif)$/i;

/** Public URL of a Storage file. Uploaded media is publicly readable, so no download token is needed. */
export function publicStorageUrl(path: string, bucket: string = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET): string {
  return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media`;
}

/**
 * The WebP copy the Resize Images extension writes next to every uploaded photo
 * (<folder>/thumbnails/<name>_<size>.webp): 50–150 KB where originals are 3–12 MB. Null when the URL is
 * not an original photo in Firebase Storage (videos, GIFs, other sites, or already a resized copy).
 */
export function getResizedPhotoUrl(originalUrl: string | null | undefined, size: ResizedSize = 'medium'): string | null {
  const match = originalUrl?.match(/^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/([^/]+)\/o\/([^?#]+)/);
  if (!match) return null;
  let path: string;
  try {
    path = decodeURIComponent(match[2]);
  } catch {
    return null;
  }
  const slash = path.lastIndexOf('/');
  const folder = path.slice(0, slash);
  const file = path.slice(slash + 1);
  const dot = file.lastIndexOf('.');
  if (slash < 0 || dot <= 0 || folder.split('/').pop() === 'thumbnails' || !PHOTO_EXTENSION.test(file.slice(dot + 1))) return null;
  return publicStorageUrl(`${folder}/thumbnails/${file.slice(0, dot)}_${RESIZED_SIZES[size]}.webp`, match[1]);
}

/**
 * The resized copies of a media doc as the nested `thumbnails` object the gallery reads. The thumbnail
 * function stores them as top-level dotted fields ("thumbnails.mediumPath", written with set() and
 * merge), and some photos were never recorded at all although the resize extension made their copies;
 * for those the copies' standard paths are filled in (the gallery falls back to the original if one
 * is missing).
 */
export function normalizeMediaThumbnails<T extends Record<string, unknown>>(media: T): T {
  const nested: Record<string, unknown> = { ...((media.thumbnails as Record<string, unknown> | undefined) || {}) };
  Object.keys(media)
    .filter((k) => k.startsWith('thumbnails.'))
    .forEach((k) => {
      const key = k.slice('thumbnails.'.length);
      if (nested[key] === undefined) nested[key] = media[k];
    });
  const filePath = typeof media.filePath === 'string' ? media.filePath : '';
  const slash = filePath.lastIndexOf('/');
  const dot = filePath.lastIndexOf('.');
  if (media.type === 'image' && !nested.mediumPath && slash > 0 && dot > slash) {
    const base = `${filePath.slice(0, slash)}/thumbnails/${filePath.slice(slash + 1, dot)}`;
    (Object.keys(RESIZED_SIZES) as ResizedSize[]).forEach((size) => {
      nested[`${size}Path`] = `${base}_${RESIZED_SIZES[size]}.webp`;
      nested[`${size}Ready`] = true;
    });
  }
  return Object.keys(nested).length ? { ...media, thumbnails: nested } : media;
}
