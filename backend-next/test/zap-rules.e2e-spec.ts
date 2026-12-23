import { randomUUID } from 'node:crypto';
import type { User } from '../src/generated/prisma/client';
import { AiServiceStub, SERVICE_SECRET } from './support/ai-service-stub';
import { codeOf, dataOf, TestApp } from './support/test-app';

const RULES = '/api/v1/zap/rules';
const SUCCEEDED = {
  status: 'SUCCEEDED',
  message: null,
  added: 3,
  modified: 2,
  unavailable: 1,
};
const FAILED = { ...SUCCEEDED, status: 'FAILED', message: 'ZAP refused.' };

describe('OWASP ZAP rules (e2e)', () => {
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

  /** What `work` adds to the audit trail of the rules. */
  const audited = async (work: () => PromiseLike<unknown>) => {
    const read = () =>
      app.prisma.unscoped.auditLog.findMany({
        where: { resourceType: 'zap_rules' },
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

    it('searches the rules', async () => {
      const items = [{ alertRef: '10038-1' }];
      stub.reply = () => ({ status: 200, data: { items, total: 41 } });
      const res = await browser
        .get(RULES)
        .query({
          page: 2,
          search: 'a&b=c',
          type: 'PASSIVE',
          risk: 'LOW',
          cwe: 693,
          addOn: 'pscanrules',
          available: 'false',
        })
        .expect(200);
      expect(res.body).toMatchObject({
        data: items,
        meta: { pagination: { page: 2, limit: 20, total: 41, totalPages: 3 } },
        error: null,
      });
      const { pathname, searchParams } = new URL(stub.calls[0].path, stub.url);
      expect(pathname).toBe(RULES);
      expect(Object.fromEntries(searchParams)).toEqual({
        page: '2',
        limit: '20',
        search: 'a&b=c',
        type: 'PASSIVE',
        risk: 'LOW',
        cwe: '693',
        addOn: 'pscanrules',
        available: 'false',
      });
    });

    it('reads a rule and the statistics', async () => {
      for (const path of [`/${randomUUID()}`, '/stats']) {
        const res = await browser.get(RULES + path).expect(200);
        expect(dataOf(res.body)).toEqual(SUCCEEDED);
        expect(stub.calls.pop()?.path).toBe(RULES + path);
      }
    });

    it('sees why a synchronization failed only when it manages ZAP', async () => {
      stub.reply = () => ({ status: 200, data: FAILED });
      const res = await browser.get(`${RULES}/sync-status`).expect(200);
      expect(dataOf(res.body)).toEqual({
        ...FAILED,
        message: role === 'ADMIN' ? FAILED.message : null,
      });
    });

    if (role !== 'ADMIN') {
      it('cannot synchronize', async () => {
        const entries = await audited(async () => {
          const res = await browser.post(`${RULES}/sync`).expect(403);
          expect(codeOf(res.body)).toBe('FORBIDDEN');
        });
        expect(entries).toEqual([]);
        expect(stub.calls).toEqual([]);
      });
    }
  });

  it.each(['', '/stats', '/sync-status', `/${randomUUID()}`])(
    'needs a session for %s',
    async (path) => {
      await app
        .browser()
        .get(RULES + path)
        .expect(401);
      expect(stub.calls).toEqual([]);
    },
  );

  it.each([
    'type=x',
    'risk=x',
    'cwe=0',
    'cwe=x',
    'available=x',
    'limit=101',
    'page=0',
    'sortBy=name',
  ])('refuses %s', async (query) => {
    const res = await admin.get(`${RULES}?${query}`).expect(400);
    expect(codeOf(res.body)).toBe('VALIDATION_ERROR');
    expect(stub.calls).toEqual([]);
  });

  it('answers 400 to a malformed identifier and 404 to an unknown one', async () => {
    await admin.get(`${RULES}/10038-1`).expect(400);
    expect(stub.calls).toEqual([]);
    stub.reply = () => ({
      status: 404,
      error: { code: 'NOT_FOUND', message: 'ZAP rule not found.' },
    });
    await admin.get(`${RULES}/${randomUUID()}`).expect(404);
  });

  it.each([
    [SUCCEEDED, 'SUCCESS', { added: 3, modified: 2, unavailable: 1 }],
    [FAILED, 'FAILURE', { message: FAILED.message }],
  ])('audits a synchronization: %j', async (state, outcome, metadata) => {
    stub.reply = () => ({ status: 200, data: state });
    const entries = await audited(async () => {
      const res = await admin.post(`${RULES}/sync`).expect(200);
      expect(dataOf(res.body)).toEqual(state);
    });
    expect(stub.calls).toMatchObject([
      {
        method: 'POST',
        path: `${RULES}/sync`,
        claims: { actorId: adminUser.id },
      },
    ]);
    expect(entries).toMatchObject([
      {
        action: 'ZAP_RULES_SYNCED',
        outcome,
        actorId: adminUser.id,
        resourceId: 'global',
        metadata,
      },
    ]);
  });

  it('audits a synchronization without an answer', async () => {
    stub.reply = () => ({ status: 500 });
    const entries = await audited(async () => {
      const res = await admin.post(`${RULES}/sync`).expect(503);
      expect(codeOf(res.body)).toBe('AI_SERVICE_UNAVAILABLE');
    });
    expect(entries).toMatchObject([{ outcome: 'FAILURE' }]);
  });

  it('returns a refusal unchanged and audits nothing', async () => {
    const error = { code: 'CONFLICT', message: 'Already running.' };
    stub.reply = () => ({ status: 409, error });
    const entries = await audited(async () => {
      const res = await admin.post(`${RULES}/sync`).expect(409);
      expect(res.body).toMatchObject({ error });
    });
    expect(entries).toEqual([]);
  });
});
