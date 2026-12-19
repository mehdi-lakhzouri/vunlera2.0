import { randomUUID } from 'node:crypto';
import { RedisService } from '../src/core/redis/redis.service';
import type { User } from '../src/generated/prisma/client';
import { PASSWORD, TestApp, totpFrom } from './support/test-app';

const AUTH = '/api/v1/auth';

describe('Authentication (e2e)', () => {
  let app: TestApp;
  /** Keeps the platform administrable while other admins come and go. */
  let admin: Awaited<ReturnType<TestApp['signInWithMfa']>>['browser'];
  let adminUser: User;

  beforeAll(async () => {
    app = await TestApp.start();
    adminUser = await app.createUser('ADMIN');
    admin = (await app.signInWithMfa(adminUser)).browser;
  });
  afterAll(() => app.stop());

  const sessionsOf = (userId: string) =>
    app.prisma.unscoped.session.findMany({ where: { userId } });

  describe('sign-in', () => {
    it('refuses public registration', async () => {
      const email = `${randomUUID()}@vunlera.test`;
      const res = await app
        .browser()
        .post(`${AUTH}/sign-up/email`)
        .send({ email, password: PASSWORD, name: 'Intruder' });
      expect(res.status).toBe(400);
      const found = await app.prisma.unscoped.user.count({ where: { email } });
      expect(found).toBe(0);
    });

    it('opens an opaque session stored in Redis and PostgreSQL', async () => {
      const user = await app.createUser('VIEWER');
      const browser = app.browser();
      const res = await app.signIn(browser, user.email).expect(200);

      // Native Better Auth response, not our envelope.
      expect(res.body).toHaveProperty('token');
      expect(res.body).not.toHaveProperty('meta');
      const cookie = res
        .get('Set-Cookie')
        ?.find((value) => value.startsWith('vunlera.session_token='));
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);

      const [session] = await sessionsOf(user.id);
      const cached = await app.nest
        .get(RedisService)
        .client.get(`vunlera:auth:${session.token}`);
      expect(cached).not.toBeNull();

      const me = await browser.get('/api/v1/users/me').expect(200);
      expect(me.body).toMatchObject({
        data: { userId: user.id, role: 'VIEWER', mfaStatus: 'satisfied' },
        error: null,
      });
      const stored = await app.prisma.db.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      expect(stored.lastLoginAt).not.toBeNull();
      expect(stored.lastLoginMethod).toBe('email');
      expect(await app.auditActions(user.id)).toEqual(['LOGIN_SUCCESS']);
    });

    it('locks an account after five failures, known or unknown', async () => {
      const user = await app.createUser('VIEWER');
      for (const email of [user.email, `${randomUUID()}@vunlera.test`]) {
        const browser = app.browser();
        for (let i = 0; i < 5; i++) {
          await app.signIn(browser, email, 'Wrong-Password-123').expect(401);
        }
        // Even the right password is refused now.
        const res = await app.signIn(browser, email).expect(429);
        expect(res.body).toMatchObject({ code: 'ACCOUNT_TEMPORARILY_LOCKED' });
      }
      const locked = await app.prisma.unscoped.auditLog.findMany({
        where: { action: 'ACCOUNT_LOCKED' },
      });
      expect(locked).toHaveLength(2);
    });

    it('requires a verified e-mail address', async () => {
      const user = await app.createUser('VIEWER', { emailVerified: false });
      const browser = app.browser();
      await app.signIn(browser, user.email).expect(403);

      const mail = app.mails.find((m) => m.to === user.email);
      expect(mail?.kind).toBe('email-verification');
      const link = new URL(/http\S+/.exec(mail!.text)![0]);
      await browser.get(link.pathname + link.search);
      // Verifying must not sign the user in: that would skip MFA.
      await browser.get('/api/v1/users/me').expect(401);
      await app.signIn(browser, user.email).expect(200);
    });

    it('records the real client address, not X-Forwarded-For', async () => {
      const user = await app.createUser('VIEWER');
      await app
        .signIn(app.browser(), user.email)
        .set('X-Forwarded-For', '203.0.113.9')
        .set('X-Vunlera-Client-Ip', '203.0.113.9')
        .expect(200);
      const [session] = await sessionsOf(user.id);
      const log = await app.prisma.unscoped.auditLog.findFirstOrThrow({
        where: { actorId: user.id },
      });
      expect(session.ipAddress).not.toContain('203.0.113.9');
      expect(log.ipAddress).not.toContain('203.0.113.9');
    });
  });

  describe('multi-factor authentication', () => {
    it.each(['ADMIN', 'PENTESTER'] as const)(
      'blocks %s until a second factor is enrolled',
      async (role) => {
        const user = await app.createUser(role);
        const browser = app.browser();
        await app.signIn(browser, user.email).expect(200);

        const me = await browser.get('/api/v1/users/me').expect(200);
        expect(me.body).toMatchObject({
          data: { mfaStatus: 'enrollment_required' },
        });
        const nest = await browser.get('/api/v1/audit-logs').expect(403);
        expect(nest.body).toMatchObject({
          error: { code: 'MFA_ENROLLMENT_REQUIRED' },
        });
        // Better Auth's own routes do not go through the Nest guards.
        const native = await browser
          .get(`${AUTH}/admin/list-users`)
          .expect(403);
        expect(native.body).toMatchObject({ code: 'MFA_ENROLLMENT_REQUIRED' });
      },
    );

    it('asks for the code at sign-in and only then records a login', async () => {
      const user = await app.createUser('PENTESTER');
      const { totpURI } = await app.signInWithMfa(user);
      expect(await app.auditActions(user.id)).toEqual([
        'LOGIN_SUCCESS',
        'MFA_ENABLED',
      ]);

      const browser = app.browser();
      const res = await app.signIn(browser, user.email).expect(200);
      expect(res.body).toMatchObject({ twoFactorRedirect: true });
      await browser.get('/api/v1/users/me').expect(401);
      expect(await app.auditActions(user.id)).toHaveLength(2);

      await browser
        .post(`${AUTH}/two-factor/verify-totp`)
        .send({ code: '000000' })
        .expect(401);
      await browser
        .post(`${AUTH}/two-factor/verify-totp`)
        .send({ code: totpFrom(totpURI) })
        .expect(200);
      const me = await browser.get('/api/v1/users/me').expect(200);
      expect(me.body).toMatchObject({ data: { mfaStatus: 'satisfied' } });
      expect((await app.auditActions(user.id)).at(-1)).toBe('LOGIN_SUCCESS');
    });

    it('does not let a stolen password enrol a new factor', async () => {
      const user = await app.createUser('PENTESTER');
      await app.prisma.unscoped.passkey.create({
        data: {
          userId: user.id,
          publicKey: 'key',
          credentialID: randomUUID(),
          counter: 0,
          deviceType: 'singleDevice',
          backedUp: false,
        },
      });
      const thief = app.browser();
      await app.signIn(thief, user.email).expect(200);
      const me = await thief.get('/api/v1/users/me').expect(200);
      expect(me.body).toMatchObject({
        data: { mfaStatus: 'step_up_required' },
      });
      for (const call of [
        thief.post(`${AUTH}/two-factor/enable`).send({ password: PASSWORD }),
        thief.get(`${AUTH}/passkey/generate-register-options`),
      ]) {
        const res = await call;
        expect(res.status).toBe(403);
        expect(res.body).toMatchObject({ code: 'MFA_STEP_UP_REQUIRED' });
      }
    });

    it('keeps the second factor when the password changes', async () => {
      const user = await app.createUser('PENTESTER');
      const { browser } = await app.signInWithMfa(user);
      const other = await app.auth.auth.$context.then((ctx) =>
        ctx.internalAdapter.createSession(user.id),
      );
      await browser
        .post(`${AUTH}/change-password`)
        .send({ currentPassword: PASSWORD, newPassword: 'Another-Password-2' })
        .expect(200);
      const me = await browser.get('/api/v1/users/me').expect(200);
      expect(me.body).toMatchObject({ data: { mfaStatus: 'satisfied' } });
      const left = await sessionsOf(user.id);
      expect(left).toHaveLength(1);
      expect(left[0].token).not.toBe(other.token);
    });
  });

  describe('session limits', () => {
    it('applies the absolute lifetime of the role', async () => {
      const policy = await app.prisma.db.authenticationPolicy.findUniqueOrThrow(
        {
          where: { role: 'ADMIN' },
        },
      );
      const [session] = await sessionsOf(adminUser.id);
      const minutes =
        (session.expiresAt.getTime() - session.createdAt.getTime()) / 60_000;
      expect(minutes).toBeCloseTo(policy.sessionMaxMinutes, 0);
    });

    it('ends an idle session', async () => {
      const user = await app.createUser('VIEWER');
      const browser = app.browser();
      await app.signIn(browser, user.email).expect(200);
      const [session] = await sessionsOf(user.id);
      const { internalAdapter } = await app.auth.auth.$context;
      await internalAdapter.updateSession(session.token, {
        lastActiveAt: new Date(Date.now() - 61 * 60_000),
      });
      await browser.get('/api/v1/users/me').expect(401);
      expect(await sessionsOf(user.id)).toHaveLength(0);
      expect(await app.auditActions(user.id)).toContain('SESSION_TERMINATED');
    });

    it('survives the loss of the Redis copy', async () => {
      const user = await app.createUser('VIEWER');
      const browser = app.browser();
      await app.signIn(browser, user.email).expect(200);
      const [session] = await sessionsOf(user.id);
      await app.nest
        .get(RedisService)
        .client.del(`vunlera:auth:${session.token}`);
      await browser.get('/api/v1/users/me').expect(200);
    });
  });

  describe('password reset', () => {
    it('works once, ends every session and stores no readable token', async () => {
      const user = await app.createUser('VIEWER');
      const browser = app.browser();
      await app.signIn(browser, user.email).expect(200);
      await browser
        .post(`${AUTH}/request-password-reset`)
        .send({ email: user.email })
        .expect(200);

      const mail = app.mails.find(
        (m) => m.to === user.email && m.kind === 'password-reset',
      );
      const token = /reset-password\/([^?\s]+)/.exec(mail!.text)![1];
      const rows = await app.prisma.unscoped.verification.findMany();
      expect(JSON.stringify(rows)).not.toContain(token);

      const newPassword = 'Brand-New-Password-3';
      const reset = () =>
        browser.post(`${AUTH}/reset-password`).send({ token, newPassword });
      await reset().expect(200);
      await reset().expect(400);
      await browser.get('/api/v1/users/me').expect(401);
      await app.signIn(browser, user.email).expect(401);
      await app.signIn(browser, user.email, newPassword).expect(200);
      expect(await app.auditActions(user.id)).toContain('PASSWORD_RESET');
    });

    it('answers the same for an unknown address', async () => {
      const ask = (email: string) =>
        app.browser().post(`${AUTH}/request-password-reset`).send({ email });
      const user = await app.createUser('VIEWER');
      const known = await ask(user.email);
      const unknown = await ask(`${randomUUID()}@vunlera.test`);
      expect(unknown.status).toBe(known.status);
      expect(unknown.body).toEqual(known.body);
    });
  });

  describe('administration', () => {
    const post = (path: string, body: object) =>
      admin.post(`${AUTH}/admin/${path}`).send(body);

    it('suspends at once, records who did it, and reactivates', async () => {
      const user = await app.createUser('VIEWER');
      const browser = app.browser();
      await app.signIn(browser, user.email).expect(200);
      await post('ban-user', { userId: user.id, banReason: 'Left' }).expect(
        200,
      );
      await browser.get('/api/v1/users/me').expect(401);
      await app.signIn(browser, user.email).expect(403);

      const find = () =>
        app.prisma.db.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(await find()).toMatchObject({
        banned: true,
        banReason: 'Left',
        suspendedById: adminUser.id,
        suspendedAt: expect.any(Date) as Date,
      });
      await post('unban-user', { userId: user.id }).expect(200);
      expect(await find()).toMatchObject({
        banned: false,
        suspendedAt: null,
        suspendedById: null,
      });
      expect(await app.auditActions(user.id)).toEqual(
        expect.arrayContaining(['ACCOUNT_SUSPENDED', 'ACCOUNT_REACTIVATED']),
      );
    });

    it('ends the sessions of a user whose role changes', async () => {
      const user = await app.createUser('PENTESTER');
      const { browser } = await app.signInWithMfa(user);
      await post('set-role', { userId: user.id, role: 'VIEWER' }).expect(200);
      await browser.get('/api/v1/users/me').expect(401);
      expect(await sessionsOf(user.id)).toHaveLength(0);
      expect(await app.auditActions(user.id)).toContain('ROLE_CHANGED');
    });

    it.each([
      ['an unknown role', 'set-role', { role: 'OWNER' }],
      ['two roles', 'set-role', { role: ['ADMIN', 'VIEWER'] }],
      ['an MFA override', 'update-user', { data: { twoFactorEnabled: false } }],
      [
        'a role through update-user',
        'update-user',
        { data: { role: 'ADMIN' } },
      ],
    ])('refuses %s', async (_label, path, body) => {
      const user = await app.createUser('VIEWER');
      await post(path, { userId: user.id, ...body }).expect(400);
      const after = await app.prisma.db.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      expect(after.role).toBe('VIEWER');
    });

    it('answers 400 to a malformed identifier', async () => {
      await post('set-role', { userId: 'nope', role: 'VIEWER' }).expect(400);
    });

    it('does not expose removal or impersonation', async () => {
      const user = await app.createUser('VIEWER');
      await post('remove-user', { userId: user.id }).expect(404);
      await post('impersonate-user', { userId: user.id }).expect(404);
    });

    it('refuses other roles and audits the attempt', async () => {
      const user = await app.createUser('VIEWER');
      const browser = app.browser();
      await app.signIn(browser, user.email).expect(200);
      await browser
        .post(`${AUTH}/admin/set-role`)
        .send({ userId: user.id, role: 'ADMIN' })
        .expect(403);
      await browser.get('/api/v1/audit-logs').expect(403);
      const denied = (await app.auditActions(user.id)).filter(
        (action) => action === 'ACCESS_DENIED',
      );
      expect(denied).toHaveLength(2);
    });
  });
});
