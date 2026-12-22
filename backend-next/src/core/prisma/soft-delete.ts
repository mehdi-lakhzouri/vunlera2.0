import { Prisma } from '../../generated/prisma/client';

/** Models with deleted_at / deleted_by. Better Auth's own tables are excluded. */
const SOFT_DELETABLE: ReadonlySet<string> = new Set<Prisma.ModelName>([
  'User',
  'UserInvitation',
  'Project',
  'ProjectMember',
  'Target',
]);

const FILTERED_OPERATIONS: ReadonlySet<string> = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'updateManyAndReturn',
]);

const HARD_DELETES: ReadonlySet<string> = new Set(['delete', 'deleteMany']);

/**
 * Makes soft-deleted rows invisible to standard queries and blocks accidental
 * hard deletes. Nested `include`/`select` relations are NOT filtered by Prisma
 * extensions: add `where: { deletedAt: null }` to those explicitly.
 */
export const softDeleteExtension = Prisma.defineExtension({
  name: 'soft-delete',
  query: {
    $allModels: {
      $allOperations({ model, operation, args, query }) {
        if (!SOFT_DELETABLE.has(model)) return query(args);
        if (HARD_DELETES.has(operation)) {
          throw new Error(
            `${model}.${operation} is a hard delete: use softDelete(), or prisma.unscoped in an audited transaction.`,
          );
        }
        if (!FILTERED_OPERATIONS.has(operation)) return query(args);
        const { where, ...rest } = args as { where?: object };
        return query({
          ...rest,
          where: { ...where, deletedAt: null },
        });
      },
    },
  },
});

/** Update payloads for the two reversible lifecycle transitions. */
export const softDelete = (actorId: string) => ({
  deletedAt: new Date(),
  deletedById: actorId,
});

export const restore = () => ({ deletedAt: null, deletedById: null });
