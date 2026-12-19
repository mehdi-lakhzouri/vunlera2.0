import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { map, Observable } from 'rxjs';
import { ApiResponse, buildMeta } from './api-response';
import { Paginated } from './pagination';

/** Wraps every handler result in `{ data, meta, error: null }`. */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler<unknown>,
  ): Observable<ApiResponse<unknown>> {
    const req = context.switchToHttp().getRequest<Request>();
    return next.handle().pipe(
      map((value) =>
        value instanceof Paginated
          ? {
              data: value.items,
              meta: buildMeta(req, value.meta),
              error: null,
            }
          : { data: value ?? null, meta: buildMeta(req), error: null },
      ),
    );
  }
}
