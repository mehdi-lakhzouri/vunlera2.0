import { Injectable, Logger } from '@nestjs/common';
import { isPasswordCompromised } from 'better-auth/plugins/haveibeenpwned';
import { AppConfig } from '../../config/app-config';

export const PASSWORD_COMPROMISED_MESSAGE =
  'This password is known from a data breach. Choose another one.';

const TIMEOUT_MS = 3_000;

/**
 * Looks new passwords up in the Have I Been Pwned corpus. Only the first five
 * characters of the SHA-1 leave the server, never the password or its hash.
 *
 * Lets the password through when the service cannot be reached: an outage must
 * not stop people from recovering their account, and the length rule remains.
 */
@Injectable()
export class BreachedPasswordService {
  private readonly logger = new Logger(BreachedPasswordService.name);
  private readonly enabled: boolean;

  constructor(config: AppConfig) {
    this.enabled = config.get('BREACHED_PASSWORD_CHECK_ENABLED', {
      infer: true,
    });
  }

  async isBreached(password: string): Promise<boolean> {
    if (!this.enabled) return false;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out')), TIMEOUT_MS);
    });
    try {
      return await Promise.race([isPasswordCompromised(password), timeout]);
    } catch (err) {
      this.logger.warn(
        { err, eventType: 'auth.breach_check_failed' },
        'Password accepted without a breach check',
      );
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}
