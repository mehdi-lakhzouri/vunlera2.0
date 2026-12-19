import {
  InvitationStatus,
  type Prisma,
  type UserInvitation,
} from '../../generated/prisma/client';

/**
 * Expiry is a matter of time, not an event: nothing updates a row at the moment
 * it expires. A PENDING row past its date is therefore read as EXPIRED.
 */
export const effectiveStatus = (
  { status, expiresAt }: Pick<UserInvitation, 'status' | 'expiresAt'>,
  now = new Date(),
): InvitationStatus =>
  status === InvitationStatus.PENDING && expiresAt <= now
    ? InvitationStatus.EXPIRED
    : status;

/** The same rule as a database filter. */
export function whereStatus(
  status: InvitationStatus | undefined,
  now = new Date(),
): Prisma.UserInvitationWhereInput {
  switch (status) {
    case undefined:
      return {};
    case InvitationStatus.PENDING:
      return { status, expiresAt: { gt: now } };
    case InvitationStatus.EXPIRED:
      return {
        OR: [
          { status },
          { status: InvitationStatus.PENDING, expiresAt: { lte: now } },
        ],
      };
    default:
      return { status };
  }
}
