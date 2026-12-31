import type { User } from '../src/generated/prisma/client';
import { AiServiceStub, SERVICE_SECRET } from './support/ai-service-stub';
import { codeOf, dataOf, TestApp } from './support/test-app';

const KNOWLEDGE = '/api/v1/knowledge';
const STATE = { builtAt: null, running: false, waiting: true, sources: [] };

/** What is read, and what is found, is checked by Python: see its tests. */
describe('Knowledge (e2e)', () => {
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
    stub.reply = () => ({ status: 200, data: STATE });
  });
  afterAll(async () => {
    await app.stop();
    await stub.stop();
  });

  const entries = () =>
    app.prisma.unscoped.auditLog.findMany({
      where: { resourceType: 'knowledge' },
      orderBy: { createdAt: 'asc' },
    });

  it('shows the sources to ADMIN', async () => {
    const res = await admin.get(KNOWLEDGE).expect(200);
    expect(dataOf(res.body)).toEqual(STATE);
    expect(stub.calls[0]).toMatchObject({ method: 'GET', path: KNOWLEDGE });
  });

  it('starts an update for ADMIN, and records it', async () => {
    const before = await entries();
    await admin.post(`${KNOWLEDGE}/sync`).expect(202);
    expect(stub.calls[0]).toMatchObject({
      method: 'POST',
      path: `${KNOWLEDGE}/sync`,
      claims: { actorId: adminUser.id },
    });
    const added = (await entries()).slice(before.length);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      action: 'KNOWLEDGE_UPDATE_STARTED',
      actorId: adminUser.id,
      outcome: 'SUCCESS',
    });
  });

  it('records nothing when it is refused', async () => {
    const message = 'The knowledge is already being updated.';
    stub.reply = () => ({ status: 409, error: { code: 'CONFLICT', message } });
    const before = await entries();
    const res = await admin.post(`${KNOWLEDGE}/sync`).expect(409);
    expect(res.body).toMatchObject({ error: { code: 'CONFLICT', message } });
    expect(await entries()).toHaveLength(before.length);
  });

  it.each(['PENTESTER', 'VIEWER'] as const)('refuses %s', async (role) => {
    const browser = await app.signedInBrowser(await app.createUser(role));
    for (const res of [
      await browser.get(KNOWLEDGE).expect(403),
      await browser.post(`${KNOWLEDGE}/sync`).expect(403),
    ]) {
      expect(codeOf(res.body)).toBe('FORBIDDEN');
    }
    expect(stub.calls).toEqual([]);
  });

  it('needs a session', async () => {
    await app.browser().get(KNOWLEDGE).expect(401);
    await app.browser().post(`${KNOWLEDGE}/sync`).expect(401);
    expect(stub.calls).toEqual([]);
  });
});
