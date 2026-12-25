import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export const NODE_ENVS = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

const LOG_LEVELS = [
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
] as const;

const DEFAULT_LOG_LEVEL: Record<NodeEnv, (typeof LOG_LEVELS)[number]> = {
  development: 'debug',
  test: 'silent',
  production: 'info',
};

const ORIGIN_URL = {
  require_tld: false,
  require_protocol: true,
  protocols: ['http', 'https'],
};

const toBoolean = ({ value }: { value: unknown }): unknown =>
  value === 'true' ? true : value === 'false' ? false : value;

const toOrigins = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string'
    ? value
        .split(',')
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    : value;

/** Every variable the application reads. Use AppConfig, not process.env. */
export class Env {
  @IsIn(NODE_ENVS)
  NODE_ENV: NodeEnv = 'development';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 4001;

  /** Reverse-proxy hops to trust when resolving the client IP. 0 = none. */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(5)
  TRUST_PROXY_HOPS: number = 0;

  @IsIn(LOG_LEVELS)
  LOG_LEVEL!: (typeof LOG_LEVELS)[number];

  @Transform(toBoolean)
  @IsBoolean()
  SWAGGER_ENABLED!: boolean;

  @IsUrl({ ...ORIGIN_URL, protocols: ['postgresql', 'postgres'] })
  DATABASE_URL!: string;

  @IsUrl({ ...ORIGIN_URL, protocols: ['redis', 'rediss'] })
  REDIS_URL!: string;

  /** Public origin of this API. */
  @IsUrl(ORIGIN_URL)
  BETTER_AUTH_URL!: string;

  @IsString()
  @MinLength(32)
  BETTER_AUTH_SECRET!: string;

  /** Browser origins allowed by CORS, CSRF checks, Better Auth and passkeys. */
  @Transform(toOrigins)
  @ArrayNotEmpty()
  @IsUrl(ORIGIN_URL, { each: true })
  TRUSTED_ORIGINS!: string[];

  /** Used for links in e-mails. Defaults to the first trusted origin. */
  @IsOptional()
  @IsUrl(ORIGIN_URL)
  FRONTEND_URL!: string;

  /** Parent domain, only when frontend and API are on sibling subdomains. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  COOKIE_DOMAIN?: string;

  /** WebAuthn relying-party ID: the registrable domain of the frontend. */
  @IsString()
  @IsNotEmpty()
  PASSKEY_RP_ID: string = 'localhost';

  /** Cloudflare Turnstile. CAPTCHA is off without it; required in production. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  TURNSTILE_SECRET_KEY?: string;

  /** Looks new passwords up on api.pwnedpasswords.com. */
  @Transform(toBoolean)
  @IsBoolean()
  BREACHED_PASSWORD_CHECK_ENABLED: boolean = true;

  /** Python service in IA/. Its features answer 503 without it. */
  @IsOptional()
  @IsUrl(ORIGIN_URL)
  AI_SERVICE_URL?: string;

  /** Signs the calls to that service: same value as in IA/.env. */
  @IsOptional()
  @IsString()
  @MinLength(32)
  SERVICE_AUTH_SECRET?: string;

  /** Where the uploaded files go without a bucket. */
  @IsString()
  @IsNotEmpty()
  UPLOADS_DIR: string = 'uploads';

  /** S3 or compatible, instead of that folder. Required in production. */
  @IsOptional()
  @Matches(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/)
  S3_BUCKET?: string;

  @IsString()
  @IsNotEmpty()
  S3_REGION: string = 'us-east-1';

  /** Only when it is not AWS. */
  @IsOptional()
  @IsUrl(ORIGIN_URL)
  S3_ENDPOINT?: string;

  /** Without the two keys, the role of the machine is used. */
  @IsOptional()
  @IsString()
  S3_ACCESS_KEY_ID?: string;

  @IsOptional()
  @IsString()
  S3_SECRET_ACCESS_KEY?: string;

  @Transform(toBoolean)
  @IsBoolean()
  RATE_LIMIT_ENABLED: boolean = true;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  RATE_LIMIT_WINDOW_SECONDS: number = 60;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  RATE_LIMIT_MAX: number = 120;

  @IsString()
  @IsNotEmpty()
  SMTP_HOST!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  SMTP_PORT: number = 587;

  /** true = implicit TLS (465). false = STARTTLS, mandatory in production. */
  @Transform(toBoolean)
  @IsBoolean()
  SMTP_SECURE: boolean = false;

  @IsOptional()
  @IsString()
  SMTP_USER?: string;

  @IsOptional()
  @IsString()
  SMTP_PASSWORD?: string;

  @IsEmail({ allow_display_name: true, require_tld: false })
  SMTP_FROM!: string;
}

function productionProblems(env: Env): string[] {
  const problems: string[] = [];
  if (!env.BETTER_AUTH_URL.startsWith('https://')) {
    problems.push('BETTER_AUTH_URL must use https in production');
  }
  if (env.TRUSTED_ORIGINS.some((origin) => !origin.startsWith('https://'))) {
    problems.push('TRUSTED_ORIGINS must all use https in production');
  }
  for (const name of ['BETTER_AUTH_SECRET', 'SERVICE_AUTH_SECRET'] as const) {
    if (/change[-_]?me|replace|example/i.test(env[name] ?? '')) {
      problems.push(`${name} still holds a placeholder`);
    }
  }
  if (!env.TURNSTILE_SECRET_KEY) {
    problems.push('TURNSTILE_SECRET_KEY is required in production');
  }
  if (!env.RATE_LIMIT_ENABLED) {
    problems.push('RATE_LIMIT_ENABLED cannot be false in production');
  }
  // The disk of a container does not outlive it.
  if (!env.S3_BUCKET) {
    problems.push('S3_BUCKET is required in production');
  }
  if (env.PASSKEY_RP_ID === 'localhost') {
    problems.push('PASSKEY_RP_ID must be the production domain');
  }
  return problems;
}

/** Used by ConfigModule: the process refuses to start on an invalid setup. */
export function validateEnv(raw: Record<string, unknown>): Env {
  // `KEY=` in a .env file means "not set", not "set to an empty string".
  const provided = Object.fromEntries(
    Object.entries(raw).filter(([, value]) => value !== ''),
  );
  const nodeEnv = (provided.NODE_ENV ?? 'development') as NodeEnv;
  const env = plainToInstance(
    Env,
    {
      LOG_LEVEL: DEFAULT_LOG_LEVEL[nodeEnv],
      SWAGGER_ENABLED: nodeEnv !== 'production',
      ...provided,
    },
    { exposeDefaultValues: true },
  );

  // Messages only: a validation error must never echo a secret value.
  const problems = validateSync(env, {
    validationError: { target: false, value: false },
  }).flatMap((error) => Object.values(error.constraints ?? {}));
  if (problems.length === 0) {
    env.FRONTEND_URL ??= env.TRUSTED_ORIGINS[0];
    if (!env.TRUSTED_ORIGINS.includes(env.FRONTEND_URL)) {
      problems.push('FRONTEND_URL must be one of TRUSTED_ORIGINS');
    }
    if (Boolean(env.AI_SERVICE_URL) !== Boolean(env.SERVICE_AUTH_SECRET)) {
      problems.push('AI_SERVICE_URL and SERVICE_AUTH_SECRET go together');
    }
    if (Boolean(env.S3_ACCESS_KEY_ID) !== Boolean(env.S3_SECRET_ACCESS_KEY)) {
      problems.push('S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY go together');
    }
  }
  if (problems.length === 0 && env.NODE_ENV === 'production') {
    problems.push(...productionProblems(env));
  }
  if (problems.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n- ${problems.join('\n- ')}`,
    );
  }
  return env;
}
