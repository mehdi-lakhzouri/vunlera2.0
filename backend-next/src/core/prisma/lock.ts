import { Prisma } from '../../generated/prisma/client';

type LockableTable = 'projects' | 'users' | 'authentication_policies';

/**
 * Locks one row until the transaction ends, so that what is read next cannot
 * change before it is acted upon. NO KEY UPDATE: the row will be modified.
 * SHARE: the row must stay as it is. A plain UPDATE lock would also block the
 * foreign keys of other transactions, and two admins acting on each other would
 * deadlock.
 */
export async function lockRow(
  tx: Prisma.TransactionClient,
  table: LockableTable,
  id: string,
  mode: 'NO KEY UPDATE' | 'SHARE' = 'NO KEY UPDATE',
): Promise<void> {
  const key = table === 'authentication_policies' ? 'role' : 'id';
  await tx.$queryRaw`
    SELECT 1 FROM ${Prisma.raw(table)}
    WHERE ${Prisma.raw(key)}::text = ${id}
    FOR ${Prisma.raw(mode)}`;
}
