import { BlockList, isIP } from 'node:net';
import { invalidField } from '../../common/errors/app-error';

const MAX_URL_LENGTH = 2048;

/**
 * Never an application to test: metadata services, which hand out credentials of the
 * server that runs the scan, and addresses that are not one host. Private and
 * loopback addresses are allowed, because laboratories use them.
 */
const REFUSED_HOSTS = new Set(['metadata.google.internal']);
const REFUSED_ADDRESSES = new BlockList();
REFUSED_ADDRESSES.addSubnet('0.0.0.0', 8, 'ipv4');
REFUSED_ADDRESSES.addSubnet('169.254.0.0', 16, 'ipv4');
REFUSED_ADDRESSES.addSubnet('224.0.0.0', 3, 'ipv4');
REFUSED_ADDRESSES.addAddress('::', 'ipv6');
REFUSED_ADDRESSES.addSubnet('fe80::', 10, 'ipv6');
REFUSED_ADDRESSES.addSubnet('ff00::', 8, 'ipv6');
REFUSED_ADDRESSES.addAddress('fd00:ec2::254', 'ipv6');

export interface TargetUrl {
  /** The normalised address: `origin`, followed by `path` unless it is "/". */
  url: string;
  origin: string;
  path: string;
}

function isRefused(hostname: string): boolean {
  if (REFUSED_HOSTS.has(hostname)) return true;
  const address = hostname.replace(/^\[|\]$/g, '');
  const family = isIP(address);
  return (
    family !== 0 &&
    REFUSED_ADDRESSES.check(address, family === 6 ? 'ipv6' : 'ipv4')
  );
}

/** One spelling per path: `/%61pi/` is `/api`. */
function normalizePath(path: string): string {
  const decoded = path.replace(/%[0-9a-f]{2}/gi, (escaped) => {
    const character = String.fromCharCode(parseInt(escaped.slice(1), 16));
    return /[\w.~-]/.test(character) ? character : escaped.toUpperCase();
  });
  return decoded.replace(/(.)\/$/, '$1');
}

/**
 * Text that a browser, a proxy and a server could read in different ways. A scope
 * must mean the same thing to all of them.
 */
function assertUnambiguous(field: string, text: string): void {
  if (/[\s\\?#\p{Cc}]/u.test(text)) {
    throw invalidField(
      field,
      `${field} has a query, a fragment, a space or a backslash`,
    );
  }
  if (/%(?![0-9a-f]{2})|%(2f|5c|00)/i.test(text)) {
    throw invalidField(field, `${field} has a malformed or encoded separator`);
  }
}

/** Reads the text only: no name is resolved and nothing is called. */
export function parseTargetUrl(field: string, text: string): TargetUrl {
  assertUnambiguous(field, text);
  const parsed = URL.parse(text);
  if (!parsed || !/^https?:\/\/[^/]/i.test(text)) {
    throw invalidField(field, `${field} must be an http or https address`);
  }
  if (parsed.username || parsed.password || text.includes('@')) {
    throw invalidField(field, `${field} must not contain credentials or "@"`);
  }
  if (parsed.pathname.includes('//')) {
    throw invalidField(field, `${field} has an empty path segment`);
  }
  const hostname = parsed.hostname.replace(/\.$/, '');
  // The URL standard accepts `*.example.com`; a scope lists its hosts.
  if (!/^[a-z0-9._-]+$|^\[/.test(hostname)) {
    throw invalidField(field, `${field} has an invalid host name`);
  }
  if (isRefused(hostname)) {
    throw invalidField(field, `${field} is not the address of an application`);
  }
  const port = parsed.port && `:${parsed.port}`;
  const origin = `${parsed.protocol}//${hostname}${port}`;
  const path = normalizePath(parsed.pathname);
  const url = path === '/' ? origin : origin + path;
  if (url.length > MAX_URL_LENGTH) {
    throw invalidField(field, `${field} is too long`);
  }
  return { url, origin, path };
}

export function parseOrigin(field: string, text: string): string {
  const { origin, path } = parseTargetUrl(field, text);
  if (path === '/') return origin;
  throw invalidField(field, 'an origin has no path: use includePaths');
}

export function parsePath(field: string, text: string): string {
  assertUnambiguous(field, text);
  if (!text.startsWith('/') || text.includes('//')) {
    throw invalidField(field, 'a path starts with one "/"');
  }
  return normalizePath(new URL(text, 'http://host').pathname);
}
