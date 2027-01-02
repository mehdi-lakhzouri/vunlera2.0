import { randomUUID } from 'node:crypto';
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
    expect(dataOf(res.body)).toMatchObject({ status: 'ok', details: {} });
    expect(stub.calls.map(({ path }) => path).sort()).toEqual([
      '/api/v1/health/ready',
      '/api/v1/identity',
      '/api/v1/zap/status',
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
    expect(new Set(stub.calls.map(({ claims }) => claims.jti)).size).toBe(3);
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

  describe('settings', () => {
    const KEY = 'sk-test-0123456789abcdef';
    const PROVIDERS = '/api/v1/ai/providers';
    const entries = (resourceId: string) =>
      app.prisma.unscoped.auditLog.findMany({
        where: { resourceId },
        orderBy: { createdAt: 'asc' },
      });

    it('checks Ollama as an administrator and audits the provider and model together', async () => {
      const path = '/api/v1/ai/ollama';
      const viewer = await app.signedInBrowser(await app.createUser('VIEWER'));
      await viewer.post(`${path}/discover`).send({ port: 11434 }).expect(403);
      await viewer.post(path).send({ port: 11434 }).expect(403);
      stub.reply = ({ body, path: route }) => {
        if (route.endsWith('/discover')) {
          return { status: 200, data: { models: [] } };
        }
        const { id, modelId } = body as { id: string; modelId: string };
        return { status: 201, data: { providerId: id, modelId } };
      };
      await admin.post(`${path}/discover`).send({ port: 11434 }).expect(200);
      const body = {
        name: 'Local',
        port: 11434,
        modelIdentifier: 'qwen3.5:4b',
        contextWindow: 4096,
        maxOutputTokens: 2048,
      };
      const response = await admin.post(path).send(body).expect(201);
      const { providerId, modelId } = dataOf<{
        providerId: string;
        modelId: string;
      }>(response.body);
      const [entry] = await entries(providerId);
      expect(entry).toMatchObject({
        action: 'AI_PROVIDER_CREATED',
        actorId: adminUser.id,
        metadata: { changes: { ...body, id: providerId, modelId } },
      });
    });

    it('forwards a change and audits it without the API key', async () => {
      stub.reply = ({ body }) => ({
        status: 201,
        data: { ...(body as object) },
      });
      const res = await admin
        .post(PROVIDERS)
        .send({ id: 'mine', name: 'OpenAI', apiKey: KEY })
        .expect(201);
      const { id } = dataOf<{ id: string }>(res.body);
      expect(id).not.toBe('mine');
      // Not calls[0]: a late probe of the previous test may come first.
      const sent = stub.calls.find(({ method }) => method === 'POST');
      expect(sent).toMatchObject({
        path: PROVIDERS,
        body: { id, name: 'OpenAI', apiKey: KEY },
        claims: { actorId: adminUser.id },
      });

      const [entry] = await entries(id);
      expect(entry).toMatchObject({
        action: 'AI_PROVIDER_CREATED',
        outcome: 'SUCCESS',
        actorId: adminUser.id,
        resourceType: 'ai_provider',
      });
      expect(entry.metadata).toEqual({
        changes: { id, name: 'OpenAI', apiKey: '[REDACTED]' },
      });
    });

    it('returns a refusal unchanged and audits nothing', async () => {
      const id = randomUUID();
      const details = [{ field: 'name', messages: ['too long'] }];
      stub.reply = () => ({
        status: 400,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid.', details },
      });
      const res = await admin.patch(`${PROVIDERS}/${id}`).send({}).expect(400);
      expect(codeOf(res.body)).toBe('VALIDATION_ERROR');
      expect(res.body).toMatchObject({ error: { details } });
      expect(await entries(id)).toEqual([]);
    });

    it('keeps a trace of a change whose result is unknown', async () => {
      const id = randomUUID();
      stub.reply = () => ({ status: 500 });
      await admin.patch(`${PROVIDERS}/${id}`).send({ apiKey: KEY }).expect(503);
      const trace = await entries(id);
      expect(trace.map(({ outcome }) => outcome)).toEqual(['FAILURE']);
      expect(JSON.stringify(trace)).not.toContain(KEY);
    });

    it('deletes a model and audits it, unless a profile uses it', async () => {
      const [used, free] = [randomUUID(), randomUUID()];
      stub.reply = ({ path }) =>
        path.endsWith(used)
          ? { status: 409, error: { code: 'CONFLICT', message: 'Used.' } }
          : { status: 200, data: { id: free } };
      await admin.delete(`/api/v1/ai/models/${used}`).expect(409);
      expect(await entries(used)).toEqual([]);
      await admin.delete(`/api/v1/ai/models/${free}`).expect(200);
      expect(await entries(free)).toMatchObject([
        { action: 'AI_MODEL_DELETED', outcome: 'SUCCESS' },
      ]);
    });

    it('audits the result of a connection test', async () => {
      const id = randomUUID();
      stub.reply = () => ({
        status: 200,
        data: { connected: false, errorCode: 'AUTHENTICATION' },
      });
      await admin.post(`${PROVIDERS}/${id}/test`).send({}).expect(200);
      expect(await entries(id)).toMatchObject([
        {
          action: 'AI_PROVIDER_TESTED',
          outcome: 'FAILURE',
          metadata: { errorCode: 'AUTHENTICATION' },
        },
      ]);
    });

    it('only forwards well-formed parameters', async () => {
      await admin.put('/api/v1/ai/profiles/..%2Fpolicy').send({}).expect(400);
      await admin.patch(`${PROVIDERS}/x`).send({}).expect(400);
      expect(stub.calls).toEqual([]);
      await admin.get('/api/v1/ai/usage?days=7%26x=1').expect(200);
      expect(stub.calls[0].path).toBe('/api/v1/ai/usage?days=7%26x%3D1');
    });
  });

  it.each(['PENTESTER', 'VIEWER'] as const)(
    'gives %s a summary without anything sensitive',
    async (role) => {
      const answers: Record<string, unknown> = {
        policy: { enabled: true, dailyBudgetUsd: 5 },
        profiles: [{ name: 'FAST', enabled: true, primaryModelId: 'm' }],
        models: [
          {
            id: 'm',
            providerId: 'p',
            displayName: 'Haiku',
            enabled: true,
            inputCostPerMillion: 1,
          },
        ],
        providers: [
          {
            id: 'p',
            name: 'Billing account',
            providerType: 'ANTHROPIC',
            baseUrl: 'https://internal.example',
            enabled: true,
          },
        ],
      };
      stub.reply = ({ path }) => ({
        status: 200,
        data: answers[path.split('/').pop()!],
      });
      const browser = await app.signedInBrowser(await app.createUser(role));
      const res = await browser.get('/api/v1/ai/summary').expect(200);
      const unset = { available: false, model: null, providerType: null };
      // Exact: a field that slips into the summary fails here.
      expect(dataOf(res.body)).toEqual({
        enabled: true,
        tasks: [
          {
            name: 'FAST',
            available: true,
            model: 'Haiku',
            providerType: 'ANTHROPIC',
          },
          { name: 'REASONING', ...unset },
          { name: 'REPORTING', ...unset },
          { name: 'EMBEDDING', ...unset },
        ],
      });
    },
  );

  it('does not affect the readiness of this API', async () => {
    stub.reply = () => ({ status: 503 });
    await app.browser().get('/health/ready').expect(200);
  });
});
