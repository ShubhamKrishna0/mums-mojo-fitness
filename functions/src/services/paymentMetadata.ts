/** Stripe accepts at most 50 string pairs. Server identity fields always win. */
export function buildPaymentMetadata(client: unknown, server: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  if (client && typeof client === 'object' && !Array.isArray(client)) {
    for (const [key, value] of Object.entries(client)) {
      if (Object.keys(result).length >= Math.max(0, 50 - Object.keys(server).length)) break;
      if (key in server || key.length > 40 || /[\[\]]/.test(key) || !key) continue;
      if (typeof value === 'string') result[key] = value.slice(0, 500);
    }
  }
  for (const [key, value] of Object.entries(server)) result[key] = String(value).slice(0, 500);
  return result;
}
