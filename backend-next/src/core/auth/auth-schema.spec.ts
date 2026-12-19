import { getAuthTables } from 'better-auth/db';
import type { Redis } from 'ioredis';
import { AppConfig } from '../../config/app-config';
import { validateEnv } from '../../config/env.validation';
import { Prisma } from '../../generated/prisma/client';
import { type AuthDeps, createAuth } from './auth.config';

/** Scalar fields of each Prisma model, keyed like Better Auth's tables. */
const prismaFields: Record<string, Record<string, string>> = {
  user: Prisma.UserScalarFieldEnum,
  session: Prisma.SessionScalarFieldEnum,
  account: Prisma.AccountScalarFieldEnum,
  verification: Prisma.VerificationScalarFieldEnum,
  twoFactor: Prisma.TwoFactorScalarFieldEnum,
  passkey: Prisma.PasskeyScalarFieldEnum,
};

describe('Prisma schema vs installed Better Auth plugins', () => {
  const { options } = createAuth({
    config: new AppConfig(
      validateEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/x',
        REDIS_URL: 'redis://localhost:6379',
        BETTER_AUTH_URL: 'http://localhost:4001',
        BETTER_AUTH_SECRET: 's'.repeat(40),
        TRUSTED_ORIGINS: 'http://localhost:3000',
        SMTP_HOST: 'localhost',
        SMTP_FROM: 'a@localhost',
        TURNSTILE_SECRET_KEY: 'key',
      }),
    ),
    redis: {} as Redis,
    prisma: { unscoped: {} },
  } as unknown as AuthDeps);
  const tables = getAuthTables(options);

  it('covers exactly the tables Better Auth uses', () => {
    expect(Object.keys(tables).sort()).toEqual(
      Object.keys(prismaFields).sort(),
    );
  });

  it.each(Object.keys(prismaFields))('%s has every expected field', (name) => {
    const expected = Object.entries(tables[name].fields).map(
      ([key, field]) => field.fieldName ?? key,
    );
    expect(Object.keys(prismaFields[name])).toEqual(
      expect.arrayContaining(expected),
    );
  });
});
