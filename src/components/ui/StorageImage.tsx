import React, { useMemo, useState } from 'react';
import { getResizedPhotoUrl, type ResizedSize } from '../../utils/thumbnailUtils';

interface StorageImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'onError' | 'loading'> {
  src?: string | null;
  /** small 400px (avatars), medium 800px (cards), large 1200px (hero and full-width photos) */
  size?: ResizedSize;
  /** Shown when the photo and its original both fail */
  fallbackSrc?: string;
  /** Above-the-fold images load right away */
  eager?: boolean;
}

/**
 * A photo uploaded to Firebase Storage, loaded as its resized WebP copy (50–150 KB instead of a
 * 3–12 MB original). Falls back to the original when there is no copy, then to `fallbackSrc`.
 */
export const StorageImage: React.FC<StorageImageProps> = ({ src, size = 'medium', fallbackSrc, eager = false, alt = '', ...img }) => {
  const candidates = useMemo(() => {
    const url = src?.trim() || '';
    return [getResizedPhotoUrl(url, size), url, fallbackSrc].filter((c, i, all): c is string => !!c && all.indexOf(c) === i);
  }, [src, size, fallbackSrc]);
  const [failed, setFailed] = useState({ key: '', count: 0 });
  const key = candidates.join('|');
  const attempt = failed.key === key ? failed.count : 0;

  if (candidates.length === 0) return null;
  return (
    <img
      {...img}
      src={candidates[Math.min(attempt, candidates.length - 1)]}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => attempt < candidates.length - 1 && setFailed({ key, count: attempt + 1 })}
    />
  );
};

export default StorageImage;
