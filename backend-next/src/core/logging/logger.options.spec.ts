import { Writable } from 'node:stream';
import { pino } from 'pino';
import type { Options } from 'pino-http';
import { createLoggerOptions } from './logger.options';
import { redactObject, redactText } from './redaction';

const optionsFor = (NODE_ENV: 'development' | 'test' | 'production') =>
  createLoggerOptions({
    NODE_ENV,
    LOG_LEVEL: NODE_ENV === 'test' ? 'silent' : 'info',
  }).pinoHttp as Options;

function capture(write: (logger: pino.Logger) => void) {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  const options = { ...optionsFor('production') } as pino.LoggerOptions;
  write(pino(options, stream));
  return lines.map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe('logger options', () => {
  it('loads pino-pretty in development only', () => {
    expect(optionsFor('development').transport).toMatchObject({
      target: 'pino-pretty',
    });
    expect(optionsFor('test').transport).toBeUndefined();
    expect(optionsFor('production').transport).toBeUndefined();
  });

  it('is silent in test by default', () => {
    expect(optionsFor('test').level).toBe('silent');
  });

  it('writes the standard fields as JSON', () => {
    const [line] = capture((log) => log.info({ eventType: 'x.y' }, 'Hello'));
    expect(line).toMatchObject({
      level: 'info',
      service: 'vunlera-backend',
      environment: 'production',
      eventType: 'x.y',
      message: 'Hello',
    });
    expect(new Date(line.timestamp as string).getTime()).not.toBeNaN();
  });

  it('redacts sensitive keys down to three levels', () => {
    const [line] = capture((log) =>
      log.info({
        password: 'p0',
        user: { token: 'p1', email: 'a@b.c' },
        req: { headers: { authorization: 'p2', cookie: 'p3' } },
        a: { b: { c: { apiKey: 'p4', 'set-cookie': 'p5' } } },
      }),
    );
    expect(JSON.stringify(line)).not.toMatch(/p\d/);
    expect(line.user).toMatchObject({ email: 'a@b.c' });
  });

  it('keeps error codes but removes credentials from error text', () => {
    const error = Object.assign(
      new Error('connect postgresql://app:hunter2@db:5432/x failed'),
      { code: 'ECONNREFUSED' },
    );
    const [line] = capture((log) => log.error({ err: error }, 'Failed'));
    expect(JSON.stringify(line)).not.toContain('hunter2');
    expect(line.err ?? line.error).toMatchObject({ code: 'ECONNREFUSED' });
  });
});

describe('redaction helpers', () => {
  it('cleans audit metadata at any depth', () => {
    expect(
      redactObject({ a: [{ newPassword: 'x', ok: 1 }], resetToken: 'y' }),
    ).toEqual({
      a: [{ newPassword: '[REDACTED]', ok: 1 }],
      resetToken: '[REDACTED]',
    });
  });

  it('keeps token counts, which are not credentials', () => {
    const counts = { maxTokensPerRequest: 4000, input_tokens: 12 };
    expect(redactObject({ ...counts, accessTokens: ['x'] })).toEqual({
      ...counts,
      accessTokens: '[REDACTED]',
    });
  });

  it.each([
    'Authorization: Bearer abc.def.ghi',
    'GET /reset?token=abc.def.ghi',
    'redis://:abc.def.ghi@cache:6379',
  ])('cleans %s', (text) => {
    expect(redactText(text)).not.toContain('abc.def.ghi');
  });
});
