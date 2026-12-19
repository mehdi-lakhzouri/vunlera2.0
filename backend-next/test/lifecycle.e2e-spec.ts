import { randomUUID } from 'node:crypto';
import { restore, softDelete } from '../src/core/prisma/soft-delete';
import type { User } from '../src/generated/prisma/client';
import { ProjectAccessService } from '../src/modules/project-access/project-access.service';
import { TestApp } from './support/test-app';

describe('Data lifecycle and integrity (e2e)', () => {
  let app: TestApp;
  let admin: Awaited<ReturnType<TestApp['signInWithMfa']>>['browser'];
  let adminUser: User;

  beforeAll(async () => {
    app = await TestApp.start();
    adminUser = await app.createUser('ADMIN');
    admin = (await app.signInWithMfa(adminUser)).browser;
  });
  afterAll(() => app.stop());

  const createProject = (ownerId: string, slug = randomUUID()) =>
    app.prisma.db.project.create({
      data: { name: 'Project', slug, ownerId, tags: ['web'] },
    });

  const errorCode = (body: unknown) =>
    (body as { error: { code: string } | null }).error?.code;

  describe('users', () => {
    it('goes through soft delete, restore and permanent delete', async () => {
      const user = await app.createUser('VIEWER');
      const url = `/api/v1/users/${user.id}`;
      const browser = app.browser();
      await app.signIn(browser, user.email).expect(200);

      const early = await admin.delete(`${url}/permanent`).expect(409);
      expect(errorCode(early.body)).toBe('NOT_SOFT_DELETED');

      const deleted = await admin.delete(url).expect(200);
      expect(deleted.body).toMatchObject({ data: null, error: null });
      await browser.get('/api/v1/users/me').expect(401);
      await app.signIn(browser, user.email).expect(401);
      const where = { id: user.id };
      expect(await app.prisma.db.user.findUnique({ where })).toBeNull();
      expect(
        await app.prisma.unscoped.user.findUnique({ where }),
      ).toMatchObject({ deletedById: adminUser.id });
      await admin.delete(url).expect(404);

      await admin.post(`${url}/restore`).expect(200);
      await app.signIn(browser, user.email).expect(200);

      await admin.delete(url).expect(200);
      await admin.delete(`${url}/permanent`).expect(200);
      expect(await app.prisma.unscoped.user.findUnique({ where })).toBeNull();
      expect(
        await app.prisma.unscoped.account.count({ where: { userId: user.id } }),
      ).toBe(0);
      // The trail outlives the account.
      expect(await app.auditActions(user.id)).toEqual([
        'LOGIN_SUCCESS',
        'ACCOUNT_DELETED',
        'ACCOUNT_RESTORED',
        'LOGIN_SUCCESS',
        'ACCOUNT_DELETED',
        'ACCOUNT_PERMANENTLY_DELETED',
      ]);
    });

    it('does not remove a project owner, and audits nothing', async () => {
      const owner = await app.createUser('PENTESTER');
      await createProject(owner.id);
      await admin.delete(`/api/v1/users/${owner.id}`).expect(200);
      const res = await admin
        .delete(`/api/v1/users/${owner.id}/permanent`)
        .expect(409);
      expect(errorCode(res.body)).toBe('RESOURCE_IN_USE');
      expect(await app.auditActions(owner.id)).toEqual(['ACCOUNT_DELETED']);
    });

    it('requires a recent sign-in for permanent deletion', async () => {
      const second = await app.createUser('ADMIN');
      const { browser } = await app.signInWithMfa(second);
      const session = await app.prisma.unscoped.session.findFirstOrThrow({
        where: { userId: second.id },
      });
      const { internalAdapter } = await app.auth.auth.$context;
      await internalAdapter.deleteSession(session.token);
      const createdAt = new Date(Date.now() - 20 * 60_000);
      await app.prisma.unscoped.session.create({
        data: { ...session, createdAt },
      });
      const res = await browser
        .delete(`/api/v1/users/${randomUUID()}/permanent`)
        .expect(403);
      expect(errorCode(res.body)).toBe('SESSION_NOT_FRESH');
      await admin.delete(`/api/v1/users/${second.id}`).expect(200);
    });

    it('is closed to other roles, other origins and oneself', async () => {
      const viewer = await app.createUser('VIEWER');
      const browser = app.browser();
      await app.signIn(browser, viewer.email).expect(200);
      const target = `/api/v1/users/${adminUser.id}`;
      const forbidden = await browser.delete(target).expect(403);
      expect(errorCode(forbidden.body)).toBe('FORBIDDEN');

      const csrf = await admin
        .delete(`/api/v1/users/${viewer.id}`)
        .set('Origin', 'https://evil.test')
        .expect(403);
      expect(errorCode(csrf.body)).toBe('CSRF_ORIGIN_REJECTED');

      const self = await admin.delete(target).expect(409);
      expect(errorCode(self.body)).toBe('CANNOT_DELETE_SELF');
    });
  });

  describe('last administrator', () => {
    beforeAll(async () => {
      // Other suites leave administrators in the shared database.
      await app.prisma.unscoped.user.updateMany({
        where: { role: 'ADMIN', id: { not: adminUser.id } },
        data: { role: 'VIEWER' },
      });
    });

    it('cannot be demoted or suspended through the API', async () => {
      const res = await admin
        .post('/api/v1/auth/admin/set-role')
        .send({ userId: adminUser.id, role: 'VIEWER' })
        .expect(409);
      expect(res.body).toMatchObject({ code: 'LAST_ADMIN_PROTECTED' });
    });

    it('survives two administrators removing each other at once', async () => {
      const other = await app.createUser('ADMIN');
      const demote = (id: string) =>
        app.prisma.unscoped.$transaction(async (tx) => {
          await tx.user.update({ where: { id }, data: { role: 'VIEWER' } });
          // Keeps both transactions open at the same time.
          await tx.$queryRaw`SELECT 1 FROM pg_sleep(0.3)`;
        });
      const results = await Promise.allSettled([
        demote(adminUser.id),
        demote(other.id),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
      const admins = await app.prisma.db.user.findMany({
        where: { role: 'ADMIN', banned: false },
      });
      expect(admins).toHaveLength(1);
      const refused = results.find((r) => r.status === 'rejected');
      expect(String(refused?.reason)).toContain('LAST_ADMIN_PROTECTED');

      // Restore the starting point for the other tests.
      for (const [id, role] of [
        [adminUser.id, 'ADMIN'],
        [other.id, 'VIEWER'],
      ] as const) {
        await app.prisma.unscoped.user.update({
          where: { id },
          data: { role },
        });
      }
    });
  });

  describe('soft-delete convention', () => {
    it('hides deleted rows from every standard read and update', async () => {
      const project = await createProject(adminUser.id);
      const where = { id: project.id };
      const { db } = app.prisma;
      await db.project.update({ where, data: softDelete(adminUser.id) });

      expect(await db.project.findUnique({ where })).toBeNull();
      expect(await db.project.findFirst({ where })).toBeNull();
      expect(await db.project.findMany({ where })).toEqual([]);
      expect(await db.project.count({ where })).toBe(0);
      await expect(
        db.project.update({ where, data: { name: 'x' } }),
      ).rejects.toMatchObject({ code: 'P2025' });

      await app.prisma.unscoped.project.update({ where, data: restore() });
      expect(await db.project.findUnique({ where })).not.toBeNull();
    });

    it('blocks hard deletes on the default client', async () => {
      const project = await createProject(adminUser.id);
      await expect(
        (async () =>
          app.prisma.db.project.delete({ where: { id: project.id } }))(),
      ).rejects.toThrow(/hard delete/);
    });

    it('frees a project slug once the project is deleted', async () => {
      const slug = randomUUID();
      const first = await createProject(adminUser.id, slug);
      await expect(createProject(adminUser.id, slug)).rejects.toMatchObject({
        code: 'P2002',
      });
      await app.prisma.db.project.update({
        where: { id: first.id },
        data: softDelete(adminUser.id),
      });
      await expect(createProject(adminUser.id, slug)).resolves.toBeDefined();
    });
  });

  describe('database rules', () => {
    it('keeps the audit log append-only', async () => {
      const { unscoped } = app.prisma;
      const { id } = await unscoped.auditLog.findFirstOrThrow();
      await expect(
        unscoped.auditLog.update({ where: { id }, data: { action: 'X' } }),
      ).rejects.toThrow(/AUDIT_LOG_APPEND_ONLY/);
      await expect(unscoped.auditLog.delete({ where: { id } })).rejects.toThrow(
        /AUDIT_LOG_APPEND_ONLY/,
      );
      await expect(unscoped.$executeRaw`TRUNCATE audit_logs`).rejects.toThrow(
        /AUDIT_LOG_APPEND_ONLY/,
      );
    });

    it('needs an invitation project and its role together', async () => {
      const project = await createProject(adminUser.id);
      const invite = (data: object) =>
        app.prisma.db.userInvitation.create({
          data: {
            email: `${randomUUID()}@vunlera.test`,
            tokenHash: randomUUID(),
            expiresAt: new Date(Date.now() + 86_400_000),
            invitedById: adminUser.id,
            ...data,
          },
        });
      await expect(invite({ projectId: project.id })).rejects.toThrow();
      await expect(invite({ projectRole: 'VIEWER' })).rejects.toThrow();
      await expect(invite({})).resolves.toBeDefined();
      await expect(
        invite({ projectId: project.id, projectRole: 'PENTESTER' }),
      ).resolves.toBeDefined();
    });

    it('allows one pending invitation per address', async () => {
      const email = `${randomUUID()}@vunlera.test`;
      const invite = () =>
        app.prisma.db.userInvitation.create({
          data: { email, tokenHash: randomUUID(), expiresAt: new Date() },
        });
      const first = await invite();
      await expect(invite()).rejects.toMatchObject({ code: 'P2002' });
      await app.prisma.db.userInvitation.update({
        where: { id: first.id },
        data: { status: 'REVOKED', revokedAt: new Date() },
      });
      await expect(invite()).resolves.toBeDefined();
    });
  });

  describe('project access', () => {
    it('follows ownership and the membership role', async () => {
      const access = app.nest.get(ProjectAccessService);
      const [owner, pentester, viewer, removed, outsider] = await Promise.all(
        Array.from({ length: 5 }, () => app.createUser('PENTESTER')),
      );
      const project = await createProject(owner.id);
      await app.prisma.db.project.update({
        where: { id: project.id },
        data: { visibility: 'INTERNAL' },
      });
      await app.prisma.db.projectMember.createMany({
        data: [
          { projectId: project.id, userId: pentester.id, role: 'PENTESTER' },
          { projectId: project.id, userId: viewer.id, role: 'VIEWER' },
          {
            projectId: project.id,
            userId: removed.id,
            role: 'PENTESTER',
            ...softDelete(owner.id),
          },
        ],
      });

      const can = async (user: User, action: 'Read' | 'Write') => {
        const principal = { userId: user.id, role: user.role };
        return access[`assertCan${action}`](principal, project.id).then(
          () => true,
          () => false,
        );
      };
      const rights = async (user: User) => [
        await can(user, 'Read'),
        await can(user, 'Write'),
      ];
      expect(await rights(adminUser)).toEqual([true, true]);
      expect(await rights(owner)).toEqual([true, true]);
      expect(await rights(pentester)).toEqual([true, true]);
      expect(await rights(viewer)).toEqual([true, false]);
      expect(await rights(removed)).toEqual([false, false]);
      expect(await rights(outsider)).toEqual([false, false]);
    });
  });
});
