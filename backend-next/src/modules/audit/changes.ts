import { isDeepStrictEqual } from 'node:util';

export type Changes = Record<string, { from: unknown; to: unknown }>;

/** The fields of `patch` that differ from `before`, for audit metadata. */
export function changesBetween(
  before: Record<string, unknown>,
  patch: Record<string, unknown>,
): Changes {
  return Object.fromEntries(
    Object.entries(patch)
      .filter(
        ([field, to]) =>
          to !== undefined && !isDeepStrictEqual(before[field] ?? null, to),
      )
      .map(([field, to]) => [field, { from: before[field] ?? null, to }]),
  );
}
