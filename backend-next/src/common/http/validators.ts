import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ValidateIf } from 'class-validator';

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

/** "true" / "false" of a query string. */
export const ToBoolean = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      value === 'true' ? true : value === 'false' ? false : value,
    ),
  );
