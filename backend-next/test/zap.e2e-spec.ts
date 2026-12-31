import type { User } from '../src/generated/prisma/client';
import { AiServiceStub, SERVICE_SECRET } from './support/ai-service-stub';
import { codeOf, dataOf, TestApp } from './support/test-app';

const ZAP = '/api/v1/zap';
const KEY = 'zap-test-key-0123456789';

describe('OWASP ZAP (e2e)', () => {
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
    stub.reply = () => ({ status: 200, data: { configured: true } });
  });
  afterAll(async () => {
    await app.stop();
    await stub.stop();
  });

  /** What `work` adds to the audit trail of the ZAP settings. */
  const audited = async (work: () => PromiseLike<unknown>) => {
    const read = () =>
      app.prisma.unscoped.auditLog.findMany({
        where: { resourceType: 'zap_settings' },
        orderBy: { createdAt: 'asc' },
      });
    const { length } = await read();
    await work();
    return (await read()).slice(length);
  };

  it.each([
    [
      'put',
      '/settings',
      { baseUrl: 'http://zap:8080', apiKey: KEY },
      'ZAP_SETTINGS_UPDATED',
    ],
    ['put', '/settings/api-key', { apiKey: KEY }, 'ZAP_API_KEY_REPLACED'],
    [
      'put',
      '/callbacks',
      { service: 'PUBLIC', server: 'https://oast.example.com', token: KEY },
      'ZAP_CALLBACKS_UPDATED',
    ],
    ['post', '/enable', {}, 'ZAP_ENABLED'],
    ['post', '/disable', {}, 'ZAP_DISABLED'],
  ] as const)(
    'forwards and audits %s %s',
    async (method, path, body, action) => {
      const entries = await audited(() =>
        admin[method](ZAP + path)
          .send(body)
          .expect(200),
      );
      expect(stub.calls).toMatchObject([
        { path: ZAP + path, body, claims: { actorId: adminUser.id } },
      ]);
      expect(entries).toMatchObject([
        {
          action,
          outcome: 'SUCCESS',
          actorId: adminUser.id,
          resourceId: 'global',
        },
      ]);
      expect(JSON.stringify(entries)).not.toContain(KEY);
    },
  );

  it('keeps a pasted credential out of the audit trail', async () => {
    stub.reply = () => ({ status: 500 });
    const entries = await audited(() =>
      admin
        .put(`${ZAP}/settings`)
        .send({ baseUrl: `http://u:${KEY}@zap/?apikey=${KEY}` })
        .expect(503),
    );
    // Without an answer, the change may have been made.
    expect(entries.map(({ outcome }) => outcome)).toEqual(['FAILURE']);
    expect(JSON.stringify(entries)).not.toContain(KEY);
  });

  it('starts and audits an installation of add-ons', async () => {
    stub.reply = () => ({ status: 202, data: { change: null } });
    const entries = await audited(() =>
      admin
        .post(`${ZAP}/add-ons/install`)
        .send({ addOns: ['oast'] })
        .expect(202),
    );
    expect(stub.calls).toMatchObject([
      { path: `${ZAP}/add-ons/install`, body: { addOns: ['oast'] } },
    ]);
    expect(entries).toMatchObject([
      {
        action: 'ZAP_ADD_ONS_INSTALLED',
        outcome: 'SUCCESS',
        metadata: { changes: { addOns: ['oast'] } },
      },
    ]);
  });

  it('returns a refusal unchanged and audits nothing', async () => {
    const details = [{ field: 'baseUrl', messages: ['not approved'] }];
    stub.reply = () => ({
      status: 400,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid.', details },
    });
    const entries = await audited(async () => {
      const res = await admin.put(`${ZAP}/settings`).send({}).expect(400);
      expect(res.body).toMatchObject({
        error: { code: 'VALIDATION_ERROR', details },
      });
    });
    expect(entries).toEqual([]);

    stub.reply = () => ({
      status: 404,
      error: { code: 'NOT_FOUND', message: 'ZAP configuration not found.' },
    });
    await admin.post(`${ZAP}/enable`).expect(404);
  });

  it.each([
    ['CONNECTED', 'SUCCESS'],
    ['DEGRADED', 'SUCCESS'],
    ['AUTHENTICATION_FAILED', 'FAILURE'],
    ['TIMEOUT', 'FAILURE'],
    ['DISABLED', 'FAILURE'],
  ])('audits a check that ends %s', async (status, outcome) => {
    stub.reply = () => ({ status: 200, data: { status, message: 'm' } });
    for (const path of ['/check', '/add-ons/refresh']) {
      const entries = await audited(async () => {
        const res = await admin.post(ZAP + path).expect(200);
        expect(dataOf(res.body)).toMatchObject({ status });
      });
      expect(entries).toMatchObject([
        { action: 'ZAP_CONNECTION_TESTED', outcome, metadata: { status } },
      ]);
    }
  });

  it('only reads what was stored for the rest', async () => {
    for (const path of [
      'settings',
      'status',
      'version',
      'add-ons',
      'capabilities',
    ]) {
      const entries = await audited(() =>
        admin.get(`${ZAP}/${path}`).expect(200),
      );
      expect(entries).toEqual([]);
    }
    expect(stub.calls.map(({ method }) => method)).toEqual(
      Array.from({ length: 5 }, () => 'GET'),
    );
  });

  it('answers 503 when the service is down', async () => {
    stub.reply = () => ({ status: 500 });
    for (const path of ['settings', 'summary']) {
      const res = await admin.get(`${ZAP}/${path}`).expect(503);
      expect(codeOf(res.body)).toBe('AI_SERVICE_UNAVAILABLE');
    }
  });

  describe.each(['PENTESTER', 'VIEWER'] as const)('for %s', (role) => {
    it.each([
      ['CONNECTED', true],
      ['UNREACHABLE', false],
      ['DISABLED', false],
      [null, false],
    ])('sums up %s without anything sensitive', async (status, available) => {
      stub.reply = ({ path }) => ({
        status: 200,
        data: path.endsWith('/status')
          ? {
              status,
              version: '2.17.1',
              message: 'secret reason',
              latencyMs: 3,
              lastCheckedAt: 'now',
            }
          : {
              status,
              capabilities: [
                { name: 'ACTIVE_SCAN', available: true, missingAddOns: [] },
                {
                  name: 'SOAP_IMPORT',
                  available: false,
                  missingAddOns: ['soap'],
                },
              ],
              retrievedAt: 'now',
            },
      });
      const browser = await app.signedInBrowser(await app.createUser(role));
      const res = await browser.get(`${ZAP}/summary`).expect(200);
      // Exact: a field that slips into the summary fails here.
      expect(dataOf(res.body)).toEqual({
        available,
        version: '2.17.1',
        capabilities: [
          { name: 'ACTIVE_SCAN', available },
          { name: 'SOAP_IMPORT', available: false },
        ],
      });
      expect(stub.calls.map(({ path }) => path).sort()).toEqual([
        `${ZAP}/capabilities`,
        `${ZAP}/status`,
      ]);
    });
  });

  describe('system health', () => {
    const ready = { status: 'ok', details: { redis: { status: 'up' } } };

    it('includes the last ZAP check', async () => {
      const zap = {
        status: 'UNREACHABLE',
        lastCheckedAt: '2026-12-22T10:00:00Z',
      };
      stub.reply = ({ path }) => ({
        status: 200,
        data: path.endsWith('/zap/status') ? { ...zap, message: 'm' } : ready,
      });
      const res = await admin.get('/api/v1/ai/status').expect(200);
      expect(dataOf(res.body)).toEqual({ ...ready, zap });
    });

    it('does not depend on ZAP', async () => {
      stub.reply = ({ path }) =>
        path.endsWith('/zap/status')
          ? { status: 500 }
          : { status: 200, data: ready };
      const res = await admin.get('/api/v1/ai/status').expect(200);
      expect(dataOf(res.body)).toEqual({ ...ready, zap: null });
    });
  });
});
