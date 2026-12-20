import { randomUUID } from 'node:crypto';
import { RedisService } from '../src/core/redis/redis.service';
import type { Mail } from '../src/core/mail/mail.service';
import type { User } from '../src/generated/prisma/client';
import { ExpiredSessionsService } from '../src/modules/sessions/expired-sessions.service';
import { codeOf, dataOf, PASSWORD, TestApp } from './support/test-app';

const AUTH = '/api/v1/auth';
const SESSIONS = '/api/v1/sessions';
const ME = '/api/v1/users/me';

type Browser = ReturnType<TestApp['browser']>;
type SessionView = { id: string; current: boolean };

describe('Sessions and account recovery (e2e)', () => {
  let app: TestApp;
  let admin: Browser;
  let adminUser: User;

  beforeAll(async () => {
    app = await TestApp.start();
    adminUser = await app.createUser('ADMIN');
    admin = await app.signedInBrowser(adminUser);
  });
  afterAll(() => app.stop());

  const rows = (userId: string) =>
    app.prisma.unscoped.session.findMany({ where: { userId } });
  const list = async (browser: Browser, url = SESSIONS) =>
    dataOf<SessionView[]>((await browser.get(url).expect(200)).body);
  const pathOf = ({ text }: Mail) => {
    const link = new URL(/http\S+/.exec(text)![0]);
    return link.pathname + link.search;
  };
  const mailTo = (to: string, kind: string) =>
    app.eventually(() =>
      Promise.resolve(
        app.mails.findLast((mail) => mail.to === to && mail.kind === kind) ??
          null,
      ),
    );

  describe('own sessions', () => {
    it('are listed without their token, and ended one by one', async () => {
      const user = await app.createUser('VIEWER');
      const here = await app.signedInBrowser(user);
      const there = await app.signedInBrowser(user);
      const res = await here.get(SESSIONS).expect(200);
      const sessions = dataOf<SessionView[]>(res.body);
      expect(sessions).toHaveLength(2);
      expect(sessions.filter(({ current }) => current)).toHaveLength(1);
      for (const { token } of await rows(user.id)) {
        expect(res.text).not.toContain(token);
      }

      const other = sessions.find(({ current }) => !current)!;
      await here.delete(`${SESSIONS}/${other.id}`).expect(200);
      await there.get(ME).expect(401);
      await here.get(ME).expect(200);
      await here.delete(`${SESSIONS}/${other.id}`).expect(404);
      expect(await app.auditActions(user.id)).toContain('SESSION_REVOKED');
    });

    it('can all be ended except the current one', async () => {
      const user = await app.createUser('VIEWER');
      const [here, ...others] = [
        await app.signedInBrowser(user),
        await app.signedInBrowser(user),
        await app.signedInBrowser(user),
      ];
      const res = await here.delete(SESSIONS).expect(200);
      expect(dataOf(res.body)).toEqual({ revoked: 2 });
      for (const browser of others) await browser.get(ME).expect(401);
      expect(await list(here)).toMatchObject([{ current: true }]);
    });

    it('do not include those of others', async () => {
      const victim = await app.createUser('VIEWER');
      const victimBrowser = await app.signedInBrowser(victim);
      const [{ id }] = await rows(victim.id);
      const user = await app.createUser('PENTESTER');
      const browser = await app.signedInBrowser(user);
      const res = await browser.delete(`${SESSIONS}/${id}`).expect(404);
      expect(codeOf(res.body)).toBe('SESSION_NOT_FOUND');
      const url = `/api/v1/users/${victim.id}/sessions`;
      await browser.get(url).expect(403);
      await browser.delete(url).expect(403);
      await browser.delete(`${url}/${id}`).expect(403);
      await victimBrowser.get(ME).expect(200);
    });
  });

  it('lets an ADMIN list and end the sessions of a user', async () => {
    const user = await app.createUser('VIEWER');
    const browsers = [
      await app.signedInBrowser(user),
      await app.signedInBrowser(user),
    ];
    const url = `/api/v1/users/${user.id}/sessions`;
    const sessions = await list(admin, url);
    expect(sessions).toHaveLength(2);
    expect(sessions.some(({ current }) => current)).toBe(false);
    // The session must belong to the user of the URL.
    await admin
      .delete(`/api/v1/users/${adminUser.id}/sessions/${sessions[0].id}`)
      .expect(404);
    await admin.delete(`${url}/${sessions[0].id}`).expect(200);
    expect(await rows(user.id)).toHaveLength(1);
    const res = await admin.delete(url).expect(200);
    expect(dataOf(res.body)).toEqual({ revoked: 1 });
    for (const browser of browsers) await browser.get(ME).expect(401);
    await admin.get(`/api/v1/users/${randomUUID()}/sessions`).expect(404);
  });

  describe('limits', () => {
    it('refuses a session revoked in the database but still in Redis', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      const [{ id, token }] = await rows(user.id);
      await app.prisma.unscoped.session.delete({ where: { id } });
      const { client } = app.nest.get(RedisService);
      expect(await client.get(`vunlera:auth:${token}`)).not.toBeNull();
      await browser.get(ME).expect(401);
    });

    it('applies a shorter absolute limit to open sessions', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      await app.ageSessions(user.id, 90);
      await browser.get(ME).expect(200);
      const where = { role: 'VIEWER' as const };
      const { authenticationPolicy } = app.prisma.db;
      const before = await authenticationPolicy.findUniqueOrThrow({ where });
      await authenticationPolicy.update({
        where,
        data: { sessionMaxMinutes: 60, idleTimeoutMinutes: 60 },
      });
      try {
        expect(await list(admin, `/api/v1/users/${user.id}/sessions`)).toEqual(
          [],
        );
        await browser.get(ME).expect(401);
      } finally {
        await authenticationPolicy.update({ where, data: before });
      }
      const log = await app.prisma.unscoped.auditLog.findFirstOrThrow({
        where: { targetUserId: user.id, action: 'SESSION_TERMINATED' },
      });
      expect(log.metadata).toEqual({ reason: 'ABSOLUTE_TIMEOUT' });
    });

    it('removes expired sessions', async () => {
      const user = await app.createUser('VIEWER');
      await app.signedInBrowser(user);
      await app.signedInBrowser(user);
      const [{ id }] = await rows(user.id);
      await app.prisma.unscoped.session.update({
        where: { id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const purged = await app.nest.get(ExpiredSessionsService).purge();
      expect(purged).toBeGreaterThanOrEqual(1);
      expect(await rows(user.id)).toHaveLength(1);
    });
  });

  describe('e-mail change', () => {
    const change = (browser: Browser, newEmail: string) =>
      browser.post(`${AUTH}/change-email`).send({ newEmail });

    it('needs both addresses, then ends every session', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      const newEmail = `${randomUUID()}@vunlera.test`;
      await change(browser, newEmail).expect(200);

      const confirmation = pathOf(
        await mailTo(user.email, 'email-change-notice'),
      );
      const find = () =>
        app.prisma.db.user.findUniqueOrThrow({ where: { id: user.id } });
      await browser.get(confirmation);
      expect((await find()).email).toBe(user.email);
      const toNewAddress = await mailTo(newEmail, 'email-change-verify');
      expect(toNewAddress.html).toContain(user.email);
      const verification = pathOf(toNewAddress);
      await app.browser().get(verification);
      expect(await find()).toMatchObject({
        email: newEmail,
        emailVerified: true,
      });
      await browser.get(ME).expect(401);
      await app.signIn(browser, user.email).expect(401);
      await app.signIn(browser, newEmail).expect(200);
      // A used link does nothing more.
      await app.browser().get(verification);
      await browser.get(ME).expect(200);

      const log = await app.prisma.unscoped.auditLog.findFirstOrThrow({
        where: { targetUserId: user.id, action: 'EMAIL_CHANGED' },
      });
      expect(log.metadata).toEqual({
        changes: { email: { from: user.email, to: newEmail } },
      });
      // The previous address learns it, not only the new one.
      const notice = await mailTo(user.email, 'security-alert');
      expect(notice.subject).toContain('your e-mail address was changed');
    });

    it('does not reveal that an address is taken', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      const taken = await change(browser, adminUser.email).expect(200);
      const free = await change(browser, `${randomUUID()}@vunlera.test`).expect(
        200,
      );
      expect(taken.body).toEqual(free.body);
      expect(
        app.mails.some(
          ({ to, kind }) =>
            to === adminUser.email && kind.startsWith('email-change'),
        ),
      ).toBe(false);
    });

    it('needs a recent sign-in', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      await app.ageSessions(user.id, 20);
      const res = await change(browser, `${randomUUID()}@vunlera.test`);
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ code: 'SESSION_NOT_FRESH' });
    });
  });

  it('lets an ADMIN send a reset link without seeing it', async () => {
    const user = await app.createUser('VIEWER');
    const url = `/api/v1/users/${user.id}/password-reset`;
    const res = await admin.post(url).expect(200);
    expect(dataOf(res.body)).toBeNull();
    const mail = await mailTo(user.email, 'password-reset');

    // The link hands the token over to the page of the frontend.
    const redirect = await app.browser().get(pathOf(mail)).expect(302);
    const target = new URL(redirect.headers.location);
    expect(target.origin + target.pathname).toBe(
      'http://localhost:3000/reset-password',
    );
    const newPassword = 'Brand-New-Password-3';
    await app
      .browser()
      .post(`${AUTH}/reset-password`)
      .send({ token: target.searchParams.get('token'), newPassword })
      .expect(200);
    await app.signIn(app.browser(), user.email, PASSWORD).expect(401);
    await app.signIn(app.browser(), user.email, newPassword).expect(200);

    const requests = await app.prisma.unscoped.auditLog.findMany({
      where: { action: 'PASSWORD_RESET_REQUESTED', targetUserId: user.id },
    });
    expect(requests).toMatchObject([{ actorId: adminUser.id }]);

    await admin
      .post(`/api/v1/users/${user.id}/suspend`)
      .send({ reason: 'Left' })
      .expect(200);
    await admin.post(url).expect(409);
  });

  it('offers no native route outside the list', async () => {
    const native = Object.values(
      app.auth.auth.api as unknown as Record<
        string,
        { path?: string; options?: { method?: string | string[] } }
      >,
    );
    const offered = new Set<string>();
    for (const { path, options } of native) {
      if (!path) continue;
      const method = [options?.method ?? 'GET'].flat()[0].toLowerCase();
      const res = await admin[method as 'get' | 'post'](
        AUTH + path.replace(/:\w+/, 'x'),
      ).send(method === 'get' ? undefined : {});
      if (res.status !== 404) offered.add(path);
      if (path === '/sign-out')
        admin = await app.signedInBrowser(await app.createUser('ADMIN'));
    }
    expect([...offered].sort()).toEqual([
      '/change-email',
      '/change-password',
      '/error',
      '/get-session',
      '/ok',
      '/passkey/delete-passkey',
      '/passkey/generate-authenticate-options',
      '/passkey/generate-register-options',
      '/passkey/list-user-passkeys',
      '/passkey/update-passkey',
      '/passkey/verify-authentication',
      '/passkey/verify-registration',
      '/request-password-reset',
      '/reset-password',
      '/reset-password/:token',
      '/send-verification-email',
      '/sign-in/email',
      '/sign-out',
      '/two-factor/disable',
      '/two-factor/enable',
      '/two-factor/generate-backup-codes',
      '/two-factor/get-totp-uri',
      '/two-factor/verify-backup-code',
      '/two-factor/verify-totp',
      '/verify-email',
    ]);

    // Swagger documents the same ones.
    const docs = await app.browser().get('/api/docs-json').expect(200);
    const { paths, components } = docs.body as {
      paths: Record<string, object>;
      components: { schemas: Record<string, object> };
    };
    const documented = Object.keys(paths)
      .filter((path) => path.startsWith(`${AUTH}/`))
      .map((path) => path.slice(AUTH.length).replace(/\{(\w+)\}/g, ':$1'));
    expect(documented.sort()).toEqual([...offered].sort());
    const text = JSON.stringify(docs.body);
    for (const [, name] of text.matchAll(/#\/components\/schemas\/(\w+)/g)) {
      expect(components.schemas).toHaveProperty(name);
    }
    expect(text).not.toContain('"null"');
    expect(text).not.toContain('bearerAuth');
  });
});
