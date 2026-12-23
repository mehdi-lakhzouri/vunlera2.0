import { randomUUID } from 'node:crypto';
import type { User } from '../src/generated/prisma/client';
import { AiServiceStub, SERVICE_SECRET } from './support/ai-service-stub';
import { codeOf, dataOf, TestApp } from './support/test-app';

const POLICIES = '/api/v1/zap/policies';
const ID = randomUUID();
const READS = [
  '/stats',
  '/sync-status',
  `/${ID}`,
  `/${ID}/rules`,
  `/${ID}/compatibility`,
];
const SUCCEEDED = {
  status: 'SUCCEEDED',
  message: null,
  added: 3,
  modified: 2,
  unavailable: 1,
};
const FAILED = { ...SUCCEEDED, status: 'FAILED', message: 'ZAP refused.' };

describe('OWASP ZAP policies (e2e)', () => {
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
    stub.reply = () => ({ status: 200, data: SUCCEEDED });
  });
  afterAll(async () => {
    await app.stop();
    await stub.stop();
  });

  /** What `work` adds to the audit trail of the policies. */
  const audited = async (work: () => PromiseLike<unknown>) => {
    const read = () =>
      app.prisma.unscoped.auditLog.findMany({
        where: { resourceType: 'zap_policies' },
        orderBy: { createdAt: 'asc' },
      });
    const { length } = await read();
    await work();
    return (await read()).slice(length);
  };

  describe.each(['ADMIN', 'PENTESTER', 'VIEWER'] as const)('%s', (role) => {
    let browser: ReturnType<TestApp['browser']>;
    beforeAll(async () => {
      browser =
        role === 'ADMIN'
          ? admin
          : await app.signedInBrowser(await app.createUser(role));
    });

    it.each([
      ['', { search: 'a&b', source: 'ADD_ON', status: 'STALE' }],
      [
        `/${ID}/rules`,
        { search: 'xss', enabled: 'true', available: 'false', risk: 'HIGH' },
      ],
    ])('searches %s', async (path, filters) => {
      const items = [{ name: 'API' }];
      stub.reply = () => ({ status: 200, data: { items, total: 41 } });
      const res = await browser
        .get(POLICIES + path)
        .query({ page: 2, ...filters })
        .expect(200);
      expect(res.body).toMatchObject({
        data: items,
        meta: { pagination: { page: 2, limit: 20, total: 41, totalPages: 3 } },
        error: null,
      });
      const { pathname, searchParams } = new URL(stub.calls[0].path, stub.url);
      expect(pathname).toBe(POLICIES + path);
      expect(Object.fromEntries(searchParams)).toEqual({
        page: '2',
        limit: '20',
        ...filters,
      });
    });

    it('reads a policy, its compatibility and the statistics', async () => {
      for (const path of [`/${ID}`, `/${ID}/compatibility`, '/stats']) {
        const res = await browser.get(POLICIES + path).expect(200);
        expect(dataOf(res.body)).toEqual(SUCCEEDED);
        expect(stub.calls.pop()?.path).toBe(POLICIES + path);
      }
    });

    it('sees why a synchronization failed only when it manages ZAP', async () => {
      stub.reply = () => ({ status: 200, data: FAILED });
      const res = await browser.get(`${POLICIES}/sync-status`).expect(200);
      expect(dataOf(res.body)).toEqual({
        ...FAILED,
        message: role === 'ADMIN' ? FAILED.message : null,
      });
    });

    if (role !== 'ADMIN') {
      it('cannot synchronize', async () => {
        const entries = await audited(async () => {
          const res = await browser.post(`${POLICIES}/sync`).expect(403);
          expect(codeOf(res.body)).toBe('FORBIDDEN');
        });
        expect(entries).toEqual([]);
        expect(stub.calls).toEqual([]);
      });
    }
  });

  it.each(['', ...READS])('needs a session for %s', async (path) => {
    await app
      .browser()
      .get(POLICIES + path)
      .expect(401);
    expect(stub.calls).toEqual([]);
  });

  it.each([
    '?source=x',
    '?status=x',
    '?limit=101',
    '?page=0',
    '?sortBy=name',
    `/${ID}/rules?enabled=x`,
    `/${ID}/rules?risk=x`,
    `/${ID}/rules?status=STALE`,
  ])('refuses %s', async (path) => {
    const res = await admin.get(POLICIES + path).expect(400);
    expect(codeOf(res.body)).toBe('VALIDATION_ERROR');
    expect(stub.calls).toEqual([]);
  });

  it.each(['', '/rules', '/compatibility'])(
    'answers 400 to a malformed identifier and 404 to an unknown one: %s',
    async (path) => {
      await admin.get(`${POLICIES}/API${path}`).expect(400);
      expect(stub.calls).toEqual([]);
      stub.reply = () => ({
        status: 404,
        error: { code: 'NOT_FOUND', message: 'ZAP scan policy not found.' },
      });
      await admin.get(`${POLICIES}/${ID}${path}`).expect(404);
    },
  );

  it.each(['post', 'put', 'patch', 'delete'] as const)(
    'offers no way to %s a policy',
    async (method) => {
      await admin[method](`${POLICIES}/${ID}`).expect(404);
      expect(stub.calls).toEqual([]);
    },
  );

  it.each([
    [SUCCEEDED, 'SUCCESS', { added: 3, modified: 2, unavailable: 1 }],
    [FAILED, 'FAILURE', { message: FAILED.message }],
  ])('audits a synchronization: %j', async (state, outcome, metadata) => {
    stub.reply = () => ({ status: 200, data: state });
    const entries = await audited(async () => {
      const res = await admin.post(`${POLICIES}/sync`).expect(200);
      expect(dataOf(res.body)).toEqual(state);
    });
    expect(stub.calls).toMatchObject([
      {
        method: 'POST',
        path: `${POLICIES}/sync`,
        claims: { actorId: adminUser.id },
      },
    ]);
    expect(entries).toMatchObject([
      {
        action: 'ZAP_POLICIES_SYNCED',
        outcome,
        actorId: adminUser.id,
        resourceId: 'global',
        metadata,
      },
    ]);
  });

  it('audits a synchronization without an answer, and not a refusal', async () => {
    stub.reply = () => ({ status: 500 });
    const lost = await audited(() =>
      admin.post(`${POLICIES}/sync`).expect(503),
    );
    expect(lost).toMatchObject([{ outcome: 'FAILURE' }]);

    const error = { code: 'CONFLICT', message: 'Already running.' };
    stub.reply = () => ({ status: 409, error });
    const refused = await audited(async () => {
      const res = await admin.post(`${POLICIES}/sync`).expect(409);
      expect(res.body).toMatchObject({ error });
    });
    expect(refused).toEqual([]);
  });
});
