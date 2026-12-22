export type SmsSendResult =
  | { outcome: 'accepted'; provider: 'telnyx' | 'twilio'; id: string }
  | { outcome: 'retry' | 'failed' | 'unknown'; error: string };

// Only explicit throttling is safe to retry. A timeout/5xx might have accepted the SMS.
export function rejectedSms(status: number): SmsSendResult {
  if (status === 429) return { outcome: 'retry', error: 'provider_rate_limited' };
  if (status >= 500) return { outcome: 'unknown', error: 'provider_outcome_unknown' };
  return { outcome: 'failed', error: `provider_rejected_${status}` };
}

export async function sendEventSms(to: string, text: string): Promise<SmsSendResult> {
  try {
    if (process.env.TELNYX_API_KEY && process.env.TELNYX_FROM_NUMBER) {
      const response = await fetch('https://api.telnyx.com/v2/messages', {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.TELNYX_API_KEY}` },
        body: JSON.stringify({ from: process.env.TELNYX_FROM_NUMBER, to, text,
          ...(process.env.TELNYX_MESSAGING_PROFILE_ID ? { messaging_profile_id: process.env.TELNYX_MESSAGING_PROFILE_ID } : {}) }),
      });
      if (!response.ok) return rejectedSms(response.status);
      const body: any = await response.json();
      return body?.data?.id ? { outcome: 'accepted', provider: 'telnyx', id: body.data.id }
        : { outcome: 'unknown', error: 'provider_missing_message_id' };
    }
    if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER) {
      const { default: twilio } = await import('twilio');
      const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN,
        { autoRetry: false, timeout: 10_000 });
      const result = await client.messages.create({ to, from: process.env.TWILIO_PHONE_NUMBER, body: text });
      return { outcome: 'accepted', provider: 'twilio', id: result.sid };
    }
    return { outcome: 'failed', error: 'sms_provider_not_configured' };
  } catch (error: any) {
    return typeof error?.status === 'number' ? rejectedSms(error.status)
      : { outcome: 'unknown', error: 'provider_network_outcome_unknown' };
  }
}

export async function getEventSmsDelivery(provider: string, id: string): Promise<'delivered' | 'failed' | 'pending'> {
  if (provider === 'telnyx') {
    const response = await fetch(`https://api.telnyx.com/v2/messages/${encodeURIComponent(id)}`, {
      signal: AbortSignal.timeout(10_000), headers: { Authorization: `Bearer ${process.env.TELNYX_API_KEY}` },
    });
    if (!response.ok) throw new Error('delivery_lookup_failed');
    const body: any = await response.json();
    const statuses = (body?.data?.to || []).map((to: any) => to.status);
    if (statuses.length && statuses.every((status: string) => status === 'delivered')) return 'delivered';
    if (statuses.some((status: string) => ['delivery_failed', 'sending_failed', 'failed'].includes(status))) return 'failed';
    return 'pending';
  }
  if (provider !== 'twilio') throw new Error('unknown_sms_provider');
  const { default: twilio } = await import('twilio');
  const message = await twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN,
    { autoRetry: false, timeout: 10_000 }).messages(id).fetch();
  return message.status === 'delivered' ? 'delivered'
    : ['failed', 'undelivered', 'canceled'].includes(message.status) ? 'failed' : 'pending';
}
