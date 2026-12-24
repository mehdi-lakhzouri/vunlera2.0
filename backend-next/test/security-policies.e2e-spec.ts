import type {
  AuthenticationPolicy,
  User,
} from '../src/generated/prisma/client';
import { codeOf, dataOf, PASSWORD, TestApp } from './support/test-app';

const URL_ = '/api/v1/security-policies';
const ME = '/api/v1/users/me';

describe('Security policies (e2e)', () => {
  let app: TestApp;
  let admin: ReturnType<TestApp['browser']>;
  let adminUser: User;
  let original: AuthenticationPolicy[];

  beforeAll(async () => {
    app = await TestApp.start();
    adminUser = await app.createUser('ADMIN');
    admin = await app.signedInBrowser(adminUser);
    original = await app.prisma.db.authenticationPolicy.findMany();
  });
  afterEach(async () => {
    for (const data of original) {
      await app.prisma.db.authenticationPolicy.update({
        where: { role: data.role },
        data,
      });
    }
  });
  afterAll(() => app.stop());

  const update = (role: string, body: object, browser = admin) =>
    browser.patch(`${URL_}/${role}`).send(body);

  it('lists the three roles', async () => {
    const res = await admin.get(URL_).expect(200);
    const policies = dataOf<{ role: string }[]>(res.body);
    expect(policies.map(({ role }) => role).sort()).toEqual([
      'ADMIN',
      'PENTESTER',
      'VIEWER',
    ]);
  });

  it('applies to the next request, audits, and tells other ADMINs', async () => {
    const colleague = await app.createUser('ADMIN');
    const viewer = await app.signedInBrowser(await app.createUser('VIEWER'));
    const since = new Date();
    const res = await update('VIEWER', { mfaRequired: true }).expect(200);
    expect(dataOf(res.body)).toMatchObject({
      role: 'VIEWER',
      mfaRequired: true,
      updatedBy: { id: adminUser.id },
    });
    const me = await viewer.get(ME).expect(200);
    expect(dataOf(me.body)).toMatchObject({ mfaStatus: 'enrollment_required' });

    // Nothing changes, nothing is recorded.
    await update('VIEWER', { mfaRequired: true }).expect(200);
    const logs = await app.prisma.unscoped.auditLog.findMany({
      where: { action: 'SECURITY_POLICY_UPDATED', createdAt: { gte: since } },
    });
    expect(logs).toMatchObject([
      {
        actorId: adminUser.id,
        resourceId: 'VIEWER',
        metadata: { changes: { mfaRequired: { from: false, to: true } } },
      },
    ]);
    const notified = await app.prisma.unscoped.notification.findMany({
      where: { type: 'SECURITY_POLICY_UPDATED', createdAt: { gte: since } },
    });
    const recipients = notified.map(({ recipientId }) => recipientId);
    expect(recipients).toContain(colleague.id);
    expect(recipients).not.toContain(adminUser.id);
  });

  it('turns the second factor off and on again, for ADMIN too', async () => {
    const user = await app.createUser('ADMIN');
    const { browser } = await app.signInWithMfa(user);
    const disable = () =>
      browser
        .post('/api/v1/auth/two-factor/disable')
        .send({ password: PASSWORD });
    await disable().expect(409);

    await update('ADMIN', { mfaRequired: false }).expect(200);
    await disable().expect(200);
    const passwordOnly = app.browser();
    await app.signIn(passwordOnly, user.email).expect(200);
    await passwordOnly.get(URL_).expect(200);

    // Nobody keeps an access that the policy no longer allows.
    await update('ADMIN', { mfaRequired: true }).expect(200);
    const res = await passwordOnly.get(URL_).expect(403);
    expect(codeOf(res.body)).toBe('MFA_ENROLLMENT_REQUIRED');
  });

  it('ends the open sessions that a shorter limit excludes', async () => {
    const user = await app.createUser('VIEWER');
    const browser = await app.signedInBrowser(user);
    await app.ageSessions(user.id, 30);
    await browser.get(ME).expect(200);
    await update('VIEWER', {
      idleTimeoutMinutes: 10,
      sessionMaxMinutes: 20,
    }).expect(200);
    await browser.get(ME).expect(401);
  });

  it('refuses incoherent or dangerous values', async () => {
    const [{ sessionMaxMinutes }] = original.filter(
      ({ role }) => role === 'PENTESTER',
    );
    for (const body of [
      { idleTimeoutMinutes: 4 },
      { sessionMaxMinutes: 1441 },
      { idleTimeoutMinutes: 10.5 },
      { idleTimeoutMinutes: null },
      { mfaRequired: 'no' },
      { role: 'ADMIN' },
      { idleTimeoutMinutes: 60, sessionMaxMinutes: 30 },
      // Checked against the stored half, too.
      { idleTimeoutMinutes: sessionMaxMinutes + 1 },
    ]) {
      const res = await update('PENTESTER', body).expect(400);
      expect(codeOf(res.body)).toBe('VALIDATION_ERROR');
    }
    await update('OWNER', { mfaRequired: true }).expect(400);
    expect(
      await app.prisma.db.authenticationPolicy.findMany({
        orderBy: { role: 'asc' },
      }),
    ).toMatchObject(
      [...original]
        .sort(
          (a, b) =>
            ['ADMIN', 'PENTESTER', 'VIEWER'].indexOf(a.role) -
            ['ADMIN', 'PENTESTER', 'VIEWER'].indexOf(b.role),
        )
        .map(({ role, mfaRequired, idleTimeoutMinutes }) => ({
          role,
          mfaRequired,
          idleTimeoutMinutes,
        })),
    );
  });

  it('keeps two simultaneous changes coherent', async () => {
    await update('VIEWER', {
      idleTimeoutMinutes: 60,
      sessionMaxMinutes: 600,
    }).expect(200);
    // Each is valid alone; together they would break idle <= max.
    const statuses = (
      await Promise.all([
        update('VIEWER', { idleTimeoutMinutes: 500 }),
        update('VIEWER', { sessionMaxMinutes: 100 }),
      ])
    ).map(({ status }) => status);
    expect(statuses.sort()).toEqual([200, 400]);
  });

  it('is for ADMIN with a recent sign-in', async () => {
    for (const role of ['PENTESTER', 'VIEWER'] as const) {
      const browser = await app.signedInBrowser(await app.createUser(role));
      await browser.get(URL_).expect(403);
      await update(role, { mfaRequired: false }, browser).expect(403);
    }
    const other = await app.createUser('ADMIN');
    const browser = await app.signedInBrowser(other);
    await app.ageSessions(other.id, 20);
    const res = await update('VIEWER', { mfaRequired: true }, browser);
    expect(codeOf(res.body)).toBe('SESSION_NOT_FRESH');
  });
});
