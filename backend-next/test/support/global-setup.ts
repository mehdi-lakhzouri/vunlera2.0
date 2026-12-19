import { execSync } from 'node:child_process';
import { PrismaPg } from '@prisma/adapter-pg';
import { Redis } from 'ioredis';
import { PrismaClient } from '../../src/generated/prisma/client';
import { TEST_DATABASE_URL, TEST_REDIS_URL } from './test-env';

/** Rebuilds the test database from the real migrations and the real seed. */
export default async function globalSetup(): Promise<void> {
  const url = new URL(TEST_DATABASE_URL);
  const database = url.pathname.slice(1);
  if (!/^\w+_test$/.test(database)) {
    throw new Error(`Refusing to wipe "${database}": name must end in _test`);
  }
  if (!TEST_REDIS_URL.endsWith('/15')) {
    throw new Error('Refusing to flush Redis: TEST_REDIS_URL must use /15');
  }

  url.pathname = '/postgres';
  const admin = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url.href }),
  });
  await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${database}"`);
  await admin.$executeRawUnsafe(`CREATE DATABASE "${database}"`);
  await admin.$disconnect();

  const redis = new Redis(TEST_REDIS_URL);
  await redis.flushdb();
  await redis.quit();

  const env = {
    ...process.env,
    DATABASE_URL: TEST_DATABASE_URL,
    SEED_ADMIN_EMAIL: '',
    SEED_ADMIN_PASSWORD: '',
  };
  execSync('pnpm exec prisma migrate deploy', { env, stdio: 'pipe' });
  execSync('pnpm exec prisma db seed', { env, stdio: 'pipe' });
}
