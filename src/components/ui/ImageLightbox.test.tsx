import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ImageLightbox, type LightboxImage } from './ImageLightbox';

const images: LightboxImage[] = [
  { src: 'https://example.com/a.png', alt: 'GameChanger flyer', title: 'GameChanger', subtitle: 'Premier Partner', href: '/sponsors', hrefLabel: 'See all partners' },
  { src: 'https://example.com/b.png', alt: 'Body Moksha flyer', title: 'Body Moksha', href: 'https://example.com', hrefLabel: 'Visit Body Moksha' },
];

function Harness({ start = 0, onClose = vi.fn() }: { start?: number | null; onClose?: () => void }) {
  const [index, setIndex] = useState<number | null>(start);
  return (
    <>
      <button type="button" onClick={() => setIndex(0)}>
        open
      </button>
      <ImageLightbox
        images={images}
        index={index}
        onClose={() => {
          onClose();
          setIndex(null);
        }}
        onIndexChange={setIndex}
      />
    </>
  );
}

describe('ImageLightbox', () => {
  it('renders nothing while closed', () => {
    render(<Harness start={null} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the image, caption and a focused close button', () => {
    render(<Harness />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByAltText('GameChanger flyer')).toHaveAttribute('src', images[0].src);
    expect(screen.getByText('Premier Partner')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    // react-router is mocked globally in tests; the site path goes to <Link to>
    expect(screen.getByText('See all partners').closest('a')).toHaveAttribute('to', '/sponsors');
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  it('closes with the close button and with Escape', () => {
    const onClose = vi.fn();
    const { unmount } = render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();

    const onEscape = vi.fn();
    render(<Harness onClose={onEscape} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('moves between images with arrow keys and wraps around', () => {
    render(<Harness />);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByAltText('Body Moksha flyer')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /visit body moksha/i })).toHaveAttribute('target', '_blank');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByAltText('GameChanger flyer')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByAltText('Body Moksha flyer')).toBeInTheDocument();
  });

  it('locks page scroll while open and restores it after', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    expect(document.documentElement.style.overflow).toBe('hidden');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(document.documentElement.style.overflow).toBe('');
  });
});
