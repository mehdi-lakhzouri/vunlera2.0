import type { Prisma, User } from '../../generated/prisma/client';

export const UserStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  DELETED: 'DELETED',
} as const;

export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus];

/** `banned` stays true after `banExpires`, until the next sign-in clears it. */
export const isSuspended = (
  { banned, banExpires }: Pick<User, 'banned' | 'banExpires'>,
  now = new Date(),
): boolean => banned && (banExpires === null || banExpires > now);

export function statusOf(
  user: Pick<User, 'banned' | 'banExpires' | 'deletedAt'>,
  now = new Date(),
): UserStatus {
  if (user.deletedAt) return UserStatus.DELETED;
  return isSuspended(user, now) ? UserStatus.SUSPENDED : UserStatus.ACTIVE;
}

/** The same rule as `statusOf`, as a query. */
export function whereUserStatus(
  status: UserStatus | undefined,
  now = new Date(),
): Prisma.UserWhereInput {
  switch (status) {
    case UserStatus.DELETED:
      return { deletedAt: { not: null } };
    case UserStatus.SUSPENDED:
      return {
        deletedAt: null,
        banned: true,
        OR: [{ banExpires: null }, { banExpires: { gt: now } }],
      };
    case UserStatus.ACTIVE:
      return {
        deletedAt: null,
        OR: [{ banned: false }, { banExpires: { lte: now } }],
      };
    default:
      return { deletedAt: null };
  }
}
