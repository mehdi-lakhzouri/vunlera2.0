import { randomUUID } from 'node:crypto';
import { softDelete } from '../src/core/prisma/soft-delete';
import type { User } from '../src/generated/prisma/client';
import { AuditService } from '../src/modules/audit/audit.service';
import { PASSWORD, TestApp, totpFrom } from './support/test-app';

const URL_ = '/api/v1/invitations';
const PERSON = { firstName: 'Ada', lastName: 'Lovelace', password: PASSWORD };

interface Invitation {
  id: string;
  email: string;
  status: string;
  lastSentAt: string | null;
  sendCount: number;
}

describe('Invitations (e2e)', () => {
  let app: TestApp;
  let admin: Awaited<ReturnType<TestApp['signInWithMfa']>>['browser'];
  let adminUser: User;

  beforeAll(async () => {
    app = await TestApp.start();
    adminUser = await app.createUser('ADMIN');
    admin = (await app.signInWithMfa(adminUser)).browser;
  });
  afterAll(() => app.stop());

  const newEmail = () => `${randomUUID()}@vunlera.test`;
  const dataOf = <T = Invitation>(body: unknown) => (body as { data: T }).data;
  const codeOf = (body: unknown) =>
    (body as { error: { code: string } | null }).error?.code;

  const createProject = () =>
    app.prisma.db.project.create({
      data: { name: 'Apollo', slug: randomUUID(), ownerId: adminUser.id },
    });

  /** Token of the latest e-mail, the only place where it exists in clear. */
  const tokenFor = (email: string): string => {
    const mail = app.mails.filter((m) => m.to === email).at(-1);
    return /#token=([\w-]+)/.exec(mail!.text)![1];
  };

  const invite = async (body: object = {}, browser = admin) => {
    const email = newEmail();
    const res = await browser
      .post(URL_)
      .send({ email, role: 'VIEWER', ...body })
      .expect(201);
    return { ...dataOf(res.body), token: tokenFor(email) };
  };

  const accept = (token: string, body: object = {}) =>
    app
      .browser()
      .post(`${URL_}/accept`)
      .send({ token, ...PERSON, ...body });

  const preview = (token: string) =>
    app.browser().post(`${URL_}/preview`).send({ token });

  const update = (id: string, data: object) =>
    app.prisma.unscoped.userInvitation.update({ where: { id }, data });
  const expire = (id: string) =>
    update(id, { expiresAt: new Date(Date.now() - 1000) });
  /** Skips the wait between two e-mails. */
  const coolDown = (id: string) =>
    update(id, { lastSentAt: new Date(Date.now() - 61_000) });

  const findUser = (email: string) =>
    app.prisma.unscoped.user.findUnique({ where: { email } });
  const actionsOn = async (invitationId: string) =>
    (
      await app.prisma.unscoped.auditLog.findMany({
        where: { resourceType: 'invitation', resourceId: invitationId },
        orderBy: { createdAt: 'asc' },
      })
    ).map((log) => log.action);

  describe('creation', () => {
    it('e-mails a link whose token is neither returned nor stored', async () => {
      const email = newEmail();
      const res = await admin
        .post(URL_)
        .send({ email: ` ${email.toUpperCase()} `, role: 'PENTESTER' })
        .expect(201);
      const invitation = dataOf(res.body);
      expect(invitation).toMatchObject({
        email,
        role: 'PENTESTER',
        status: 'PENDING',
        project: null,
        sendCount: 1,
        invitedBy: { id: adminUser.id },
      });
      const token = tokenFor(email);
      const mail = app.mails.find((m) => m.to === email);
      expect(mail?.text).toContain(
        `http://localhost:3000/accept-invitation#token=${token}`,
      );
      expect(res.text).not.toContain(token);
      expect(res.text).not.toMatch(/tokenHash/i);

      const where = { id: invitation.id };
      const row = await app.prisma.db.userInvitation.findUnique({ where });
      const logs = await app.prisma.unscoped.auditLog.findMany({
        where: { resourceId: invitation.id },
      });
      expect(JSON.stringify([row, logs])).not.toContain(token);
      expect(logs.map((log) => log.action)).toEqual(['INVITATION_CREATED']);
      expect(logs[0].actorId).toBe(adminUser.id);
      // The account does not exist before activation.
      expect(await findUser(email)).toBeNull();
    });

    it('is closed to PENTESTER, VIEWER and anonymous callers', async () => {
      const { id } = await invite();
      const pentester = (
        await app.signInWithMfa(await app.createUser('PENTESTER'))
      ).browser;
      const viewer = app.browser();
      await app.signIn(viewer, (await app.createUser('VIEWER')).email);

      const body = { email: newEmail(), role: 'ADMIN' };
      for (const [browser, status] of [
        [pentester, 403],
        [viewer, 403],
        [app.browser(), 401],
      ] as const) {
        await browser.get(URL_).expect(status);
        await browser.get(`${URL_}/${id}`).expect(status);
        await browser.post(URL_).send(body).expect(status);
        await browser
          .post(`${URL_}/bulk`)
          .send({ invitations: [body] })
          .expect(status);
        await browser.post(`${URL_}/${id}/resend`).expect(status);
        await browser.post(`${URL_}/${id}/revoke`).send({}).expect(status);
      }
      expect(app.mails.some((m) => m.to === body.email)).toBe(false);
    });

    it('refuses existing accounts, deleted ones included', async () => {
      const user = await app.createUser('VIEWER');
      const send = () =>
        admin.post(URL_).send({ email: user.email, role: 'VIEWER' });
      expect(codeOf((await send().expect(409)).body)).toBe(
        'USER_ALREADY_EXISTS',
      );
      await app.prisma.unscoped.user.update({
        where: { id: user.id },
        data: softDelete(adminUser.id),
      });
      expect(codeOf((await send().expect(409)).body)).toBe(
        'USER_ALREADY_EXISTS',
      );
    });

    it('keeps one pending invitation per address, even under a race', async () => {
      const email = newEmail();
      const responses = await Promise.all(
        Array.from({ length: 5 }, () =>
          admin.post(URL_).send({ email, role: 'VIEWER' }),
        ),
      );
      expect(responses.map((res) => res.status).sort()).toEqual([
        201, 409, 409, 409, 409,
      ]);
      const refused = responses.find((res) => res.status === 409);
      expect(codeOf(refused?.body)).toBe('INVITATION_ALREADY_PENDING');
      expect(app.mails.filter((m) => m.to === email)).toHaveLength(1);
    });

    it('allows a new invitation once the previous one expired', async () => {
      const { id, email } = await invite();
      await expire(id);
      await admin.post(URL_).send({ email, role: 'VIEWER' }).expect(201);
      const old = await admin.get(`${URL_}/${id}`).expect(200);
      expect(dataOf(old.body).status).toBe('EXPIRED');
    });

    it('checks the project and its role', async () => {
      const project = await createProject();
      const send = (body: object) =>
        admin.post(URL_).send({ email: newEmail(), ...body });

      const tooHigh = await send({
        role: 'VIEWER',
        projectId: project.id,
        projectRole: 'PENTESTER',
      }).expect(400);
      expect(codeOf(tooHigh.body)).toBe('PROJECT_ROLE_EXCEEDS_GLOBAL_ROLE');

      await app.prisma.db.project.update({
        where: { id: project.id },
        data: softDelete(adminUser.id),
      });
      const gone = await send({
        role: 'VIEWER',
        projectId: project.id,
        projectRole: 'VIEWER',
      }).expect(404);
      expect(codeOf(gone.body)).toBe('PROJECT_NOT_FOUND');
    });

    it('treats bulk entries independently', async () => {
      const existing = await app.createUser('VIEWER');
      const [first, second] = [newEmail(), newEmail()];
      const res = await admin
        .post(`${URL_}/bulk`)
        .send({
          invitations: [
            { email: first, role: 'ADMIN' },
            { email: existing.email, role: 'VIEWER' },
            { email: first.toUpperCase(), role: 'VIEWER' },
            { email: second, role: 'PENTESTER' },
          ],
        })
        .expect(200);
      expect(dataOf(res.body)).toMatchObject({
        invited: 2,
        refused: 2,
        results: [
          { email: first, errorCode: null, invitation: { role: 'ADMIN' } },
          { errorCode: 'USER_ALREADY_EXISTS', invitation: null },
          { email: first, errorCode: 'INVITATION_ALREADY_PENDING' },
          { email: second, errorCode: null },
        ],
      });

      const malformed = await admin
        .post(`${URL_}/bulk`)
        .send({
          invitations: [
            { email: newEmail(), role: 'VIEWER' },
            { email: 'nope', role: 'VIEWER' },
          ],
        })
        .expect(400);
      expect(malformed.body).toMatchObject({
        error: { details: [{ field: 'invitations.1.email' }] },
      });
    });

    it('lists with filters and pagination', async () => {
      const project = await createProject();
      const join = { projectId: project.id, projectRole: 'VIEWER' };
      const pending = await invite(join);
      const expired = await invite(join);
      await expire(expired.id);
      const get = async (query: string) => {
        const res = await admin
          .get(`${URL_}?projectId=${project.id}${query}`)
          .expect(200);
        return dataOf<Invitation[]>(res.body).map((item) => item.id);
      };
      expect(await get('')).toEqual([expired.id, pending.id]);
      expect(await get('&limit=1&page=2')).toEqual([pending.id]);
      expect(await get('&status=PENDING')).toEqual([pending.id]);
      expect(await get('&status=EXPIRED')).toEqual([expired.id]);
      expect(await get(`&search=${pending.email.slice(0, 12)}`)).toEqual([
        pending.id,
      ]);
      expect(await get('&role=ADMIN')).toEqual([]);
    });
  });

  describe('activation', () => {
    it('creates the account, its membership and its trail', async () => {
      const project = await createProject();
      const { id, email, token } = await invite({
        role: 'PENTESTER',
        projectId: project.id,
        projectRole: 'PENTESTER',
      });
      const seen = await preview(token).expect(200);
      expect(dataOf(seen.body)).toMatchObject({
        email,
        role: 'PENTESTER',
        projectName: 'Apollo',
        mfaRequired: true,
      });

      const res = await accept(token).expect(201);
      const { userId } = dataOf<{ userId: string }>(res.body);
      expect(dataOf(res.body)).toEqual({
        userId,
        email,
        role: 'PENTESTER',
        projectId: project.id,
        mfaRequired: true,
      });
      expect(res.get('Set-Cookie')).toBeUndefined();

      expect(await findUser(email)).toMatchObject({
        id: userId,
        name: 'Ada Lovelace',
        role: 'PENTESTER',
        emailVerified: true,
      });
      const members = await app.prisma.db.projectMember.findMany({
        where: { userId },
      });
      expect(members).toMatchObject([
        { projectId: project.id, role: 'PENTESTER', addedById: adminUser.id },
      ]);
      const account = await app.prisma.unscoped.account.findFirstOrThrow({
        where: { userId },
      });
      expect(account.password).toMatch(/^\$argon2id\$/);

      expect(await actionsOn(id)).toEqual([
        'INVITATION_CREATED',
        'INVITATION_ACCEPTED',
      ]);
      expect((await app.auditActions(userId)).sort()).toEqual([
        'ACCOUNT_CREATED',
        'EMAIL_VERIFIED',
        'INVITATION_ACCEPTED',
        'PROJECT_MEMBER_ADDED',
      ]);
      const notifications = await app.prisma.unscoped.notification.findMany({
        where: { projectId: project.id },
        orderBy: { type: 'asc' },
      });
      expect(notifications).toMatchObject([
        { type: 'INVITATION_ACCEPTED', recipientId: adminUser.id },
        { type: 'PROJECT_MEMBER_ADDED', recipientId: userId },
      ]);
    });

    it.each([
      ['ADMIN', true],
      ['PENTESTER', true],
      ['VIEWER', false],
    ] as const)('leads %s to MFA when required', async (role, mfaRequired) => {
      const { email, token } = await invite({ role });
      const res = await accept(token).expect(201);
      expect(dataOf(res.body)).toMatchObject({ role, mfaRequired });

      const browser = app.browser();
      await app.signIn(browser, email).expect(200);
      const status = async () => {
        const me = await browser.get('/api/v1/users/me').expect(200);
        return dataOf<{ mfaStatus: string }>(me.body).mfaStatus;
      };
      if (!mfaRequired) {
        expect(await status()).toBe('satisfied');
        return;
      }
      expect(await status()).toBe('enrollment_required');
      const blocked = await browser.get(URL_).expect(403);
      expect(codeOf(blocked.body)).toBe('MFA_ENROLLMENT_REQUIRED');

      const enabled = await browser
        .post('/api/v1/auth/two-factor/enable')
        .send({ password: PASSWORD })
        .expect(200);
      const { totpURI } = enabled.body as { totpURI: string };
      await browser
        .post('/api/v1/auth/two-factor/verify-totp')
        .send({ code: totpFrom(totpURI) })
        .expect(200);
      expect(await status()).toBe('satisfied');
      await browser.get(URL_).expect(role === 'ADMIN' ? 200 : 403);
    });

    it('accepts one of several simultaneous requests', async () => {
      const { id, email, token } = await invite();
      const responses = await Promise.all(
        Array.from({ length: 12 }, () => accept(token)),
      );
      const statuses = responses.map((res) => res.status).sort();
      expect(statuses).toEqual([201, ...Array<number>(11).fill(409)]);
      expect(await app.prisma.db.user.count({ where: { email } })).toBe(1);
      const actions = await actionsOn(id);
      expect(actions.filter((a) => a === 'INVITATION_ACCEPTED')).toHaveLength(
        1,
      );
    });

    it('refuses a replay and records it', async () => {
      const { id, email, token } = await invite();
      await accept(token).expect(201);
      const replay = await accept(token, {
        password: 'Attacker-Password-1',
      }).expect(409);
      expect(codeOf(replay.body)).toBe('INVITATION_ALREADY_ACCEPTED');
      await preview(token).expect(409);
      await app.signIn(app.browser(), email).expect(200);
      expect(await actionsOn(id)).toContain('INVITATION_REFUSED');
    });

    it('refuses any attempt to change role, address or project', async () => {
      const { email, token } = await invite();
      for (const extra of [
        { role: 'ADMIN' },
        { email: newEmail() },
        { projectId: randomUUID() },
        { emailVerified: true },
      ]) {
        await accept(token, extra).expect(400);
      }
      await accept(token).expect(201);
      expect(await findUser(email)).toMatchObject({ role: 'VIEWER' });
    });

    it('refuses unknown, malformed and expired tokens', async () => {
      const unknown = await accept('A'.repeat(43)).expect(404);
      expect(codeOf(unknown.body)).toBe('INVITATION_NOT_FOUND');
      await accept('short').expect(400);

      const { id, email, token } = await invite();
      await expire(id);
      const late = await accept(token).expect(410);
      expect(codeOf(late.body)).toBe('INVITATION_EXPIRED');
      expect(await findUser(email)).toBeNull();
    });

    it('rolls everything back when one step fails', async () => {
      const project = await createProject();
      const { email, id, token } = await invite({
        projectId: project.id,
        projectRole: 'VIEWER',
      });
      const audit = app.nest.get(AuditService);
      const record = audit.record.bind(audit);
      const spy = jest
        .spyOn(audit, 'record')
        .mockImplementation((event, tx) =>
          event.action === 'PROJECT_MEMBER_ADDED'
            ? Promise.reject(new Error('audit is down'))
            : record(event, tx),
        );
      await accept(token).expect(500);
      spy.mockRestore();

      // The account itself is written by Better Auth.
      expect(await findUser(email)).toBeNull();
      const where = { projectId: project.id };
      expect(await app.prisma.db.projectMember.count({ where })).toBe(0);
      expect(await app.prisma.db.notification.count({ where })).toBe(0);
      expect(await actionsOn(id)).toEqual(['INVITATION_CREATED']);
      await accept(token).expect(201);
    });

    it('depends on an issuer who is still an active ADMIN', async () => {
      const issuer = await app.createUser('ADMIN');
      const { browser } = await app.signInWithMfa(issuer);
      const { id, email, token } = await invite({ role: 'ADMIN' }, browser);
      await app.prisma.unscoped.user.update({
        where: { id: issuer.id },
        data: { banned: true },
      });
      const refused = await accept(token).expect(410);
      expect(codeOf(refused.body)).toBe('INVITATION_NO_LONGER_VALID');
      await preview(token).expect(410);

      // Another ADMIN takes responsibility for it.
      await coolDown(id);
      await admin.post(`${URL_}/${id}/resend`).expect(200);
      await accept(tokenFor(email)).expect(201);
    });

    it('follows the project into its archive and out of it', async () => {
      const project = await createProject();
      const join = { projectId: project.id, projectRole: 'VIEWER' };
      const { id, email, token } = await invite(join);
      const archive = (status: 'ARCHIVED' | 'ACTIVE') =>
        app.prisma.db.project.update({
          where: { id: project.id },
          data: { status },
        });
      await archive('ARCHIVED');

      // The same answer as adding a member from the project.
      await preview(token).expect(410);
      const refused = await accept(token).expect(410);
      expect(codeOf(refused.body)).toBe('INVITATION_NO_LONGER_VALID');
      expect(await findUser(email)).toBeNull();
      const another = await admin
        .post(URL_)
        .send({ email: newEmail(), role: 'VIEWER', ...join })
        .expect(409);
      expect(codeOf(another.body)).toBe('PROJECT_ARCHIVED');
      await coolDown(id);
      const resent = await admin.post(`${URL_}/${id}/resend`).expect(409);
      expect(codeOf(resent.body)).toBe('PROJECT_ARCHIVED');

      await archive('ACTIVE');
      await accept(token).expect(201);
      const where = { projectId: project.id, user: { email } };
      expect(await app.prisma.db.projectMember.count({ where })).toBe(1);
    });

    it('stops when the project was deleted', async () => {
      const project = await createProject();
      const { email, token } = await invite({
        projectId: project.id,
        projectRole: 'VIEWER',
      });
      await app.prisma.db.project.update({
        where: { id: project.id },
        data: softDelete(adminUser.id),
      });
      await accept(token).expect(410);
      expect(await findUser(email)).toBeNull();
    });
  });

  describe('resend and revoke', () => {
    it('replaces the token and reopens an expired invitation', async () => {
      const { id, email, token } = await invite();
      const early = await admin.post(`${URL_}/${id}/resend`).expect(429);
      expect(codeOf(early.body)).toBe('INVITATION_RESENT_TOO_SOON');

      await coolDown(id);
      await expire(id);
      const res = await admin.post(`${URL_}/${id}/resend`).expect(200);
      expect(dataOf(res.body)).toMatchObject({
        status: 'PENDING',
        sendCount: 2,
      });
      const renewed = tokenFor(email);
      expect(renewed).not.toBe(token);
      await accept(token).expect(404);
      await accept(renewed).expect(201);
      const late = await admin.post(`${URL_}/${id}/resend`).expect(409);
      expect(codeOf(late.body)).toBe('INVITATION_ALREADY_ACCEPTED');
    });

    it('sends one e-mail for simultaneous resends', async () => {
      const { id, email } = await invite();
      await coolDown(id);
      const responses = await Promise.all(
        Array.from({ length: 4 }, () => admin.post(`${URL_}/${id}/resend`)),
      );
      expect(responses.map((res) => res.status).sort()).toEqual([
        200, 429, 429, 429,
      ]);
      expect(app.mails.filter((m) => m.to === email)).toHaveLength(2);
    });

    it('revokes for good', async () => {
      const { id, email, token } = await invite();
      const res = await admin
        .post(`${URL_}/${id}/revoke`)
        .send({ reason: 'Wrong person' })
        .expect(200);
      expect(dataOf(res.body).status).toBe('REVOKED');

      expect(codeOf((await accept(token).expect(410)).body)).toBe(
        'INVITATION_REVOKED',
      );
      await admin.post(`${URL_}/${id}/revoke`).send({}).expect(410);
      await admin.post(`${URL_}/${id}/resend`).expect(410);
      expect(await findUser(email)).toBeNull();
      const log = await app.prisma.unscoped.auditLog.findFirstOrThrow({
        where: { resourceId: id, action: 'INVITATION_REVOKED' },
      });
      expect(log.metadata).toMatchObject({ reason: 'Wrong person' });
      // The address is free again.
      await admin.post(URL_).send({ email, role: 'VIEWER' }).expect(201);
    });

    it('lets either revocation or acceptance win, never both', async () => {
      for (let i = 0; i < 5; i++) {
        const { id, email, token } = await invite();
        const [accepted, revoked] = await Promise.all([
          accept(token),
          admin.post(`${URL_}/${id}/revoke`).send({}),
        ]);
        const won = [accepted.status === 201, revoked.status === 200];
        expect(won.filter(Boolean)).toHaveLength(1);
        expect((await findUser(email)) !== null).toBe(won[0]);
      }
    });

    it('answers 404 for an unknown invitation', async () => {
      const url = `${URL_}/${randomUUID()}`;
      await admin.get(url).expect(404);
      await admin.post(`${url}/resend`).expect(404);
      await admin.post(`${url}/revoke`).send({}).expect(404);
    });
  });

  it('reports an e-mail that could not be sent', async () => {
    app.failNextMail();
    const email = newEmail();
    const res = await admin
      .post(URL_)
      .send({ email, role: 'VIEWER' })
      .expect(201);
    const { id } = dataOf(res.body);

    const notification = await app.eventually(() =>
      app.prisma.unscoped.notification.findFirst({ where: { entityId: id } }),
    );
    expect(notification).toMatchObject({
      type: 'INVITATION_DELIVERY_FAILED',
      recipientId: adminUser.id,
    });
    expect(await actionsOn(id)).toContain('INVITATION_DELIVERY_FAILED');
    const after = await admin.get(`${URL_}/${id}`).expect(200);
    expect(dataOf(after.body).lastSentAt).toBeNull();
    // No cooldown after a failure.
    await admin.post(`${URL_}/${id}/resend`).expect(200);
  });

  it('is the only way to create an account', async () => {
    await admin
      .post('/api/v1/auth/admin/create-user')
      .send({ email: newEmail(), name: 'X', password: PASSWORD, role: 'ADMIN' })
      .expect(404);
  });

  it('is documented in Swagger', async () => {
    const res = await app.browser().get('/api/docs-json').expect(200);
    const { paths, components } = res.body as {
      paths: Record<string, object>;
      components: { schemas: Record<string, object> };
    };
    expect(Object.keys(paths)).toEqual(
      expect.arrayContaining([
        URL_,
        `${URL_}/bulk`,
        `${URL_}/preview`,
        `${URL_}/accept`,
        `${URL_}/{id}`,
        `${URL_}/{id}/resend`,
        `${URL_}/{id}/revoke`,
      ]),
    );
    expect(components.schemas).toHaveProperty('InvitationDto');
    expect(JSON.stringify(components)).not.toContain('tokenHash');
  });
});
