import { validateEnv } from './env.validation';

const base = {
  DATABASE_URL: 'postgresql://user:db-password@localhost:5432/vunlera',
  REDIS_URL: 'redis://localhost:6379',
  BETTER_AUTH_URL: 'http://localhost:4001',
  BETTER_AUTH_SECRET: 'k'.repeat(48),
  TRUSTED_ORIGINS: 'http://localhost:3000/, http://127.0.0.1:3000',
  SMTP_HOST: 'localhost',
  SMTP_FROM: 'Vunlera <no-reply@localhost>',
};

const production = {
  ...base,
  NODE_ENV: 'production',
  BETTER_AUTH_URL: 'https://api.vunlera.io',
  TRUSTED_ORIGINS: 'https://app.vunlera.io',
  PASSKEY_RP_ID: 'vunlera.io',
  TURNSTILE_SECRET_KEY: 'turnstile-key',
  S3_BUCKET: 'vunlera-files',
};

describe('validateEnv', () => {
  it('links e-mails to a trusted origin only', () => {
    expect(validateEnv(base).FRONTEND_URL).toBe('http://localhost:3000');
    const second = { ...base, FRONTEND_URL: 'http://127.0.0.1:3000' };
    expect(validateEnv(second).FRONTEND_URL).toBe('http://127.0.0.1:3000');
    expect(() =>
      validateEnv({ ...base, FRONTEND_URL: 'https://evil.test' }),
    ).toThrow(/FRONTEND_URL/);
  });

  it('converts types and normalises origins', () => {
    const env = validateEnv({ ...base, PORT: '5000', SMTP_SECURE: 'true' });
    expect(env.PORT).toBe(5000);
    expect(env.SMTP_SECURE).toBe(true);
    expect(env.TRUSTED_ORIGINS).toEqual([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]);
  });

  it.each([
    ['development', base, 'debug', true],
    ['test', base, 'silent', true],
    ['production', production, 'info', false],
  ])('applies the %s defaults', (NODE_ENV, vars, logLevel, swagger) => {
    const env = validateEnv({ ...vars, NODE_ENV });
    expect(env.LOG_LEVEL).toBe(logLevel);
    expect(env.SWAGGER_ENABLED).toBe(swagger);
  });

  it('treats an empty value as missing', () => {
    expect(() => validateEnv({ ...base, REDIS_URL: '' })).toThrow(/REDIS_URL/);
    const env = validateEnv({ ...base, TURNSTILE_SECRET_KEY: '' });
    expect(env.TURNSTILE_SECRET_KEY).toBeUndefined();
  });

  it('never repeats a secret in the error', () => {
    const attempt = () =>
      validateEnv({ ...base, BETTER_AUTH_SECRET: 'short-secret' });
    expect(attempt).toThrow(/BETTER_AUTH_SECRET/);
    expect(attempt).not.toThrow(/short-secret/);
  });

  it('needs both the address and the secret of the AI service', () => {
    const url = { AI_SERVICE_URL: 'http://127.0.0.1:8000' };
    const secret = { SERVICE_AUTH_SECRET: 's'.repeat(48) };
    expect(validateEnv({ ...base, ...url, ...secret })).toMatchObject(url);
    for (const half of [url, secret]) {
      expect(() => validateEnv({ ...base, ...half })).toThrow(/go together/);
    }
  });

  it('needs both keys of the bucket, or none', () => {
    const id = { S3_ACCESS_KEY_ID: 'key-id' };
    const secret = { S3_SECRET_ACCESS_KEY: 'key-secret' };
    expect(validateEnv({ ...base, ...id, ...secret })).toMatchObject(id);
    for (const half of [id, secret]) {
      expect(() => validateEnv({ ...base, ...half })).toThrow(/go together/);
    }
  });

  it.each([
    ['BETTER_AUTH_URL', 'http://api.vunlera.io'],
    ['TRUSTED_ORIGINS', 'https://app.vunlera.io,http://evil.test'],
    ['TURNSTILE_SECRET_KEY', ''],
    ['S3_BUCKET', ''],
    ['RATE_LIMIT_ENABLED', 'false'],
    ['PASSKEY_RP_ID', 'localhost'],
    ['BETTER_AUTH_SECRET', `change-me-${'x'.repeat(40)}`],
  ])('refuses an unsafe %s in production', (key, value) => {
    expect(() => validateEnv(production)).not.toThrow();
    expect(() => validateEnv({ ...production, [key]: value })).toThrow(key);
  });
});
