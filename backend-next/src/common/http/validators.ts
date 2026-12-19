import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

/**
 * The property may be left out, but not be null. `@IsOptional()` accepts both
 * and suits the nullable ones.
 */
export const MayBeOmitted = () =>
  ValidateIf((_dto, value) => value !== undefined);

export const Trim = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
  );

export const PERSON_NAME_MAX_LENGTH = 80;

/** No control characters or markup: names end up in e-mails. */
export const IsPersonName = () =>
  applyDecorators(
    Trim(),
    IsString(),
    MaxLength(PERSON_NAME_MAX_LENGTH),
    Matches(/^[^\p{Cc}<>]+$/u, { message: '$property is empty or malformed' }),
  );

/** "true" / "false" of a query string. */
export const ToBoolean = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      value === 'true' ? true : value === 'false' ? false : value,
    ),
  );
