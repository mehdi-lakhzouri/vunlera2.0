import { createHash, randomUUID } from 'node:crypto';
import { readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { GlobalRole, User } from '../src/generated/prisma/client';
import {
  AiServiceStub,
  type ReceivedCall,
  SERVICE_SECRET,
} from './support/ai-service-stub';
import { codeOf, dataOf, TestApp } from './support/test-app';
import { TEST_UPLOADS_DIR } from './support/test-env';

const PROJECTS = '/api/v1/projects';
const APP = 'https://shop.example.com';
const DAY = 86_400_000;
const inDays = (days: number) =>
  new Date(Date.now() + days * DAY).toISOString();

type Browser = ReturnType<TestApp['browser']>;

const SCOPE = {
  allowedOrigins: [APP],
  includePaths: ['/'],
  excludePaths: ['/admin', '/logout'],
};
const scanBody = (changes: object = {}) => ({
  name: 'Weekly',
  type: 'BASELINE',
  preset: 'FAST',
  ...changes,
});

/** The configuration itself is checked by Python: see its tests and ai-live. */
describe('Scans (e2e)', () => {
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
    stub.reply = () => ({
      status: 200,
      data: { items: [], total: 0, configuration: {}, issues: [] },
    });
  });
  afterAll(async () => {
    await app.stop();
    await stub.stop();
  });

  /** A project open for tests, and a target whose scope is approved. */
  const place = async () => {
    const created = await admin
      .post(PROJECTS)
      .send({
        name: `Scans ${randomUUID()}`,
        ownerId: owner.user.id,
        visibility: 'PRIVATE',
        authorizationReference: 'PO-1',
        engagementStartsAt: inDays(-1),
        engagementEndsAt: inDays(1),
      })
      .expect(201);
    const { id: projectId } = dataOf<{ id: string }>(created.body);
    const project = `${PROJECTS}/${projectId}`;
    await admin
      .post(`${project}/members`)
      .send({
        members: [
          { userId: pentester.user.id, role: 'PENTESTER' },
          { userId: reader.user.id, role: 'VIEWER' },
          { userId: viewer.user.id, role: 'VIEWER' },
        ],
      })
      .expect(201);
    const res = await owner.browser
      .post(`${project}/targets`)
      .send({
        name: 'Shop',
        baseUrl: APP,
        environment: 'STAGING',
        scope: SCOPE,
      })
      .expect(201);
    const { id: targetId } = dataOf<{ id: string }>(res.body);
    const target = `${project}/targets/${targetId}`;
    await owner.browser
      .post(`${target}/scope/approve`)
      .send({ scopeRevision: 1 })
      .expect(200);
    stub.calls.length = 0;
    return { projectId, project, targetId, target, scans: `${target}/scans` };
  };
  const entries = (projectId: string) =>
    app.prisma.unscoped.auditLog.findMany({
      where: { projectId, resourceType: 'scan' },
      orderBy: { createdAt: 'asc' },
    });
  const pathOf = ({ method, path }: ReceivedCall) => `${method} ${path}`;

  describe('access', () => {
    const ID = randomUUID();
    const READS = [
      '',
      `/${ID}`,
      `/${ID}/resources`,
      `/${ID}/site-tree`,
      `/${ID}/alerts`,
    ];
    const WRITES: [string, string][] = [
      ['post', ''],
      ['post', '/preview'],
      ['patch', `/${ID}`],
      ['post', `/${ID}/validate`],
      ['post', `/${ID}/archive`],
      ['post', `/${ID}/start`],
      ['post', `/${ID}/cancel`],
    ];
    const FILES = [
      ['/import', 'report', 'zap.json'],
      ['/api-descriptions', 'file', 'openapi.json'],
    ];
    let scans: string;
    let ids: { projectId: string; targetId: string };
    beforeAll(async () => {
      ({ scans, ...ids } = await place());
    });
    const sendFiles = async (browser: Browser, status: number) => {
      for (const [path, field, name] of FILES) {
        await browser
          .post(`${scans}${path}`)
          .attach(field, Buffer.from('{}'), name)
          .expect(status);
      }
    };
    const send = (browser: Browser, method: string, path: string) =>
      browser[method as 'post'](`${scans}${path}`);

    it('lets every member read, for this project and target only', async () => {
      for (const { browser } of [reader, viewer, pentester, owner]) {
        for (const path of READS) {
          await browser.get(`${scans}${path}`).expect(200);
        }
      }
      expect(stub.calls).toHaveLength(READS.length * 4);
      for (const { claims, path } of stub.calls) {
        expect(claims).toMatchObject({ projectId: ids.projectId });
        const { searchParams } = new URL(path, APP);
        expect(searchParams.get('targetId')).toBe(ids.targetId);
      }
    });

    it('lets the owner, a PENTESTER member and ADMIN prepare', async () => {
      for (const browser of [owner.browser, pentester.browser, admin]) {
        for (const [method, path] of WRITES) {
          const res = await send(browser, method, path).send({});
          expect([path, res.status < 300]).toEqual([path, true]);
        }
        await sendFiles(browser, 201);
      }
    });

    it('refuses everybody else before calling the service', async () => {
      for (const [method, path] of WRITES) {
        await send(reader.browser, method, path).send({}).expect(403);
        await send(viewer.browser, method, path).send({}).expect(403);
        // A private project does not exist for who is not in it.
        await send(outsider.browser, method, path).send({}).expect(404);
      }
      await sendFiles(reader.browser, 403);
      await sendFiles(viewer.browser, 403);
      await sendFiles(outsider.browser, 404);
      await sendFiles(app.browser(), 401);
      for (const path of READS) {
        await outsider.browser.get(`${scans}${path}`).expect(404);
        await app.browser().get(`${scans}${path}`).expect(401);
      }
      expect(stub.calls).toEqual([]);
    });

    it('does not find a target through another project', async () => {
      const other = await place();
      const mixed = `${other.project}/targets/${ids.targetId}/scans`;
      const read = await admin.get(mixed).expect(404);
      expect(codeOf(read.body)).toBe('TARGET_NOT_FOUND');
      for (const [method, path] of WRITES) {
        await admin[method as 'post'](`${mixed}${path}`).send({}).expect(404);
      }
      expect(stub.calls).toEqual([]);
    });

    it('gives the options to every role, the add-ons to ADMIN only', async () => {
      const blocker = {
        code: 'ADD_ONS_MISSING',
        missingAddOns: ['ascanrules'],
      };
      const types = [
        { type: 'BASELINE', blocker: null },
        { type: 'ACTIVE', blocker },
      ];
      const data = { types, presets: [], limits: [], engines: [] };
      stub.reply = () => ({ status: 200, data });
      const url = '/api/v1/scan-options';
      const seen = await admin.get(url).expect(200);
      expect(dataOf(seen.body)).toEqual(data);
      for (const { browser } of [pentester, viewer]) {
        const res = await browser.get(url).expect(200);
        expect(dataOf(res.body)).toEqual({
          ...data,
          types: [
            types[0],
            { ...types[1], blocker: { ...blocker, missingAddOns: [] } },
          ],
        });
      }
      await app.browser().get(url).expect(401);
      expect(stub.calls).toHaveLength(3);
    });

    it('asks the service for the options', async () => {
      stub.reply = () => ({ status: 200, data: { types: [] } });
      await viewer.browser.get('/api/v1/scan-options').expect(200);
      expect(stub.calls.map(pathOf)).toEqual(['GET /api/v1/scans/options']);
    });

    it('forwards the filters, and refuses the unknown ones', async () => {
      const query = 'type=BASELINE&status=DRAFT&archived=true&search=week';
      await reader.browser.get(`${scans}?${query}`).expect(200);
      const { searchParams } = new URL(stub.calls[0].path, APP);
      expect(Object.fromEntries(searchParams)).toMatchObject({
        type: 'BASELINE',
        status: 'DRAFT',
        archived: 'true',
        search: 'week',
      });
      for (const bad of ['type=OTHER', 'status=OTHER', 'archived=x']) {
        await reader.browser.get(`${scans}?${bad}`).expect(400);
      }
    });
  });

  describe('across the projects', () => {
    const SEARCH = '/api/v1/scans';
    const targetIds = () =>
      stub.calls.flatMap(
        ({ body }) => (body as { targetIds: string[] }).targetIds,
      );

    it('only searches the targets that the user can open', async () => {
      const mine = await place();
      const other = await place();
      for (const { browser } of [owner, pentester, reader, viewer]) {
        stub.calls.length = 0;
        await browser.get(SEARCH).expect(200);
        expect(targetIds()).toEqual(
          expect.arrayContaining([mine.targetId, other.targetId]),
        );
        expect(stub.calls.map(pathOf)).toEqual(['POST /api/v1/scans/search']);
      }

      // Nothing to search: the service is not even called.
      stub.calls.length = 0;
      const none = await outsider.browser.get(SEARCH).expect(200);
      expect(none.body).toMatchObject({
        data: [],
        meta: { pagination: { total: 0 } },
      });
      await outsider.browser
        .get(`${SEARCH}?projectId=${mine.projectId}`)
        .expect(200);
      expect(stub.calls).toEqual([]);
      await app.browser().get(SEARCH).expect(401);
    });

    it('stops with the membership, and with a deleted target', async () => {
      const { projectId, project, target, targetId } = await place();
      await admin.delete(`${project}/members/${reader.user.id}`).expect(200);
      await reader.browser.get(`${SEARCH}?projectId=${projectId}`).expect(200);
      expect(stub.calls).toEqual([]);

      await admin.get(`${SEARCH}?targetId=${targetId}`).expect(200);
      expect(targetIds()).toEqual([targetId]);
      await admin.delete(target).expect(200);
      stub.calls.length = 0;
      await admin.get(`${SEARCH}?targetId=${targetId}`).expect(200);
      expect(stub.calls).toEqual([]);
    });

    it('forwards the filters, and names what the scans refer to', async () => {
      const { targetId, target, projectId } = await place();
      const { name } = await app.prisma.db.project.findUniqueOrThrow({
        where: { id: projectId },
      });
      stub.reply = () => ({
        status: 200,
        data: {
          items: [
            { id: 'a', targetId, createdBy: owner.user.id },
            { id: 'b', targetId, createdBy: null },
          ],
          total: 7,
        },
      });
      const res = await reader.browser
        .get(
          `${SEARCH}?projectId=${projectId}&preset=FAST&status=RUNNING&status=QUEUED&sortBy=name&sortOrder=asc&search=week&limit=2`,
        )
        .expect(200);
      expect(stub.calls[0].body).toEqual({
        targetIds: [targetId],
        preset: 'FAST',
        statuses: ['RUNNING', 'QUEUED'],
        sortBy: 'name',
        sortOrder: 'asc',
        search: 'week',
        archived: false,
        page: 1,
        limit: 2,
      });
      expect(res.body).toMatchObject({
        data: [
          {
            projectName: name,
            targetName: 'Shop',
            creator: { id: owner.user.id, name: owner.user.name },
            canEdit: false,
          },
          { projectName: name, targetName: 'Shop', creator: null },
        ],
        meta: { pagination: { total: 7, totalPages: 4 } },
      });

      const editors = [admin, owner.browser, pentester.browser];
      const canEdit = async (browser: Browser) => {
        const found = await browser.get(SEARCH).expect(200);
        return dataOf<{ canEdit: boolean }[]>(found.body)[0].canEdit;
      };
      for (const browser of editors) expect(await canEdit(browser)).toBe(true);
      expect(await canEdit(viewer.browser)).toBe(false);
      await admin.post(`${target}/archive`).expect(200);
      expect(await canEdit(admin)).toBe(false);

      stub.calls.length = 0;
      await reader.browser.get(`${SEARCH}?status=DRAFT`).expect(200);
      expect(stub.calls[0].body).toMatchObject({ statuses: ['DRAFT'] });
      for (const bad of ['status=OTHER', 'sortBy=type', 'projectId=1']) {
        await reader.browser.get(`${SEARCH}?${bad}`).expect(400);
      }
    });
  });

  describe('changes', () => {
    it('records who did what', async () => {
      const { projectId, targetId, scans } = await place();
      await pentester.browser.post(scans).send(scanBody()).expect(201);
      const { id } = stub.calls[0].body as { id: string };
      const scan = `${scans}/${id}`;
      await pentester.browser.patch(scan).send({ name: 'Other' }).expect(200);
      await pentester.browser.post(`${scan}/validate`).expect(200);
      await pentester.browser.post(`${scan}/archive`).expect(200);

      const logs = await entries(projectId);
      expect(logs.map(({ action }) => action)).toEqual([
        'SCAN_CREATED',
        'SCAN_UPDATED',
        'SCAN_VALIDATED',
        'SCAN_ARCHIVED',
      ]);
      for (const log of logs) {
        expect(log).toMatchObject({
          actorId: pentester.user.id,
          resourceId: id,
          outcome: 'SUCCESS',
          metadata: { targetId },
        });
      }
    });

    it('chooses the identifier itself', async () => {
      const { scans } = await place();
      const id = randomUUID();
      await owner.browser.post(scans).send(scanBody({ id })).expect(201);
      expect(stub.calls[0].body).not.toMatchObject({ id });
    });

    it('returns the refusals of the service, without an audit entry', async () => {
      const { projectId, scans } = await place();
      const details = [{ field: 'preset', message: 'unknown' }];
      stub.reply = () => ({
        status: 400,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid.', details },
      });
      const res = await owner.browser
        .post(scans)
        .send(scanBody({ preset: 'DEEP' }))
        .expect(400);
      expect(res.body).toMatchObject({ error: { details } });
      expect(await entries(projectId)).toEqual([]);
    });

    it('keeps a failure entry when the service does not answer', async () => {
      const { projectId, scans } = await place();
      stub.reply = () => ({ status: 503 });
      const res = await owner.browser.post(scans).send(scanBody()).expect(503);
      expect(codeOf(res.body)).toBe('AI_SERVICE_UNAVAILABLE');
      expect(await entries(projectId)).toMatchObject([
        { action: 'SCAN_CREATED', outcome: 'FAILURE' },
      ]);
    });

    it('changes nothing in an archived target or project', async () => {
      const { target, project, scans } = await place();
      await owner.browser.post(`${target}/archive`).expect(200);
      const archived = await owner.browser.post(scans).send(scanBody());
      expect(codeOf(archived.body)).toBe('TARGET_ARCHIVED');
      await owner.browser.get(scans).expect(200);
      await owner.browser.post(`${target}/unarchive`).expect(200);
      await admin.post(`${project}/archive`).expect(200);
      const closed = await owner.browser.post(scans).send(scanBody());
      expect(codeOf(closed.body)).toBe('PROJECT_ARCHIVED');
    });
  });

  describe('runs', () => {
    const ID = randomUUID();

    it('starts with the approved scope and the end of the engagement', async () => {
      const { projectId, targetId, project, scans } = await place();
      const launched = {
        type: 'FULL',
        policyId: randomUUID(),
        authProfileId: randomUUID(),
        apiImport: { format: 'SOAP', address: `${APP}/api`, allowWrites: true },
        configurationHash: 'a'.repeat(64),
        autoAnalysis: { maxFindings: 20 },
      };
      stub.reply = () => ({ status: 200, data: { ...launched, name: 'Any' } });
      const { engagementEndsAt } = dataOf<{ engagementEndsAt: string }>(
        (await admin.get(project).expect(200)).body,
      );
      const res = await pentester.browser
        .post(`${scans}/${ID}/start`)
        .send({ scope: {}, authorizedUntil: inDays(900) });
      expect(res.status).toBe(202);
      expect(stub.calls.map(pathOf)).toEqual([
        `GET /api/v1/scans/${ID}?targetId=${targetId}`,
        `POST /api/v1/scans/${ID}/start?targetId=${targetId}`,
      ]);
      expect(stub.calls[1].body).toEqual({
        scope: { ...SCOPE, revision: 1, baseUrl: APP },
        authorizedUntil: engagementEndsAt,
      });
      await pentester.browser.post(`${scans}/${ID}/cancel`).expect(200);
      const entry = {
        actorId: pentester.user.id,
        resourceId: ID,
        outcome: 'SUCCESS',
      };
      expect(await entries(projectId)).toMatchObject([
        // What was launched, and not only that something was.
        {
          ...entry,
          action: 'SCAN_STARTED',
          metadata: { targetId, ...launched },
        },
        { ...entry, action: 'SCAN_CANCELLED', metadata: { targetId } },
      ]);
    });

    it('does not start without an approved scope or out of the period', async () => {
      const { project, target, scans } = await place();
      await admin
        .patch(project)
        .send({
          engagementStartsAt: inDays(-2),
          engagementEndsAt: inDays(-1),
        })
        .expect(200);
      const started = () =>
        stub.calls.filter(({ path }) => path.includes('/start'));
      const late = await owner.browser.post(`${scans}/${ID}/start`).expect(409);
      expect(codeOf(late.body)).toBe('ENGAGEMENT_NOT_OPEN');
      await owner.browser
        .patch(target)
        .send({ scope: { ...SCOPE, excludePaths: [] } })
        .expect(200);
      const res = await owner.browser.post(`${scans}/${ID}/start`).expect(409);
      expect(codeOf(res.body)).toBe('TARGET_SCOPE_NOT_APPROVED');
      expect(started()).toEqual([]);
    });

    it('stops the scans when what allowed them changes', async () => {
      const { project, target, targetId, scans } = await place();
      const cancelled = () =>
        stub.calls.map(pathOf).filter((call) => call.includes('/scans/cancel'));
      const ofTarget = `POST /api/v1/scans/cancel?targetId=${targetId}`;
      const steps: [() => PromiseLike<{ status: number }>, string[]][] = [
        [() => owner.browser.patch(target).send({ name: 'Renamed' }), []],
        [
          () => owner.browser.patch(target).send({ environment: 'PRODUCTION' }),
          [ofTarget],
        ],
        [() => owner.browser.post(`${target}/archive`), [ofTarget]],
        [
          () => admin.patch(project).send({ engagementEndsAt: inDays(3) }),
          ['POST /api/v1/scans/cancel'],
        ],
        [() => admin.post(`${project}/archive`), ['POST /api/v1/scans/cancel']],
      ];
      for (const [step, expected] of steps) {
        stub.calls.length = 0;
        expect((await step()).status).toBe(200);
        expect(cancelled()).toEqual(expected);
      }
      const closed = await owner.browser.post(`${scans}/${ID}/start`);
      expect(codeOf(closed.body)).toBe('PROJECT_ARCHIVED');
    });

    it('can still be stopped on an archived target', async () => {
      const { target, scans } = await place();
      await owner.browser.post(`${target}/archive`).expect(200);
      const start = await owner.browser.post(`${scans}/${ID}/start`);
      expect(codeOf(start.body)).toBe('TARGET_ARCHIVED');
      await owner.browser.post(`${scans}/${ID}/cancel`).expect(200);
    });

    it('forwards the filters of the results, and refuses the unknown ones', async () => {
      const { scans } = await place();
      const parent = `${APP}/a&risk=LOW`;
      const asked: [string, object][] = [
        ['alerts?risk=HIGH&confidence=LOW&pluginId=0&search=x', {}],
        ['resources?source=CLIENT_SPIDER&search=x&page=2', {}],
        [`site-tree?parent=${encodeURIComponent(parent)}`, { parent }],
      ];
      for (const [path, expected] of asked) {
        stub.calls.length = 0;
        await reader.browser.get(`${scans}/${ID}/${path}`).expect(200);
        const wanted = new URL(path, APP).searchParams;
        const { searchParams } = new URL(stub.calls[0].path, APP);
        expect(Object.fromEntries(searchParams)).toMatchObject({
          ...Object.fromEntries(wanted),
          ...expected,
        });
      }
      for (const bad of [
        'alerts?risk=CRITICAL',
        'alerts?confidence=x',
        'alerts?pluginId=-1',
        'resources?source=AJAX',
        `site-tree?parent=${'x'.repeat(701)}`,
      ]) {
        await reader.browser.get(`${scans}/${ID}/${bad}`).expect(400);
      }
    });
  });

  describe('imports', () => {
    const REPORT = {
      '@programName': 'ZAP',
      site: [{ alerts: [{ evidence: 'not for the audit' }] }],
    };
    const file = Buffer.from(JSON.stringify(REPORT));
    const send = (scans: string, content = file, name = 'Nightly') =>
      pentester.browser
        .post(`${scans}/import`)
        .field('name', name)
        .field('scope', '{}')
        .attach('report', content, 'zap.json');

    it('gives the report and the approved scope to the service', async () => {
      const { projectId, targetId, scans } = await place();
      await send(scans).expect(201);
      expect(stub.calls.map(pathOf)).toEqual([
        `POST /api/v1/scans/import?targetId=${targetId}`,
      ]);
      const sent = stub.calls[0].body as { id: string };
      expect(sent).toEqual({
        id: expect.any(String) as string,
        name: 'Nightly',
        report: REPORT,
        scope: { ...SCOPE, revision: 1, baseUrl: APP },
      });
      const logs = await entries(projectId);
      expect(logs).toMatchObject([
        {
          action: 'SCAN_IMPORTED',
          actorId: pentester.user.id,
          resourceId: sent.id,
          outcome: 'SUCCESS',
          metadata: {
            targetId,
            name: 'Nightly',
            reportHash: createHash('sha256').update(file).digest('hex'),
          },
        },
      ]);
      expect(JSON.stringify(logs)).not.toContain('not for the audit');
    });

    it('takes a larger file than any other request, up to a limit', async () => {
      const { projectId, scans } = await place();
      const report = (size: number) =>
        Buffer.from(JSON.stringify({ text: 'x'.repeat(size) }));
      await send(scans, report(3_000_000)).expect(201);
      const res = await send(scans, report(10_500_000)).expect(413);
      expect(codeOf(res.body)).toBe('PAYLOAD_TOO_LARGE');
      expect(stub.calls).toHaveLength(1);
      expect(await entries(projectId)).toHaveLength(1);
    });

    it('refuses what is not a file of JSON', async () => {
      const { scans } = await place();
      const refused = [
        await send(scans, Buffer.from('<html>')),
        await send(scans, Buffer.from('')),
        await pentester.browser.post(`${scans}/import`).field('name', 'None'),
        await pentester.browser.post(`${scans}/import`).send({ report: '{}' }),
      ];
      for (const res of refused) {
        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({
          error: { details: [{ field: 'report' }] },
        });
      }
      expect(stub.calls).toEqual([]);
    });

    const folderOf = (projectId: string, targetId = '') =>
      join(TEST_UPLOADS_DIR, 'scan-reports', projectId, targetId);
    const stored = (projectId: string, targetId: string) =>
      readdir(folderOf(projectId, targetId)).catch(() => []);

    it('keeps the file as it was sent, under a name of its own', async () => {
      const { projectId, targetId, scans } = await place();
      await send(scans).expect(201);
      const { id } = stub.calls[0].body as { id: string };
      const names = await stored(projectId, targetId);
      expect(names).toHaveLength(1);
      const [day, time, ...rest] = names[0].split('_');
      expect(day).toBe(new Date().toISOString().slice(0, 10));
      expect(time).toMatch(/^[0-9]{6}Z$/);
      expect(rest).toEqual(['shop', 'zap-report', `${id.slice(0, 8)}.json`]);
      const path = join(folderOf(projectId, targetId), names[0]);
      expect(await readFile(path)).toEqual(file);
      const [{ metadata }] = await entries(projectId);
      expect(metadata).toMatchObject({
        reportFile: `scan-reports/${projectId}/${targetId}/${names[0]}`,
      });
    });

    it('keeps no file without its scan', async () => {
      const { projectId, targetId, scans } = await place();
      stub.reply = () => ({ status: 503 });
      await send(scans).expect(503);
      await viewer.browser
        .post(`${scans}/import`)
        .attach('report', file, 'zap.json')
        .expect(403);
      expect(await stored(projectId, targetId)).toEqual([]);
    });

    it('imports nothing when the file cannot be stored', async () => {
      const { projectId, scans } = await place();
      // The first import makes the folder of the reports.
      await send((await place()).scans).expect(201);
      stub.calls.length = 0;
      // A file where the folder of the project should be.
      await writeFile(folderOf(projectId), '');
      const res = await send(scans).expect(503);
      await unlink(folderOf(projectId));
      expect(codeOf(res.body)).toBe('SERVICE_UNAVAILABLE');
      expect(JSON.stringify(res.body)).not.toContain('uploads');
      expect(stub.calls).toEqual([]);
      expect(await entries(projectId)).toEqual([]);
    });

    it('erases the files with their target, then with their project', async () => {
      const { projectId, project, targetId, target, scans } = await place();
      stub.reply = () => ({ status: 200, data: { count: 1 } });
      await send(scans).expect(201);
      await admin.delete(target).expect(200);
      expect(await stored(projectId, targetId)).toHaveLength(1);
      await admin.delete(`${target}/permanent`).expect(200);
      expect(await readdir(folderOf(projectId))).toEqual([]);

      await admin.delete(project).expect(200);
      await admin.delete(`${project}/permanent`).expect(200);
      await expect(readdir(folderOf(projectId))).rejects.toThrow(/ENOENT/);
    });

    it('needs an approved scope, but no open testing period', async () => {
      const { project, target, scans } = await place();
      await admin
        .patch(project)
        .send({
          engagementStartsAt: inDays(-2),
          engagementEndsAt: inDays(-1),
        })
        .expect(200);
      await send(scans).expect(201);
      await owner.browser
        .patch(target)
        .send({ scope: { ...SCOPE, excludePaths: [] } })
        .expect(200);
      const res = await send(scans).expect(409);
      expect(codeOf(res.body)).toBe('TARGET_SCOPE_NOT_APPROVED');
    });
  });

  describe('descriptions of an API', () => {
    const CONTENT =
      '\uFEFF{"openapi": "3.1.0", "info": {"title": "not audited"}}';
    const send = (scans: string, content = Buffer.from(CONTENT)) =>
      pentester.browser
        .post(`${scans}/api-descriptions`)
        .field('format', 'OPENAPI')
        .attach('file', content, 'évaluation token=abcdef123456.json');
    const added = (projectId: string) =>
      app.prisma.unscoped.auditLog.findMany({
        where: { projectId, resourceType: 'scan_api_description' },
      });

    it('gives the file to the service, and only tells its name and hash', async () => {
      const { projectId, targetId, scans } = await place();
      stub.reply = () => ({ status: 201, data: { format: 'OPENAPI' } });
      const res = await send(scans).expect(201);
      expect(dataOf(res.body)).toEqual({ format: 'OPENAPI' });
      expect(stub.calls.map(pathOf)).toEqual([
        `POST /api/v1/scans/api-descriptions?targetId=${targetId}`,
      ]);
      const sent = stub.calls[0].body as { id: string };
      expect(sent).toEqual({
        id: expect.any(String) as string,
        format: 'OPENAPI',
        fileName: 'évaluation token=abcdef123456.json',
        content: CONTENT.slice(1),
      });
      const logs = await added(projectId);
      expect(logs).toMatchObject([
        {
          action: 'SCAN_API_DESCRIPTION_ADDED',
          actorId: pentester.user.id,
          resourceId: sent.id,
          outcome: 'SUCCESS',
          metadata: {
            targetId,
            format: 'OPENAPI',
            fileHash: createHash('sha256').update(CONTENT).digest('hex'),
          },
        },
      ]);
      expect(JSON.stringify(logs)).not.toMatch(/not audited|abcdef123456/);
    });

    it('takes a file of text, up to a limit', async () => {
      const { projectId, scans } = await place();
      await send(scans, Buffer.alloc(3_000_000, 'x')).expect(201);
      const res = await send(scans, Buffer.alloc(5_500_000, 'x')).expect(413);
      expect(codeOf(res.body)).toBe('PAYLOAD_TOO_LARGE');
      const refused = [
        await send(scans, Buffer.from([0xff, 0xfe, 0x00])),
        await pentester.browser
          .post(`${scans}/api-descriptions`)
          .send({ format: 'OPENAPI', file: '{}' }),
      ];
      for (const { status, body } of refused) {
        expect(status).toBe(400);
        expect(body).toMatchObject({ error: { details: [{ field: 'file' }] } });
      }
      expect(stub.calls).toHaveLength(1);
      expect(await added(projectId)).toHaveLength(1);
    });

    it('keeps nothing for an archived target', async () => {
      const { projectId, target, scans } = await place();
      await owner.browser.post(`${target}/archive`).expect(200);
      stub.calls.length = 0;
      const res = await send(scans).expect(409);
      expect(codeOf(res.body)).toBe('TARGET_ARCHIVED');
      expect(stub.calls).toEqual([]);
      expect(await added(projectId)).toEqual([]);
    });
  });

  describe('scope and testing period', () => {
    const ID = randomUUID();
    const issuesOf = async (scans: string) => {
      const res = await owner.browser
        .post(`${scans}/preview`)
        .send(scanBody())
        .expect(200);
      const { issues } = dataOf<{ issues: { field: string }[] }>(res.body);
      return issues.map(({ field }) => field);
    };

    it('always gives the scope of the target, never one from the request', async () => {
      const { scans } = await place();
      const scope = { ...SCOPE, allowedOrigins: ['https://evil.example'] };
      for (const path of ['/preview', `/${ID}/validate`]) {
        await owner.browser
          .post(`${scans}${path}`)
          .send({ ...scanBody(), scope })
          .expect(200);
        expect(stub.calls.at(-1)?.body).toMatchObject({
          scope: { ...SCOPE, revision: 1, baseUrl: APP },
        });
      }
      expect(await issuesOf(scans)).toEqual([]);
    });

    it('needs an approved scope to validate, not to prepare', async () => {
      const { projectId, target, scans } = await place();
      await owner.browser
        .patch(target)
        .send({ environment: 'PRODUCTION' })
        .expect(200);
      await owner.browser.post(scans).send(scanBody()).expect(201);
      stub.reply = () => ({
        status: 200,
        data: { configuration: {}, issues: [], notices: [{ field: 'x' }] },
      });
      const told = await owner.browser.post(`${scans}/preview`).send({});
      expect(dataOf(told.body)).toMatchObject({
        issues: [{ field: 'scope' }],
        notices: [{ field: 'x' }],
      });
      stub.calls.length = 0;
      const res = await owner.browser.post(`${scans}/${ID}/validate`);
      expect(res.status).toBe(409);
      expect(codeOf(res.body)).toBe('TARGET_SCOPE_NOT_APPROVED');
      expect(stub.calls).toEqual([]);
      const actions = (await entries(projectId)).map(({ action }) => action);
      expect(actions).toEqual(['SCAN_CREATED']);
    });

    it.each([
      ['UPCOMING', 1, 2],
      ['CLOSED', -2, -1],
    ])(
      'does not validate when the engagement is %s',
      async (status, start, end) => {
        const { project, scans } = await place();
        await admin
          .patch(project)
          .send({
            engagementStartsAt: inDays(start),
            engagementEndsAt: inDays(end),
          })
          .expect(200);
        expect(await issuesOf(scans)).toEqual(['engagement']);
        stub.calls.length = 0;
        const res = await owner.browser.post(`${scans}/${ID}/validate`);
        expect(res.body).toMatchObject({
          error: {
            code: 'ENGAGEMENT_NOT_OPEN',
            details: { engagementStatus: status },
          },
        });
        expect(stub.calls).toEqual([]);
      },
    );
  });
});
