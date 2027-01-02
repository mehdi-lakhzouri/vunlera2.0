import { randomUUID } from 'node:crypto';
import type { User } from '../src/generated/prisma/client';
import {
  codeOf,
  dataOf,
  PASSWORD,
  TestApp,
  totpFrom,
} from './support/test-app';

const API = '/api/v1';
const AUTH = `${API}/auth`;
const ME = `${API}/users/me`;
const EVIL = 'https://evil.test';
const NEW_PASSWORD = 'Another-Horse-Battery-2';

type Browser = ReturnType<TestApp['browser']>;
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/**
 * Who may call each route. Written by hand on purpose: the first test fails
 * when a route is added, removed or renamed without a decision here.
 */
const PUBLIC = [
  'GET /health/live',
  'GET /health/ready',
  'POST /api/v1/invitations/accept',
  'POST /api/v1/invitations/preview',
];
const SCANS = '/api/v1/projects/{projectId}/targets/{targetId}/scans';
const EVERYONE = [
  'GET /api/v1/ai/summary',
  'GET /api/v1/findings',
  'GET /api/v1/findings/stats',
  'GET /api/v1/findings/{id}',
  'GET /api/v1/findings/{id}/evidence',
  'GET /api/v1/findings/{id}/guidance',
  'GET /api/v1/findings/{id}/occurrences',
  'GET /api/v1/findings/{findingId}/analyses',
  'GET /api/v1/findings/{findingId}/analyses/{id}',
  'GET /api/v1/findings/{findingId}/reviews',
  'GET /api/v1/notifications',
  'GET /api/v1/notifications/unread-count',
  'POST /api/v1/notifications/read-all',
  'POST /api/v1/notifications/{id}/read',
  'GET /api/v1/projects',
  'GET /api/v1/projects/{id}',
  'GET /api/v1/projects/{id}/members',
  'GET /api/v1/projects/{projectId}/targets',
  'GET /api/v1/projects/{projectId}/targets/{id}',
  'GET /api/v1/scan-options',
  'GET /api/v1/scans',
  `GET ${SCANS}`,
  `GET ${SCANS}/{id}`,
  `GET ${SCANS}/{id}/resources`,
  `GET ${SCANS}/{id}/site-tree`,
  `GET ${SCANS}/{id}/alerts`,
  'GET /api/v1/sessions',
  'DELETE /api/v1/sessions',
  'DELETE /api/v1/sessions/{id}',
  'POST /api/v1/sessions/current/reauthenticate',
  'GET /api/v1/users/me',
  'GET /api/v1/users/me/profile',
  'PATCH /api/v1/users/me/profile',
  'GET /api/v1/users/me/security',
  'GET /api/v1/zap/summary',
  'GET /api/v1/zap/rules',
  'GET /api/v1/zap/rules/stats',
  'GET /api/v1/zap/rules/sync-status',
  'GET /api/v1/zap/rules/{id}',
  'GET /api/v1/zap/policies',
  'GET /api/v1/zap/policies/stats',
  'GET /api/v1/zap/policies/sync-status',
  'GET /api/v1/zap/policies/{id}',
  'GET /api/v1/zap/policies/{id}/rules',
  'GET /api/v1/zap/policies/{id}/compatibility',
];
const AUTH_PROFILES =
  '/api/v1/projects/{projectId}/targets/{targetId}/auth-profiles';
/** The project decides the rest: see targets, auth-profiles, scans and finding-analyses. */
const NOT_VIEWER = [
  'POST /api/v1/findings/{findingId}/analyses',
  'POST /api/v1/findings/{findingId}/analyses/{id}/cancel',
  'POST /api/v1/findings/{findingId}/analyses/{id}/review',
  'POST /api/v1/findings/{findingId}/reviews',
  'POST /api/v1/findings/analyses',
  'POST /api/v1/findings/analyses/preview',
  'POST /api/v1/findings/analyses/cancel',
  'POST /api/v1/projects/{projectId}/targets',
  'PATCH /api/v1/projects/{projectId}/targets/{id}',
  'POST /api/v1/projects/{projectId}/targets/{id}/scope/approve',
  'POST /api/v1/projects/{projectId}/targets/{id}/archive',
  'POST /api/v1/projects/{projectId}/targets/{id}/unarchive',
  `GET ${AUTH_PROFILES}`,
  `POST ${AUTH_PROFILES}`,
  `GET ${AUTH_PROFILES}/capabilities`,
  `GET ${AUTH_PROFILES}/{id}`,
  `PATCH ${AUTH_PROFILES}/{id}`,
  `PUT ${AUTH_PROFILES}/{id}/credentials`,
  `POST ${AUTH_PROFILES}/{id}/duplicate`,
  `POST ${AUTH_PROFILES}/{id}/enable`,
  `POST ${AUTH_PROFILES}/{id}/disable`,
  `POST ${AUTH_PROFILES}/{id}/archive`,
  `POST ${AUTH_PROFILES}/{id}/unarchive`,
  `POST ${AUTH_PROFILES}/{id}/script/approve`,
  `POST ${AUTH_PROFILES}/{id}/tests`,
  `GET ${AUTH_PROFILES}/{id}/script`,
  `DELETE ${AUTH_PROFILES}/{id}/script`,
  `GET ${AUTH_PROFILES}/{id}/tests`,
  `GET ${AUTH_PROFILES}/{id}/tests/{testId}`,
  `POST ${AUTH_PROFILES}/{id}/tests/{testId}/cancel`,
  `POST ${SCANS}`,
  `POST ${SCANS}/preview`,
  `POST ${SCANS}/import`,
  `POST ${SCANS}/api-descriptions`,
  `PATCH ${SCANS}/{id}`,
  `POST ${SCANS}/{id}/validate`,
  `POST ${SCANS}/{id}/archive`,
  `POST ${SCANS}/{id}/start`,
  `POST ${SCANS}/{id}/cancel`,
];
const ADMIN_ONLY = [
  'GET /api/v1/ai/status',
  'GET /api/v1/ai/providers',
  'POST /api/v1/ai/providers',
  'PATCH /api/v1/ai/providers/{id}',
  'POST /api/v1/ai/providers/{id}/test',
  'POST /api/v1/ai/ollama',
  'POST /api/v1/ai/ollama/discover',
  'GET /api/v1/ai/models',
  'POST /api/v1/ai/models',
  'PATCH /api/v1/ai/models/{id}',
  'DELETE /api/v1/ai/models/{id}',
  'GET /api/v1/ai/profiles',
  'PUT /api/v1/ai/profiles/{name}',
  'GET /api/v1/ai/policy',
  'PATCH /api/v1/ai/policy',
  'GET /api/v1/ai/usage',
  'GET /api/v1/knowledge',
  'POST /api/v1/knowledge/sync',
  'GET /api/v1/agent-activity',
  'GET /api/v1/agent-activity/tracing',
  'GET /api/v1/agent-activity/{id}',
  'GET /api/v1/audit-logs',
  'GET /api/v1/audit-logs/{id}',
  'GET /api/v1/invitations',
  'POST /api/v1/invitations',
  'POST /api/v1/invitations/bulk',
  'GET /api/v1/invitations/{id}',
  'POST /api/v1/invitations/{id}/resend',
  'POST /api/v1/invitations/{id}/revoke',
  'POST /api/v1/projects',
  'PATCH /api/v1/projects/{id}',
  'DELETE /api/v1/projects/{id}',
  'POST /api/v1/projects/{id}/archive',
  'POST /api/v1/projects/{id}/unarchive',
  'POST /api/v1/projects/{id}/restore',
  'DELETE /api/v1/projects/{id}/permanent',
  'PUT /api/v1/projects/{id}/owner',
  'POST /api/v1/projects/{id}/members',
  'PATCH /api/v1/projects/{id}/members/{userId}',
  'DELETE /api/v1/projects/{id}/members/{userId}',
  'DELETE /api/v1/projects/{projectId}/targets/{id}',
  'POST /api/v1/projects/{projectId}/targets/{id}/restore',
  'DELETE /api/v1/projects/{projectId}/targets/{id}/permanent',
  `DELETE ${AUTH_PROFILES}/{id}`,
  `POST ${AUTH_PROFILES}/{id}/restore`,
  'GET /api/v1/security-policies',
  'PATCH /api/v1/security-policies/{role}',
  'GET /api/v1/users',
  'GET /api/v1/users/{id}',
  'PATCH /api/v1/users/{id}',
  'DELETE /api/v1/users/{id}',
  'PUT /api/v1/users/{id}/role',
  'POST /api/v1/users/{id}/suspend',
  'POST /api/v1/users/{id}/reactivate',
  'POST /api/v1/users/{id}/restore',
  'DELETE /api/v1/users/{id}/permanent',
  'POST /api/v1/users/{id}/password-reset',
  'POST /api/v1/users/{id}/mfa/reset',
  'GET /api/v1/users/{userId}/sessions',
  'DELETE /api/v1/users/{userId}/sessions',
  'DELETE /api/v1/users/{userId}/sessions/{id}',
  'GET /api/v1/zap/settings',
  'PUT /api/v1/zap/settings',
  'PUT /api/v1/zap/settings/api-key',
  'POST /api/v1/zap/enable',
  'POST /api/v1/zap/disable',
  'GET /api/v1/zap/callbacks',
  'PUT /api/v1/zap/callbacks',
  'GET /api/v1/zap/status',
  'POST /api/v1/zap/check',
  'GET /api/v1/zap/version',
  'GET /api/v1/zap/add-ons',
  'POST /api/v1/zap/add-ons/refresh',
  'POST /api/v1/zap/add-ons/install',
  'GET /api/v1/zap/capabilities',
  'POST /api/v1/zap/rules/sync',
  'POST /api/v1/zap/policies/sync',
];
/** Refused when the identity was last proven more than 15 minutes ago. */
const RECENT_SIGN_IN = [
  'POST /api/v1/ai/providers',
  'PATCH /api/v1/ai/providers/{id}',
  'POST /api/v1/ai/ollama',
  'POST /api/v1/ai/ollama/discover',
  'PATCH /api/v1/ai/policy',
  'DELETE /api/v1/projects/{id}/permanent',
  'DELETE /api/v1/projects/{projectId}/targets/{id}/permanent',
  `PUT ${AUTH_PROFILES}/{id}/credentials`,
  'PATCH /api/v1/security-policies/{role}',
  'PUT /api/v1/users/{id}/role',
  'DELETE /api/v1/users/{id}/permanent',
  'POST /api/v1/users/{id}/mfa/reset',
  'PUT /api/v1/zap/settings',
  'PUT /api/v1/zap/settings/api-key',
  'PUT /api/v1/zap/callbacks',
];
/** Open to a session whose second factor is still missing. */
const BEFORE_MFA = [
  'GET /api/v1/users/me',
  'POST /api/v1/sessions/current/reauthenticate',
];

describe('Security (e2e)', () => {
  let app: TestApp;
  let adminUser: User;
  let admin: Browser;

  beforeAll(async () => {
    app = await TestApp.start();
    adminUser = await app.createUser('ADMIN');
    admin = await app.signedInBrowser(adminUser);
  });
  afterAll(() => app.stop());

  /** Calls a route with unknown identifiers and an empty body. */
  const call = (browser: Browser, route: string) => {
    const [method, path] = route.split(' ');
    const req = browser[method.toLowerCase() as Method](
      path.replace(/\{\w+\}/g, () => randomUUID()),
    );
    return method === 'GET' ? req : req.send({});
  };

  /** The routes whose answer is not the expected refusal, with that answer. */
  const notRefused = async (
    browser: Browser,
    routes: string[],
    status: number,
    code: string,
  ): Promise<string[]> => {
    const wrong: string[] = [];
    for (const route of routes) {
      const res = await call(browser, route);
      if (res.status === status && codeOf(res.body) === code) continue;
      wrong.push(`${route}: ${res.status} ${codeOf(res.body)}`);
    }
    return wrong;
  };

  describe('access matrix', () => {
    it('covers every route', async () => {
      const res = await admin.get('/api/docs-json').expect(200);
      const { paths } = res.body as {
        paths: Record<string, Record<string, unknown>>;
      };
      const routes = Object.entries(paths).flatMap(([path, methods]) =>
        Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`),
      );
      // Better Auth's are listed in sessions.e2e-spec.ts.
      const ours = routes.filter((route) => !route.includes(`${AUTH}/`));
      expect(ours.sort()).toEqual(
        [...PUBLIC, ...EVERYONE, ...NOT_VIEWER, ...ADMIN_ONLY].sort(),
      );
    });

    it('asks anonymous callers to sign in', async () => {
      const routes = [...EVERYONE, ...NOT_VIEWER, ...ADMIN_ONLY];
      expect(
        await notRefused(app.browser(), routes, 401, 'UNAUTHORIZED'),
      ).toEqual([]);
      for (const route of PUBLIC) {
        expect((await call(app.browser(), route)).status).not.toBe(401);
      }
    });

    it.each(['PENTESTER', 'VIEWER'] as const)(
      'keeps %s out of administration',
      async (role) => {
        const browser = await app.signedInBrowser(await app.createUser(role));
        const [open, closed] =
          role === 'VIEWER'
            ? [EVERYONE, [...NOT_VIEWER, ...ADMIN_ONLY]]
            : [[...EVERYONE, ...NOT_VIEWER], ADMIN_ONLY];
        expect(await notRefused(browser, closed, 403, 'FORBIDDEN')).toEqual([]);
        for (const route of open) {
          expect([401, 403]).not.toContain((await call(browser, route)).status);
        }
      },
    );

    it('opens everything to ADMIN', async () => {
      for (const route of [...EVERYONE, ...NOT_VIEWER, ...ADMIN_ONLY]) {
        const { status } = await call(admin, route);
        expect([route, [401, 403, 500].includes(status)]).toEqual([
          route,
          false,
        ]);
      }
    });

    it('refuses every write from another origin', async () => {
      const foreign = await app.signedInBrowser(await app.createUser('ADMIN'));
      const writes = [...EVERYONE, ...NOT_VIEWER, ...ADMIN_ONLY].filter(
        (route) => !route.startsWith('GET'),
      );
      foreign.set('Origin', EVIL);
      expect(
        await notRefused(foreign, writes, 403, 'CSRF_ORIGIN_REJECTED'),
      ).toEqual([]);
    });

    it('protects the native routes in the same way', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      for (const path of ['/sign-out', '/change-password', '/change-email']) {
        await browser
          .post(AUTH + path)
          .set('Origin', EVIL)
          .send({})
          .expect(403);
      }
      await browser.get(ME).expect(200);
    });

    it('opens nothing before the second factor', async () => {
      const user = await app.createUser('ADMIN');
      const browser = app.browser();
      await app.signIn(browser, user.email).expect(200);
      const closed = [...EVERYONE, ...NOT_VIEWER, ...ADMIN_ONLY].filter(
        (route) => !BEFORE_MFA.includes(route),
      );
      expect(
        await notRefused(browser, closed, 403, 'MFA_ENROLLMENT_REQUIRED'),
      ).toEqual([]);
    });

    it('asks for a recent sign-in on critical routes only', async () => {
      const user = await app.createUser('ADMIN');
      const browser = await app.signedInBrowser(user);
      await app.ageSessions(user.id, 20);
      expect(
        await notRefused(browser, RECENT_SIGN_IN, 403, 'SESSION_NOT_FRESH'),
      ).toEqual([]);
      const others = [...EVERYONE, ...NOT_VIEWER, ...ADMIN_ONLY].filter(
        (route) => !RECENT_SIGN_IN.includes(route),
      );
      for (const route of others) {
        const res = await call(browser, route);
        expect([route, codeOf(res.body)]).not.toEqual([
          route,
          'SESSION_NOT_FRESH',
        ]);
      }
    });
  });

  describe('project isolation', () => {
    const create = async (visibility: 'PRIVATE' | 'INTERNAL') => {
      const name = `Isolation ${randomUUID()}`;
      const res = await admin
        .post(`${API}/projects`)
        .send({ name, visibility })
        .expect(201);
      const { id } = dataOf<{ id: string }>(res.body);
      return { name, url: `${API}/projects/${id}` };
    };

    it('follows membership from one request to the next', async () => {
      const user = await app.createUser('PENTESTER');
      const browser = await app.signedInBrowser(user);
      for (const [visibility, refused] of [
        ['PRIVATE', 404],
        ['INTERNAL', 403],
      ] as const) {
        const { url } = await create(visibility);
        const expectBoth = async (status: number) => {
          await browser.get(url).expect(status);
          await browser.get(`${url}/members`).expect(status);
        };
        await expectBoth(refused);
        await admin
          .post(`${url}/members`)
          .send({ members: [{ userId: user.id, role: 'VIEWER' }] })
          .expect(201);
        await expectBoth(200);
        await admin.delete(`${url}/members/${user.id}`).expect(200);
        await expectBoth(refused);
        await admin.put(`${url}/owner`).send({ ownerId: user.id }).expect(200);
        await expectBoth(200);
        await admin.delete(url).expect(200);
        await expectBoth(404);
      }
    });

    it('does not tell a PRIVATE project from an unknown one', async () => {
      const browser = await app.signedInBrowser(
        await app.createUser('PENTESTER'),
      );
      const { name, url } = await create('PRIVATE');
      const hidden = await browser.get(url).expect(404);
      const unknown = await browser
        .get(`${API}/projects/${randomUUID()}`)
        .expect(404);
      const errorOf = (body: unknown) => (body as { error: unknown }).error;
      expect(errorOf(hidden.body)).toEqual(errorOf(unknown.body));
      const found = await browser
        .get(`${API}/projects`)
        .query({ search: name })
        .expect(200);
      expect(dataOf(found.body)).toEqual([]);
    });
  });

  describe('privilege escalation', () => {
    it('ignores or refuses privileges sent by the client', async () => {
      const user = await app.createUser('VIEWER');
      const browser = app.browser().set({
        'X-User-Role': 'ADMIN',
        'X-User-Id': adminUser.id,
      });
      const extra = {
        role: 'ADMIN',
        userId: adminUser.id,
        banned: false,
        twoFactorEnabled: true,
        mfaVerified: true,
      };
      await browser
        .post(`${AUTH}/sign-in/email`)
        .send({ email: user.email, password: PASSWORD, ...extra })
        .expect(200);
      await browser.patch(`${ME}/profile`).send(extra).expect(400);
      await browser.post(`${AUTH}/change-password`).send({
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD,
        ...extra,
      });
      await browser.post(`${AUTH}/update-user`).send(extra).expect(404);

      const me = await browser.get(ME).expect(200);
      expect(dataOf(me.body)).toMatchObject({
        userId: user.id,
        role: 'VIEWER',
      });
      expect(
        await app.prisma.db.user.findUniqueOrThrow({ where: { id: user.id } }),
      ).toMatchObject({ role: 'VIEWER', twoFactorEnabled: false });
      await browser.get(`${API}/users`).expect(403);
    });

    it('never redirects to, or e-mails a link for, another site', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      for (const [path, body] of [
        ['/request-password-reset', { email: user.email, redirectTo: EVIL }],
        [
          '/sign-in/email',
          { email: user.email, password: PASSWORD, callbackURL: EVIL },
        ],
        [
          '/change-email',
          { newEmail: `${randomUUID()}@vunlera.test`, callbackURL: EVIL },
        ],
      ] as const) {
        await browser
          .post(AUTH + path)
          .send(body)
          .expect(403);
      }
      await browser
        .get(`${AUTH}/reset-password/x`)
        .query({ callbackURL: EVIL })
        .expect(403);
      expect(app.mails.filter(({ to }) => to === user.email)).toEqual([]);
    });
  });

  describe('session revocation', () => {
    /** The cookies of a sign-in, as a thief would copy them. */
    const copiedCookies = async (user: User): Promise<string[]> => {
      const res = await app.signIn(app.browser(), user.email).expect(200);
      return (res.get('Set-Cookie') ?? []).map((line) => line.split(';')[0]);
    };
    const statusWith = async (cookies: string[]) => {
      const jar = cookies.join('; ');
      const nest = await app.browser().get(ME).set('Cookie', jar);
      const native = await app
        .browser()
        .get(`${AUTH}/get-session`)
        .set('Cookie', jar);
      return [nest.status, native.body === null ? 'none' : 'open'];
    };

    it.each<[string, (id: string) => Promise<unknown>]>([
      [
        'a role change',
        (id) =>
          admin
            .put(`${API}/users/${id}/role`)
            .send({ role: 'PENTESTER' })
            .expect(200),
      ],
      [
        'a suspension',
        (id) =>
          admin
            .post(`${API}/users/${id}/suspend`)
            .send({ reason: 'Test' })
            .expect(200),
      ],
      ['a deletion', (id) => admin.delete(`${API}/users/${id}`).expect(200)],
      [
        'an MFA reset',
        (id) => admin.post(`${API}/users/${id}/mfa/reset`).expect(200),
      ],
      [
        'an ADMIN revocation',
        (id) => admin.delete(`${API}/users/${id}/sessions`).expect(200),
      ],
    ])('follows %s at once', async (_label, act) => {
      const user = await app.createUser('VIEWER');
      const cookies = await copiedCookies(user);
      expect(await statusWith(cookies)).toEqual([200, 'open']);
      await act(user.id);
      expect(await statusWith(cookies)).toEqual([401, 'none']);
    });

    it('makes a copied cookie useless after sign-out', async () => {
      const cookies = await copiedCookies(await app.createUser('VIEWER'));
      await app
        .browser()
        .post(`${AUTH}/sign-out`)
        .set('Cookie', cookies.join('; '))
        .send({})
        .expect(200);
      expect(await statusWith(cookies)).toEqual([401, 'none']);
    });

    it('accepts neither a forged cookie nor a session chosen before', async () => {
      const user = await app.createUser('VIEWER');
      const cookies = await copiedCookies(user);
      const [name, value] = cookies
        .find((cookie) => cookie.includes('session_token='))!
        .split('=');
      const [token] = decodeURIComponent(value).split('.');
      for (const forged of [
        token,
        `${token}.`,
        `${token}.${'A'.repeat(43)}=`,
      ]) {
        const cookie = `${name}=${encodeURIComponent(forged)}`;
        expect(await statusWith([cookie])).toEqual([401, 'none']);
      }
      const again = await app
        .signIn(app.browser().set('Cookie', cookies.join('; ')), user.email)
        .expect(200);
      expect(again.get('Set-Cookie')?.join()).not.toContain(
        encodeURIComponent(token),
      );
    });

    it('stays closed when a suspension meets a sign-in', async () => {
      const user = await app.createUser('VIEWER');
      const browsers = Array.from({ length: 5 }, () => app.browser());
      await Promise.all([
        ...browsers.map((browser) => app.signIn(browser, user.email)),
        admin
          .post(`${API}/users/${user.id}/suspend`)
          .send({ reason: 'Race' })
          .expect(200),
      ]);
      for (const browser of browsers) await browser.get(ME).expect(401);
    });
  });

  describe('guessing', () => {
    const count = (statuses: number[], wanted: number) =>
      statuses.filter((status) => status === wanted).length;

    it('checks five passwords at most, even all at once', async () => {
      const user = await app.createUser('VIEWER');
      const attempts = await Promise.all(
        Array.from({ length: 20 }, (_, index) =>
          app.signIn(app.browser(), user.email, `Wrong-Password-${index}`),
        ),
      );
      const statuses = attempts.map(({ status }) => status);
      expect([count(statuses, 401), count(statuses, 429)]).toEqual([5, 15]);
      await app.signIn(app.browser(), user.email).expect(429);

      const alerts = () =>
        app.prisma.unscoped.notification.count({
          where: { recipientId: user.id, type: 'ACCOUNT_LOCKED' },
        });
      await app.eventually(async () => (await alerts()) || null);
      expect(await alerts()).toBe(1);
    });

    it('does not count correct passwords', async () => {
      const user = await app.createUser('VIEWER');
      for (let round = 0; round < 2; round++) {
        for (let attempt = 0; attempt < 4; attempt++) {
          await app.signIn(app.browser(), user.email, 'Wrong').expect(401);
        }
        await app.signIn(app.browser(), user.email).expect(200);
      }
      // Right password, second factor never given.
      const careful = await app.createUser('VIEWER');
      await app.signInWithMfa(careful);
      for (let attempt = 0; attempt < 7; attempt++) {
        await app.signIn(app.browser(), careful.email).expect(200);
      }
    });

    it('counts passwords tried from an open session', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      const attempts: number[] = [];
      for (let attempt = 0; attempt < 6; attempt++) {
        const wrong = `Wrong-Password-${attempt}`;
        const { status } = await (attempt % 2
          ? browser.post(`${AUTH}/two-factor/enable`).send({ password: wrong })
          : browser.post(`${AUTH}/change-password`).send({
              currentPassword: wrong,
              newPassword: NEW_PASSWORD,
            }));
        attempts.push(status);
      }
      expect(attempts).toEqual([400, 400, 400, 400, 400, 429]);
      await app.signIn(app.browser(), user.email).expect(429);
      const actions = await app.auditActions(user.id);
      expect(
        actions.filter((action) => action === 'REAUTHENTICATION_FAILED'),
      ).toHaveLength(5);
      expect(actions).toContain('ACCOUNT_LOCKED');
    });

    it('is over for the owner once the password is reset', async () => {
      const user = await app.createUser('VIEWER');
      for (let attempt = 0; attempt < 5; attempt++) {
        await app.signIn(app.browser(), user.email, 'Wrong').expect(401);
      }
      await app
        .browser()
        .post(`${AUTH}/request-password-reset`)
        .send({ email: user.email })
        .expect(200);
      const mail = app.mails.findLast(
        ({ to, kind }) => to === user.email && kind === 'password-reset',
      )!;
      const token = /reset-password\/([^?\s]+)/.exec(mail.text)![1];
      // Two requests with one link: only one sets the password.
      const passwords = [NEW_PASSWORD, `${NEW_PASSWORD}-bis`];
      const results = await Promise.all(
        passwords.map((newPassword) =>
          app
            .browser()
            .post(`${AUTH}/reset-password`)
            .send({ token, newPassword }),
        ),
      );
      const statuses = results.map(({ status }) => status);
      expect([...statuses].sort()).toEqual([200, 400]);
      const winner = passwords[statuses.indexOf(200)];
      await app.signIn(app.browser(), user.email, winner).expect(200);
    });

    it('locks the second factor of an account, whatever the challenge', async () => {
      const user = await app.createUser('VIEWER');
      const { totpURI } = await app.signInWithMfa(user);
      const good = totpFrom(totpURI);
      const wrong = good === '000000' ? '000001' : '000000';
      for (let challenge = 0; challenge < 2; challenge++) {
        const browser = app.browser();
        await app.signIn(browser, user.email).expect(200);
        for (let attempt = 0; attempt < 5; attempt++) {
          await browser
            .post(`${AUTH}/two-factor/verify-totp`)
            .send({ code: wrong })
            .expect(401);
        }
      }
      const browser = app.browser();
      await app.signIn(browser, user.email).expect(200);
      await browser
        .post(`${AUTH}/two-factor/verify-totp`)
        .send({ code: totpFrom(totpURI, 1) })
        .expect(429);
    });

    describe('a code of the authenticator app works once', () => {
      const challenge = async (instance: TestApp, email: string) => {
        const browser = instance.browser();
        await instance.signIn(browser, email).expect(200);
        return (code: string) =>
          browser.post(`${AUTH}/two-factor/verify-totp`).send({ code });
      };

      it('at enrolment, sign-in and reauthentication', async () => {
        const user = await app.createUser('VIEWER');
        const { browser, totpURI } = await app.signInWithMfa(user);
        const confirm = (code: string) =>
          browser
            .post('/api/v1/sessions/current/reauthenticate')
            .send({ password: PASSWORD, code });
        const sent = await app.prisma.unscoped.session.count();

        // The enrolment has used the current code.
        const replay = await (
          await challenge(app, user.email)
        )(totpFrom(totpURI));
        expect(replay.status).toBe(401);
        expect(replay.body).toMatchObject({ code: 'TOTP_CODE_ALREADY_USED' });
        expect(replay.headers['set-cookie'] ?? '').not.toContain('session_');
        expect(await app.prisma.unscoped.session.count()).toBe(sent);
        await confirm(totpFrom(totpURI)).expect(403);

        const next = totpFrom(totpURI, 1);
        await confirm(next).expect(200);
        await confirm(next).expect(403);
        await (await challenge(app, user.email))(next).expect(401);
        expect(await app.auditActions(user.id)).toContain('REAUTHENTICATED');
      });

      it('when used at the same time on several instances', async () => {
        const other = await TestApp.start();
        try {
          const user = await app.createUser('VIEWER');
          const { totpURI } = await app.signInWithMfa(user);
          const challenges = [];
          for (const instance of [app, other, app, other, app, other]) {
            challenges.push(await challenge(instance, user.email));
          }
          const code = totpFrom(totpURI, 1);
          const results = await Promise.all(
            challenges.map((answer) => answer(code)),
          );
          const statuses = results.map(({ status }) => status);
          expect(count(statuses, 200)).toBe(1);
          expect(count(statuses, 401)).toBe(5);
        } finally {
          await other.stop();
        }
      });
    });

    it('accepts a recovery code once, even twice at once', async () => {
      const user = await app.createUser('VIEWER');
      const { browser } = await app.signInWithMfa(user);
      const res = await browser
        .post(`${AUTH}/two-factor/generate-backup-codes`)
        .send({ password: PASSWORD })
        .expect(200);
      const [code] = (res.body as { backupCodes: string[] }).backupCodes;
      const browsers = [app.browser(), app.browser()];
      for (const each of browsers) {
        await app.signIn(each, user.email).expect(200);
      }
      const statuses = await Promise.all(
        browsers.map((each) =>
          each
            .post(`${AUTH}/two-factor/verify-backup-code`)
            .send({ code })
            .then(({ status }) => status),
        ),
      );
      expect(count(statuses, 200)).toBe(1);
    });
  });
});
