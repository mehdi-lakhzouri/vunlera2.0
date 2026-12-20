import type { OpenAPIObject } from '@nestjs/swagger';
import { openAPI } from 'better-auth/plugins';
import type { Auth } from './auth.config';
import { AUTH_BASE_PATH } from './auth.constants';
import { isOffered, needsSession } from './plugins/security.plugin';

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Better Auth writes OpenAPI 3.1, Nest 3.0: `null` is not a type there. */
function toOpenApi30(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toOpenApi30);
  if (!isObject(value)) return value;
  const copy = Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, toOpenApi30(item)]),
  );
  if (Array.isArray(value.type)) {
    copy.type = value.type.find((type) => type !== 'null');
    if (value.type.includes('null')) copy.nullable = true;
  }
  return copy;
}

/**
 * Adds the Better Auth routes to the Swagger document, as its own generator
 * describes them. Routes that the security plugin closes are left out.
 */
export async function addAuthRoutes(
  document: OpenAPIObject,
  auth: Auth,
): Promise<OpenAPIObject> {
  // Called directly: installed as a plugin it would add public routes.
  const { generateOpenAPISchema } = openAPI().endpoints;
  const native = await generateOpenAPISchema({
    context: await auth.$context,
  } as unknown as Parameters<typeof generateOpenAPISchema>[0]);

  const paths: Record<string, unknown> = {};
  for (const [path, methods] of Object.entries(native.paths)) {
    const route = path.replace(/\{(\w+)\}/g, ':$1');
    if (!isOffered(route)) continue;
    paths[AUTH_BASE_PATH + path] = Object.fromEntries(
      Object.entries(methods as Record<string, Json>).map(
        ([method, operation]) => [
          method,
          {
            ...(toOpenApi30(operation) as Json),
            tags: ['Authentication (Better Auth)'],
            security: needsSession(route) ? [{ cookie: [] }] : [],
          },
        ],
      ),
    );
  }

  const used = new Set(
    [...JSON.stringify(paths).matchAll(/#\/components\/schemas\/(\w+)/g)].map(
      ([, name]) => name,
    ),
  );
  const schemas = Object.fromEntries(
    Object.entries(native.components.schemas)
      .filter(([name]) => used.has(name))
      .map(([name, schema]) => [name, toOpenApi30(schema)]),
  );
  return {
    ...document,
    paths: { ...document.paths, ...(paths as OpenAPIObject['paths']) },
    components: {
      ...document.components,
      schemas: {
        ...(schemas as NonNullable<OpenAPIObject['components']>['schemas']),
        ...document.components?.schemas,
      },
    },
  };
}
