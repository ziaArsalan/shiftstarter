/**
 * JSON replacer for every API response: Stripe ids stay on the server, even
 * where an endpoint returns a whole Organization or WorkerProfile row.
 */
export function withoutStripeIds(key: string, value: unknown): unknown {
  return /^stripe[A-Z]\w*Id$/.test(key) ? undefined : value;
}
