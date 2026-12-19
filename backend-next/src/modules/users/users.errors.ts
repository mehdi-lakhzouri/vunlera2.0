import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  isForeignKeyViolation,
  isRecordNotFound,
} from '../../core/prisma/errors';

export const userNotFound = () =>
  new AppError(
    ErrorCode.USER_NOT_FOUND,
    'User not found.',
    HttpStatus.NOT_FOUND,
  );

const conflict = (code: ErrorCode, message: string) =>
  new AppError(code, message, HttpStatus.CONFLICT);

export const cannotDeleteSelf = () =>
  conflict(ErrorCode.CANNOT_DELETE_SELF, 'You cannot delete your own account.');

export const cannotModifySelf = () =>
  conflict(
    ErrorCode.CANNOT_MODIFY_SELF,
    'Another administrator has to do this to your account.',
  );

export const userOwnsProjects = () =>
  conflict(
    ErrorCode.USER_OWNS_PROJECTS,
    'This user owns projects, which a VIEWER cannot. Transfer them first.',
  );

export const userAlreadySuspended = () =>
  conflict(
    ErrorCode.USER_ALREADY_SUSPENDED,
    'This account is already suspended.',
  );

export const userNotSuspended = () =>
  conflict(ErrorCode.USER_NOT_SUSPENDED, 'This account is not suspended.');

export const userNotSoftDeleted = () =>
  conflict(
    ErrorCode.NOT_SOFT_DELETED,
    'Only a deleted account can be permanently removed.',
  );

/** Turns database refusals into the API errors they stand for. */
export function translateUserError(error: unknown): unknown {
  if (
    error instanceof Error &&
    error.message.includes(ErrorCode.LAST_ADMIN_PROTECTED)
  ) {
    return conflict(
      ErrorCode.LAST_ADMIN_PROTECTED,
      'At least one active administrator is required.',
    );
  }
  if (isRecordNotFound(error)) return userNotFound();
  if (isForeignKeyViolation(error)) {
    return conflict(
      ErrorCode.RESOURCE_IN_USE,
      'This user still owns projects. Transfer them first.',
    );
  }
  return error;
}
