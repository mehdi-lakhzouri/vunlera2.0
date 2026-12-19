import type { Principal } from '../../common/context/request-context';
import { FRESH_SESSION_SECONDS } from './auth.constants';

export const freshUntil = (authenticatedAt: Date): Date =>
  new Date(authenticatedAt.getTime() + FRESH_SESSION_SECONDS * 1000);

/** The rule behind @RequireFreshSession() and its Better Auth counterpart. */
export const isFresh = ({ authenticatedAt }: Principal): boolean =>
  freshUntil(authenticatedAt).getTime() >= Date.now();
