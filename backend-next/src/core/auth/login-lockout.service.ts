import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { LOCKOUT_SECONDS, MAX_FAILED_LOGINS } from './auth.constants';

/** Counts one attempt, or returns 0 when none is left. */
const BEGIN = `
  if tonumber(redis.call('GET', KEYS[1]) or '0') >= tonumber(ARGV[1]) then
    return 0
  end
  local rank = redis.call('INCR', KEYS[1])
  redis.call('EXPIRE', KEYS[1], ARGV[2])
  return rank`;

/** Never creates the key: it would have no expiry. */
const CANCEL = `
  if redis.call('EXISTS', KEYS[1]) == 1 then redis.call('DECR', KEYS[1]) end
  return 0`;

/** An attempt to prove a password, counted before the password is checked. */
export interface PasswordAttempt {
  readonly email: string;
  /** Whether its failure is the one that locks the account. */
  readonly last: boolean;
}

/**
 * Per-account brute-force protection, complementing Better Auth's per-IP
 * limits. Unknown addresses are counted like real ones, so a lockout does not
 * reveal whether an account exists.
 *
 * Attempts count as failures from the start. Counting them afterwards would let
 * any number of simultaneous guesses through.
 */
@Injectable()
export class LoginLockoutService {
  constructor(private readonly redis: RedisService) {}

  /** Null when the account is locked. Otherwise end it with one of the below. */
  async begin(email: string): Promise<PasswordAttempt | null> {
    const rank = await this.redis.client.eval(
      BEGIN,
      1,
      this.key(email),
      MAX_FAILED_LOGINS,
      LOCKOUT_SECONDS,
    );
    if (rank === 0) return null;
    return { email, last: rank === MAX_FAILED_LOGINS };
  }

  /** The password was not the problem. */
  async cancel({ email }: PasswordAttempt): Promise<void> {
    await this.redis.client.eval(CANCEL, 1, this.key(email));
  }

  /** Identity proven: forgets every failure. */
  async reset(email: string): Promise<void> {
    await this.redis.client.del(this.key(email));
  }

  private key(email: string): string {
    const digest = createHash('sha256')
      .update(email.trim().toLowerCase())
      .digest('hex');
    return `vunlera:login-failures:${digest}`;
  }
}
