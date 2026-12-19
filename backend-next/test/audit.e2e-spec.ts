import { randomUUID } from 'node:crypto';
import { AuditAction } from '../src/modules/audit/audit.constants';
import type { User } from '../src/generated/prisma/client';
import { codeOf, dataOf, TestApp } from './support/test-app';

const URL_ = '/api/v1/audit-logs';

interface Entry {
  id: string;
  action: string;
  outcome: string;
  actorId: string | null;
  targetUserId: string | null;
  createdAt: string;
  metadata: unknown;
}

describe('Audit trail (e2e)', () => {
  let app: TestApp;
  let admin: ReturnType<TestApp['browser']>;
  let adminUser: User;
  let subject: User;
  let projectId: string;

  beforeAll(async () => {
    app = await TestApp.start();
    adminUser = await app.createUser('ADMIN');
    admin = await app.signedInBrowser(adminUser);
    subject = await app.createUser('VIEWER');

    // A short story to read back.
    const user = `/api/v1/users/${subject.id}`;
    await admin
      .put(`${user}/role`)
      .set('X-Correlation-ID', `story-${subject.id}`)
      .send({ role: 'PENTESTER' })
      .expect(200);
    const project = await admin
      .post('/api/v1/projects')
      .send({ name: `Audit ${randomUUID()}` })
      .expect(201);
    projectId = dataOf<{ id: string }>(project.body).id;
    await admin
      .post(`/api/v1/projects/${projectId}/members`)
      .send({ members: [{ userId: subject.id, role: 'PENTESTER' }] })
      .expect(201);
    const { browser } = await app.signInWithMfa(subject);
    await browser.get(URL_).expect(403);
  });
  afterAll(() => app.stop());

  const search = async (query: object): Promise<Entry[]> => {
    const res = await admin
      .get(URL_)
      .query({ limit: 100, ...query })
      .expect(200);
    return dataOf<Entry[]>(res.body);
  };
  const actions = async (query: object) =>
    (await search({ sortOrder: 'asc', ...query })).map(({ action }) => action);

  it('gives the history of a project, of a user and of a resource', async () => {
    expect(await actions({ projectId })).toEqual([
      'PROJECT_CREATED',
      'PROJECT_MEMBER_ADDED',
    ]);
    expect(
      await actions({ resourceType: 'user', resourceId: subject.id }),
    ).toEqual(['ROLE_CHANGED', 'MFA_ENABLED']);

    const history = await search({ userId: subject.id });
    expect(history.map(({ action }) => action)).toEqual(
      expect.arrayContaining([
        'ROLE_CHANGED', // done to them
        'PROJECT_MEMBER_ADDED',
        'LOGIN_SUCCESS', // done by them
        'ACCESS_DENIED',
      ]),
    );
    for (const { actorId, targetUserId } of history) {
      expect([actorId, targetUserId]).toContain(subject.id);
    }
  });

  it('combines filters', async () => {
    const userId = subject.id;
    expect(
      await actions({ userId, action: ['ROLE_CHANGED', 'LOGIN_SUCCESS'] }),
    ).toEqual(['ROLE_CHANGED', 'LOGIN_SUCCESS']);
    expect(await actions({ userId, action: 'ROLE_CHANGED' })).toHaveLength(1);
    expect(await actions({ userId, outcome: 'DENIED' })).toEqual([
      'ACCESS_DENIED',
    ]);
    expect(
      await actions({ actorId: adminUser.id, targetUserId: userId }),
    ).toEqual(['ROLE_CHANGED', 'PROJECT_MEMBER_ADDED']);
    expect(await actions({ correlationId: `story-${userId}` })).toEqual([
      'ROLE_CHANGED',
    ]);
  });

  it('filters by date and sorts both ways', async () => {
    const userId = subject.id;
    const newest = await search({ userId });
    const oldest = await search({ userId, sortOrder: 'asc' });
    expect(newest).toEqual([...oldest].reverse());

    const limit = oldest[1].createdAt;
    expect(await search({ userId, to: limit })).toEqual([oldest[0]]);
    const since = await search({ userId, from: limit });
    expect(since).toHaveLength(oldest.length - 1);
  });

  it('paginates', async () => {
    const res = await admin
      .get(URL_)
      .query({ projectId, limit: 1, page: 2 })
      .expect(200);
    expect(dataOf<Entry[]>(res.body)).toMatchObject([
      { action: 'PROJECT_CREATED' },
    ]);
    expect(res.body).toMatchObject({
      meta: { pagination: { total: 2, totalPages: 2, page: 2 } },
    });
  });

  it('reads one entry', async () => {
    const [entry] = await search({ projectId });
    const res = await admin.get(`${URL_}/${entry.id}`).expect(200);
    expect(dataOf(res.body)).toEqual(entry);
    expect(entry).toMatchObject({
      actorId: adminUser.id,
      actorEmail: adminUser.email,
      actorRole: 'ADMIN',
      outcome: 'SUCCESS',
    });
    const missing = await admin.get(`${URL_}/${randomUUID()}`).expect(404);
    expect(codeOf(missing.body)).toBe('AUDIT_LOG_NOT_FOUND');
    await admin.get(`${URL_}/nope`).expect(400);
  });

  it('rejects malformed filters', async () => {
    for (const query of [
      { action: 'NOPE' },
      { action: ['LOGIN_FAILED', 'NOPE'] },
      { outcome: 'NOPE' },
      { resourceType: 'nope' },
      { actorId: 'nope' },
      { from: 'yesterday' },
      { sortOrder: 'random' },
      { limit: 101 },
      { email: 'x' },
    ]) {
      await admin.get(URL_).query(query).expect(400);
    }
  });

  it('survives the deletion of what it describes', async () => {
    const project = `/api/v1/projects/${projectId}`;
    const before = await actions({ projectId });
    await admin.delete(project).expect(200);
    await admin.delete(`${project}/permanent`).expect(200);
    expect(await actions({ projectId })).toEqual([
      ...before,
      'PROJECT_DELETED',
      'PROJECT_PERMANENTLY_DELETED',
    ]);
  });

  it('cannot be changed, not even in SQL', async () => {
    const [{ id }] = await search({ userId: subject.id });
    for (const method of ['post', 'put', 'patch', 'delete'] as const) {
      await admin[method](URL_).send({}).expect(404);
      await admin[method](`${URL_}/${id}`).send({}).expect(404);
    }
    const { unscoped } = app.prisma;
    const before = await unscoped.auditLog.count();
    for (const sql of [
      `UPDATE audit_logs SET action = 'X'`,
      `DELETE FROM audit_logs`,
      `TRUNCATE audit_logs`,
      `INSERT INTO audit_logs (id, action, resource_type) VALUES ('${id}', 'X', 'user') ON CONFLICT (id) DO UPDATE SET action = 'X'`,
    ]) {
      await expect(unscoped.$executeRawUnsafe(sql)).rejects.toThrow(
        'AUDIT_LOG_APPEND_ONLY',
      );
    }
    expect(await unscoped.auditLog.count()).toBeGreaterThanOrEqual(before);
  });

  it('only ever holds known actions', async () => {
    const used = await app.prisma.unscoped.auditLog.groupBy({ by: ['action'] });
    const known = new Set<string>(Object.values(AuditAction));
    expect(used.filter(({ action }) => !known.has(action))).toEqual([]);
  });
});
