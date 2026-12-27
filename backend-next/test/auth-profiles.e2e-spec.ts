import { randomUUID } from 'node:crypto';
import type { GlobalRole, User } from '../src/generated/prisma/client';
import {
  AiServiceStub,
  type ReceivedCall,
  SERVICE_SECRET,
} from './support/ai-service-stub';
import { codeOf, dataOf, TestApp } from './support/test-app';

const PROJECTS = '/api/v1/projects';
const APP = 'https://shop.example.com';
const SECRET = 'S3cret-of-the-test-account';
const DAY = 86_400_000;
const inDays = (days: number) =>
  new Date(Date.now() + days * DAY).toISOString();

type Browser = ReturnType<TestApp['browser']>;

const profileBody = (changes: object = {}) => ({
  name: 'Customer',
  role: 'customer',
  testIdentity: 'Alice',
  configuration: {
    method: 'AI_ASSISTED',
    loginUrl: `${APP}/login`,
    hint: SECRET,
  },
  verification: { proofUrl: `${APP}/account`, loggedInText: 'My orders' },
  credentials: { username: 'alice', password: SECRET, dedicatedAccount: true },
  ...changes,
});

describe('Authentication profiles (e2e)', () => {
  let app: TestApp;
  let stub: AiServiceStub;
  let admin: Browser;
  let owner: { user: User; browser: Browser };
  let pentester: { user: User; browser: Browser };
  let reader: { user: User; browser: Browser };
  let viewer: { user: User; browser: Browser };
  let outsider: { user: User; browser: Browser };

  const signedIn = async (role: GlobalRole) => {
    const user = await app.createUser(role);
    return { user, browser: await app.signedInBrowser(user) };
  };

  beforeAll(async () => {
    stub = await AiServiceStub.start();
    app = await TestApp.start({
      AI_SERVICE_URL: stub.url,
      SERVICE_AUTH_SECRET: SERVICE_SECRET,
    });
    admin = (await signedIn('ADMIN')).browser;
    owner = await signedIn('PENTESTER');
    pentester = await signedIn('PENTESTER');
    reader = await signedIn('PENTESTER');
    viewer = await signedIn('VIEWER');
    outsider = await signedIn('PENTESTER');
  });
  beforeEach(() => {
    stub.calls.length = 0;
    stub.reply = () => ({ status: 200, data: { count: 0 } });
  });
  afterAll(async () => {
    await app.stop();
    await stub.stop();
  });

  /** A project, and a target whose scope is approved. */
  const place = async (project: object = {}, scope: object = {}) => {
    const created = await admin
      .post(PROJECTS)
      .send({
        name: `Profiles ${randomUUID()}`,
        ownerId: owner.user.id,
        visibility: 'INTERNAL',
        authorizationReference: 'PO-1',
        engagementStartsAt: inDays(-1),
        engagementEndsAt: inDays(1),
        ...project,
      })
      .expect(201);
    const { id: projectId } = dataOf<{ id: string }>(created.body);
    await admin
      .post(`${PROJECTS}/${projectId}/members`)
      .send({
        members: [
          { userId: pentester.user.id, role: 'PENTESTER' },
          { userId: reader.user.id, role: 'VIEWER' },
          { userId: viewer.user.id, role: 'VIEWER' },
        ],
      })
      .expect(201);
    const res = await owner.browser
      .post(`${PROJECTS}/${projectId}/targets`)
      .send({
        name: 'Shop',
        baseUrl: APP,
        environment: 'STAGING',
        scope: {
          allowedOrigins: [APP],
          includePaths: ['/'],
          excludePaths: ['/admin', '/logout'],
          ...scope,
        },
      })
      .expect(201);
    const { id: targetId } = dataOf<{ id: string }>(res.body);
    const target = `${PROJECTS}/${projectId}/targets/${targetId}`;
    await owner.browser
      .post(`${target}/scope/approve`)
      .send({ scopeRevision: 1 })
      .expect(200);
    stub.calls.length = 0;
    return { projectId, targetId, target, profiles: `${target}/auth-profiles` };
  };
  const entries = (projectId: string) =>
    app.prisma.unscoped.auditLog.findMany({
      where: { projectId, resourceType: 'auth_profile' },
      orderBy: { createdAt: 'asc' },
    });
  const pathOf = ({ method, path }: ReceivedCall) => `${method} ${path}`;

  describe('access', () => {
    const ID = randomUUID();
    const TEST = randomUUID();
    const READS = ['', '/capabilities', `/${ID}`, `/${ID}/script`].concat([
      `/${ID}/tests`,
      `/${ID}/tests/${TEST}`,
    ]);
    const WRITES: [string, string][] = [
      ['post', ''],
      ['patch', `/${ID}`],
      ['put', `/${ID}/credentials`],
      ['post', `/${ID}/duplicate`],
      ['post', `/${ID}/enable`],
      ['post', `/${ID}/disable`],
      ['post', `/${ID}/archive`],
      ['post', `/${ID}/unarchive`],
      ['post', `/${ID}/script/approve`],
      ['delete', `/${ID}/script`],
      ['post', `/${ID}/tests`],
      ['post', `/${ID}/tests/${TEST}/cancel`],
    ];
    const ADMIN_ONLY: [string, string][] = [
      ['delete', `/${ID}`],
      ['post', `/${ID}/restore`],
    ];
    let profiles: string;
    let ids: { projectId: string; targetId: string };
    beforeAll(async () => {
      ({ profiles, ...ids } = await place());
    });
    beforeEach(() => {
      stub.reply = ({ path }) => ({
        status: 200,
        data: { items: [], total: 0, methods: [], blockers: [], path },
      });
    });
    const send = (browser: Browser, method: string, path: string) =>
      browser[method as 'post'](`${profiles}${path}`);

    it('forwards every read of a member, for this project and target only', async () => {
      for (const path of READS) {
        await reader.browser.get(`${profiles}${path}`).expect(200);
      }
      expect(stub.calls).toHaveLength(READS.length);
      for (const { claims, path } of stub.calls) {
        if (path.endsWith('/capabilities')) continue;
        expect(claims).toMatchObject({
          actorId: reader.user.id,
          projectId: ids.projectId,
        });
        const query = new URL(path, APP).searchParams;
        expect(query.get('targetId')).toBe(ids.targetId);
        expect(query.get('scopeRevision')).toBe('1');
      }
    });

    it('lets the owner, a PENTESTER member and ADMIN change', async () => {
      for (const browser of [owner.browser, pentester.browser, admin]) {
        for (const [method, path] of WRITES) {
          const res = await send(browser, method, path).send({});
          expect(res.status).toBeLessThan(300);
        }
      }
      for (const [method, path] of ADMIN_ONLY) {
        await send(admin, method, path).expect(200);
        await send(owner.browser, method, path).expect(403);
      }
      await owner.browser.get(`${profiles}?state=DELETED`).expect(403);
      await admin.get(`${profiles}?state=DELETED`).expect(200);
    });

    it('refuses everybody else before calling the service', async () => {
      const all = [...READS.map((path) => ['get', path]), ...WRITES];
      for (const [method, path] of all) {
        for (const browser of [viewer.browser, outsider.browser]) {
          await send(browser, method, path).expect(403);
        }
      }
      for (const [method, path] of WRITES) {
        await send(reader.browser, method, path).expect(403);
      }
      await app.browser().get(profiles).expect(401);
      expect(stub.calls).toEqual([]);
    });

    it('does not find a target through another project', async () => {
      const other = await place();
      const mixed = `${PROJECTS}/${other.projectId}/targets/${ids.targetId}/auth-profiles`;
      const read = await admin.get(mixed).expect(404);
      expect(codeOf(read.body)).toBe('TARGET_NOT_FOUND');
      await admin.post(mixed).send(profileBody()).expect(404);
      await admin.post(`${mixed}/${ID}/tests`).expect(404);
      expect(stub.calls).toEqual([]);
    });

    it('needs a recent sign-in to replace credentials', async () => {
      const late = await signedIn('ADMIN');
      await app.ageSessions(late.user.id, 60);
      const res = await send(late.browser, 'put', `/${ID}/credentials`)
        .send({})
        .expect(403);
      expect(codeOf(res.body)).toBe('SESSION_NOT_FRESH');
    });

    it('names the missing add-ons to ADMIN only', async () => {
      const method = { method: 'AI_ASSISTED', available: false };
      stub.reply = () => ({
        status: 200,
        data: {
          blockers: [],
          methods: [{ ...method, missingAddOns: ['llm'] }],
        },
      });
      const asAdmin = await admin.get(`${profiles}/capabilities`).expect(200);
      expect(dataOf(asAdmin.body)).toMatchObject({
        methods: [{ missingAddOns: ['llm'] }],
      });
      const asOwner = await owner.browser.get(`${profiles}/capabilities`);
      expect(dataOf(asOwner.body)).toMatchObject({
        methods: [{ ...method, missingAddOns: [] }],
      });
    });
  });

  describe('changes', () => {
    it('forwards the credentials, and keeps them out of the audit trail', async () => {
      const { projectId, profiles } = await place();
      await owner.browser.post(profiles).send(profileBody()).expect(201);
      const [created] = stub.calls;
      const sent = created.body as { id: string; credentials: object };
      expect(sent.credentials).toMatchObject({ password: SECRET });

      await owner.browser
        .put(`${profiles}/${sent.id}/credentials`)
        .send(profileBody().credentials)
        .expect(200);
      await owner.browser
        .patch(`${profiles}/${sent.id}`)
        .send({
          configuration: {
            method: 'FORM',
            loginUrl: `${APP}/login?token=${SECRET}`,
            requestBody: `u=alice&p=${SECRET}`,
          },
        })
        .expect(200);

      const logs = await entries(projectId);
      expect(logs.map(({ action }) => action)).toEqual([
        'AUTH_PROFILE_CREATED',
        'AUTH_PROFILE_CREDENTIALS_REPLACED',
        'AUTH_PROFILE_UPDATED',
      ]);
      expect(logs.every(({ resourceId }) => resourceId === sent.id)).toBe(true);
      expect(logs[0].metadata).toMatchObject({
        changes: { name: 'Customer', configuration: { method: 'AI_ASSISTED' } },
      });
      expect(JSON.stringify(logs)).not.toContain(SECRET);
      expect(JSON.stringify(logs[1].metadata)).not.toContain('alice');
    });

    it.each([
      ['configuration.loginUrl', { loginUrl: 'https://evil.example/login' }],
      ['configuration.loginUrl', { loginUrl: `${APP}/admin/login` }],
      ['configuration.loginUrl', { loginUrl: `${APP}/x/../admin?a=1` }],
      ['configuration.loginUrl', { loginUrl: `${APP}@evil.example/` }],
      ['configuration.loginUrl', { loginUrl: 'http://169.254.169.254/' }],
      ['verification.proofUrl', { proofUrl: 'https://evil.example/' }],
      ['verification.logoutUrl', { logoutUrl: 'https://evil.example/logout' }],
    ])('refuses %s outside the scope: %j', async (field, address) => {
      const { projectId, profiles } = await place();
      const part = field.split('.')[0] as 'configuration' | 'verification';
      const body = profileBody();
      const res = await owner.browser
        .post(profiles)
        .send({ ...body, [part]: { ...body[part], ...address } })
        .expect(400);
      expect(res.body).toMatchObject({ error: { details: [{ field }] } });
      const patch = { [part]: { ...body[part], ...address } };
      await owner.browser
        .patch(`${profiles}/${randomUUID()}`)
        .send(patch)
        .expect(400);
      expect(stub.calls).toEqual([]);
      expect(await entries(projectId)).toEqual([]);
    });

    it('accepts a logout address that the scope excludes', async () => {
      const { profiles } = await place();
      const { verification } = profileBody();
      await owner.browser
        .post(profiles)
        .send(
          profileBody({
            verification: { ...verification, logoutUrl: `${APP}/logout?all=1` },
          }),
        )
        .expect(201);
    });

    it('returns the refusals of the service, without an audit entry', async () => {
      const { projectId, profiles } = await place();
      stub.reply = () => ({
        status: 409,
        error: { code: 'CONFLICT', message: 'Same name.', details: null },
      });
      const res = await owner.browser
        .post(profiles)
        .send(profileBody())
        .expect(409);
      expect(res.body).toMatchObject({ error: { message: 'Same name.' } });
      expect(await entries(projectId)).toEqual([]);
    });

    it('keeps a failure entry when the service does not answer', async () => {
      const { projectId, profiles } = await place();
      stub.reply = () => ({
        status: 500,
        error: { code: 'X', message: SECRET },
      });
      const res = await owner.browser
        .post(`${profiles}/${randomUUID()}/disable`)
        .expect(503);
      expect(JSON.stringify(res.body)).not.toContain(SECRET);
      expect(await entries(projectId)).toMatchObject([
        { action: 'AUTH_PROFILE_DISABLED', outcome: 'FAILURE' },
      ]);
    });

    it('changes nothing in an archived target or project', async () => {
      const { target, projectId, profiles } = await place();
      await owner.browser.post(`${target}/archive`).expect(200);
      const archived = await owner.browser.post(profiles).send(profileBody());
      expect(codeOf(archived.body)).toBe('TARGET_ARCHIVED');
      await owner.browser.post(`${target}/unarchive`).expect(200);
      await admin.post(`${PROJECTS}/${projectId}/archive`).expect(200);
      const closed = await owner.browser.post(profiles).send(profileBody());
      expect(codeOf(closed.body)).toBe('PROJECT_ARCHIVED');
    });
  });

  describe('tests', () => {
    const ID = randomUUID();
    const answers = (profile: object = profileBody()) => {
      stub.reply = ({ method }) =>
        method === 'GET'
          ? { status: 200, data: profile }
          : { status: 202, data: { id: randomUUID(), status: 'QUEUED' } };
    };

    it('gives the service the approved origins and the end of the engagement', async () => {
      const engagementEndsAt = inDays(1);
      const { projectId, profiles } = await place({ engagementEndsAt });
      answers();
      await pentester.browser.post(`${profiles}/${ID}/tests`).expect(202);
      const call = stub.calls.at(-1);
      expect(call).toMatchObject({
        method: 'POST',
        body: { allowedOrigins: [APP], authorizedUntil: engagementEndsAt },
        claims: { projectId, actorId: pentester.user.id },
      });
      expect(await entries(projectId)).toMatchObject([
        { action: 'AUTH_TEST_STARTED', resourceId: ID, outcome: 'SUCCESS' },
      ]);
    });

    it('refuses a scope that is not approved', async () => {
      const { target, profiles } = await place();
      await owner.browser
        .patch(target)
        .send({ environment: 'PRODUCTION' })
        .expect(200);
      stub.calls.length = 0;
      const res = await owner.browser.post(`${profiles}/${ID}/tests`);
      expect(res.status).toBe(409);
      expect(codeOf(res.body)).toBe('TARGET_SCOPE_NOT_APPROVED');
      expect(stub.calls).toEqual([]);
    });

    it.each([
      ['UPCOMING', 1, 2],
      ['CLOSED', -2, -1],
    ])('refuses an engagement that is %s', async (status, start, end) => {
      const { projectId, profiles } = await place();
      await admin
        .patch(`${PROJECTS}/${projectId}`)
        .send({
          engagementStartsAt: inDays(start),
          engagementEndsAt: inDays(end),
        })
        .expect(200);
      stub.calls.length = 0;
      const res = await owner.browser.post(`${profiles}/${ID}/tests`);
      expect(res.body).toMatchObject({
        error: {
          code: 'ENGAGEMENT_NOT_OPEN',
          details: { engagementStatus: status },
        },
      });
      expect(stub.calls).toEqual([]);
    });

    it('checks the addresses again: the scope may have changed', async () => {
      const { profiles } = await place();
      const { verification } = profileBody();
      answers(
        profileBody({
          verification: { ...verification, proofUrl: `${APP}/admin` },
        }),
      );
      await owner.browser.post(`${profiles}/${ID}/tests`).expect(400);
      expect(stub.calls.map(({ method }) => method)).toEqual(['GET']);
    });

    it('cannot start while the scope is changing', async () => {
      const { target, targetId, profiles } = await place();
      answers();
      const [changed, started] = await Promise.all([
        owner.browser.patch(target).send({ environment: 'PRODUCTION' }),
        pentester.browser.post(`${profiles}/${ID}/tests`),
      ]);
      expect(changed.status).toBe(200);
      // Either it came first and is then cancelled, or it is refused.
      const calls = stub.calls.map(pathOf);
      const cancel = calls.indexOf(
        `POST /api/v1/auth-profiles/cancel-tests?targetId=${targetId}`,
      );
      const start = calls.findIndex((call) => call.includes(`/${ID}/tests?`));
      expect(cancel).toBeGreaterThanOrEqual(0);
      expect(start === -1 ? started.status : start < cancel).toBe(
        start === -1 ? 409 : true,
      );
    });
  });

  describe('life of the target and of the project', () => {
    const cancelled = () =>
      stub.calls.filter(({ path }) => path.includes('/cancel-tests'));

    it('stops the tests and the scans when what allowed them changes', async () => {
      const { target, targetId, projectId } = await place();
      const project = `${PROJECTS}/${projectId}`;
      const steps: [() => PromiseLike<unknown>, boolean][] = [
        [() => owner.browser.patch(target).send({ name: 'Renamed' }), false],
        [
          () => owner.browser.patch(target).send({ environment: 'QA' }),
          false, // Refused: not an environment.
        ],
        [
          () => owner.browser.patch(target).send({ environment: 'PRODUCTION' }),
          true,
        ],
        [() => owner.browser.post(`${target}/archive`), true],
        [() => owner.browser.post(`${target}/unarchive`), false],
        [() => admin.delete(target), true],
      ];
      for (const [step, stops] of steps) {
        stub.calls.length = 0;
        await step();
        expect(cancelled().map(({ path }) => path)).toEqual(
          stops
            ? [`/api/v1/auth-profiles/cancel-tests?targetId=${targetId}`]
            : [],
        );
      }
      const whole: [() => PromiseLike<unknown>, boolean][] = [
        [() => admin.patch(project).send({ description: 'x' }), false],
        [
          () => admin.patch(project).send({ engagementEndsAt: inDays(3) }),
          true,
        ],
        [() => admin.post(`${project}/archive`), true],
        [() => admin.delete(project), true],
      ];
      for (const [step, stops] of whole) {
        stub.calls.length = 0;
        await step();
        expect(cancelled()).toHaveLength(stops ? 1 : 0);
        expect(cancelled().every((c) => c.claims.projectId === projectId)).toBe(
          true,
        );
      }
    });

    it('still archives a target when the service is down', async () => {
      const { target } = await place();
      stub.reply = () => ({ status: 503 });
      await owner.browser.post(`${target}/archive`).expect(200);
    });

    it('erases the profiles and the scans with their target, or keeps both', async () => {
      const { target, targetId } = await place();
      await admin.delete(target).expect(200);
      stub.calls.length = 0;
      stub.reply = () => ({ status: 503 });
      const res = await admin.delete(`${target}/permanent`).expect(503);
      expect(codeOf(res.body)).toBe('AI_SERVICE_UNAVAILABLE');
      const where = { id: targetId };
      expect(await app.prisma.unscoped.target.count({ where })).toBe(1);

      stub.reply = () => ({ status: 200, data: { count: 2 } });
      await admin.delete(`${target}/permanent`).expect(200);
      // The service was asked twice: once down, once up.
      expect(new Set(stub.calls.map(pathOf))).toEqual(
        new Set([
          `DELETE /api/v1/scans?targetId=${targetId}`,
          `DELETE /api/v1/auth-profiles?targetId=${targetId}`,
        ]),
      );
      expect(await app.prisma.unscoped.target.count({ where })).toBe(0);
      const log = await app.prisma.unscoped.auditLog.findFirst({
        where: { resourceId: targetId, action: 'TARGET_PERMANENTLY_DELETED' },
      });
      expect(log?.metadata).toMatchObject({ authProfiles: 2, scans: 2 });
    });

    it('erases what the project has in the service, or keeps everything', async () => {
      const { projectId } = await place();
      const project = `${PROJECTS}/${projectId}`;
      await admin.delete(project).expect(200);
      stub.reply = () => ({ status: 503 });
      await admin.delete(`${project}/permanent`).expect(503);
      stub.calls.length = 0;
      stub.reply = () => ({ status: 200, data: { count: 3 } });
      await admin.delete(`${project}/permanent`).expect(200);
      expect(stub.calls.map(pathOf).sort()).toEqual([
        'DELETE /api/v1/agent-runs',
        'DELETE /api/v1/auth-profiles',
        'DELETE /api/v1/scans',
      ]);
      for (const { claims } of stub.calls) {
        expect(claims).toMatchObject({ projectId });
      }
      // The trail of a project outlives it.
      const logs = await app.prisma.unscoped.auditLog.findMany({
        where: { resourceId: projectId },
        orderBy: { createdAt: 'desc' },
      });
      expect(logs.length).toBeGreaterThan(1);
      expect(logs[0]).toMatchObject({
        action: 'PROJECT_PERMANENTLY_DELETED',
        metadata: { agentRuns: 3, authProfiles: 3, scans: 3 },
      });
    });
  });
});
