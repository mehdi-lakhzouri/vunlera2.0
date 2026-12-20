import type { User } from '../src/generated/prisma/client';
import { AiServiceStub, SERVICE_SECRET } from './support/ai-service-stub';
import { codeOf, dataOf, TestApp } from './support/test-app';

const STATUS = '/api/v1/ai/status';

describe('AI service (e2e)', () => {
  let app: TestApp;
  let stub: AiServiceStub;
  let adminUser: User;
  let admin: ReturnType<TestApp['browser']>;

  beforeAll(async () => {
    stub = await AiServiceStub.start();
    app = await TestApp.start({
      AI_SERVICE_URL: stub.url,
      SERVICE_AUTH_SECRET: SERVICE_SECRET,
    });
    adminUser = await app.createUser('ADMIN');
    admin = await app.signedInBrowser(adminUser);
  });
  beforeEach(() => {
    stub.calls.length = 0;
    stub.reply = () => ({ status: 200, data: { status: 'ok', details: {} } });
  });
  afterAll(async () => {
    await app.stop();
    await stub.stop();
  });

  it('signs a new token per call, for the current user', async () => {
    const res = await admin
      .get(STATUS)
      .set('X-Correlation-Id', 'scan-42_abc.1')
      .expect(200);
    expect(dataOf(res.body)).toEqual({ status: 'ok', details: {} });
    expect(stub.calls.map(({ path }) => path).sort()).toEqual([
      '/api/v1/health/ready',
      '/api/v1/identity',
    ]);
    for (const { claims, correlationId } of stub.calls) {
      expect(claims).toMatchObject({
        iss: 'vunlera-backend',
        aud: 'vunlera-ai',
        actorId: adminUser.id,
      });
      expect((claims.exp as number) - (claims.iat as number)).toBe(30);
      expect(correlationId).toBe('scan-42_abc.1');
    }
    expect(new Set(stub.calls.map(({ claims }) => claims.jti)).size).toBe(2);
  });

  it.each(['PENTESTER', 'VIEWER'] as const)('is closed to %s', async (role) => {
    const browser = await app.signedInBrowser(await app.createUser(role));
    const res = await browser.get(STATUS).expect(403);
    expect(codeOf(res.body)).toBe('FORBIDDEN');
    expect(stub.calls).toEqual([]);
  });

  it.each([
    [
      'refuses our credentials',
      { status: 401, error: { code: 'UNAUTHORIZED' } },
    ],
    ['fails', { status: 500, error: { code: 'INTERNAL_SERVER_ERROR' } }],
    ['is not ready', { status: 503, error: { code: 'SERVICE_UNAVAILABLE' } }],
    ['answers something else', { status: 200, raw: '<html>' }],
    ['redirects', { status: 302, raw: '' }],
  ])('answers 503 when the service %s', async (_case, reply) => {
    stub.reply = () => reply;
    const res = await admin.get(STATUS).expect(503);
    expect(codeOf(res.body)).toBe('AI_SERVICE_UNAVAILABLE');
  });

  it('does not affect the readiness of this API', async () => {
    stub.reply = () => ({ status: 503 });
    await app.browser().get('/health/ready').expect(200);
  });
});
