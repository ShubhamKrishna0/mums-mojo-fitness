const mockEventRef = { collection: () => 'attendees' };
const mockTransaction = { get: jest.fn(), update: jest.fn() };
const mockDb = {
  collection: () => ({ doc: () => mockEventRef }),
  runTransaction: jest.fn(async (callback: any) => callback(mockTransaction)),
};
jest.mock('firebase-admin/firestore', () => ({ getFirestore: () => mockDb, Timestamp: class {} }));

import { triggerAutomaticPromotions } from './autoPromotionService';

describe('transactional waitlist promotion', () => {
  beforeEach(() => jest.clearAllMocks());

  it('recomputes available spots when Firestore retries after a conflicting RSVP', async () => {
    const rows = (full: boolean) => ({ docs: [
      ...(full ? [{ id: 'going', ref: 'goingRef', data: () => ({ rsvpStatus: 'going' }) }] : []),
      { id: 'waiting', ref: 'waitingRef', data: () => ({ userId: 'member', name: 'Member', rsvpStatus: 'waitlisted' }) },
    ] });
    mockTransaction.get
      .mockResolvedValueOnce({ exists: true, data: () => ({ maxAttendees: 1 }) })
      .mockResolvedValueOnce(rows(false))
      .mockResolvedValueOnce({ exists: true, data: () => ({ maxAttendees: 1 }) })
      .mockResolvedValueOnce(rows(true));
    mockDb.runTransaction.mockImplementationOnce(async (callback: any) => {
      await callback(mockTransaction); // discarded attempt
      mockTransaction.update.mockClear();
      return callback(mockTransaction); // retry sees the newly occupied seat
    });
    const result = await triggerAutomaticPromotions('event');
    expect(result.promotionsCount).toBe(0);
    expect(mockTransaction.update).not.toHaveBeenCalled();
    expect(mockTransaction.get).toHaveBeenCalledWith('attendees');
  });

  it('returns failure when the transaction cannot commit', async () => {
    mockDb.runTransaction.mockRejectedValueOnce(new Error('contention'));
    expect(await triggerAutomaticPromotions('event')).toMatchObject({ success: false, promotionsCount: 0, errors: ['contention'] });
  });
});
