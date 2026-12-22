const mockBatch = { update: jest.fn(), commit: jest.fn() };
const mockDb = {
  batch: jest.fn(() => mockBatch),
  collection: jest.fn(() => ({ doc: (id: string) => ({ collection: () => ({ doc: (ticket: string) => ({ id: ticket }) }) }) })),
  getAll: jest.fn(),
};
jest.mock('firebase-admin', () => ({
  firestore: Object.assign(() => mockDb, { FieldValue: { serverTimestamp: () => 'timestamp' } }),
}));
jest.mock('./services/emailNotificationService', () => ({
  EmailNotificationService: class { async sendStripeConfirmation() {} },
}));

import { handleGuestPaymentSuccess } from './stripe';

describe('guest payment settlement', () => {
  const transactionRef = { id: 'payment', update: jest.fn() };
  const data = { eventId: 'event', metadata: { paidAttendees: [{ attendeeId: 'ticket', amount: 7900 }] } };
  const intent = { id: 'pi_test', latest_charge: 'charge' };

  beforeEach(() => {
    jest.clearAllMocks();
    mockDb.getAll.mockResolvedValue([{ exists: true }]);
    mockBatch.commit.mockResolvedValue(undefined);
  });

  it('commits transaction and ticket in the same batch', async () => {
    await handleGuestPaymentSuccess(intent as any, data, transactionRef as any);
    expect(transactionRef.update).not.toHaveBeenCalled();
    expect(mockBatch.update).toHaveBeenCalledWith(transactionRef, expect.objectContaining({ status: 'paid' }));
    expect(mockBatch.update).toHaveBeenCalledWith({ id: 'ticket' }, expect.objectContaining({ paymentStatus: 'paid', paymentTransactionId: 'payment' }));
    expect(mockBatch.commit).toHaveBeenCalledTimes(1);
  });

  it('propagates a failed commit so Stripe can retry without a prematurely paid transaction', async () => {
    mockBatch.commit.mockRejectedValue(new Error('Firestore unavailable'));
    await expect(handleGuestPaymentSuccess(intent as any, data, transactionRef as any)).rejects.toThrow('Firestore unavailable');
    expect(transactionRef.update).not.toHaveBeenCalled();
  });

  it('skips a removed ticket without failing settlement of the payment', async () => {
    mockDb.getAll.mockResolvedValue([{ exists: false }]);
    await handleGuestPaymentSuccess(intent as any, data, transactionRef as any);
    expect(mockBatch.update).toHaveBeenCalledTimes(1);
    expect(mockBatch.commit).toHaveBeenCalledTimes(1);
  });
});
