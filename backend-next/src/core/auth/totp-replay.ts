import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';

/**
 * A code is accepted during its own 30 seconds, the period before and the one
 * after. Remembered a little longer, for clocks that differ between instances.
 */
const REMEMBERED_SECONDS = 120;

/**
 * Marks a valid code as used. False when it already was, so that a code seen
 * over a shoulder or on a phishing page opens nothing more. One atomic Redis
 * command: of several simultaneous uses, on any instance, exactly one wins.
 */
export async function claimTotpCode(
  redis: Redis,
  userId: string,
  code: string,
): Promise<boolean> {
  const digest = createHash('sha256').update(`${userId}:${code}`).digest('hex');
  const key = `vunlera:totp-used:${digest}`;
  return (await redis.set(key, '1', 'EX', REMEMBERED_SECONDS, 'NX')) === 'OK';
}
