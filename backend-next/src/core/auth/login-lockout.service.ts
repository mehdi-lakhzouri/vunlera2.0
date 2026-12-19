import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { LOCKOUT_SECONDS, MAX_FAILED_LOGINS } from './auth.constants';

/**
 * Per-account brute-force protection, complementing Better Auth's per-IP
 * limits. Unknown addresses are counted like real ones, so a lockout does not
 * reveal whether an account exists.
 */
@Injectable()
export class LoginLockoutService {
  constructor(private readonly redis: RedisService) {}

  async isLocked(email: string): Promise<boolean> {
    const failures = await this.redis.client.get(this.key(email));
    return Number(failures) >= MAX_FAILED_LOGINS;
  }

  /** Returns true when this failure is the one that locks the account. */
  async recordFailure(email: string): Promise<boolean> {
    const key = this.key(email);
    const results = await this.redis.client
      .multi()
      .incr(key)
      .expire(key, LOCKOUT_SECONDS)
      .exec();
    return results?.[0]?.[1] === MAX_FAILED_LOGINS;
  }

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
