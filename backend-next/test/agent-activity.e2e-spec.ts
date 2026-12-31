import { AiServiceStub, SERVICE_SECRET } from './support/ai-service-stub';
import { codeOf, dataOf, TestApp } from './support/test-app';

const ACTIVITY = '/api/v1/agent-activity';
const RUN = '0b6cbb1c-6d0f-4c5c-9f0a-0f8f0a4f6f11';
const PATHS = [ACTIVITY, `${ACTIVITY}/tracing`, `${ACTIVITY}/${RUN}`];

/** What is recorded, and what never is, is checked by Python: see its tests. */
describe('Agent activity (e2e)', () => {
  let app: TestApp;
  let stub: AiServiceStub;
  let admin: ReturnType<TestApp['browser']>;

  beforeAll(async () => {
    stub = await AiServiceStub.start();
    app = await TestApp.start({
      AI_SERVICE_URL: stub.url,
      SERVICE_AUTH_SECRET: SERVICE_SECRET,
    });
    admin = await app.signedInBrowser(await app.createUser('ADMIN'));
  });
  beforeEach(() => {
    stub.calls.length = 0;
    stub.reply = () => ({ status: 200, data: { retentionDays: 30 } });
  });
  afterAll(async () => {
    await app.stop();
    await stub.stop();
  });

  it('lists the runs to ADMIN, by page and by status', async () => {
    stub.reply = () => ({
      status: 200,
      data: { items: [{ id: RUN }], total: 41 },
    });
    const res = await admin
      .get(`${ACTIVITY}?page=2&limit=20&status=FAILED`)
      .expect(200);
    expect(dataOf(res.body)).toEqual([{ id: RUN }]);
    expect(res.body).toMatchObject({
      meta: { pagination: { page: 2, limit: 20, total: 41, totalPages: 3 } },
    });
    expect(stub.calls[0]).toMatchObject({
      method: 'GET',
      path: `${ACTIVITY}?page=2&limit=20&status=FAILED`,
    });
    await admin.get(`${ACTIVITY}?status=BROKEN`).expect(400);
    await admin.get(`${ACTIVITY}?projectId=${RUN}`).expect(400);
    expect(stub.calls).toHaveLength(1);
  });

  it('shows one run and the state of the exports to ADMIN', async () => {
    await admin.get(`${ACTIVITY}/tracing`).expect(200);
    await admin.get(`${ACTIVITY}/${RUN}`).expect(200);
    expect(stub.calls.map(({ path }) => path)).toEqual([
      `${ACTIVITY}/tracing`,
      `${ACTIVITY}/${RUN}`,
    ]);
    await admin.get(`${ACTIVITY}/not-an-id`).expect(400);
    stub.reply = () => ({
      status: 404,
      error: { code: 'NOT_FOUND', message: 'Agent run not found' },
    });
    await admin.get(`${ACTIVITY}/${RUN}`).expect(404);
  });

  it.each(['PENTESTER', 'VIEWER'] as const)('refuses %s', async (role) => {
    const browser = await app.signedInBrowser(await app.createUser(role));
    for (const path of PATHS) {
      expect(codeOf((await browser.get(path).expect(403)).body)).toBe(
        'FORBIDDEN',
      );
    }
    expect(stub.calls).toEqual([]);
  });

  it('needs a session', async () => {
    for (const path of PATHS) await app.browser().get(path).expect(401);
    expect(stub.calls).toEqual([]);
  });
});
