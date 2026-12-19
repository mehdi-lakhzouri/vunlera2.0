import { createHash, randomBytes } from 'node:crypto';

const TOKEN_BYTES = 32;

/** 32 bytes in base64url. */
export const INVITATION_TOKEN_FORMAT = /^[\w-]{43}$/;

/**
 * A plain SHA-256 is enough here: the token has 256 random bits, so there is
 * nothing to brute-force, and a fixed hash allows an indexed lookup.
 */
export const hashInvitationToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/** The raw token leaves the process by e-mail only. Store the hash. */
export function createInvitationToken(): { token: string; tokenHash: string } {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  return { token, tokenHash: hashInvitationToken(token) };
}
