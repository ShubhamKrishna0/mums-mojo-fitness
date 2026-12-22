import React from 'react';
import { StorageImage } from '../ui/StorageImage';

const DEFAULT_EVENT_IMAGE =
  'https://images.unsplash.com/photo-1518611012118-696072aa579a?w=800&auto=format&fit=crop&q=80';

interface EventCoverImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  /** Above-the-fold images load right away */
  eager?: boolean;
}

/**
 * An event's main photo on cards. Loads the 800px copy the resize extension makes (originals can be
 * ~20MB), then falls back to the original, then to a stock photo.
 */
export const EventCoverImage: React.FC<EventCoverImageProps> = ({ src, alt, className = '', eager = false }) => (
  <StorageImage src={src || DEFAULT_EVENT_IMAGE} size="medium" fallbackSrc={DEFAULT_EVENT_IMAGE} alt={alt} className={className} eager={eager} />
);

export default EventCoverImage;
