import { randomUUID } from 'node:crypto';
import type { GlobalRole, User } from '../src/generated/prisma/client';
import { AiServiceStub, SERVICE_SECRET } from './support/ai-service-stub';
import { codeOf, dataOf, TestApp } from './support/test-app';

const PROJECTS = '/api/v1/projects';
const BATCH = '/api/v1/findings/analyses';

type Browser = ReturnType<TestApp['browser']>;
interface Person {
  user: User;
  browser: Browser;
}
interface Place {
  projectId: string;
  targetId: string;
}
interface Held extends Place {
  id: string;
  analysisState: string;
  analysisId: string | null;
}
interface Query {
  targetIds: string[];
  ids?: string[];
  analysisState?: string;
}

/** Several findings at once, and the decisions without the agent. Python is a stub. */
describe('Analyses of a selection (e2e)', () => {
  let app: TestApp;
  let stub: AiServiceStub;
  let admin: Person;
  let pentester: Person;
  let viewer: Person;
  let mine: Place;
  let readOnly: Place;
  let hidden: Place;
  let held: Held[];
  let blocker: string | null;
  let refusal: ((findingId: string) => number | undefined) | undefined;

  const signedIn = async (role: GlobalRole): Promise<Person> => {
    const user = await app.createUser(role);
    return { user, browser: await app.signedInBrowser(user) };
  };

  const place = async (role?: string): Promise<Place> => {
    const created = await admin.browser
      .post(PROJECTS)
      .send({
        name: `Batch ${randomUUID()}`,
        ownerId: admin.user.id,
        visibility: 'PRIVATE',
      })
      .expect(201);
    const { id: projectId } = dataOf<{ id: string }>(created.body);
    const project = `${PROJECTS}/${projectId}`;
    if (role) {
      await admin.browser
        .post(`${project}/members`)
        .send({
          members: [
            { userId: pentester.user.id, role },
            { userId: viewer.user.id, role: 'VIEWER' },
          ],
        })
        .expect(201);
    }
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

  const holds = (at: Place, analysisState = 'NOT_ANALYSED'): string => {
    const id = randomUUID();
    const analysisId = analysisState === 'IN_PROGRESS' ? randomUUID() : null;
    held.push({ id, ...at, analysisState, analysisId });
    return id;
  };
  const written = () =>
    stub.calls.filter(
      ({ method, path }) => method === 'POST' && !path.endsWith('/search'),
    );
  const audited = (action: string, resourceIds: string[]) =>
    app.prisma.unscoped.auditLog.findMany({
      where: { action, resourceId: { in: resourceIds } },
    });

  beforeAll(async () => {
    stub = await AiServiceStub.start();
    app = await TestApp.start({
      AI_SERVICE_URL: stub.url,
      SERVICE_AUTH_SECRET: SERVICE_SECRET,
    });
    admin = await signedIn('ADMIN');
    pentester = await signedIn('PENTESTER');
    viewer = await signedIn('VIEWER');
    mine = await place('PENTESTER');
    readOnly = await place('VIEWER');
    hidden = await place();
  });
  beforeEach(() => {
    held = [];
    blocker = null;
    refusal = undefined;
    stub.calls.length = 0;
    stub.reply = ({ method, path, body }) => {
      if (path.endsWith('/search')) {
        const { targetIds, ids, analysisState } = body as Query;
        const items = held.filter(
          (one) =>
            targetIds.includes(one.targetId) &&
            (!ids || ids.includes(one.id)) &&
            (!analysisState || analysisState === one.analysisState),
        );
        return { status: 200, data: { items, total: items.length } };
      }
      const [, findingId, behind] =
        /findings\/([^/]+)(?:\/(.+))?$/.exec(path) ?? [];
      if (!behind) {
        return {
          status: 200,
          data: held.find((one) => one.id === findingId),
        };
      }
      if (behind.startsWith('reviews')) {
        const review = {
          verdict: 'TRUE_POSITIVE',
          comment: null,
          reviewedBy: pentester.user.id,
          reviewedAt: '2026-12-31T10:00:00Z',
          analysisId: null,
        };
        return { status: 200, data: { items: [review] } };
      }
      if (method === 'GET') {
        return { status: 200, data: { category: null, blocker, items: [] } };
      }
      const status = refusal?.(findingId);
      if (status) {
        const code = status === 409 ? 'CONFLICT' : 'SERVICE_UNAVAILABLE';
        return { status, error: { code, message: 'No.' } };
      }
      return {
        status: 200,
        data: {
          id: randomUUID(),
          findingId,
          requestedBy: null,
          analysis: null,
        },
      };
    };
  });
  afterAll(async () => {
    await app.stop();
    await stub.stop();
  });

  it('tells what can be analysed before anything starts', async () => {
    const ready = holds(mine);
    const again = holds(mine, 'ANALYSED');
    const failed = holds(mine, 'FAILED');
    const unknown = holds(mine, 'NOT_SUPPORTED');
    const running = holds(mine, 'IN_PROGRESS');
    const asking = holds(mine, 'WAITING_FOR_REVIEW');
    const elsewhere = holds(readOnly);
    const secret = holds(hidden);
    const findingIds = held.map(({ id }) => id);
    const seen = await pentester.browser
      .post(`${BATCH}/preview`)
      .send({ findingIds })
      .expect(200);
    expect(dataOf(seen.body)).toEqual({
      blocker: null,
      ready: [ready, again, failed],
      skipped: [
        { findingId: unknown, reason: 'NOT_SUPPORTED' },
        { findingId: running, reason: 'IN_PROGRESS' },
        { findingId: asking, reason: 'WAITING_FOR_REVIEW' },
        { findingId: elsewhere, reason: 'READ_ONLY' },
        // As if it did not exist.
        { findingId: secret, reason: 'NOT_FOUND' },
      ],
    });
    expect(written()).toEqual([]);
  });

  it('starts one audited analysis for each, and no scan', async () => {
    const chosen = [holds(mine), holds(mine)];
    const findingIds = [
      ...chosen,
      holds(readOnly),
      holds(mine, 'NOT_SUPPORTED'),
    ];
    const begun = await pentester.browser
      .post(BATCH)
      .send({ findingIds })
      .expect(202);
    expect(dataOf(begun.body)).toMatchObject({
      started: chosen,
      skipped: [{ reason: 'READ_ONLY' }, { reason: 'NOT_SUPPORTED' }],
    });
    expect(written()).toHaveLength(2);
    for (const [index, call] of written().entries()) {
      expect(call).toMatchObject({
        path: `/api/v1/findings/${chosen[index]}/analyses`,
        body: { last: true },
        claims: { projectId: mine.projectId, actorId: pentester.user.id },
      });
    }
    expect(stub.calls.some(({ path }) => path.includes('/scans'))).toBe(false);
    const entries = await audited('FINDING_ANALYSIS_STARTED', findingIds);
    expect(entries.map(({ resourceId }) => resourceId).sort()).toEqual(
      [...chosen].sort(),
    );
  });

  it('starts nothing when the AI cannot answer', async () => {
    blocker = 'BUDGET_EXCEEDED';
    const findingIds = [holds(mine)];
    const refused = await pentester.browser
      .post(BATCH)
      .send({ findingIds })
      .expect(409);
    expect(refused.body).toMatchObject({
      error: { code: 'CONFLICT', message: 'The AI budget is used up.' },
    });
    expect(written()).toEqual([]);
  });

  it('goes on after a refusal, and stops when the service is gone', async () => {
    const [first, taken, down, never] = [1, 2, 3, 4].map(() => holds(mine));
    const findingIds = [first, taken, down, never];
    refusal = (id) => ({ [taken]: 409, [down]: 503 })[id];
    const begun = await pentester.browser
      .post(BATCH)
      .send({ findingIds })
      .expect(202);
    expect(dataOf(begun.body)).toEqual({
      started: [first],
      skipped: [taken, down, never].map((findingId) => ({
        findingId,
        reason: 'REFUSED',
      })),
    });
    refusal = () => 503;
    await pentester.browser.post(BATCH).send({ findingIds }).expect(503);
  });

  it('stops those that are not over, in the projects that one can change', async () => {
    const running = holds(mine, 'IN_PROGRESS');
    const other = holds(readOnly, 'IN_PROGRESS');
    const asking = holds(mine, 'WAITING_FOR_REVIEW');
    const findingIds = [running, other, asking, holds(hidden, 'IN_PROGRESS')];
    const { analysisId } = held[0];
    const stopped = await pentester.browser
      .post(`${BATCH}/cancel`)
      .send({ findingIds })
      .expect(200);
    expect(dataOf(stopped.body)).toEqual({ stopped: [running] });
    expect(written().map(({ path }) => path)).toEqual([
      `/api/v1/findings/${running}/analyses/${analysisId}/cancel`,
    ]);
  });

  it('refuses who cannot use the agent, and a selection that makes no sense', async () => {
    const id = holds(mine);
    for (const path of [BATCH, `${BATCH}/preview`, `${BATCH}/cancel`]) {
      const body = { findingIds: [id] };
      await viewer.browser.post(path).send(body).expect(403);
      await app.browser().post(path).send(body).expect(401);
      for (const findingIds of [
        [],
        ['1'],
        [id, id],
        Array.from({ length: 101 }, () => randomUUID()),
      ]) {
        await pentester.browser.post(path).send({ findingIds }).expect(400);
      }
      await pentester.browser.post(path).send({}).expect(400);
    }
    expect(stub.calls).toEqual([]);
  });

  it('narrows the list by the verdict, the state and the identifiers', async () => {
    const id = holds(mine, 'ANALYSED');
    const query = `aiVerdict=TRUE_POSITIVE&analysisState=ANALYSED&ids=${id}`;
    await viewer.browser.get(`/api/v1/findings?${query}`).expect(200);
    expect(stub.calls[0].body).toMatchObject({
      aiVerdict: 'TRUE_POSITIVE',
      analysisState: 'ANALYSED',
      ids: [id],
    });
    for (const bad of ['aiVerdict=YES', 'analysisState=DONE', 'ids=1']) {
      await viewer.browser.get(`/api/v1/findings?${bad}`).expect(400);
    }
  });

  describe('a decision without the agent', () => {
    const reviews = (id: string) => `/api/v1/findings/${id}/reviews`;

    it('is sent for a finding that is not supported, and audited', async () => {
      const id = holds(mine, 'NOT_SUPPORTED');
      const comment = 'Checked by hand.';
      const decided = await pentester.browser
        .post(reviews(id))
        .send({ verdict: 'TRUE_POSITIVE', comment })
        .expect(200);
      expect(dataOf(decided.body)).toMatchObject({
        items: [{ reviewedBy: { name: pentester.user.name } }],
      });
      expect(written()).toMatchObject([
        {
          path: `/api/v1/findings/${id}/reviews`,
          body: { verdict: 'TRUE_POSITIVE', comment },
          claims: { projectId: mine.projectId, actorId: pentester.user.id },
        },
      ]);
      const [entry] = await audited('FINDING_REVIEWED', [id]);
      expect(entry.metadata).toEqual({
        targetId: mine.targetId,
        verdict: 'TRUE_POSITIVE',
      });
    });

    it('is for who may change the project, and read by the others', async () => {
      const body = { verdict: 'FALSE_POSITIVE' };
      const id = holds(readOnly);
      await viewer.browser.get(reviews(id)).expect(200);
      await viewer.browser.post(reviews(id)).send(body).expect(403);
      const refused = await pentester.browser
        .post(reviews(id))
        .send(body)
        .expect(403);
      expect(codeOf(refused.body)).toBe('PROJECT_ACCESS_DENIED');
      const secret = holds(hidden);
      await pentester.browser.get(reviews(secret)).expect(404);
      await pentester.browser.post(reviews(secret)).send(body).expect(404);
      await admin.browser
        .post(reviews(id))
        .send({ verdict: 'UNREVIEWED' })
        .expect(400);
      expect(written()).toEqual([]);
    });
  });
});
