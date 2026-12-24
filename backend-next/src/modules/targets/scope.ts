import { invalidField } from '../../common/errors/app-error';
import {
  parseOrigin,
  parsePath,
  parseTargetUrl,
  type TargetUrl,
} from './target-url';

export interface Scope {
  allowedOrigins: string[];
  includePaths: string[];
  excludePaths: string[];
}

export const APPROVAL_WITHDRAWN = {
  scopeApprovedRevision: null,
  scopeApprovedAt: null,
  scopeApprovedById: null,
} as const;

/** By whole segments: `/api` covers `/api/users` but not `/apiary`. */
const covers = (prefix: string, path: string): boolean =>
  prefix === '/' || path === prefix || path.startsWith(`${prefix}/`);

const pathInScope = (path: string, { includePaths, excludePaths }: Scope) =>
  includePaths.some((included) => covers(included, path)) &&
  !excludePaths.some((excluded) => covers(excluded, path));

/**
 * Whether an address may be requested. Only its host and its path decide: a query or
 * a fragment changes neither. `anyPath` only looks at the host.
 */
export function assertInScope(
  field: string,
  address: string,
  scope: Scope,
  { anyPath = false } = {},
): void {
  const { origin, path } = parseTargetUrl(field, address.split(/[?#]/)[0]);
  if (
    !scope.allowedOrigins.includes(origin) ||
    (!anyPath && !pathInScope(path, scope))
  ) {
    throw invalidField(field, `${field} is outside the scope of the target`);
  }
}

/** Sorted, so that another order is not another scope. */
const unique = (values: string[]): string[] => [...new Set(values)].sort();

/** Nothing beyond the declared address. */
const smallestScope = ({ origin, path }: TargetUrl): Scope => ({
  allowedOrigins: [origin],
  includePaths: [path],
  excludePaths: [],
});

/** The normalised address and scope, or the reason why they do not fit together. */
export function resolveScope(
  baseUrl: string,
  scope?: Scope,
): Scope & { baseUrl: string } {
  const base = parseTargetUrl('baseUrl', baseUrl);
  const input = scope ?? smallestScope(base);
  const allowedOrigins = unique(
    input.allowedOrigins.map((o) => parseOrigin('scope.allowedOrigins', o)),
  );
  const includePaths = unique(
    input.includePaths.map((p) => parsePath('scope.includePaths', p)),
  );
  const excludePaths = unique(
    input.excludePaths.map((p) => parsePath('scope.excludePaths', p)),
  );

  if (!allowedOrigins.includes(base.origin)) {
    throw invalidField(
      'scope.allowedOrigins',
      `the origin of baseUrl, ${base.origin}, is missing`,
    );
  }
  const useless = includePaths.find((included) =>
    excludePaths.some((excluded) => covers(excluded, included)),
  );
  if (useless) {
    throw invalidField('scope.includePaths', `${useless} is entirely excluded`);
  }
  if (!pathInScope(base.path, { allowedOrigins, includePaths, excludePaths })) {
    throw invalidField(
      'scope.includePaths',
      `the path of baseUrl, ${base.path}, is outside the scope`,
    );
  }
  return { baseUrl: base.url, allowedOrigins, includePaths, excludePaths };
}
