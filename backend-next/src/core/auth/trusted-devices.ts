import type { Redis } from 'ioredis';
import type { PrismaService } from '../prisma/prisma.service';
import { AUTH_REDIS_PREFIX } from './auth.constants';

/**
 * Cancels what Better Auth has issued to a user outside of sessions: trusted
 * devices, which skip the second factor, pending reset links and sign-ins
 * waiting for a code. Their identifiers are stored hashed, so they can only be
 * found by their value, the user ID.
 */
export async function revokeVerifications(
  { prisma, redis }: { prisma: PrismaService; redis: Redis },
  userId: string,
): Promise<void> {
  const where = { value: userId };
  const rows = await prisma.unscoped.verification.findMany({
    where,
    select: { identifier: true },
  });
  if (rows.length === 0) return;
  await prisma.unscoped.verification.deleteMany({ where });
  await redis.del(
    rows.map(
      ({ identifier }) => `${AUTH_REDIS_PREFIX}verification:${identifier}`,
    ),
  );
}
