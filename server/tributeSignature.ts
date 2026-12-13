import { createHmac, timingSafeEqual } from 'node:crypto';

/** Verify a Tribute webhook using its exact, unmodified HTTP request body. */
export function verifyTributeSignature(rawBody: Buffer, signature: string | undefined, apiKey: string): boolean {
  if (!apiKey || !signature || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', apiKey).update(rawBody).digest();
  const received = Buffer.from(signature, 'hex');
  return received.length === expected.length && timingSafeEqual(received, expected);
}
