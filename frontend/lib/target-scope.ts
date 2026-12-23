import type { TargetScope } from "@/lib/api/models";

/*
 * Reads a scope the way the API does (`backend-next/src/modules/targets`), to
 * explain it on screen. Nothing is sent anywhere, and the API decides.
 */

/** By whole segments: `/api` covers `/api/users` but not `/apiary`. */
const covers = (prefix: string, path: string): boolean =>
  prefix === "/" || path === prefix || path.startsWith(`${prefix}/`);

/** The most precise of the prefixes that cover a path. */
export const coveringPath = (prefixes: readonly string[], path: string) =>
  prefixes
    .filter((prefix) => covers(prefix, path))
    .sort((a, b) => b.length - a.length)
    .at(0);

/** One spelling per path: `/%61pi/` is `/api`. */
function normalizePath(path: string): string {
  const decoded = path.replace(/%[0-9a-f]{2}/gi, (escaped) => {
    const character = String.fromCharCode(parseInt(escaped.slice(1), 16));
    return /[\w.~-]/.test(character) ? character : escaped.toUpperCase();
  });
  return decoded.replace(/(.)\/$/, "$1");
}

/** What a browser, a proxy and a server could read in different ways. */
const isAmbiguous = (text: string) =>
  /[\s\\?#\p{Cc}]/u.test(text) || /%(?![0-9a-f]{2})|%(2f|5c|00)/i.test(text);

export interface Address {
  origin: string;
  path: string;
}

/** An http(s) address without credentials, query or fragment, or null. */
export function readAddress(text: string): Address | null {
  if (isAmbiguous(text) || text.includes("@")) return null;
  if (!/^https?:\/\/[^/]/i.test(text) || !URL.canParse(text)) return null;
  const { protocol, hostname, port, pathname } = new URL(text);
  const host = hostname.replace(/\.$/, "");
  if (pathname.includes("//") || !/^[a-z0-9._-]+$|^\[/.test(host)) return null;
  return {
    origin: `${protocol}//${host}${port && `:${port}`}`,
    path: normalizePath(pathname),
  };
}

export function readOrigin(text: string): string | null {
  const address = readAddress(text);
  return address?.path === "/" ? address.origin : null;
}

export function readPath(text: string): string | null {
  if (isAmbiguous(text) || !text.startsWith("/") || text.includes("//")) {
    return null;
  }
  return normalizePath(new URL(text, "http://host").pathname);
}

/** The address itself and what is below it. */
export const smallestScope = ({ origin, path }: Address): TargetScope => ({
  allowedOrigins: [origin],
  includePaths: [path],
  excludePaths: [],
});

export type Verdict =
  | { kind: "IN"; path: string }
  | { kind: "EXCLUDED"; path: string }
  | { kind: "NOT_INCLUDED" }
  | { kind: "OTHER_ORIGIN"; origin: string }
  | { kind: "UNREADABLE" };

/**
 * Whether an address, or a path of the target, belongs to a scope, and the rule
 * that decides. A pasted address may have a query: a scope does not look at it.
 */
export function judge(
  { allowedOrigins, includePaths, excludePaths }: TargetScope,
  baseOrigin: string,
  text: string,
): Verdict {
  const bare = text.trim().replace(/[?#].*$/, "");
  const address = readAddress(bare.startsWith("/") ? baseOrigin + bare : bare);
  if (!address) return { kind: "UNREADABLE" };
  if (!allowedOrigins.includes(address.origin)) {
    return { kind: "OTHER_ORIGIN", origin: address.origin };
  }
  const excluded = coveringPath(excludePaths, address.path);
  if (excluded) return { kind: "EXCLUDED", path: excluded };
  const included = coveringPath(includePaths, address.path);
  return included ? { kind: "IN", path: included } : { kind: "NOT_INCLUDED" };
}

/** Each included path with the exclusions inside it, then those that are in none. */
export function groupPaths({ includePaths, excludePaths }: TargetScope) {
  return {
    zones: includePaths.map((path) => ({
      path,
      excluded: excludePaths.filter(
        (excluded) => coveringPath(includePaths, excluded) === path,
      ),
    })),
    apart: excludePaths.filter((path) => !coveringPath(includePaths, path)),
  };
}

export type ScopeProblem = "PATH_ENTIRELY_EXCLUDED" | "ADDRESS_OUTSIDE";

/** Why the API would refuse this scope for an address of this path. */
export function scopeProblem(
  { includePaths, excludePaths }: Omit<TargetScope, "allowedOrigins">,
  path: string,
): ScopeProblem | undefined {
  if (includePaths.some((included) => coveringPath(excludePaths, included))) {
    return "PATH_ENTIRELY_EXCLUDED";
  }
  if (!coveringPath(includePaths, path) || coveringPath(excludePaths, path)) {
    return "ADDRESS_OUTSIDE";
  }
}

export const scopeProblemText = (problem: ScopeProblem, path: string) =>
  problem === "PATH_ENTIRELY_EXCLUDED"
    ? "An exclusion leaves nothing of an included path."
    : `The target's own path, ${path}, has to stay in the scope.`;

export const SCOPE_LISTS = [
  "allowedOrigins",
  "includePaths",
  "excludePaths",
] as const satisfies readonly (keyof TargetScope)[];
export type ScopeList = (typeof SCOPE_LISTS)[number];
export type RuleKind = "INCLUDE" | "EXCLUDE";

/**
 * The rule that someone typed, or why it is not one. A full address counts as its
 * path when the scope has its origin: paths apply to every address.
 */
export function readRule(
  kind: RuleKind,
  text: string,
  scope: TargetScope,
): { list: ScopeList; value: string } | { problem: string } {
  const isUrl = /^https?:\/\//i.test(text);
  if (!isUrl && !text.startsWith("/")) {
    return {
      problem: `${text}: start with / for a path, or with https:// for an address.`,
    };
  }
  const address = isUrl ? readAddress(text) : null;
  const path = isUrl ? address?.path : readPath(text);
  if (!path) {
    return {
      problem: `${text}: remove the query, wildcard, credentials or double slash.`,
    };
  }

  let rule: { list: ScopeList; value: string } = {
    list: kind === "INCLUDE" ? "includePaths" : "excludePaths",
    value: path,
  };
  if (address?.path === "/") {
    if (kind === "EXCLUDE") {
      return {
        problem: "Only a path can be excluded. An address that is not listed is never tested.",
      };
    }
    rule = { list: "allowedOrigins", value: address.origin };
  } else if (address && !scope.allowedOrigins.includes(address.origin)) {
    return {
      problem:
        kind === "INCLUDE"
          ? `Add ${address.origin} first, then ${path}: paths apply to every address.`
          : `${address.origin} is not in the scope, so it is never tested.`,
    };
  }
  return scope[rule.list].includes(rule.value)
    ? { problem: `${rule.value} is already there.` }
    : rule;
}
