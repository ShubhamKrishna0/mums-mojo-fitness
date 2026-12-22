import { GuestSessionService } from './guestSessionService';

describe('guest session creation', () => {
  it('awaits the durable write, stores only a hash, and avoids a redundant read', async () => {
    const get = jest.fn();
    const add = jest.fn(async (_data: any) => ({ id: 'session-id', get }));
    const service = new GuestSessionService({ collection: () => ({ add }) } as any);
    const contact = { firstName: 'Test', lastName: 'Guest', email: 'test@example.com', phone: '+12025550123' };
    const result = await service.createSession(contact, contact.phone);
    expect(add).toHaveBeenCalledTimes(1);
    expect(get).not.toHaveBeenCalled();
    expect(add.mock.calls[0][0].sessionToken).not.toBe(result.sessionToken);
    expect(result.sessionToken.length).toBeGreaterThan(30);
  });

  it('does not issue a token when the session write fails', async () => {
    const service = new GuestSessionService({ collection: () => ({ add: async () => { throw new Error('offline'); } }) } as any);
    await expect(service.createSession({ firstName: 'Test', lastName: 'Guest', email: 'test@example.com', phone: '+12025550123' }, '+12025550123'))
      .rejects.toThrow('Failed to create guest session');
  });
});
