import { applyDecorators, type HttpStatus, type Type } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { ApiErrorBody, ResponseMeta } from './api-response';

interface EnvelopeOptions {
  status?: HttpStatus;
  description?: string;
  list?: boolean;
}

/** Documents a success response: the model inside `{ data, meta, error }`. */
export const ApiEnvelope = (
  model: Type,
  { status = 200, description = '', list = false }: EnvelopeOptions = {},
) => {
  const item = { $ref: getSchemaPath(model) };
  return applyDecorators(
    ApiExtraModels(model, ResponseMeta),
    ApiResponse({
      status,
      description,
      schema: {
        required: ['data', 'meta', 'error'],
        properties: {
          data: list ? { type: 'array', items: item } : item,
          meta: { $ref: getSchemaPath(ResponseMeta) },
          error: { type: 'object', nullable: true, example: null },
        },
      },
    }),
  );
};

/** Documents a success response without data. */
export const ApiEmptyEnvelope = () =>
  applyDecorators(
    ApiExtraModels(ResponseMeta),
    ApiResponse({
      status: 200,
      description: '',
      schema: {
        required: ['data', 'meta', 'error'],
        properties: {
          data: { type: 'object', nullable: true, example: null },
          meta: { $ref: getSchemaPath(ResponseMeta) },
          error: { type: 'object', nullable: true, example: null },
        },
      },
    }),
  );

/** Documents failures: status to the error codes it can carry. */
export const ApiErrors = (errors: Record<number, string>) =>
  applyDecorators(
    ApiExtraModels(ApiErrorBody, ResponseMeta),
    ...Object.entries(errors).map(([status, codes]) =>
      ApiResponse({
        status: Number(status),
        description: codes,
        schema: {
          required: ['data', 'meta', 'error'],
          properties: {
            data: { type: 'object', nullable: true, example: null },
            meta: { $ref: getSchemaPath(ResponseMeta) },
            error: { $ref: getSchemaPath(ApiErrorBody) },
          },
        },
      }),
    ),
  );
