export const REDACTED = '[REDACTED]';

// `code` is absent on purpose: it would hide Node and Prisma error codes. OTP
// codes only travel in request bodies, which are never logged.
const SENSITIVE_KEYS = [
  'password',
  'currentPassword',
  'newPassword',
  'passwordHash',
  'token',
  'tokenHash',
  'accessToken',
  'refreshToken',
  'idToken',
  'secret',
  'clientSecret',
  'backupCodes',
  'totpURI',
  'otp',
  'apiKey',
  'privateKey',
  'credentials',
  'connectionString',
  'authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-captcha-response',
] as const;

const segment = (key: string): string =>
  /^\w+$/.test(key) ? key : `["${key}"]`;

const under = (prefix: string, key: string): string =>
  key.startsWith('[') ? `${prefix}${key}` : `${prefix}.${key}`;

/** Pino redaction paths: each key at the root and up to three levels deep. */
export const REDACT_PATHS: string[] = SENSITIVE_KEYS.map(segment).flatMap(
  (key) => [key, under('*', key), under('*.*', key), under('*.*.*', key)],
);

const SENSITIVE_KEY_PATTERN =
  /pass(word|wd|phrase)|token|secret|cookie|authorization|api[-_]?key|private[-_]?key|credential|backup[-_]?code|captcha|otp/i;

/** Amounts of text, such as `maxTokensPerRequest`: settings, not credentials. */
const TOKEN_COUNT_PATTERN = /(max|input|output|total)[-_]?tokens/i;

const isSensitive = (key: string): boolean =>
  SENSITIVE_KEY_PATTERN.test(key) && !TOKEN_COUNT_PATTERN.test(key);

/** Deep copy without sensitive values, for audit metadata of any shape. */
export function redactObject(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactObject);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      key,
      isSensitive(key) ? REDACTED : redactObject(inner),
    ]),
  );
}

/** Key-based redaction cannot see inside strings; driver errors need this. */
export const redactText = (text: string): string =>
  text
    .replace(/(\b[a-z][\w+.-]*:\/\/[^\s:/@]*):[^\s@]+@/gi, `$1:${REDACTED}@`)
    .replace(/\b(bearer|basic)\s+[\w.~+/=-]+/gi, `$1 ${REDACTED}`)
    .replace(
      /\b((?:access_|refresh_)?token|code|password|secret|api_?key)=[^\s&"']+/gi,
      `$1=${REDACTED}`,
    );
