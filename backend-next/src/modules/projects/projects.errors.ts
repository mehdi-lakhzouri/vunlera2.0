import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { GlobalRole, ProjectRole } from '../../generated/prisma/enums';

export const projectNotFound = () =>
  new AppError(
    ErrorCode.PROJECT_NOT_FOUND,
    'Project not found.',
    HttpStatus.NOT_FOUND,
  );

export const projectArchived = () =>
  new AppError(
    ErrorCode.PROJECT_ARCHIVED,
    'This project is archived and read-only.',
    HttpStatus.CONFLICT,
  );

export const projectNotArchived = () =>
  new AppError(
    ErrorCode.PROJECT_NOT_ARCHIVED,
    'This project is not archived.',
    HttpStatus.CONFLICT,
  );

export const projectNameTaken = () =>
  new AppError(
    ErrorCode.PROJECT_NAME_TAKEN,
    'Another project already uses this name.',
    HttpStatus.CONFLICT,
  );

export const invalidProject = (field: string, message: string) =>
  new AppError(
    ErrorCode.VALIDATION_ERROR,
    'Request validation failed.',
    HttpStatus.BAD_REQUEST,
    [{ field, messages: [message] }],
  );

export const ownerNotEligible = () =>
  new AppError(
    ErrorCode.PROJECT_OWNER_NOT_ELIGIBLE,
    'The owner must be an active ADMIN or PENTESTER.',
    HttpStatus.CONFLICT,
  );

export const userNotAssignable = (userId: string) =>
  new AppError(
    ErrorCode.USER_NOT_ASSIGNABLE,
    'This user does not exist or is not active.',
    HttpStatus.CONFLICT,
    { userId },
  );

export const alreadyHasAccess = (userId?: string) =>
  new AppError(
    ErrorCode.PROJECT_MEMBER_EXISTS,
    'This user is already a member or the owner of the project.',
    HttpStatus.CONFLICT,
    userId ? { userId } : null,
  );

export const memberNotFound = () =>
  new AppError(
    ErrorCode.PROJECT_MEMBER_NOT_FOUND,
    'This user is not a member of the project.',
    HttpStatus.NOT_FOUND,
  );

/** A membership narrows what the global role allows; it never widens it. */
export function assertProjectRoleFits(
  globalRole: GlobalRole,
  projectRole: ProjectRole | null | undefined,
): void {
  if (
    globalRole === GlobalRole.VIEWER &&
    projectRole === ProjectRole.PENTESTER
  ) {
    throw new AppError(
      ErrorCode.PROJECT_ROLE_EXCEEDS_GLOBAL_ROLE,
      'A VIEWER cannot be a PENTESTER in a project.',
    );
  }
}
