import { Prisma } from '../../generated/prisma/client';

type LockableTable = 'projects' | 'users' | 'authentication_policies';

/**
 * Locks one row until the transaction ends, so that what is read next cannot
 * change before it is acted upon. UPDATE: the row will be modified. SHARE: the
 * row must stay as it is.
 */
export async function lockRow(
  tx: Prisma.TransactionClient,
  table: LockableTable,
  id: string,
  mode: 'UPDATE' | 'SHARE' = 'UPDATE',
): Promise<void> {
  const key = table === 'authentication_policies' ? 'role' : 'id';
  await tx.$queryRaw`
    SELECT 1 FROM ${Prisma.raw(table)}
    WHERE ${Prisma.raw(key)}::text = ${id}
    FOR ${Prisma.raw(mode)}`;
}
