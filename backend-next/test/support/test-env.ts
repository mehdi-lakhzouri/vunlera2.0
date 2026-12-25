import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Disposable services only. See "Tests" in the README. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://vunlera:vunlera@127.0.0.1:55432/vunlera_test';
export const TEST_REDIS_URL =
  process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:56379/15';

export const TEST_UPLOADS_DIR = join(tmpdir(), 'vunlera-test-uploads');

export const ORIGIN = 'http://localhost:3000';

export const testEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: TEST_DATABASE_URL,
  REDIS_URL: TEST_REDIS_URL,
  BETTER_AUTH_URL: 'http://localhost:4001',
  BETTER_AUTH_SECRET: 'test-only-secret-with-more-than-32-characters',
  TRUSTED_ORIGINS: ORIGIN,
  SMTP_HOST: 'localhost',
  SMTP_FROM: 'Vunlera <no-reply@vunlera.test>',
  SWAGGER_ENABLED: 'true',
  RATE_LIMIT_ENABLED: 'false',
  BREACHED_PASSWORD_CHECK_ENABLED: 'false',
  UPLOADS_DIR: TEST_UPLOADS_DIR,
};
