import { randomUUID } from 'node:crypto';
import type { GlobalRole, User } from '../src/generated/prisma/client';
import {
  AiServiceStub,
  type ReceivedCall,
  SERVICE_SECRET,
} from './support/ai-service-stub';
import { codeOf, dataOf, TestApp } from './support/test-app';

const PROJECTS = '/api/v1/projects';

type Browser = ReturnType<TestApp['browser']>;
interface Person {
  user: User;
  browser: Browser;
}
interface Place {
  projectId: string;
  targetId: string;
}

/** What the agent does, and what a review changes, is checked by Python: see its tests. */
describe('Analyses of a finding (e2e)', () => {
  let app: TestApp;
  let stub: AiServiceStub;
  let admin: Person;
  let owner: Person;
  let pentester: Person;
  let member: Person;
  let viewer: Person;
  let outsider: Person;
  let mine: Place;
  const findingId = randomUUID();
  const url = `/api/v1/findings/${findingId}/analyses`;
  const runId = randomUUID();

  const signedIn = async (role: GlobalRole): Promise<Person> => {
    const user = await app.createUser(role);
    return { user, browser: await app.signedInBrowser(user) };
  };

  const place = async (): Promise<Place> => {
    const created = await admin.browser
      .post(PROJECTS)
      .send({
        name: `Analyses ${randomUUID()}`,
        ownerId: owner.user.id,
        visibility: 'PRIVATE',
      })
      .expect(201);
    const { id: projectId } = dataOf<{ id: string }>(created.body);
    const project = `${PROJECTS}/${projectId}`;
    await admin.browser
      .post(`${project}/members`)
      .send({
        members: [
          { userId: pentester.user.id, role: 'PENTESTER' },
          // A PENTESTER who only reads this project.
          { userId: member.user.id, role: 'VIEWER' },
          { userId: viewer.user.id, role: 'VIEWER' },
        ],
      })
      .expect(201);
    const target = await admin.browser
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
    return { projectId, targetId: dataOf<{ id: string }>(target.body).id };
  };

  const run = (fields: object = {}) => ({
    id: runId,
    findingId,
    status: 'COMPLETED',
    errorCode: null,
    requestedBy: pentester.user.id,
    analysis: {
      proposedVerdict: 'TRUE_POSITIVE',
      reviewStatus: 'PENDING',
      reviewedVerdict: null,
      reviewedBy: null,
    },
    ...fields,
  });
  /** The service holds the finding of this place, and its analyses. */
  const holds = (held: Place, answer: (call: ReceivedCall) => object) => {
    stub.reply = (call) => ({
      status: 200,
      data: call.path.includes('/analyses')
        ? answer(call)
        : { id: findingId, ...held },
    });
  };
  const asked = () =>
    stub.calls.filter(({ path }) => path.includes('/analyses'));
  const audited = (action: string) =>
    app.prisma.unscoped.auditLog.findMany({
      where: { action, resourceId: findingId },
      orderBy: { createdAt: 'asc' },
    });
  const writes = (browser: Browser) => [
    browser.post(url),
    browser.post(`${url}/${runId}/cancel`),
    browser.post(`${url}/${runId}/review`).send({ verdict: 'FALSE_POSITIVE' }),
  ];

  beforeAll(async () => {
    stub = await AiServiceStub.start();
    app = await TestApp.start({
      AI_SERVICE_URL: stub.url,
      SERVICE_AUTH_SECRET: SERVICE_SECRET,
    });
    admin = await signedIn('ADMIN');
    owner = await signedIn('PENTESTER');
    pentester = await signedIn('PENTESTER');
    member = await signedIn('PENTESTER');
    viewer = await signedIn('VIEWER');
    outsider = await signedIn('PENTESTER');
    mine = await place();
  });
  beforeEach(() => {
    stub.calls.length = 0;
    holds(mine, () => run());
  });
  afterAll(async () => {
    await app.stop();
    await stub.stop();
  });

  it('shows the analyses to who can read the finding, with names', async () => {
    const reviewed = {
      proposedVerdict: 'TRUE_POSITIVE',
      reviewedVerdict: 'FALSE_POSITIVE',
      reviewedBy: owner.user.id,
    };
    holds(mine, () => ({
      category: 'COOKIES',
      blocker: null,
      items: [run({ analysis: reviewed }), run({ analysis: null })],
    }));
    for (const [{ browser }, canEdit] of [
      [admin, true],
      [owner, true],
      [pentester, true],
      [member, false],
      [viewer, false],
    ] as const) {
      stub.calls.length = 0;
      const seen = await browser.get(url).expect(200);
      expect(dataOf(seen.body)).toMatchObject({
        category: 'COOKIES',
        blocker: null,
        canEdit,
        items: [
          {
            requestedBy: { id: pentester.user.id, name: pentester.user.name },
            // Both are told, and neither replaces the other.
            analysis: {
              ...reviewed,
              reviewedBy: { id: owner.user.id, name: owner.user.name },
            },
          },
          { analysis: null },
        ],
      });
      expect(asked()).toHaveLength(1);
      expect(asked()[0].claims.projectId).toBe(mine.projectId);
    }
    holds(mine, () => run({ requestedBy: randomUUID() }));
    const one = await viewer.browser.get(`${url}/${runId}`).expect(200);
    // An account that no longer exists.
    expect(dataOf(one.body)).toMatchObject({ id: runId, requestedBy: null });
  });

  it('starts an analysis for who may change the project, and audits it', async () => {
    holds(mine, ({ body }) =>
      run({
        id: (body as { id: string }).id,
        status: 'QUEUED',
        analysis: null,
      }),
    );
    for (const { browser, user } of [admin, owner, pentester]) {
      stub.calls.length = 0;
      const begun = await browser.post(url).expect(202);
      const { id } = dataOf<{ id: string }>(begun.body);
      expect(asked()).toHaveLength(1);
      expect(asked()[0]).toMatchObject({
        method: 'POST',
        path: `/api/v1/findings/${findingId}/analyses`,
        body: { id },
        claims: { projectId: mine.projectId, actorId: user.id },
      });
      const entry = (await audited('FINDING_ANALYSIS_STARTED')).at(-1);
      expect(entry).toMatchObject({
        actorId: user.id,
        projectId: mine.projectId,
        resourceType: 'finding',
        outcome: 'SUCCESS',
        metadata: { analysisId: id, targetId: mine.targetId },
      });
    }
  });

  it('sends the decision of a person, whose text is not in the audit', async () => {
    const comment = 'The page is public on purpose.';
    await pentester.browser
      .post(`${url}/${runId}/review`)
      .send({ verdict: 'FALSE_POSITIVE', comment: ` ${comment} ` })
      .expect(200);
    expect(asked()[0]).toMatchObject({
      method: 'POST',
      path: `/api/v1/findings/${findingId}/analyses/${runId}/review`,
      body: { verdict: 'FALSE_POSITIVE', comment },
      claims: { actorId: pentester.user.id, projectId: mine.projectId },
    });
    const [entry] = await audited('FINDING_REVIEWED');
    expect(entry.metadata).toEqual({
      targetId: mine.targetId,
      analysisId: runId,
      verdict: 'FALSE_POSITIVE',
    });
  });

  it('refuses what is not a verdict, and a person who is not the user', async () => {
    for (const bad of [
      {},
      { verdict: 'UNREVIEWED' },
      { verdict: 'TRUE_POSITIVE', reviewedBy: owner.user.id },
      { verdict: 'TRUE_POSITIVE', comment: 'x'.repeat(401) },
      { verdict: 'TRUE_POSITIVE', comment: ' ' },
    ]) {
      await admin.browser.post(`${url}/${runId}/review`).send(bad).expect(400);
    }
    await admin.browser.post(`${url}/1/cancel`).expect(400);
    expect(asked()).toEqual([]);
  });

  it('cancels an analysis, and audits it', async () => {
    holds(mine, () => run({ status: 'CANCELLED', analysis: null }));
    const stopped = await owner.browser
      .post(`${url}/${runId}/cancel`)
      .expect(200);
    expect(dataOf(stopped.body)).toMatchObject({ status: 'CANCELLED' });
    expect(await audited('FINDING_ANALYSIS_CANCELLED')).toHaveLength(1);
  });

  it('refuses the changes of who only reads the project', async () => {
    for (const { browser } of [member, viewer]) {
      for (const request of writes(browser)) {
        const refused = await request.expect(403);
        expect(codeOf(refused.body)).toMatch(/FORBIDDEN|PROJECT_ACCESS_DENIED/);
      }
    }
    expect(asked()).toEqual([]);
  });

  it('answers as if nothing existed to the others', async () => {
    for (const request of [
      outsider.browser.get(url),
      outsider.browser.get(`${url}/${runId}`),
      ...writes(outsider.browser),
    ]) {
      expect(codeOf((await request.expect(404)).body)).toBe('NOT_FOUND');
    }
    for (const request of [app.browser().get(url), ...writes(app.browser())]) {
      await request.expect(401);
    }
    expect(asked()).toEqual([]);
  });

  it('gives the refusals of the service back, and audits nothing', async () => {
    const before = (await audited('FINDING_ANALYSIS_STARTED')).length;
    const message = 'An analysis of this finding is already running.';
    const held = stub.reply;
    stub.reply = (call) =>
      call.path.endsWith('/analyses')
        ? { status: 409, error: { code: 'CONFLICT', message } }
        : held(call);
    const refused = await pentester.browser.post(url).expect(409);
    expect(refused.body).toMatchObject({
      error: { code: 'CONFLICT', message },
    });
    expect(await audited('FINDING_ANALYSIS_STARTED')).toHaveLength(before);
  });

  it('keeps a trace of an attempt that nobody answered', async () => {
    const held = stub.reply;
    stub.reply = (call) =>
      call.path.endsWith('/analyses')
        ? { status: 503, error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } }
        : held(call);
    const refused = await pentester.browser.post(url).expect(503);
    expect(codeOf(refused.body)).toBe('AI_SERVICE_UNAVAILABLE');
    const entry = (await audited('FINDING_ANALYSIS_STARTED')).at(-1);
    expect(entry?.outcome).toBe('FAILURE');
  });

  it('only reads and stops once the target is archived', async () => {
    const old = await place();
    holds(old, ({ method }) =>
      method === 'GET'
        ? { category: 'COOKIES', blocker: null, items: [] }
        : run({ status: 'CANCELLED', analysis: null }),
    );
    await admin.browser
      .post(`${PROJECTS}/${old.projectId}/targets/${old.targetId}/archive`)
      .expect(200);
    const seen = await owner.browser.get(url).expect(200);
    expect(dataOf(seen.body)).toMatchObject({ canEdit: false });
    const [start, cancel, review] = writes(owner.browser);
    expect(codeOf((await start.expect(409)).body)).toBe('TARGET_ARCHIVED');
    await cancel.expect(200);
    await review.expect(409);
    expect(asked().filter(({ method }) => method === 'POST')).toHaveLength(1);
  });
});
