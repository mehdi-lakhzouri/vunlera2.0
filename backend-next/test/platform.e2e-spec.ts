import type { PaginationMeta } from '../src/common/http/api-response';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { RedisService } from '../src/core/redis/redis.service';
import { TestApp } from './support/test-app';

const UUID = /^[\da-f-]{36}$/;

describe('Platform (e2e)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await TestApp.start();
  });
  afterAll(() => app.stop());

  describe('health', () => {
    it('reports liveness and readiness', async () => {
      const live = await app.browser().get('/health/live').expect(200);
      expect(live.body).toMatchObject({ data: { status: 'ok' }, error: null });
      const ready = await app.browser().get('/health/ready').expect(200);
      expect(ready.body).toMatchObject({
        data: {
          status: 'ok',
          details: { database: { status: 'up' }, redis: { status: 'up' } },
        },
      });
    });

    it('answers 503 and names the failing dependency only', async () => {
      const { client } = app.nest.get(RedisService);
      const ping = jest
        .spyOn(client, 'ping')
        .mockRejectedValue(new Error('redis://secret-host refused'));
      const res = await app.browser().get('/health/ready').expect(503);
      ping.mockRestore();
      expect(res.body).toMatchObject({
        data: null,
        error: {
          code: 'SERVICE_UNAVAILABLE',
          details: { database: { status: 'up' }, redis: { status: 'down' } },
        },
      });
      expect(JSON.stringify(res.body)).not.toContain('secret-host');
      await app.browser().get('/health/live').expect(200);
    });
  });

  describe('response envelope', () => {
    it('renders errors with requestId and timestamp', async () => {
      const res = await app.browser().get('/api/v1/users/me').expect(401);
      const body = res.body as {
        meta: { requestId: string; timestamp: string };
      };
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED', details: null },
      });
      expect(body.meta.requestId).toMatch(UUID);
      expect(res.get('X-Request-Id')).toBe(body.meta.requestId);
      expect(new Date(body.meta.timestamp).getTime()).not.toBeNaN();
    });

    it.each([
      ['an unknown route', '/api/v1/nothing', undefined, 404, 'NOT_FOUND'],
      ['malformed JSON', '/api/v1/users/x', '{"a":', 400, 'BAD_REQUEST'],
      [
        'an oversized body',
        '/api/v1/users/x',
        JSON.stringify({ a: 'x'.repeat(1_100_000) }),
        413,
        'PAYLOAD_TOO_LARGE',
      ],
    ])('covers %s', async (_label, path, payload, status, code) => {
      const res = await app
        .browser()
        .post(path)
        .type('json')
        .send(payload)
        .expect(status);
      expect(res.body).toMatchObject({ data: null, error: { code } });
    });

    it('accepts a well-formed correlation ID and ignores others', async () => {
      const get = (id: string) =>
        app.browser().get('/health/live').set('X-Correlation-Id', id);
      const good = await get('scan-run-42');
      expect(good.get('X-Correlation-Id')).toBe('scan-run-42');
      const bad = await get('bad id {"x":1}');
      expect(bad.get('X-Correlation-Id')).toBe(bad.get('X-Request-Id'));
    });

    it('hides the cause of an unexpected error', async () => {
      const user = await app.createUser('VIEWER');
      const browser = app.browser();
      await app.signIn(browser, user.email).expect(200);
      const query = jest
        .spyOn(app.nest.get(PrismaService).unscoped.user, 'findUnique')
        .mockRejectedValue(new Error('password=hunter2 at db-host'));
      const res = await browser.get('/api/v1/users/me');
      query.mockRestore();
      expect(res.status).toBe(500);
      expect(res.body).toMatchObject({
        error: { code: 'INTERNAL_SERVER_ERROR' },
      });
      expect(res.text).not.toMatch(/hunter2|db-host/);
    });
  });

  describe('pagination', () => {
    it('validates the query and returns page, limit, total, totalPages', async () => {
      const user = await app.createUser('ADMIN');
      const { browser } = await app.signInWithMfa(user);
      const url = `/api/v1/audit-logs?actorId=${user.id}`;

      const res = await browser.get(`${url}&limit=1`).expect(200);
      const body = res.body as {
        data: unknown[];
        meta: { pagination: PaginationMeta };
      };
      expect(body.data).toHaveLength(1);
      // LOGIN_SUCCESS, then MFA_ENABLED.
      expect(body.meta.pagination).toEqual({
        page: 1,
        limit: 1,
        total: 2,
        totalPages: 2,
      });

      const invalid = await browser
        .get(`${url}&limit=1000&surprise=1`)
        .expect(400);
      expect(invalid.body).toMatchObject({
        error: {
          code: 'VALIDATION_ERROR',
          details: expect.arrayContaining([
            expect.objectContaining({ field: 'limit' }),
            expect.objectContaining({ field: 'surprise' }),
          ]) as unknown[],
        },
      });
    });
  });

  describe('HTTP hardening', () => {
    it('sets security headers and trusts only known origins', async () => {
      const ok = await app.browser().get('/health/live');
      expect(ok.get('Access-Control-Allow-Origin')).toBe(
        'http://localhost:3000',
      );
      expect(ok.get('Access-Control-Allow-Credentials')).toBe('true');
      expect(ok.get('Content-Security-Policy')).toBeDefined();
      expect(ok.get('X-Powered-By')).toBeUndefined();

      const evil = await app
        .browser()
        .get('/health/live')
        .set('Origin', 'https://evil.test');
      expect(evil.get('Access-Control-Allow-Origin')).toBeUndefined();
    });

    it('publishes the OpenAPI document', async () => {
      const res = await app.browser().get('/api/docs-json').expect(200);
      const { paths } = res.body as { paths: Record<string, unknown> };
      expect(Object.keys(paths)).toEqual(
        expect.arrayContaining(['/health/ready', '/api/v1/users/{id}']),
      );
    });
  });
});
