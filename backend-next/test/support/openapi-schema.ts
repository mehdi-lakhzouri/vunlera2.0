interface Schema {
  $ref?: string;
  type?: string;
  format?: string;
  enum?: string[];
  const?: string | boolean;
  nullable?: boolean;
  anyOf?: Schema[];
  allOf?: Schema[];
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  [keyword: string]: unknown;
}

export interface OpenApi {
  components: { schemas: Record<string, Schema> };
}

const LIMITS = ['minimum', 'maximum', 'minLength', 'maxLength', 'pattern'];
const TEXT_FORMATS = ['uuid', 'date', 'date-time', 'password'];

/**
 * What two generators say about a model, in the same words: NestJS writes OpenAPI
 * 3.0 (`nullable`), FastAPI 3.1 (`anyOf: [..., null]`).
 *
 * `null` is compared in responses only. In requests FastAPI also announces it for
 * fields that can just be left out, and the DTOs are stricter on purpose.
 */
export function describeSchema(
  document: OpenApi,
  name: string,
  kind: 'request' | 'response',
  /** Added by backend-next itself: never asked from a client. */
  generated: readonly string[] = ['id'],
): object {
  const root = document.components.schemas[name];
  if (!root) throw new Error(`No schema named ${name}`);

  const describe = (schema: Schema): unknown => {
    const variants = schema.anyOf ?? schema.allOf;
    if (schema.$ref || variants) {
      const options = (variants ?? [schema]).filter(
        ({ type }) => type !== 'null',
      );
      // Python also takes a price as text: the number is the documented form.
      const [option] = options;
      const target = option.$ref
        ? document.components.schemas[option.$ref.split('/').pop() ?? '']
        : option;
      const nullable =
        schema.nullable || (variants?.some((v) => v.type === 'null') ?? false);
      return describe({ ...target, nullable });
    }
    if (schema.properties) {
      const required = new Set(schema.required);
      return Object.fromEntries(
        Object.entries(schema.properties)
          .filter(([key]) => kind === 'response' || !generated.includes(key))
          .map(([key, value]): [string, unknown] => [
            required.has(key) ? key : `${key}?`,
            describe(value),
          ]),
      );
    }
    if (schema.items) return [describe(schema.items)];
    return {
      type: schema.type,
      format: TEXT_FORMATS.find((format) => format === schema.format),
      // OpenAPI 3.0 has no `const`.
      enum: schema.const ? [schema.const] : schema.enum?.toSorted(),
      nullable: kind === 'response' && Boolean(schema.nullable),
      ...Object.fromEntries(LIMITS.map((limit) => [limit, schema[limit]])),
    };
  };
  return describe(root) as object;
}
