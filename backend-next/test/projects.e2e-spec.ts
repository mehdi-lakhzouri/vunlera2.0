import { randomUUID } from 'node:crypto';
import type { GlobalRole, User } from '../src/generated/prisma/client';
import { codeOf, dataOf, TestApp } from './support/test-app';

const URL_ = '/api/v1/projects';

interface Project {
  id: string;
  name: string;
  status: string;
  engagementStatus: string;
}

type Browser = ReturnType<TestApp['browser']>;

describe('Projects (e2e)', () => {
  let app: TestApp;
  let admin: Browser;
  let adminUser: User;
  let pentester: { user: User; browser: Browser };
  let viewer: { user: User; browser: Browser };

  const signedIn = async (role: GlobalRole) => {
    const user = await app.createUser(role);
    return { user, browser: await app.signedInBrowser(user) };
  };

  beforeAll(async () => {
    app = await TestApp.start();
    ({ user: adminUser, browser: admin } = await signedIn('ADMIN'));
    pentester = await signedIn('PENTESTER');
    viewer = await signedIn('VIEWER');
  });
  afterAll(() => app.stop());

  const create = async (body: object = {}): Promise<Project> => {
    const res = await admin
      .post(URL_)
      .send({ name: `Project ${randomUUID()}`, ...body })
      .expect(201);
    return dataOf(res.body);
  };
  const addMember = (id: string, userId: string, role = 'VIEWER') =>
    admin.post(`${URL_}/${id}/members`).send({ members: [{ userId, role }] });
  const actionsOn = async (projectId: string) =>
    (
      await app.prisma.unscoped.auditLog.findMany({
        where: { projectId },
        orderBy: { createdAt: 'asc' },
      })
    ).map((log) => log.action);
  const notificationsOf = async (recipientId: string, projectId: string) =>
    (
      await app.prisma.unscoped.notification.findMany({
        where: { recipientId, projectId },
        orderBy: { createdAt: 'asc' },
      })
    ).map((notification) => notification.type);

  describe('CRUD', () => {
    it('creates a project with its engagement', async () => {
      const day = 86_400_000;
      const project = await create({
        name: `Évaluation ${randomUUID()}`,
        description: 'Scope',
        tags: ['Web', 'API'],
        engagementStartsAt: new Date(Date.now() - day).toISOString(),
        engagementEndsAt: new Date(Date.now() + day).toISOString(),
        authorizationReference: 'PO-2026-001',
      });
      expect(project).toMatchObject({
        status: 'DRAFT',
        visibility: 'PRIVATE',
        priority: 'MEDIUM',
        tags: ['web', 'api'],
        engagementStatus: 'OPEN',
        authorizationReference: 'PO-2026-001',
        isOwner: true,
        owner: { id: adminUser.id },
        memberCount: 0,
      });
      expect(await actionsOn(project.id)).toEqual(['PROJECT_CREATED']);
    });

    it('refuses incoherent engagement windows, in the API and in the database', async () => {
      const at = '2026-05-01T00:00:00Z';
      for (const body of [
        { engagementStartsAt: at },
        { engagementEndsAt: at },
        { engagementStartsAt: at, engagementEndsAt: at },
      ]) {
        const res = await admin
          .post(URL_)
          .send({ name: randomUUID(), ...body })
          .expect(400);
        expect(codeOf(res.body)).toBe('VALIDATION_ERROR');
      }
      const { id } = await create();
      // Checked against the stored half, too.
      await admin
        .patch(`${URL_}/${id}`)
        .send({ engagementEndsAt: at })
        .expect(400);
      await expect(
        app.prisma.db.project.update({
          where: { id },
          data: { engagementStartsAt: new Date() },
        }),
      ).rejects.toThrow();
    });

    it('updates, clears fields, and audits only real changes', async () => {
      const { id, name } = await create({ description: 'Before' });
      const res = await admin
        .patch(`${URL_}/${id}`)
        .send({ status: 'ACTIVE', description: null, name })
        .expect(200);
      expect(dataOf(res.body)).toMatchObject({
        name,
        status: 'ACTIVE',
        description: null,
      });
      await admin.patch(`${URL_}/${id}`).send({ name }).expect(200);
      const logs = await app.prisma.unscoped.auditLog.findMany({
        where: { projectId: id, action: 'PROJECT_UPDATED' },
      });
      expect(logs).toHaveLength(1);
      expect(logs[0].metadata).toMatchObject({
        changes: {
          status: { from: 'DRAFT', to: 'ACTIVE' },
          description: { from: 'Before', to: null },
        },
      });
    });

    it('keeps names unique, even under a race and after a restore', async () => {
      const name = `Unique ${randomUUID()}`;
      const responses = await Promise.all(
        Array.from({ length: 4 }, () => admin.post(URL_).send({ name })),
      );
      expect(responses.map((res) => res.status).sort()).toEqual([
        201, 409, 409, 409,
      ]);
      const { id } = dataOf<Project>(
        responses.find((res) => res.status === 201)!.body,
      );
      await admin.delete(`${URL_}/${id}`).expect(200);
      await create({ name });
      const res = await admin.post(`${URL_}/${id}/restore`).expect(409);
      expect(codeOf(res.body)).toBe('PROJECT_NAME_TAKEN');
    });

    it('archives into a read-only state and back', async () => {
      const { id } = await create({ ownerId: pentester.user.id });
      const archived = await admin.post(`${URL_}/${id}/archive`).expect(200);
      expect(dataOf<Project>(archived.body).status).toBe('ARCHIVED');
      for (const call of [
        admin.patch(`${URL_}/${id}`).send({ name: 'x' }),
        admin.put(`${URL_}/${id}/owner`).send({ ownerId: adminUser.id }),
        admin.post(`${URL_}/${id}/archive`),
        addMember(id, viewer.user.id),
      ]) {
        expect(codeOf((await call.expect(409)).body)).toBe('PROJECT_ARCHIVED');
      }
      const back = await admin.post(`${URL_}/${id}/unarchive`).expect(200);
      expect(dataOf(back.body)).toMatchObject({
        status: 'ACTIVE',
        archivedAt: null,
      });
      await admin.post(`${URL_}/${id}/unarchive`).expect(409);
      expect(await notificationsOf(pentester.user.id, id)).toEqual([
        'PROJECT_OWNERSHIP_RECEIVED',
        'PROJECT_ARCHIVED',
        'PROJECT_UNARCHIVED',
      ]);
    });

    it('deletes, restores and permanently removes', async () => {
      const { id } = await create();
      await addMember(id, viewer.user.id).expect(201);
      const url = `${URL_}/${id}`;
      expect(codeOf((await admin.delete(`${url}/permanent`)).body)).toBe(
        'NOT_SOFT_DELETED',
      );
      await admin.delete(url).expect(200);
      await admin.get(url).expect(404);
      await viewer.browser.get(url).expect(404);
      await admin.delete(url).expect(404);

      const deleted = await admin.get(`${URL_}?deleted=true&limit=100`);
      expect(dataOf<Project[]>(deleted.body).map((p) => p.id)).toContain(id);
      await viewer.browser.get(`${URL_}?deleted=true`).expect(403);

      await admin.post(`${url}/restore`).expect(200);
      await viewer.browser.get(url).expect(200);

      await admin.delete(url).expect(200);
      await admin.delete(`${url}/permanent`).expect(200);
      const where = { projectId: id };
      expect(await app.prisma.unscoped.projectMember.count({ where })).toBe(0);
      expect(await actionsOn(id)).toEqual([
        'PROJECT_CREATED',
        'PROJECT_MEMBER_ADDED',
        'PROJECT_DELETED',
        'PROJECT_RESTORED',
        'PROJECT_DELETED',
        'PROJECT_PERMANENTLY_DELETED',
      ]);
    });
  });

  describe('isolation', () => {
    it('hides PRIVATE projects and summarises INTERNAL ones', async () => {
      const tag = `t${randomUUID().slice(0, 8)}`;
      const hidden = await create({ tags: [tag] });
      const internal = await create({
        tags: [tag],
        visibility: 'INTERNAL',
        authorizationReference: 'SECRET-REF',
      });
      const joined = await create({ tags: [tag] });
      const owned = await create({ tags: [tag], ownerId: pentester.user.id });
      await addMember(joined.id, pentester.user.id, 'PENTESTER').expect(201);

      const list = await pentester.browser.get(`${URL_}?tag=${tag}`);
      const items = dataOf<Project[]>(list.body);
      expect(items.map((item) => item.id).sort()).toEqual(
        [internal.id, joined.id, owned.id].sort(),
      );
      expect(list.text).not.toContain('SECRET-REF');

      // Same answer for a hidden project and for one that does not exist.
      const unknown = await pentester.browser
        .get(`${URL_}/${randomUUID()}`)
        .expect(404);
      for (const path of ['', '/members']) {
        const res = await pentester.browser
          .get(`${URL_}/${hidden.id}${path}`)
          .expect(404);
        expect((res.body as { error: object }).error).toEqual(
          (unknown.body as { error: object }).error,
        );
        await pentester.browser
          .get(`${URL_}/${internal.id}${path}`)
          .expect(403);
        await pentester.browser.get(`${URL_}/${joined.id}${path}`).expect(200);
        await pentester.browser.get(`${URL_}/${owned.id}${path}`).expect(200);
      }
    });

    it('leaves every change to ADMIN, owner or not', async () => {
      const { id } = await create({ ownerId: pentester.user.id });
      await addMember(id, viewer.user.id).expect(201);
      const userId = viewer.user.id;
      for (const { browser } of [pentester, viewer]) {
        const url = `${URL_}/${id}`;
        for (const call of [
          browser.post(URL_).send({ name: 'x' }),
          browser.patch(url).send({ name: 'x' }),
          browser.put(`${url}/owner`).send({ ownerId: userId }),
          browser.post(`${url}/archive`),
          browser.post(`${url}/unarchive`),
          browser.delete(url),
          browser.post(`${url}/restore`),
          browser.delete(`${url}/permanent`),
          browser
            .post(`${url}/members`)
            .send({ members: [{ userId, role: 'VIEWER' }] }),
          browser.patch(`${url}/members/${userId}`).send({ role: 'PENTESTER' }),
          browser.delete(`${url}/members/${userId}`),
        ]) {
          expect(codeOf((await call.expect(403)).body)).toBe('FORBIDDEN');
        }
      }
    });
  });

  describe('members and ownership', () => {
    it('adds, changes and removes members', async () => {
      const { id } = await create();
      const userId = pentester.user.id;
      const added = await addMember(id, userId, 'PENTESTER').expect(201);
      expect(dataOf(added.body)).toMatchObject([
        {
          user: { id: userId },
          role: 'PENTESTER',
          addedBy: { id: adminUser.id },
        },
      ]);
      const again = await addMember(id, userId).expect(409);
      expect(codeOf(again.body)).toBe('PROJECT_MEMBER_EXISTS');

      const url = `${URL_}/${id}/members/${userId}`;
      const changed = await admin
        .patch(url)
        .send({ role: 'VIEWER' })
        .expect(200);
      expect(dataOf(changed.body)).toMatchObject({ role: 'VIEWER' });

      await pentester.browser.get(`${URL_}/${id}`).expect(200);
      await admin.delete(url).expect(200);
      await pentester.browser.get(`${URL_}/${id}`).expect(404);
      await admin.delete(url).expect(404);
      // A removed member can come back.
      await addMember(id, userId).expect(201);
      expect(await notificationsOf(userId, id)).toEqual([
        'PROJECT_MEMBER_ADDED',
        'PROJECT_MEMBER_ROLE_CHANGED',
        'PROJECT_MEMBER_REMOVED',
        'PROJECT_MEMBER_ADDED',
      ]);
    });

    it('adds several members or none', async () => {
      const { id } = await create();
      const suspended = await app.createUser('VIEWER', { banned: true });
      const post = (members: object[]) =>
        admin.post(`${URL_}/${id}/members`).send({ members });
      const ok = { userId: viewer.user.id, role: 'VIEWER' };
      for (const [other, status, code] of [
        [{ userId: suspended.id, role: 'VIEWER' }, 409, 'USER_NOT_ASSIGNABLE'],
        [{ userId: randomUUID(), role: 'VIEWER' }, 409, 'USER_NOT_ASSIGNABLE'],
        [
          { userId: adminUser.id, role: 'VIEWER' },
          409,
          'PROJECT_MEMBER_EXISTS',
        ],
        [{ ...ok }, 400, 'VALIDATION_ERROR'],
      ] as const) {
        const res = await post([ok, other]).expect(status);
        expect(codeOf(res.body)).toBe(code);
      }
      const tooHigh = await post([
        { userId: viewer.user.id, role: 'PENTESTER' },
      ]).expect(400);
      expect(codeOf(tooHigh.body)).toBe('PROJECT_ROLE_EXCEEDS_GLOBAL_ROLE');
      const list = await admin.get(`${URL_}/${id}/members`).expect(200);
      expect(dataOf(list.body)).toEqual([]);
    });

    it('adds a member once under concurrency', async () => {
      const { id } = await create();
      const responses = await Promise.all(
        Array.from({ length: 5 }, () => addMember(id, viewer.user.id)),
      );
      expect(responses.map((res) => res.status).sort()).toEqual([
        201, 409, 409, 409, 409,
      ]);
    });

    it('transfers ownership to an eligible user only', async () => {
      const { id } = await create({ ownerId: pentester.user.id });
      const next = await app.createUser('PENTESTER');
      await addMember(id, next.id, 'PENTESTER').expect(201);
      const transfer = (ownerId: string) =>
        admin.put(`${URL_}/${id}/owner`).send({ ownerId });

      for (const ownerId of [viewer.user.id, randomUUID()]) {
        expect(codeOf((await transfer(ownerId).expect(409)).body)).toBe(
          'PROJECT_OWNER_NOT_ELIGIBLE',
        );
      }
      const res = await transfer(next.id).expect(200);
      // Ownership replaced the membership.
      expect(dataOf(res.body)).toMatchObject({
        owner: { id: next.id },
        memberCount: 0,
      });
      await pentester.browser.get(`${URL_}/${id}`).expect(404);
    });
  });

  it('filters, sorts and paginates', async () => {
    const tag = `s${randomUUID().slice(0, 8)}`;
    const a = await create({ name: `${tag} a`, tags: [tag], priority: 'HIGH' });
    const b = await create({ name: `${tag} b`, tags: [tag], status: 'ACTIVE' });
    const ids = async (query: string) => {
      const res = await admin.get(`${URL_}?tag=${tag}${query}`).expect(200);
      return dataOf<Project[]>(res.body).map((project) => project.id);
    };
    expect(await ids('&sortBy=name&sortOrder=asc')).toEqual([a.id, b.id]);
    expect(await ids('&sortBy=name&sortOrder=asc&limit=1&page=2')).toEqual([
      b.id,
    ]);
    expect(await ids('&priority=HIGH')).toEqual([a.id]);
    expect(await ids('&status=ACTIVE')).toEqual([b.id]);
    expect(await ids(`&search=${tag.toUpperCase()}%20B`)).toEqual([b.id]);
    expect(await ids(`&ownerId=${pentester.user.id}`)).toEqual([]);
    await admin.get(`${URL_}?sortBy=ownerId`).expect(400);
  });
});
