import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventFeaturedService } from './eventFeaturedService';

const mockGetDocs = vi.fn();
const mockWriteBatch = vi.fn();
const mockUpdateDoc = vi.fn();
const mockDoc = vi.fn((_db, _coll, id) => ({ id, path: `events/${id}` }));
const mockCollection = vi.fn((_db, name) => ({ name }));
const mockQuery = vi.fn((coll, ...clauses) => ({ coll, clauses }));
const mockWhere = vi.fn((field, op, val) => ({ field, op, val }));
const mockServerTimestamp = vi.fn(() => 'MOCK_TIMESTAMP');

vi.mock('../config/firebase', () => ({
  db: { type: 'mockDb' },
}));

vi.mock('firebase/firestore', () => ({
  collection: (...args: any[]) => mockCollection(...args),
  doc: (...args: any[]) => mockDoc(...args),
  getDocs: (...args: any[]) => mockGetDocs(...args),
  query: (...args: any[]) => mockQuery(...args),
  where: (...args: any[]) => mockWhere(...args),
  writeBatch: (...args: any[]) => mockWriteBatch(...args),
  updateDoc: (...args: any[]) => mockUpdateDoc(...args),
  serverTimestamp: () => mockServerTimestamp(),
}));

describe('EventFeaturedService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getFeaturedEventDocIds', () => {
    it('fetches and deduplicates featured event IDs from both isFeatured and featured queries', async () => {
      mockGetDocs
        .mockResolvedValueOnce({
          forEach: (cb: any) => {
            cb({ id: 'event-1' });
            cb({ id: 'event-2' });
          },
        })
        .mockResolvedValueOnce({
          forEach: (cb: any) => {
            cb({ id: 'event-2' }); // Duplicate
            cb({ id: 'event-3' });
          },
        });

      const ids = await EventFeaturedService.getFeaturedEventDocIds();
      expect(ids).toEqual(['event-1', 'event-2', 'event-3']);
      expect(mockGetDocs).toHaveBeenCalledTimes(2);
    });

    it('returns empty array on error gracefully', async () => {
      mockGetDocs.mockRejectedValueOnce(new Error('Network error'));
      const ids = await EventFeaturedService.getFeaturedEventDocIds();
      expect(ids).toEqual([]);
    });
  });

  describe('setFeaturedEvent', () => {
    it('unfeatures previous featured events and features the target event in a single batch', async () => {
      // Mock existing featured events
      mockGetDocs
        .mockResolvedValueOnce({
          forEach: (cb: any) => {
            cb({ id: 'old-featured-1' });
          },
        })
        .mockResolvedValueOnce({
          forEach: (_cb: any) => {},
        });

      const batchUpdates: any[] = [];
      const mockBatch = {
        update: vi.fn((docRef, data) => {
          batchUpdates.push({ docRef, data });
        }),
        commit: vi.fn().mockResolvedValue(undefined),
      };
      mockWriteBatch.mockReturnValue(mockBatch);

      await EventFeaturedService.setFeaturedEvent('new-featured-event');

      expect(mockWriteBatch).toHaveBeenCalled();
      // Should have unfeatured old-featured-1
      expect(mockBatch.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'old-featured-1' }),
        { isFeatured: false, featured: false, updatedAt: 'MOCK_TIMESTAMP' }
      );
      // Should have featured new-featured-event
      expect(mockBatch.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'new-featured-event' }),
        { isFeatured: true, featured: true, updatedAt: 'MOCK_TIMESTAMP' }
      );
      expect(mockBatch.commit).toHaveBeenCalledTimes(1);
    });

    it('does not unfeature the target event if it was already in the existing featured list', async () => {
      mockGetDocs
        .mockResolvedValueOnce({
          forEach: (cb: any) => {
            cb({ id: 'target-event' });
          },
        })
        .mockResolvedValueOnce({
          forEach: (_cb: any) => {},
        });

      const mockBatch = {
        update: vi.fn(),
        commit: vi.fn().mockResolvedValue(undefined),
      };
      mockWriteBatch.mockReturnValue(mockBatch);

      await EventFeaturedService.setFeaturedEvent('target-event');

      // Only the feature call, no unfeature call for target-event
      expect(mockBatch.update).toHaveBeenCalledTimes(1);
      expect(mockBatch.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'target-event' }),
        { isFeatured: true, featured: true, updatedAt: 'MOCK_TIMESTAMP' }
      );
    });
  });

  describe('unfeatureEvent', () => {
    it('calls updateDoc to set isFeatured and featured to false', async () => {
      mockUpdateDoc.mockResolvedValueOnce(undefined);

      await EventFeaturedService.unfeatureEvent('event-to-unfeature');

      expect(mockUpdateDoc).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'event-to-unfeature' }),
        { isFeatured: false, featured: false, updatedAt: 'MOCK_TIMESTAMP' }
      );
    });
  });
});
