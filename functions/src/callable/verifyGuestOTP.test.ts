jest.mock('firebase-functions/v2/https', () => ({
  onCall: (_options: any, callback: any) => callback,
  HttpsError: class extends Error { constructor(public code: string, message: string) { super(message); } },
}));
const mockVerify = jest.fn();
const mockSession = jest.fn();
jest.mock('firebase-admin/firestore', () => ({ getFirestore: () => ({}) }));
jest.mock('../services/otpServiceSimple', () => ({ OTPServiceSimple: class { verifyOTP = mockVerify; } }));
jest.mock('../services/guestSessionService', () => ({ GuestSessionService: class { createSession = mockSession; } }));
import { verifyGuestOTP } from './verifyGuestOTP';

describe('verified guest identity', () => {
  beforeEach(() => jest.clearAllMocks());
  it('rejects a contact phone different from the verified number before consuming the OTP', async () => {
    await expect((verifyGuestOTP as any)({ data: { phone: '+12025550123', code: '123456',
      contactInfo: { firstName: 'Test', lastName: 'Guest', email: 'test@example.com', phone: '+12025550124' } } }))
      .rejects.toMatchObject({ code: 'invalid-argument' });
    expect(mockVerify).not.toHaveBeenCalled();
    expect(mockSession).not.toHaveBeenCalled();
  });
});
