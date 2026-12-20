import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

export function withLocalDockerUrls(raw: Record<string, unknown>) {
  const databaseName = raw.LOCAL_DOCKER_DATABASE;
  if (
    (raw.NODE_ENV && raw.NODE_ENV !== 'development') ||
    typeof databaseName !== 'string' ||
    !databaseName ||
    (raw.DATABASE_URL && raw.REDIS_URL)
  ) {
    return raw;
  }

  const dockerEnv = parseEnv(
    readFileSync(resolve(__dirname, '../../../docker/.env'), 'utf8'),
  );
  const {
    POSTGRES_DB,
    POSTGRES_USER,
    POSTGRES_PASSWORD,
    REDIS_PUBLIC_PORT,
    REDIS_PASSWORD,
  } = dockerEnv;

  let databaseUrl = raw.DATABASE_URL;
  if (!databaseUrl) {
    if (!POSTGRES_DB || !POSTGRES_USER || !POSTGRES_PASSWORD) {
      throw new Error(
        'Set POSTGRES_DB, POSTGRES_USER and POSTGRES_PASSWORD in docker/.env',
      );
    }
    if (
      !/^[a-z][a-z0-9_]{0,62}$/.test(databaseName) ||
      databaseName === POSTGRES_DB
    ) {
      throw new Error(
        'LOCAL_DOCKER_DATABASE must name a separate PostgreSQL database',
      );
    }
    const user = encodeURIComponent(POSTGRES_USER);
    const password = encodeURIComponent(POSTGRES_PASSWORD);
    databaseUrl = `postgresql://${user}:${password}@127.0.0.1:5432/${databaseName}`;
  }

  const redisAuth = REDIS_PASSWORD
    ? `:${encodeURIComponent(REDIS_PASSWORD)}@`
    : '';
  return {
    ...raw,
    DATABASE_URL: databaseUrl,
    REDIS_URL:
      raw.REDIS_URL ||
      `redis://${redisAuth}127.0.0.1:${REDIS_PUBLIC_PORT || 6379}/1`,
  };
}
