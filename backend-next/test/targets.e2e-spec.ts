import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { GlobalRole, User } from '../src/generated/prisma/client';
import { codeOf, dataOf, TestApp } from './support/test-app';

const PROJECTS = '/api/v1/projects';
const DAY = 86_400_000;

type Browser = ReturnType<TestApp['browser']>;
interface Target {
  id: string;
  name: string;
  baseUrl: string;
  scopeRevision: number;
  scopeStatus: string;
}

const inDays = (days: number) =>
  new Date(Date.now() + days * DAY).toISOString();
const AUTHORISED = {
  authorizationReference: 'PO-2026-001',
  engagementStartsAt: inDays(-1),
  engagementEndsAt: inDays(1),
};

describe('Targets (e2e)', () => {
  let app: TestApp;
  let admin: Browser;
  let adminUser: User;
  /** Owns the projects of this file. */
  let owner: { user: User; browser: Browser };
  let pentester: { user: User; browser: Browser };
  let viewer: { user: User; browser: Browser };
  let outsider: { user: User; browser: Browser };

  const signedIn = async (role: GlobalRole) => {
    const user = await app.createUser(role);
    return { user, browser: await app.signedInBrowser(user) };
  };

  beforeAll(async () => {
    app = await TestApp.start();
    ({ user: adminUser, browser: admin } = await signedIn('ADMIN'));
    owner = await signedIn('PENTESTER');
    pentester = await signedIn('PENTESTER');
    viewer = await signedIn('VIEWER');
    outsider = await signedIn('PENTESTER');
  });
  afterAll(() => app.stop());

  const project = async (body: object = {}) => {
    const res = await admin
      .post(PROJECTS)
      .send({
        name: `Targets ${randomUUID()}`,
        ownerId: owner.user.id,
        ...AUTHORISED,
        ...body,
      })
      .expect(201);
    const { id } = dataOf<{ id: string }>(res.body);
    await admin
      .post(`${PROJECTS}/${id}/members`)
      .send({
        members: [
          { userId: pentester.user.id, role: 'PENTESTER' },
          { userId: viewer.user.id, role: 'VIEWER' },
        ],
      })
      .expect(201);
    return {
      id,
      url: `${PROJECTS}/${id}`,
      targets: `${PROJECTS}/${id}/targets`,
    };
  };
  const shop = (body: object = {}) => ({
    name: 'Shop',
    baseUrl: 'https://shop.example.com',
    environment: 'STAGING',
    ...body,
  });
  const create = async (targets: string, body: object = {}, by = owner) => {
    const res = await by.browser.post(targets).send(shop(body)).expect(201);
    return dataOf<Target>(res.body);
  };
  const approve = (
    targets: string,
    id: string,
    scopeRevision: number,
    by = owner,
  ) =>
    by.browser.post(`${targets}/${id}/scope/approve`).send({ scopeRevision });
  const entries = (resourceId: string) =>
    app.prisma.unscoped.auditLog.findMany({
      where: { resourceId },
      orderBy: { createdAt: 'asc' },
    });
  const actionsOn = async (id: string) =>
    (await entries(id)).map(({ action }) => action);
  const notifications = async (recipientId: string, projectId: string) =>
    (
      await app.prisma.unscoped.notification.findMany({
        where: { recipientId, projectId, type: { startsWith: 'TARGET_' } },
        orderBy: { createdAt: 'asc' },
      })
    ).map(({ type }) => type);

  it('gives every project a type that cannot change', async () => {
    const { url } = await project();
    const res = await admin.get(url).expect(200);
    expect(dataOf(res.body)).toMatchObject({ type: 'WEB_APPLICATION' });
    await admin.patch(url).send({ type: 'WEB_APPLICATION' }).expect(400);
    await admin.post(PROJECTS).send({ name: 'x', type: 'MOBILE' }).expect(400);
  });

  describe('CRUD', () => {
    it('declares, reads and changes a target', async () => {
      const { id: projectId, targets } = await project();
      const res = await pentester.browser
        .post(targets)
        .send(
          shop({
            baseUrl: 'HTTPS://Shop.example.com:443/',
            description: ' d ',
          }),
        )
        .expect(201);
      const target = dataOf<Target>(res.body);
      expect(target).toMatchObject({
        projectId,
        name: 'Shop',
        description: 'd',
        baseUrl: 'https://shop.example.com',
        environment: 'STAGING',
        status: 'ACTIVE',
        scope: {
          allowedOrigins: ['https://shop.example.com'],
          includePaths: ['/'],
          excludePaths: [],
        },
        scopeRevision: 1,
        scopeStatus: 'PENDING_APPROVAL',
        scopeApprovedAt: null,
        scopeApprovedBy: null,
        createdBy: { id: pentester.user.id },
      });
      const url = `${targets}/${target.id}`;
      expect(dataOf((await viewer.browser.get(url).expect(200)).body)).toEqual(
        target,
      );

      const renamed = await owner.browser
        .patch(url)
        .send({ name: 'Shop 2', description: null })
        .expect(200);
      expect(dataOf(renamed.body)).toMatchObject({
        name: 'Shop 2',
        description: null,
        scopeRevision: 1,
        updatedBy: { id: owner.user.id },
      });
      // Nothing new, nothing audited.
      await owner.browser
        .patch(url)
        .send({ name: 'Shop 2', baseUrl: 'https://SHOP.example.com/' })
        .expect(200);
      const [created, updated, ...others] = await entries(target.id);
      expect(others).toEqual([]);
      expect(created).toMatchObject({
        action: 'TARGET_CREATED',
        resourceType: 'target',
        projectId,
        actorId: pentester.user.id,
      });
      expect(updated).toMatchObject({
        action: 'TARGET_UPDATED',
        metadata: { changes: { name: { from: 'Shop', to: 'Shop 2' } } },
      });
      // Only the owner can act on it, and only on the declaration.
      expect(await notifications(owner.user.id, projectId)).toEqual([
        'TARGET_SCOPE_REVIEW_NEEDED',
      ]);
      expect(await notifications(viewer.user.id, projectId)).toEqual([]);
    });

    it('never calls the address', async () => {
      let calls = 0;
      const server = createServer((_req, res) => {
        calls++;
        res.end();
      });
      server.on('connection', () => calls++);
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
      const { port } = server.address() as AddressInfo;
      const { targets } = await project();
      const { id } = await create(targets, {
        baseUrl: `http://127.0.0.1:${port}`,
        environment: 'LOCAL',
      });
      await approve(targets, id, 1).expect(200);
      await owner.browser.get(`${targets}/${id}`).expect(200);
      await new Promise((done) => server.close(done));
      expect(calls).toBe(0);
    });

    it.each([
      [{ baseUrl: 'http://169.254.169.254/latest' }, 'baseUrl'],
      [{ baseUrl: 'http://user:hunter2@shop.example.com' }, 'baseUrl'],
      [{ baseUrl: 'ftp://shop.example.com' }, 'baseUrl'],
      [{ environment: 'SPACE' }, 'environment'],
      [{ name: ' ' }, 'name'],
      [
        {
          scope: {
            allowedOrigins: ['https://other.example.com'],
            includePaths: ['/'],
            excludePaths: [],
          },
        },
        'scope.allowedOrigins',
      ],
      [
        { scope: { includePaths: ['/'], excludePaths: [] } },
        'scope.allowedOrigins',
      ],
    ])('refuses %j', async (body, field) => {
      const { targets } = await project();
      const res = await owner.browser
        .post(targets)
        .send(shop(body))
        .expect(400);
      expect(codeOf(res.body)).toBe('VALIDATION_ERROR');
      expect(res.body).toMatchObject({ error: { details: [{ field }] } });
      expect(res.text).not.toContain('hunter2');
      expect(
        dataOf((await owner.browser.get(targets).expect(200)).body),
      ).toEqual([]);
    });

    it('keeps names and addresses unique in a project', async () => {
      const one = await project();
      const two = await project();
      const first = await create(one.targets);
      await create(two.targets);
      const other = { name: 'Other_', baseUrl: 'https://other.example.com' };
      const second = await create(one.targets, other);
      // `_` is not a wildcard.
      await create(one.targets, {
        name: 'OtherX',
        baseUrl: 'https://x.example',
      });
      for (const [body, field] of [
        [{ name: 'sHOP', baseUrl: 'https://new.example.com' }, 'name'],
        [{ name: 'New', baseUrl: 'https://SHOP.example.com:443/' }, 'baseUrl'],
      ] as const) {
        const res = await owner.browser
          .post(one.targets)
          .send(shop(body))
          .expect(409);
        expect(res.body).toMatchObject({
          error: { code: 'TARGET_ALREADY_EXISTS', details: { field } },
        });
      }
      await owner.browser
        .patch(`${one.targets}/${second.id}`)
        .send({ name: 'SHOP' })
        .expect(409);
      // Its own name, in other letters.
      await owner.browser
        .patch(`${one.targets}/${first.id}`)
        .send({ name: 'SHOP' })
        .expect(200);
    });

    it('declares an address once under concurrency', async () => {
      const { targets } = await project();
      const responses = await Promise.all(
        Array.from({ length: 5 }, (_, index) =>
          owner.browser.post(targets).send(shop({ name: `Shop ${index}` })),
        ),
      );
      expect(responses.map(({ status }) => status).sort()).toEqual([
        201, 409, 409, 409, 409,
      ]);
    });

    it('searches, filters, sorts and paginates', async () => {
      const { targets } = await project();
      const a = await create(targets, { name: 'Alpha', environment: 'LAB' });
      const b = await create(targets, {
        name: 'Beta',
        baseUrl: 'https://beta.example.com',
      });
      await approve(targets, a.id, 1).expect(200);
      await owner.browser.post(`${targets}/${b.id}/archive`).expect(200);
      const ids = async (query: string) => {
        const res = await viewer.browser.get(`${targets}?${query}`).expect(200);
        return dataOf<Target[]>(res.body).map(({ id }) => id);
      };
      expect(await ids('sortBy=name&sortOrder=asc')).toEqual([a.id, b.id]);
      expect(await ids('sortBy=name&limit=1&page=2')).toEqual([a.id]);
      expect(await ids('search=ALPH')).toEqual([a.id]);
      expect(await ids('search=beta.example')).toEqual([b.id]);
      expect(await ids('environment=LAB')).toEqual([a.id]);
      expect(await ids('status=ARCHIVED')).toEqual([b.id]);
      expect(await ids('status=ACTIVE')).toEqual([a.id]);
      expect(await ids('scopeStatus=APPROVED')).toEqual([a.id]);
      expect(await ids('scopeStatus=PENDING_APPROVAL')).toEqual([b.id]);
      const page = await viewer.browser.get(`${targets}?limit=1`).expect(200);
      expect(page.body).toMatchObject({
        meta: { pagination: { total: 2, totalPages: 2 } },
      });
      await viewer.browser.get(`${targets}?sortBy=projectId`).expect(400);
    });
  });

  describe('authorization', () => {
    it('follows the project, whatever the global role', async () => {
      const { targets } = await project();
      const { id } = await create(targets);
      const url = `${targets}/${id}`;
      for (const [who, reads, writes] of [
        [owner, 200, 200],
        [pentester, 200, 200],
        [viewer, 200, 403],
        [outsider, 404, 404],
      ] as const) {
        await who.browser.get(targets).expect(reads);
        await who.browser.get(url).expect(reads);
        await who.browser.patch(url).send({ name: 'Shop' }).expect(writes);
        await who.browser.post(`${url}/archive`).expect(writes);
        if (writes === 200) {
          await who.browser.post(`${url}/unarchive`).expect(200);
        }
      }
      await admin.get(url).expect(200);
      await admin.patch(url).send({ name: 'By admin' }).expect(200);
    });

    it('answers for an INTERNAL project without its targets', async () => {
      const { targets } = await project({ visibility: 'INTERNAL' });
      const { id } = await create(targets);
      for (const path of [targets, `${targets}/${id}`]) {
        const res = await outsider.browser.get(path).expect(403);
        expect(codeOf(res.body)).toBe('PROJECT_ACCESS_DENIED');
      }
    });

    it('never reaches a target through another project', async () => {
      const mine = await project();
      const theirs = await project();
      const { id } = await create(theirs.targets);
      const url = `${mine.targets}/${id}`;
      for (const call of [
        owner.browser.get(url),
        owner.browser.patch(url).send({ name: 'x' }),
        approve(mine.targets, id, 1),
        owner.browser.post(`${url}/archive`),
        admin.delete(url),
        admin.post(`${url}/restore`),
        admin.delete(`${url}/permanent`),
      ]) {
        expect(codeOf((await call.expect(404)).body)).toBe('TARGET_NOT_FOUND');
      }
      expect(await actionsOn(id)).toEqual(['TARGET_CREATED']);
    });

    it('leaves deletions to ADMIN', async () => {
      const { targets } = await project();
      const { id } = await create(targets);
      for (const { browser } of [owner, pentester, viewer]) {
        await browser.delete(`${targets}/${id}`).expect(403);
        await browser.post(`${targets}/${id}/restore`).expect(403);
        await browser.delete(`${targets}/${id}/permanent`).expect(403);
        await browser.get(`${targets}?deleted=true`).expect(403);
      }
    });
  });

  describe('scope approval', () => {
    const scope = {
      allowedOrigins: ['https://shop.example.com'],
      includePaths: ['/'],
      excludePaths: ['/logout'],
    };

    it('is for the owner and ADMIN', async () => {
      const { id: projectId, targets } = await project();
      const { id } = await create(targets, {}, pentester);
      for (const by of [pentester, viewer]) {
        await approve(targets, id, 1, by).expect(403);
      }
      const res = await approve(targets, id, 1).expect(200);
      expect(dataOf(res.body)).toMatchObject({
        scopeStatus: 'APPROVED',
        scopeApprovedBy: { id: owner.user.id },
      });
      // Again: nothing more happens.
      await approve(targets, id, 1).expect(200);
      expect(await actionsOn(id)).toEqual([
        'TARGET_CREATED',
        'TARGET_SCOPE_APPROVED',
      ]);
      const approval = (await entries(id))[1];
      expect(approval.metadata).toMatchObject({
        scopeRevision: 1,
        baseUrl: 'https://shop.example.com',
        includePaths: ['/'],
        reference: 'PO-2026-001',
      });
      expect(await notifications(pentester.user.id, projectId)).toEqual([
        'TARGET_SCOPE_APPROVED',
      ]);

      const other = await create(targets, {
        name: 'Other',
        baseUrl: 'https://other.example.com',
      });
      await approve(targets, other.id, 1, {
        user: adminUser,
        browser: admin,
      }).expect(200);
    });

    it.each([
      [{ baseUrl: 'https://shop.example.com/app' }],
      [{ environment: 'PRODUCTION' }],
      [{ scope }],
    ])('ends with %j', async (change) => {
      const { id: projectId, targets } = await project();
      const { id } = await create(targets);
      await approve(targets, id, 1).expect(200);
      const url = `${targets}/${id}`;
      // A name is not part of what was approved.
      await owner.browser.patch(url).send({ name: 'Renamed' }).expect(200);
      const res = await pentester.browser.patch(url).send(change).expect(200);
      expect(dataOf(res.body)).toMatchObject({
        scopeRevision: 2,
        scopeStatus: 'PENDING_APPROVAL',
        scopeApprovedAt: null,
        scopeApprovedBy: null,
      });
      expect((await entries(id)).at(-1)).toMatchObject({
        action: 'TARGET_UPDATED',
        metadata: { approvalWithdrawn: true, scopeRevision: 2 },
      });
      expect(await notifications(owner.user.id, projectId)).toContain(
        'TARGET_SCOPE_REVIEW_NEEDED',
      );
      // The revision that was read is no longer the current one.
      const late = await approve(targets, id, 1).expect(409);
      expect(late.body).toMatchObject({
        error: { code: 'TARGET_SCOPE_CHANGED', details: { scopeRevision: 2 } },
      });
      await approve(targets, id, 2).expect(200);
    });

    it('never approves what a simultaneous change made', async () => {
      const { targets } = await project();
      const { id } = await create(targets);
      await Promise.all([
        approve(targets, id, 1),
        pentester.browser.patch(`${targets}/${id}`).send({ scope }),
      ]);
      const res = await owner.browser.get(`${targets}/${id}`).expect(200);
      expect(dataOf(res.body)).toMatchObject({
        scopeRevision: 2,
        scopeStatus: 'PENDING_APPROVAL',
      });
    });

    it('is refused by the database for an older revision', async () => {
      const { targets } = await project();
      const { id } = await create(targets);
      await approve(targets, id, 1).expect(200);
      await expect(
        app.prisma.unscoped.target.update({
          where: { id },
          data: { scopeRevision: 2 },
        }),
      ).rejects.toThrow(/targets_scope_approval_check/);
    });

    it.each([
      [{ authorizationReference: null }, ['AUTHORIZATION_REFERENCE_MISSING']],
      [
        { engagementStartsAt: null, engagementEndsAt: null },
        ['ENGAGEMENT_PERIOD_MISSING'],
      ],
      [
        { engagementStartsAt: inDays(-3), engagementEndsAt: inDays(-2) },
        ['ENGAGEMENT_PERIOD_OVER'],
      ],
    ])('needs an authorised project, not %j', async (body, reasons) => {
      const { targets } = await project(body);
      const { id } = await create(targets);
      const res = await approve(targets, id, 1).expect(409);
      expect(res.body).toMatchObject({
        error: {
          code: 'TARGET_AUTHORIZATION_INCOMPLETE',
          details: { reasons },
        },
      });
    });

    it('is possible before the period starts', async () => {
      const { targets } = await project({ engagementStartsAt: inDays(0.5) });
      const { id } = await create(targets);
      await approve(targets, id, 1).expect(200);
    });

    it.each([
      [{ authorizationReference: 'PO-2026-002' }, 'PENDING_APPROVAL'],
      [{ authorizationReference: null }, 'PENDING_APPROVAL'],
      [
        { engagementStartsAt: null, engagementEndsAt: null },
        'PENDING_APPROVAL',
      ],
      [{ engagementEndsAt: inDays(5), description: 'x' }, 'APPROVED'],
    ])('follows a project changed with %j', async (change, scopeStatus) => {
      const { id: projectId, url, targets } = await project();
      const { id } = await create(targets);
      const deleted = await create(targets, {
        name: 'Deleted',
        baseUrl: 'https://deleted.example.com',
      });
      await approve(targets, id, 1).expect(200);
      await approve(targets, deleted.id, 1).expect(200);
      await admin.delete(`${targets}/${deleted.id}`).expect(200);
      await admin.patch(url).send(change).expect(200);
      await admin.post(`${targets}/${deleted.id}/restore`).expect(200);
      const res = await owner.browser.get(targets).expect(200);
      expect(dataOf<Target[]>(res.body).map((t) => t.scopeStatus)).toEqual([
        scopeStatus,
        scopeStatus,
      ]);
      const withdrawn = scopeStatus !== 'APPROVED';
      const update = (await entries(projectId)).find(
        ({ action }) => action === 'PROJECT_UPDATED',
      );
      expect(update?.metadata).toEqual(
        withdrawn
          ? expect.objectContaining({ approvalsWithdrawn: 2 })
          : expect.not.objectContaining({
              approvalsWithdrawn: expect.anything() as unknown,
            }),
      );
      expect(await notifications(owner.user.id, projectId)).toEqual(
        withdrawn ? ['TARGET_SCOPE_REVIEW_NEEDED'] : [],
      );
    });
  });

  describe('lifecycle', () => {
    it('archives into a read-only state and back', async () => {
      const { targets } = await project();
      const { id } = await create(targets);
      await approve(targets, id, 1).expect(200);
      const url = `${targets}/${id}`;
      const archived = await owner.browser.post(`${url}/archive`).expect(200);
      expect(dataOf(archived.body)).toMatchObject({ status: 'ARCHIVED' });
      for (const call of [
        owner.browser.patch(url).send({ name: 'x' }),
        owner.browser.post(`${url}/archive`),
        approve(targets, id, 1),
      ]) {
        expect(codeOf((await call.expect(409)).body)).toBe('TARGET_ARCHIVED');
      }
      const back = await owner.browser.post(`${url}/unarchive`).expect(200);
      expect(dataOf(back.body)).toMatchObject({
        status: 'ACTIVE',
        archivedAt: null,
        scopeStatus: 'APPROVED',
      });
      const again = await owner.browser.post(`${url}/unarchive`).expect(409);
      expect(codeOf(again.body)).toBe('TARGET_NOT_ARCHIVED');
    });

    it('deletes, restores and permanently removes', async () => {
      const { targets } = await project();
      const { id } = await create(targets);
      const url = `${targets}/${id}`;
      const early = await admin.delete(`${url}/permanent`).expect(409);
      expect(codeOf(early.body)).toBe('NOT_SOFT_DELETED');
      await admin.post(`${url}/restore`).expect(404);
      await admin.delete(url).expect(200);
      await admin.get(url).expect(404);
      await admin.delete(url).expect(404);
      await admin.patch(url).send({ name: 'x' }).expect(404);
      const deleted = await admin.get(`${targets}?deleted=true`).expect(200);
      expect(dataOf<Target[]>(deleted.body).map((t) => t.id)).toEqual([id]);

      // Its name and address are free again, until someone takes them.
      const next = await create(targets);
      const taken = await admin.post(`${url}/restore`).expect(409);
      expect(codeOf(taken.body)).toBe('TARGET_ALREADY_EXISTS');
      await admin.delete(`${targets}/${next.id}`).expect(200);
      await admin.post(`${url}/restore`).expect(200);
      await admin.get(url).expect(200);

      await admin.delete(url).expect(200);
      await admin.delete(`${url}/permanent`).expect(200);
      expect(await app.prisma.unscoped.target.count({ where: { id } })).toBe(0);
      expect(await actionsOn(id)).toEqual([
        'TARGET_CREATED',
        'TARGET_DELETED',
        'TARGET_RESTORED',
        'TARGET_DELETED',
        'TARGET_PERMANENTLY_DELETED',
      ]);
    });

    it('freezes with an archived project and disappears with a deleted one', async () => {
      const { url, targets } = await project();
      const { id } = await create(targets);
      const target = `${targets}/${id}`;
      await admin.post(`${url}/archive`).expect(200);
      await viewer.browser.get(target).expect(200);
      for (const call of [
        admin.post(targets).send(shop({ name: 'x', baseUrl: 'http://x' })),
        admin.patch(target).send({ name: 'x' }),
        admin.post(`${target}/scope/approve`).send({ scopeRevision: 1 }),
        admin.post(`${target}/archive`),
        admin.delete(target),
      ]) {
        expect(codeOf((await call.expect(409)).body)).toBe('PROJECT_ARCHIVED');
      }
      await admin.post(`${url}/unarchive`).expect(200);
      await admin.delete(url).expect(200);
      const gone = await admin.get(target).expect(404);
      expect(codeOf(gone.body)).toBe('PROJECT_NOT_FOUND');
      await admin.delete(`${url}/permanent`).expect(200);
      expect(await app.prisma.unscoped.target.count({ where: { id } })).toBe(0);
    });

    it('survives the permanent deletion of those who worked on it', async () => {
      const { targets } = await project();
      const { id } = await create(targets);
      const leaving = await app.createUser('ADMIN');
      const browser = await app.signedInBrowser(leaving);
      await approve(targets, id, 1, { user: leaving, browser }).expect(200);
      await admin.delete(`/api/v1/users/${leaving.id}`).expect(200);
      await admin.delete(`/api/v1/users/${leaving.id}/permanent`).expect(200);
      const res = await admin.get(`${targets}/${id}`).expect(200);
      expect(dataOf(res.body)).toMatchObject({
        scopeStatus: 'APPROVED',
        scopeApprovedBy: null,
      });
    });
  });
});
