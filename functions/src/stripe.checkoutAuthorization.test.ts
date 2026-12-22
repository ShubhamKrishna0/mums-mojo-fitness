const mockGet = jest.fn();
const mockDb = { collection: jest.fn(() => ({ doc: () => ({ get: mockGet }) })) };
jest.mock('firebase-admin', () => ({
  firestore: Object.assign(() => mockDb, { FieldValue: { serverTimestamp: () => 'timestamp' } }),
}));
import { acknowledgeZelleCheckout, cancelPendingCheckout, releaseUnpaidZelleReservation } from './stripe';

describe('checkout callable authorization', () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([acknowledgeZelleCheckout, cancelPendingCheckout])('rejects another member before any provider or payment mutation', async callable => {
    mockGet.mockResolvedValue({ data: () => ({ userId: 'owner', method: 'zelle', status: 'pending' }) });
    await expect(callable.run({ auth: { uid: 'other' }, data: { transactionId: 'tx' } } as any))
      .rejects.toMatchObject({ code: 'permission-denied' });
  });

  it.each([acknowledgeZelleCheckout, cancelPendingCheckout])('fails closed for unauthenticated callers even if a legacy transaction has no owner', async callable => {
    mockGet.mockResolvedValue({ data: () => ({ method: 'zelle', status: 'pending' }) });
    await expect(callable.run({ data: { transactionId: 'tx' } } as any))
      .rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('does not allow a member to release a bank-payment reservation', async () => {
    mockGet.mockResolvedValue({ data: () => ({ role: 'member', isAdmin: true }) });
    await expect(releaseUnpaidZelleReservation.run({ auth: { uid: 'member' }, data: { transactionId: 'tx', confirmedNoTransfer: true } } as any))
      .rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('requires explicit no-transfer confirmation even from an administrator', async () => {
    mockGet.mockResolvedValue({ data: () => ({ role: 'admin' }) });
    await expect(releaseUnpaidZelleReservation.run({ auth: { uid: 'admin' }, data: { transactionId: 'tx' } } as any))
      .rejects.toMatchObject({ code: 'invalid-argument' });
  });
});
