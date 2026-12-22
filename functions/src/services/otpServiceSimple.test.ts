import { Timestamp } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { OTPServiceSimple } from './otpServiceSimple';

// Serial commits model Firestore's transaction retry outcome for conflicting requests.
function database() {
  const records = new Map<string, any>();
  let queue = Promise.resolve();
  const snapshot = (key: string) => ({ exists: records.has(key), data: () => records.get(key) });
  const db = {
    collection: (name: string) => ({ doc: (id: string) => ({ key: `${name}/${id}`, get: async () => snapshot(`${name}/${id}`) }) }),
    runTransaction: (callback: any) => {
      const run = queue.then(async () => {
        const writes: Array<() => void> = [];
        const result = await callback({
          get: async (ref: any) => snapshot(ref.key),
          set: (ref: any, data: any) => writes.push(() => records.set(ref.key, data)),
          update: (ref: any, data: any) => writes.push(() => records.set(ref.key, { ...records.get(ref.key), ...data })),
        });
        writes.forEach(write => write());
        return result;
      });
      queue = run.then(() => undefined, () => undefined);
      return run;
    },
  };
  return { db, records };
}

describe('OTP security and SMS budget', () => {
  const phone = '+12025550123';
  const attemptKey = `otp_attempts/${phone}`;
  const limitKey = `otp_send_limits/${phone}`;
  const originalFetch = global.fetch;
  const originalKey = process.env.TELNYX_API_KEY;
  const originalNumber = process.env.TELNYX_FROM_NUMBER;
  let code: string;
  let store: ReturnType<typeof database>;
  let service: OTPServiceSimple;

  beforeEach(() => {
    store = database();
    service = new OTPServiceSimple(store.db as any);
    process.env.TELNYX_API_KEY = 'test-only';
    process.env.TELNYX_FROM_NUMBER = '+12025550124';
    global.fetch = jest.fn(async (_url: any, request: any) => {
      code = JSON.parse(request.body).text.match(/\b\d{6}\b/)[0];
      return { ok: true, json: async () => ({ data: { id: 'test-message' } }) } as Response;
    });
  });
  afterEach(() => {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.TELNYX_API_KEY; else process.env.TELNYX_API_KEY = originalKey;
    if (originalNumber === undefined) delete process.env.TELNYX_FROM_NUMBER; else process.env.TELNYX_FROM_NUMBER = originalNumber;
  });

  it('stores a salted digest, verifies once, and erases the code material', async () => {
    expect(await service.sendOTP(phone, 'Test')).toMatchObject({ success: true, attemptsRemaining: 3 });
    const record = store.records.get(attemptKey);
    expect(record.otpCode).toBeUndefined();
    expect(record.otpSalt).toHaveLength(32);
    expect(record.otpHash).not.toBe(createHash('sha256').update(code).digest('hex'));
    expect(await service.verifyOTP(phone, code)).toEqual({ verified: true });
    expect(store.records.get(attemptKey)).toMatchObject({ successful: true, otpCode: null, otpHash: null, otpSalt: null });
    expect((await service.verifyOTP(phone, code)).verified).toBe(false);
  });

  it('allows only one concurrent verification to consume a code', async () => {
    await service.sendOTP(phone, 'Test');
    const results = await Promise.all([service.verifyOTP(phone, code), service.verifyOTP(phone, code)]);
    expect(results.filter(r => r.verified)).toHaveLength(1);
  });

  it('locks the code after three concurrent wrong guesses, including a correct subsequent guess', async () => {
    await service.sendOTP(phone, 'Test');
    const wrong = code === '000000' ? '111111' : '000000';
    await Promise.all(Array.from({ length: 3 }, () => service.verifyOTP(phone, wrong)));
    expect(store.records.get(attemptKey).attempts).toBe(3);
    expect(await service.verifyOTP(phone, code)).toMatchObject({ verified: false, attemptsRemaining: 0 });
    expect(await service.sendOTP(phone, 'Test')).toMatchObject({ success: false, error: 'rate_limit_exceeded' });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('rejects expired codes and malformed input without incrementing attempts', async () => {
    await service.sendOTP(phone, 'Test');
    store.records.get(attemptKey).expiresAt = Timestamp.fromMillis(Date.now() - 1);
    expect(await service.verifyOTP(phone, code)).toMatchObject({ verified: false, error: 'expired_code' });
    expect(await service.verifyOTP(phone, 'not-a-code')).toMatchObject({ verified: false });
    expect(store.records.get(attemptKey).attempts).toBe(0);
  });

  it('reserves only one SMS when requests arrive concurrently', async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => service.sendOTP(phone, 'Test')));
    expect(results.filter(r => r.success)).toHaveLength(1);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(store.records.get(limitKey).sends).toBe(1);
  });

  it('limits resends to three per window and allows a new window', async () => {
    await service.sendOTP(phone, 'Test');
    for (let i = 0; i < 2; i++) {
      store.records.get(limitKey).lastSend = Timestamp.fromMillis(Date.now() - 61000);
      expect((await service.sendOTP(phone, 'Test')).success).toBe(true);
    }
    store.records.get(limitKey).lastSend = Timestamp.fromMillis(Date.now() - 61000);
    expect(await service.sendOTP(phone, 'Test')).toMatchObject({ success: false, error: 'rate_limit_exceeded' });
    store.records.get(limitKey).windowStart = Timestamp.fromMillis(Date.now() - 601000);
    expect((await service.sendOTP(phone, 'Test')).success).toBe(true);
    expect(store.records.get(limitKey).sends).toBe(1);
  });

  it('keeps failed provider calls within the SMS budget', async () => {
    (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('Provider unavailable'));
    expect(await service.sendOTP(phone, 'Test')).toMatchObject({ success: false, error: 'service_unavailable' });
    expect((await service.sendOTP(phone, 'Test')).success).toBe(false);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it.each(['plaintext', 'sha256'])('accepts an unexpired legacy %s code once', async format => {
    store.records.set(attemptKey, { attempts: 0, successful: false, expiresAt: Timestamp.fromMillis(Date.now() + 60000),
      ...(format === 'plaintext' ? { otpCode: '123456' } : { otpHash: createHash('sha256').update('123456').digest('hex') }) });
    expect(await service.verifyOTP(phone, '123456')).toEqual({ verified: true });
    expect((await service.verifyOTP(phone, '123456')).verified).toBe(false);
  });
});
