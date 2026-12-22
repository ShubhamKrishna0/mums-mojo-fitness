import { beforeEach, describe, expect, it, vi } from 'vitest';

const setDoc = vi.fn();
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(() => ({ path: 'site_content/events_page' })),
  getDoc: vi.fn(),
  onSnapshot: vi.fn(),
  setDoc: (...args: unknown[]) => setDoc(...args),
  serverTimestamp: () => 'SERVER_TIME',
  deleteField: () => 'DELETE_FIELD',
}));

const { DEFAULT_EVENTS_PAGE_CONTENT, updateEventsPageContent } = await import('./siteContentService');

describe('Events page content', () => {
  beforeEach(() => setDoc.mockReset());

  it('keeps the hero banner switched off by default, with its wording still configurable', () => {
    expect(DEFAULT_EVENTS_PAGE_CONTENT.showHero).toBe(false);
    expect(DEFAULT_EVENTS_PAGE_CONTENT.heroTitle).toBeTruthy();
    expect(DEFAULT_EVENTS_PAGE_CONTENT.heroImageUrl).toBeTruthy();
  });

  it('saving merges into the document and never deletes the saved hero fields', async () => {
    await updateEventsPageContent({ ...DEFAULT_EVENTS_PAGE_CONTENT, showHero: false, heroTitle: 'Saved title' }, 'admin1');
    const [, data, options] = setDoc.mock.calls[0];
    expect(options).toEqual({ merge: true });
    expect(data).toMatchObject({ showHero: false, heroTitle: 'Saved title', heroImageUrl: DEFAULT_EVENTS_PAGE_CONTENT.heroImageUrl, updatedBy: 'admin1' });
    expect(Object.values(data)).not.toContain('DELETE_FIELD');
  });
});
