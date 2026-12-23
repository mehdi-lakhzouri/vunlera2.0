import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';

export const targetNotFound = () =>
  new AppError(
    ErrorCode.TARGET_NOT_FOUND,
    'Target not found.',
    HttpStatus.NOT_FOUND,
  );

export const targetExists = (field: 'name' | 'baseUrl') =>
  new AppError(
    ErrorCode.TARGET_ALREADY_EXISTS,
    `Another target of this project has the same ${field === 'name' ? 'name' : 'address'}.`,
    HttpStatus.CONFLICT,
    { field },
  );

export const targetArchived = () =>
  new AppError(
    ErrorCode.TARGET_ARCHIVED,
    'This target is archived and read-only.',
    HttpStatus.CONFLICT,
  );

export const targetNotArchived = () =>
  new AppError(
    ErrorCode.TARGET_NOT_ARCHIVED,
    'This target is not archived.',
    HttpStatus.CONFLICT,
  );

export const scopeChanged = (scopeRevision: number) =>
  new AppError(
    ErrorCode.TARGET_SCOPE_CHANGED,
    'The scope changed since it was read. Review it again.',
    HttpStatus.CONFLICT,
    { scopeRevision },
  );

export const approvalNotAllowed = () =>
  new AppError(
    ErrorCode.FORBIDDEN,
    'Only the owner of the project or an administrator approves a scope.',
    HttpStatus.FORBIDDEN,
  );

export type MissingAuthorization =
  | 'AUTHORIZATION_REFERENCE_MISSING'
  | 'ENGAGEMENT_PERIOD_MISSING'
  | 'ENGAGEMENT_PERIOD_OVER';

export const authorizationIncomplete = (reasons: MissingAuthorization[]) =>
  new AppError(
    ErrorCode.TARGET_AUTHORIZATION_INCOMPLETE,
    'The project needs an authorisation reference and a testing period that is not over.',
    HttpStatus.CONFLICT,
    { reasons },
  );
