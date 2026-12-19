import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { InvitationStatus, Prisma } from '../../generated/prisma/client';

export const invitationNotFound = () =>
  new AppError(
    ErrorCode.INVITATION_NOT_FOUND,
    'Invitation not found.',
    HttpStatus.NOT_FOUND,
  );

export const invitationAlreadyPending = () =>
  new AppError(
    ErrorCode.INVITATION_ALREADY_PENDING,
    'A pending invitation already exists for this address. Resend it instead.',
    HttpStatus.CONFLICT,
  );

export const userAlreadyExists = (deleted = false) =>
  new AppError(
    ErrorCode.USER_ALREADY_EXISTS,
    deleted
      ? 'A deleted account still holds this address. Restore it or delete it permanently.'
      : 'An account already exists for this address.',
    HttpStatus.CONFLICT,
  );

export const projectNotFound = () =>
  new AppError(
    ErrorCode.PROJECT_NOT_FOUND,
    'Project not found.',
    HttpStatus.NOT_FOUND,
  );

export const projectRoleTooHigh = () =>
  new AppError(
    ErrorCode.PROJECT_ROLE_EXCEEDS_GLOBAL_ROLE,
    'A VIEWER cannot be a PENTESTER in a project.',
  );

/** The invitation no longer has an active ADMIN or a live project behind it. */
export const invitationNotHonoured = () =>
  new AppError(
    ErrorCode.INVITATION_NO_LONGER_VALID,
    'This invitation is no longer valid. Ask an administrator for a new one.',
    HttpStatus.GONE,
  );

/** Why an invitation that is not live cannot be used, resent or revoked. */
export function invitationClosed(status: InvitationStatus): AppError {
  switch (status) {
    case InvitationStatus.ACCEPTED:
      return new AppError(
        ErrorCode.INVITATION_ALREADY_ACCEPTED,
        'This invitation has already been used.',
        HttpStatus.CONFLICT,
      );
    case InvitationStatus.REVOKED:
      return new AppError(
        ErrorCode.INVITATION_REVOKED,
        'This invitation was revoked.',
        HttpStatus.GONE,
      );
    default:
      return new AppError(
        ErrorCode.INVITATION_EXPIRED,
        'This invitation has expired.',
        HttpStatus.GONE,
      );
  }
}

export const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';
