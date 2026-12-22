import { getEventSmsDelivery, rejectedSms, sendEventSms } from './eventSmsTransport';
const originalEnv = { ...process.env };
afterEach(() => { process.env = { ...originalEnv }; jest.restoreAllMocks(); });
beforeEach(() => {
  process.env.TELNYX_API_KEY = 'fake-test-key'; process.env.TELNYX_FROM_NUMBER = '+12025550100';
});
it('only retries explicit 429 rejection, holding timeouts/5xx rather than duplicating a possible send', () => {
  expect(rejectedSms(429).outcome).toBe('retry');
  expect(rejectedSms(503).outcome).toBe('unknown');
  expect(rejectedSms(401).outcome).toBe('failed');
  expect(rejectedSms(403).outcome).toBe('failed');
});
it('distinguishes provider acceptance from delivery', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ data: { id: 'test-id' } }) } as Response);
  expect(await sendEventSms('+12025550123', 'Test')).toEqual({ outcome: 'accepted', provider: 'telnyx', id: 'test-id' });
});
it('does not switch providers after an ambiguous send', async () => {
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('timeout'));
  expect((await sendEventSms('+12025550123', 'Test')).outcome).toBe('unknown');
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('treats successful responses without a message ID as unknown', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ data: {} }) } as Response);
  expect((await sendEventSms('+12025550123', 'Test')).outcome).toBe('unknown');
});
it('checks actual recipient delivery and carrier rejection', async () => {
  const mock = jest.spyOn(global, 'fetch');
  mock.mockResolvedValue({ ok: true, json: async () => ({ data: { to: [{ status: 'delivered' }] } }) } as Response);
  expect(await getEventSmsDelivery('telnyx', 'test-id')).toBe('delivered');
  mock.mockResolvedValue({ ok: true, json: async () => ({ data: { to: [{ status: 'delivery_failed' }] } }) } as Response);
  expect(await getEventSmsDelivery('telnyx', 'test-id')).toBe('failed');
});
