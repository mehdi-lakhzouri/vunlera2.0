import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { isEmail } from 'class-validator';
import { withLocalDockerUrls } from '../src/config/local-docker-env';
import { PASSWORD_MIN_LENGTH } from '../src/core/auth/auth.constants';
import { hashPassword } from '../src/core/auth/password-hasher';
import { GlobalRole, PrismaClient } from '../src/generated/prisma/client';

const DEFAULT_POLICIES = [
  {
    role: GlobalRole.ADMIN,
    mfaRequired: true,
    idleTimeoutMinutes: 30,
    sessionMaxMinutes: 8 * 60,
  },
  {
    role: GlobalRole.PENTESTER,
    mfaRequired: true,
    idleTimeoutMinutes: 60,
    sessionMaxMinutes: 12 * 60,
  },
  {
    role: GlobalRole.VIEWER,
    mfaRequired: false,
    idleTimeoutMinutes: 60,
    sessionMaxMinutes: 12 * 60,
  },
];

const { DATABASE_URL } = withLocalDockerUrls(process.env);
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString:
      typeof DATABASE_URL === 'string' ? DATABASE_URL : undefined,
  }),
});

/** Public sign-up is disabled, so the first ADMIN has to come from here. */
async function createFirstAdmin(): Promise<void> {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    console.log('First ADMIN: skipped (SEED_ADMIN_* not set)');
    return;
  }
  if (!isEmail(email)) throw new Error('SEED_ADMIN_EMAIL is not an e-mail');
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw new Error(
      `SEED_ADMIN_PASSWORD needs at least ${PASSWORD_MIN_LENGTH} characters`,
    );
  }
  if (await prisma.user.findFirst({ where: { role: GlobalRole.ADMIN } })) {
    console.log('First ADMIN: skipped (an ADMIN already exists)');
    return;
  }

  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        name: 'Administrator',
        role: GlobalRole.ADMIN,
        emailVerified: true,
      },
    });
    // Better Auth's convention for password accounts: accountId = userId.
    await tx.account.create({
      data: {
        userId: user.id,
        accountId: user.id,
        providerId: 'credential',
        password: passwordHash,
      },
    });
    await tx.auditLog.create({
      data: {
        action: 'ACCOUNT_CREATED',
        resourceType: 'user',
        resourceId: user.id,
        targetUserId: user.id,
        metadata: { source: 'seed', role: GlobalRole.ADMIN },
      },
    });
  });
  console.log(`First ADMIN: created ${email}`);
}

async function main(): Promise<void> {
  // Never overwrites values changed by an administrator.
  const { count } = await prisma.authenticationPolicy.createMany({
    data: DEFAULT_POLICIES,
    skipDuplicates: true,
  });
  console.log(`Authentication policies: ${count} created`);
  await createFirstAdmin();
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
