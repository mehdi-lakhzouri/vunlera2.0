import { randomUUID } from 'node:crypto';
import type { GlobalRole, User } from '../src/generated/prisma/client';
import { AiServiceStub, SERVICE_SECRET } from './support/ai-service-stub';
import { codeOf, dataOf, TestApp } from './support/test-app';

const FINDINGS = '/api/v1/findings';
const PROJECTS = '/api/v1/projects';

type Browser = ReturnType<TestApp['browser']>;
interface Place {
  projectId: string;
  projectName: string;
  targetId: string;
}

/** What a finding is, and what is counted, is checked by Python: see its tests. */
describe('Findings (e2e)', () => {
  let app: TestApp;
  let stub: AiServiceStub;
  let admin: Browser;
  let owner: { user: User; browser: Browser };
  let pentester: { user: User; browser: Browser };
  let viewer: { user: User; browser: Browser };
  let outsider: { user: User; browser: Browser };
  let mine: Place;
  let hidden: Place;

  const signedIn = async (role: GlobalRole) => {
    const user = await app.createUser(role);
    return { user, browser: await app.signedInBrowser(user) };
  };

  /** A project with one target. */
  const place = async (
    ownerId: string,
    members: { userId: string; role: string }[] = [],
    visibility = 'PRIVATE',
  ): Promise<Place> => {
    const projectName = `Findings ${randomUUID()}`;
    const created = await admin
      .post(PROJECTS)
      .send({ name: projectName, ownerId, visibility })
      .expect(201);
    const { id: projectId } = dataOf<{ id: string }>(created.body);
    const project = `${PROJECTS}/${projectId}`;
    if (members.length > 0) {
      await admin.post(`${project}/members`).send({ members }).expect(201);
    }
    const target = await admin
      .post(`${project}/targets`)
      .send({
        name: 'Shop',
        baseUrl: 'https://shop.example.com',
        environment: 'STAGING',
        scope: {
          allowedOrigins: ['https://shop.example.com'],
          includePaths: ['/'],
          excludePaths: [],
        },
      })
      .expect(201);
    const { id: targetId } = dataOf<{ id: string }>(target.body);
    return { projectId, projectName, targetId };
  };
  const finding = ({ projectId, targetId }: Place) => ({
    id: randomUUID(),
    projectId,
    targetId,
    title: 'CSP',
  });
  /** The service holds this finding, whoever asks. */
  const holds = (held: ReturnType<typeof finding>) => {
    stub.reply = ({ path }) => ({
      status: 200,
      data: /\/(occurrences|evidence)/.test(path)
        ? { items: [{ alertId: 'a' }], total: 1 }
        : held,
    });
    return `${FINDINGS}/${held.id}`;
  };
  const targetIds = () =>
    stub.calls.map(({ body }) => (body as { targetIds: string[] }).targetIds);

  beforeAll(async () => {
    stub = await AiServiceStub.start();
    app = await TestApp.start({
      AI_SERVICE_URL: stub.url,
      SERVICE_AUTH_SECRET: SERVICE_SECRET,
    });
    admin = (await signedIn('ADMIN')).browser;
    owner = await signedIn('PENTESTER');
    pentester = await signedIn('PENTESTER');
    viewer = await signedIn('VIEWER');
    outsider = await signedIn('PENTESTER');
    mine = await place(owner.user.id, [
      { userId: pentester.user.id, role: 'PENTESTER' },
      { userId: viewer.user.id, role: 'VIEWER' },
    ]);
    // INTERNAL: they know that it exists, and still cannot read it.
    hidden = await place(outsider.user.id, [], 'INTERNAL');
  });
  beforeEach(() => {
    stub.calls.length = 0;
    stub.reply = () => ({ status: 200, data: { items: [], total: 0 } });
  });
  afterAll(async () => {
    await app.stop();
    await stub.stop();
  });

  it.each(['', '/stats'])(
    'only asks for the targets that the user can open: %s',
    async (path) => {
      for (const { browser } of [owner, pentester, viewer]) {
        stub.calls.length = 0;
        await browser.get(`${FINDINGS}${path}`).expect(200);
        expect(targetIds()).toEqual([[mine.targetId]]);
      }
      stub.calls.length = 0;
      await admin.get(`${FINDINGS}${path}`).expect(200);
      expect(targetIds()[0]).toEqual(
        expect.arrayContaining([mine.targetId, hidden.targetId]),
      );
      await app.browser().get(`${FINDINGS}${path}`).expect(401);
    },
  );

  it('finds nothing through the project or the target of somebody else', async () => {
    for (const filter of [
      `projectId=${hidden.projectId}`,
      `targetId=${hidden.targetId}`,
      `projectId=${mine.projectId}&targetId=${hidden.targetId}`,
    ]) {
      const found = await pentester.browser
        .get(`${FINDINGS}?${filter}`)
        .expect(200);
      expect(found.body).toMatchObject({
        data: [],
        meta: { pagination: { total: 0 } },
      });
      expect(stub.calls).toEqual([]);
      await pentester.browser.get(`${FINDINGS}/stats?${filter}`).expect(200);
      expect(targetIds()).toEqual([[]]);
      stub.calls.length = 0;
    }
  });

  it('forwards the filters, and names the project and the target', async () => {
    const scanId = randomUUID();
    const held = finding(mine);
    // The second one must never be there: it is not shown.
    const items = [held, finding(hidden)];
    stub.reply = () => ({ status: 200, data: { items, total: 7 } });
    const query = new URLSearchParams({
      projectId: mine.projectId,
      scanId,
      severity: 'HIGH',
      cweId: '79',
      tracking: 'RECURRING',
      evidence: 'NONE',
      source: 'ZAP',
      search: 'csp',
      firstSeenFrom: '2026-12-01',
      lastSeenTo: '2026-12-26T10:00:00Z',
      sortBy: 'lastSeenAt',
      sortOrder: 'asc',
      limit: '2',
    });
    const res = await viewer.browser
      .get(`${FINDINGS}?${query}&confidence=LOW&confidence=MEDIUM`)
      .expect(200);
    expect(stub.calls[0]).toMatchObject({
      method: 'POST',
      path: '/api/v1/findings/search',
    });
    expect(stub.calls[0].body).toEqual({
      targetIds: [mine.targetId],
      scanId,
      severities: ['HIGH'],
      confidences: ['LOW', 'MEDIUM'],
      cweId: 79,
      tracking: 'RECURRING',
      evidence: 'NONE',
      source: 'ZAP',
      search: 'csp',
      firstSeenFrom: '2026-12-01T00:00:00.000Z',
      lastSeenTo: '2026-12-26T10:00:00.000Z',
      sortBy: 'lastSeenAt',
      sortOrder: 'asc',
      page: 1,
      limit: 2,
    });
    expect(res.body).toMatchObject({
      data: [{ ...held, projectName: mine.projectName, targetName: 'Shop' }],
      meta: { pagination: { total: 7, totalPages: 4 } },
    });
    expect(dataOf<unknown[]>(res.body)).toHaveLength(1);
  });

  it('refuses the filters that it does not know', async () => {
    for (const bad of [
      'severity=CRITICAL',
      'confidence=TRUE_POSITIVE',
      'source=BURP',
      'sortBy=fingerprint',
      'cweId=0',
      'tracking=FIXED',
      'evidence=FALSE_POSITIVE',
      'targetId=1',
      'scanId=1',
      'firstSeenFrom=yesterday',
      'targetIds=1',
      'limit=101',
    ]) {
      await admin.get(`${FINDINGS}?${bad}`).expect(400);
    }
    await admin.get(`${FINDINGS}/stats?limit=1`).expect(400);
    await admin.get(`${FINDINGS}/1`).expect(400);
    expect(stub.calls).toEqual([]);
  });

  it('opens a finding, and its alerts, to who can read the project', async () => {
    const url = holds(finding(mine));
    for (const browser of [
      admin,
      ...[owner, pentester, viewer].map((u) => u.browser),
    ]) {
      const one = await browser.get(url).expect(200);
      expect(dataOf(one.body)).toMatchObject({
        projectName: mine.projectName,
        targetName: 'Shop',
      });
      for (const behind of ['occurrences', 'evidence']) {
        stub.calls.length = 0;
        const seen = await browser.get(`${url}/${behind}?page=2`).expect(200);
        expect(dataOf(seen.body)).toEqual([{ alertId: 'a' }]);
        // The project is only named once the access is checked.
        expect(stub.calls.map(({ claims }) => claims.projectId)).toEqual([
          undefined,
          mine.projectId,
        ]);
        expect(stub.calls[1].path).toContain(`${behind}?page=2`);
      }
    }
  });

  it('gives few exchanges at a time', async () => {
    const url = holds(finding(mine));
    await viewer.browser.get(`${url}/evidence`).expect(200);
    expect(stub.calls[1].path).toContain('limit=5');
    stub.calls.length = 0;
    await viewer.browser.get(`${url}/evidence?limit=21`).expect(400);
    await viewer.browser.get(`${url}/evidence?scanId=1`).expect(400);
    await viewer.browser.get(`${url}/evidence?alertId=1`).expect(400);
    await viewer.browser.get(`${FINDINGS}/1/evidence`).expect(400);
    expect(stub.calls).toEqual([]);
  });

  it('gives the guidance to who can read the finding, and to nobody else', async () => {
    const fix = { title: 'Prepared statements', match: 'SAME_CWE' };
    const guided = (place: Place) => {
      const url = holds(finding(place));
      const held = stub.reply;
      stub.reply = (call) =>
        call.path.endsWith('/guidance')
          ? { status: 200, data: { fix: [fix] } }
          : held(call);
      return `${url}/guidance`;
    };
    const url = guided(mine);
    for (const { browser } of [owner, pentester, viewer]) {
      stub.calls.length = 0;
      const seen = await browser.get(url).expect(200);
      expect(dataOf(seen.body)).toEqual({ fix: [fix] });
      expect(stub.calls[1].claims.projectId).toBe(mine.projectId);
    }
    const other = guided(hidden);
    stub.calls.length = 0;
    await pentester.browser.get(other).expect(404);
    await app.browser().get(other).expect(401);
    expect(stub.calls.some(({ path }) => path.endsWith('/guidance'))).toBe(
      false,
    );
  });

  it('answers the same for a hidden finding and for none', async () => {
    const url = holds(finding(hidden));
    const refused = await pentester.browser.get(url).expect(404);
    for (const behind of ['occurrences', 'evidence']) {
      await pentester.browser.get(`${url}/${behind}`).expect(404);
      expect(stub.calls.some(({ path }) => path.includes(behind))).toBe(false);
      await app.browser().get(`${url}/${behind}`).expect(401);
    }
    await app.browser().get(url).expect(401);

    const error = { code: 'NOT_FOUND', message: 'Finding not found.' };
    stub.reply = () => ({ status: 404, error });
    const missing = await pentester.browser.get(url).expect(404);
    expect(codeOf(missing.body)).toBe('NOT_FOUND');
    const shown = (body: unknown) => (body as { error: unknown }).error;
    expect(shown(missing.body)).toEqual(shown(refused.body));
  });

  it('stops with the membership, and with a deleted target', async () => {
    const other = await place(owner.user.id, [
      { userId: viewer.user.id, role: 'VIEWER' },
    ]);
    const project = `${PROJECTS}/${other.projectId}`;
    const url = holds(finding(other));
    await viewer.browser.get(url).expect(200);
    await admin.delete(`${project}/members/${viewer.user.id}`).expect(200);
    await viewer.browser.get(url).expect(404);
    await owner.browser.get(url).expect(200);
    await admin.delete(`${project}/targets/${other.targetId}`).expect(200);
    await owner.browser.get(url).expect(404);
  });

  it('lets nobody write', async () => {
    for (const method of ['post', 'put', 'patch', 'delete'] as const) {
      await admin[method](FINDINGS).send({}).expect(404);
      await admin[method](`${FINDINGS}/${randomUUID()}`).send({}).expect(404);
    }
    expect(stub.calls).toEqual([]);
  });
});
