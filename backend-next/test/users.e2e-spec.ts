import { randomUUID } from 'node:crypto';
import type { User } from '../src/generated/prisma/client';
import { codeOf, dataOf, TestApp } from './support/test-app';

const URL_ = '/api/v1/users';

type Browser = ReturnType<TestApp['browser']>;

describe('User management (e2e)', () => {
  let app: TestApp;
  let admin: Browser;
  let adminUser: User;

  beforeAll(async () => {
    app = await TestApp.start();
    adminUser = await app.createUser('ADMIN');
    admin = await app.signedInBrowser(adminUser);
  });
  afterAll(() => app.stop());

  const find = (id: string) =>
    app.prisma.unscoped.user.findUniqueOrThrow({ where: { id } });
  const setRole = (id: string, role: unknown, browser = admin) =>
    browser.put(`${URL_}/${id}/role`).send({ role });
  const suspend = (id: string, body: object = { reason: 'Left' }) =>
    admin.post(`${URL_}/${id}/suspend`).send(body);

  describe('listing', () => {
    it('searches, filters, sorts and paginates', async () => {
      const mark = randomUUID().slice(0, 8);
      const make = (name: string, data: object = {}) =>
        app.createUser('VIEWER', { name: `${mark} ${name}`, ...data });
      const a = await make('a', { role: 'PENTESTER', twoFactorEnabled: true });
      const b = await make('b', { banned: true });
      const c = await make('c', {
        banned: true,
        banExpires: new Date(Date.now() - 1000),
        lastLoginAt: new Date(),
      });
      const d = await make('d', { deletedAt: new Date() });

      const ids = async (query = '') => {
        const res = await admin
          .get(`${URL_}?search=${mark.toUpperCase()}&sortBy=name${query}`)
          .expect(200);
        return dataOf<{ id: string }[]>(res.body).map((user) => user.id);
      };
      expect(await ids('&sortOrder=asc')).toEqual([a.id, b.id, c.id]);
      expect(await ids('&sortOrder=desc&limit=2&page=2')).toEqual([a.id]);
      expect(await ids('&role=PENTESTER')).toEqual([a.id]);
      expect(await ids('&mfaEnabled=true')).toEqual([a.id]);
      expect(await ids('&mfaEnabled=false&sortOrder=asc')).toEqual([
        b.id,
        c.id,
      ]);
      expect(await ids('&status=SUSPENDED')).toEqual([b.id]);
      // A suspension that is over no longer counts.
      expect(await ids('&status=ACTIVE&sortOrder=asc')).toEqual([a.id, c.id]);
      expect(await ids('&status=DELETED')).toEqual([d.id]);

      const byLogin = await admin
        .get(`${URL_}?search=${mark}&sortBy=lastLoginAt&sortOrder=desc`)
        .expect(200);
      expect(dataOf<{ id: string }[]>(byLogin.body)[0].id).toBe(c.id);
      await admin.get(`${URL_}?sortBy=banReason`).expect(400);
    });

    it('shows an account, deleted or not, without secrets', async () => {
      const user = await app.createUser('PENTESTER');
      await app.signInWithMfa(user);
      const res = await admin.get(`${URL_}/${user.id}`).expect(200);
      expect(dataOf(res.body)).toMatchObject({
        id: user.id,
        status: 'ACTIVE',
        mfaEnabled: true,
        suspension: null,
        deletion: null,
        ownedProjectCount: 0,
      });
      expect(res.text).not.toMatch(/password|secret|token|backup/i);

      await admin.delete(`${URL_}/${user.id}`).expect(200);
      const deleted = await admin.get(`${URL_}/${user.id}`).expect(200);
      expect(dataOf(deleted.body)).toMatchObject({
        status: 'DELETED',
        deletion: { by: { id: adminUser.id } },
      });
      await admin.get(`${URL_}/${randomUUID()}`).expect(404);
      await admin.get(`${URL_}/nope`).expect(400);
    });
  });

  describe('profiles', () => {
    it('lets users edit their own, and nothing else', async () => {
      const user = await app.createUser('VIEWER', {
        firstName: 'Ada',
        lastName: 'Byron',
      });
      const browser = await app.signedInBrowser(user);
      const url = `${URL_}/me/profile`;
      const res = await browser
        .patch(url)
        .send({ lastName: ' Lovelace ', phone: '+33612345678' })
        .expect(200);
      expect(dataOf(res.body)).toMatchObject({
        firstName: 'Ada',
        name: 'Ada Lovelace',
        phone: '+33612345678',
      });
      const me = await browser.get(`${URL_}/me`).expect(200);
      expect(dataOf(me.body)).toMatchObject({ name: 'Ada Lovelace' });

      for (const body of [
        { role: 'ADMIN' },
        { email: 'x@vunlera.test' },
        { emailVerified: true },
        { banned: false },
      ]) {
        await browser.patch(url).send(body).expect(400);
      }
      expect(await find(user.id)).toMatchObject({
        role: 'VIEWER',
        email: user.email,
      });
      await browser.patch(url).send({ phone: null }).expect(200);
      expect((await find(user.id)).phone).toBeNull();
    });

    it('lets an ADMIN edit others, with what changed in the audit', async () => {
      const user = await app.createUser('VIEWER');
      const url = `${URL_}/${user.id}`;
      await admin.patch(url).send({ firstName: 'Grace' }).expect(200);
      await admin.patch(url).send({ firstName: 'Grace' }).expect(200);
      const logs = await app.prisma.unscoped.auditLog.findMany({
        where: { targetUserId: user.id, action: 'ACCOUNT_UPDATED' },
      });
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        actorId: adminUser.id,
        metadata: { changes: { firstName: { from: null, to: 'Grace' } } },
      });
    });
  });

  describe('roles', () => {
    it('changes the role, ends the sessions, audits and notifies', async () => {
      const user = await app.createUser('PENTESTER');
      const browser = await app.signedInBrowser(user);
      const res = await setRole(user.id, 'VIEWER').expect(200);
      expect(dataOf(res.body)).toMatchObject({ role: 'VIEWER' });
      await browser.get(`${URL_}/me`).expect(401);
      const where = { userId: user.id };
      expect(await app.prisma.unscoped.session.count({ where })).toBe(0);
      expect(await app.auditActions(user.id)).toContain('ROLE_CHANGED');
      const notification =
        await app.prisma.unscoped.notification.findFirstOrThrow({
          where: { recipientId: user.id, type: 'ROLE_CHANGED' },
        });
      expect(notification.actorId).toBe(adminUser.id);
    });

    it('keeps projects consistent with a VIEWER', async () => {
      const user = await app.createUser('PENTESTER');
      const project = (ownerId: string) =>
        app.prisma.db.project.create({
          data: { name: 'P', slug: randomUUID(), ownerId },
        });
      const joined = await project(adminUser.id);
      const owned = await project(user.id);
      await app.prisma.db.projectMember.create({
        data: { projectId: joined.id, userId: user.id, role: 'PENTESTER' },
      });
      const member = () =>
        app.prisma.db.projectMember.findFirstOrThrow({
          where: { userId: user.id },
        });

      const refused = await setRole(user.id, 'VIEWER').expect(409);
      expect(codeOf(refused.body)).toBe('USER_OWNS_PROJECTS');
      expect((await member()).role).toBe('PENTESTER');
      expect((await find(user.id)).role).toBe('PENTESTER');

      await admin
        .put(`/api/v1/projects/${owned.id}/owner`)
        .send({ ownerId: adminUser.id })
        .expect(200);
      await setRole(user.id, 'VIEWER').expect(200);
      expect((await member()).role).toBe('VIEWER');
      expect(await app.auditActions(user.id)).toContain(
        'PROJECT_MEMBER_ROLE_CHANGED',
      );
    });

    it('accepts exactly one of the three roles', async () => {
      const user = await app.createUser('VIEWER');
      for (const role of ['OWNER', ['ADMIN', 'VIEWER'], 'ADMIN,VIEWER', null]) {
        await setRole(user.id, role).expect(400);
      }
      expect((await find(user.id)).role).toBe('VIEWER');
    });

    it('needs a recent sign-in', async () => {
      const user = await app.createUser('ADMIN');
      const browser = await app.signedInBrowser(user);
      await app.ageSessions(user.id, 20);
      const res = await setRole(adminUser.id, 'VIEWER', browser).expect(403);
      expect(codeOf(res.body)).toBe('SESSION_NOT_FRESH');
      await admin.delete(`${URL_}/${user.id}`).expect(200);
    });
  });

  describe('suspension', () => {
    it('blocks at once, says why to ADMIN, and can be lifted', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      const res = await suspend(user.id).expect(200);
      expect(dataOf(res.body)).toMatchObject({
        status: 'SUSPENDED',
        suspension: {
          reason: 'Left',
          expiresAt: null,
          by: { id: adminUser.id },
        },
      });
      await browser.get(`${URL_}/me`).expect(401);
      const signIn = await app.signIn(browser, user.email).expect(403);
      expect(signIn.text).not.toContain('Left');
      expect(codeOf((await suspend(user.id).expect(409)).body)).toBe(
        'USER_ALREADY_SUSPENDED',
      );

      const lifted = await admin
        .post(`${URL_}/${user.id}/reactivate`)
        .expect(200);
      expect(dataOf(lifted.body)).toMatchObject({
        status: 'ACTIVE',
        suspension: null,
      });
      expect(await find(user.id)).toMatchObject({
        banReason: null,
        suspendedAt: null,
        suspendedById: null,
      });
      await app.signIn(browser, user.email).expect(200);
      const again = await admin
        .post(`${URL_}/${user.id}/reactivate`)
        .expect(409);
      expect(codeOf(again.body)).toBe('USER_NOT_SUSPENDED');
      expect(await app.auditActions(user.id)).toEqual(
        expect.arrayContaining(['ACCOUNT_SUSPENDED', 'ACCOUNT_REACTIVATED']),
      );
    });

    it('ends by itself', async () => {
      const user = await app.createUser('VIEWER');
      const expiresAt = new Date(Date.now() + 1_500).toISOString();
      await suspend(user.id, { reason: 'Pause', expiresAt }).expect(200);
      const browser = app.browser();
      await app.signIn(browser, user.email).expect(403);
      await app.eventually(async () =>
        (await app.signIn(browser, user.email)).status === 200 ? true : null,
      );
      expect(await find(user.id)).toMatchObject({
        banned: false,
        suspendedAt: null,
      });
    });
  });

  describe('protection', () => {
    it('refuses to act on oneself', async () => {
      for (const call of [
        setRole(adminUser.id, 'VIEWER'),
        suspend(adminUser.id),
      ])
        expect(codeOf((await call.expect(409)).body)).toBe(
          'CANNOT_MODIFY_SELF',
        );
    });

    it('keeps one ADMIN when two demote or suspend each other', async () => {
      const [first, second] = [
        await app.createUser('ADMIN'),
        await app.createUser('ADMIN'),
      ];
      const browsers = [
        await app.signedInBrowser(first),
        await app.signedInBrowser(second),
      ];
      const ids = [first.id, second.id];
      await app.prisma.unscoped.user.updateMany({
        where: { role: 'ADMIN', id: { notIn: ids } },
        data: { role: 'VIEWER' },
      });
      const results = await Promise.all([
        setRole(second.id, 'VIEWER', browsers[0]),
        browsers[1]
          .post(`${URL_}/${first.id}/suspend`)
          .send({ reason: 'Race' }),
      ]);
      const left = await app.prisma.db.user.count({
        where: { role: 'ADMIN', banned: false },
      });
      await app.prisma.unscoped.user.update({
        where: { id: adminUser.id },
        data: { role: 'ADMIN' },
      });

      expect(left).toBe(1);
      const statuses = results.map((res) => res.status).sort();
      expect(statuses[0]).toBe(200);
      // Refused by the database, or already signed out by the winner.
      expect([401, 403, 409]).toContain(statuses[1]);
    });

    it('is closed to the other roles, and audits the attempts', async () => {
      const target = await app.createUser('VIEWER');
      for (const role of ['PENTESTER', 'VIEWER'] as const) {
        const user = await app.createUser(role);
        const browser = await app.signedInBrowser(user);
        const url = `${URL_}/${target.id}`;
        const calls = [
          browser.get(URL_),
          browser.get(url),
          browser.patch(url).send({ firstName: 'X' }),
          setRole(user.id, 'ADMIN', browser),
          browser.post(`${url}/suspend`).send({ reason: 'X' }),
          browser.post(`${url}/reactivate`),
          browser.delete(url),
          browser.post(`${url}/restore`),
          browser.delete(`${url}/permanent`),
        ];
        for (const call of calls) {
          expect(codeOf((await call.expect(403)).body)).toBe('FORBIDDEN');
        }
        const denied = (await app.auditActions(user.id)).filter(
          (action) => action === 'ACCESS_DENIED',
        );
        expect(denied).toHaveLength(calls.length);
        expect((await find(user.id)).role).toBe(role);
      }
    });

    it('exposes none of the native routes it replaces', async () => {
      const user = await app.createUser('VIEWER');
      for (const path of [
        'admin/set-role',
        'admin/ban-user',
        'admin/update-user',
        'admin/set-user-password',
        'admin/remove-user',
        'admin/impersonate-user',
        'admin/create-user',
        'update-user',
      ]) {
        await admin
          .post(`/api/v1/auth/${path}`)
          .send({ userId: user.id, role: 'ADMIN', name: 'X' })
          .expect(404);
      }
      await admin.get('/api/v1/auth/admin/list-users').expect(404);
    });
  });
});
