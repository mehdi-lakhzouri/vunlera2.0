import { randomUUID } from 'node:crypto';
import { BreachedPasswordService } from '../src/core/auth/breached-password.service';
import type { User } from '../src/generated/prisma/client';
import { SoftAuthenticator } from './support/authenticator';
import {
  codeOf,
  dataOf,
  PASSWORD,
  TestApp,
  totpFrom,
} from './support/test-app';

const AUTH = '/api/v1/auth';
const ME = '/api/v1/users/me';
const REAUTHENTICATE = '/api/v1/sessions/current/reauthenticate';

type Browser = ReturnType<TestApp['browser']>;

describe('Account security (e2e)', () => {
  let app: TestApp;
  let admin: Browser;
  let adminUser: User;

  beforeAll(async () => {
    app = await TestApp.start();
    adminUser = await app.createUser('ADMIN');
    admin = await app.signedInBrowser(adminUser);
  });
  afterAll(() => app.stop());

  const native = (browser: Browser, path: string, body: object = {}) =>
    browser.post(`${AUTH}/${path}`).send(body);
  const mfaStatus = async (browser: Browser) =>
    dataOf<{ mfaStatus: string }>((await browser.get(ME).expect(200)).body)
      .mfaStatus;
  const security = async (browser: Browser) =>
    dataOf<{ passkeys: { id: string }[]; recoveryCodesLeft: number | null }>(
      (await browser.get(`${ME}/security`).expect(200)).body,
    );

  const addPasskey = async (browser: Browser, device: SoftAuthenticator) => {
    const options = await browser
      .get(`${AUTH}/passkey/generate-register-options`)
      .expect(200);
    return native(browser, 'passkey/verify-registration', {
      response: device.register(
        options.body as Parameters<SoftAuthenticator['register']>[0],
      ),
      name: 'Laptop',
    });
  };
  const passkeySignIn = async (browser: Browser, device: SoftAuthenticator) => {
    const options = await browser
      .get(`${AUTH}/passkey/generate-authenticate-options`)
      .expect(200);
    return native(browser, 'passkey/verify-authentication', {
      response: device.authenticate(
        options.body as Parameters<SoftAuthenticator['authenticate']>[0],
      ),
    });
  };

  describe('passkeys', () => {
    it('enrol, then sign in as two factors at once', async () => {
      const user = await app.createUser('PENTESTER');
      const device = new SoftAuthenticator();
      const first = app.browser();
      await app.signIn(first, user.email).expect(200);
      expect(await mfaStatus(first)).toBe('enrollment_required');
      expect((await addPasskey(first, device)).status).toBe(200);
      expect(await mfaStatus(first)).toBe('satisfied');

      const second = app.browser();
      await app.signIn(second, user.email).expect(200);
      expect(await mfaStatus(second)).toBe('step_up_required');
      await second.get(`${ME}/profile`).expect(403);
      expect((await passkeySignIn(second, device)).status).toBe(200);
      expect(await mfaStatus(second)).toBe('satisfied');
      expect(await app.auditActions(user.id)).toEqual(
        expect.arrayContaining(['PASSKEY_ADDED', 'LOGIN_SUCCESS']),
      );
    });

    it('are refused without user verification, or when cloned', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      const device = new SoftAuthenticator();
      device.verifiesUser = false;
      expect((await addPasskey(browser, device)).status).toBe(400);
      device.verifiesUser = true;
      expect((await addPasskey(browser, device)).status).toBe(200);

      device.counter = 10;
      expect((await passkeySignIn(app.browser(), device)).status).toBe(200);
      device.verifiesUser = false;
      expect((await passkeySignIn(app.browser(), device)).status).toBe(400);
      // A copy of the key falls behind the counter of the original.
      device.verifiesUser = true;
      device.counter = 2;
      expect((await passkeySignIn(app.browser(), device)).status).toBe(400);
    });

    it('cannot be removed by someone else', async () => {
      const owner = await app.signedInBrowser(await app.createUser('VIEWER'));
      await addPasskey(owner, new SoftAuthenticator());
      const [{ id }] = (await security(owner)).passkeys;
      const other = await app.signedInBrowser(await app.createUser('VIEWER'));
      const res = await native(other, 'passkey/delete-passkey', { id });
      expect(res.status).toBe(401);
      expect((await security(owner)).passkeys).toHaveLength(1);
    });
  });

  describe('mandatory second factor', () => {
    it('keeps the last factor of a role that requires one', async () => {
      const user = await app.createUser('PENTESTER');
      const browser = await app.signedInBrowser(user);
      const disable = () =>
        native(browser, 'two-factor/disable', { password: PASSWORD });
      const refused = await disable();
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ code: 'MFA_REQUIRED_BY_POLICY' });

      const device = new SoftAuthenticator();
      await addPasskey(browser, device);
      expect((await disable()).status).toBe(200);
      await passkeySignIn(browser, device);
      const { passkeys } = await security(browser);
      const last = await native(browser, 'passkey/delete-passkey', {
        id: passkeys[0].id,
      });
      expect(last.status).toBe(409);
    });

    it('keeps one factor when all are removed at once', async () => {
      for (const [totp, passkeys] of [
        [true, 1],
        [false, 2],
        [true, 2],
      ] as const) {
        const user = await app.createUser('PENTESTER');
        const browser = await app.signedInBrowser(user);
        const device = new SoftAuthenticator();
        await addPasskey(browser, device);
        if (passkeys === 2) await addPasskey(browser, new SoftAuthenticator());
        const disable = (from: Browser) =>
          native(from, 'two-factor/disable', { password: PASSWORD });
        if (!totp) {
          await disable(browser).expect(200);
          await passkeySignIn(browser, device);
        }
        // Disabling TOTP replaces the session, so each removal has its own.
        const other = app.browser();
        await passkeySignIn(other, device);
        const { passkeys: ids } = await security(browser);
        expect(ids).toHaveLength(passkeys);
        const results = await Promise.all([
          ...(totp ? [disable(other)] : []),
          ...ids.map(({ id }) =>
            native(browser, 'passkey/delete-passkey', { id }),
          ),
        ]);
        const refused = results.filter(({ status }) => status !== 200);
        expect(refused).toHaveLength(1);
        expect(refused[0].status).toBe(409);
        expect(refused[0].body).toMatchObject({
          code: 'MFA_REQUIRED_BY_POLICY',
        });
        const left = await app.prisma.unscoped.user.findUniqueOrThrow({
          where: { id: user.id },
          include: { _count: { select: { passkeys: true, twoFactors: true } } },
        });
        expect(left._count.passkeys + (left.twoFactorEnabled ? 1 : 0)).toBe(1);
        expect(left._count.twoFactors).toBe(left.twoFactorEnabled ? 1 : 0);
      }
    });

    it('is also enforced by the database, for every writer', async () => {
      const { unscoped } = app.prisma;
      const user = await app.createUser('PENTESTER');
      const { browser } = await app.signInWithMfa(user);
      const disable = () =>
        unscoped.user.update({
          where: { id: user.id },
          data: { twoFactorEnabled: false },
        });
      await expect(disable()).rejects.toThrow('MFA_REQUIRED_BY_POLICY');
      await addPasskey(browser, new SoftAuthenticator());
      await disable();
      const where = { userId: user.id };
      await expect(unscoped.passkey.deleteMany({ where })).rejects.toThrow(
        'MFA_REQUIRED_BY_POLICY',
      );
      // Deleting the account takes its factors along.
      await unscoped.user.delete({ where: { id: user.id } });
      expect(await unscoped.passkey.count({ where })).toBe(0);

      await expect(
        unscoped.authenticationPolicy.update({
          where: { role: 'ADMIN' },
          data: { mfaRequired: false },
        }),
      ).rejects.toThrow('authentication_policies_admin_mfa_check');
    });

    it('lets the other roles remove theirs', async () => {
      const user = await app.createUser('VIEWER');
      const { browser } = await app.signInWithMfa(user);
      const res = await native(browser, 'two-factor/disable', {
        password: PASSWORD,
      });
      expect(res.status).toBe(200);
      expect(await app.auditActions(user.id)).toContain('MFA_DISABLED');
    });

    it('applies to open sessions as soon as the policy changes', async () => {
      const browser = await app.signedInBrowser(await app.createUser('VIEWER'));
      const setRequired = (mfaRequired: boolean) =>
        app.prisma.db.authenticationPolicy.update({
          where: { role: 'VIEWER' },
          data: { mfaRequired },
        });
      await setRequired(true);
      try {
        const res = await browser.get(`${ME}/profile`).expect(403);
        expect(codeOf(res.body)).toBe('MFA_ENROLLMENT_REQUIRED');
      } finally {
        await setRequired(false);
      }
      await browser.get(`${ME}/profile`).expect(200);
    });
  });

  describe('recovery codes', () => {
    it('work once each, until new ones replace them', async () => {
      const user = await app.createUser('VIEWER');
      const browser = app.browser();
      await app.signIn(browser, user.email).expect(200);
      const enrolment = await native(browser, 'two-factor/enable', {
        password: PASSWORD,
      });
      const { totpURI, backupCodes } = enrolment.body as {
        totpURI: string;
        backupCodes: string[];
      };
      await native(browser, 'two-factor/verify-totp', {
        code: totpFrom(totpURI),
      }).expect(200);
      expect((await security(browser)).recoveryCodesLeft).toBe(10);

      const signInWith = async (code: string) => {
        const other = app.browser();
        await app.signIn(other, user.email).expect(200);
        return native(other, 'two-factor/verify-backup-code', { code });
      };
      expect((await signInWith(backupCodes[0])).status).toBe(200);
      expect((await signInWith(backupCodes[0])).status).toBe(401);
      expect((await security(browser)).recoveryCodesLeft).toBe(9);

      const renewed = await native(
        browser,
        'two-factor/generate-backup-codes',
        { password: PASSWORD },
      ).expect(200);
      const { backupCodes: fresh } = renewed.body as { backupCodes: string[] };
      expect((await signInWith(backupCodes[1])).status).toBe(401);
      expect((await signInWith(fresh[0])).status).toBe(200);
      const row = await app.prisma.unscoped.twoFactor.findFirstOrThrow({
        where: { userId: user.id },
      });
      expect(row.backupCodes).not.toContain(fresh[1]);
    });
  });

  it('forgets trusted devices when the password changes', async () => {
    const user = await app.createUser('PENTESTER');
    const { totpURI } = await app.signInWithMfa(user);
    const browser = app.browser();
    await app.signIn(browser, user.email).expect(200);
    await native(browser, 'two-factor/verify-totp', {
      code: totpFrom(totpURI, 1),
      trustDevice: true,
    }).expect(200);
    const trusted = await app.signIn(browser, user.email).expect(200);
    expect(trusted.body).not.toHaveProperty('twoFactorRedirect');
    expect(await mfaStatus(browser)).toBe('satisfied');

    const newPassword = 'Another-Password-2';
    await native(browser, 'change-password', {
      currentPassword: PASSWORD,
      newPassword,
    }).expect(200);
    const after = await app.signIn(browser, user.email, newPassword);
    expect(after.body).toMatchObject({ twoFactorRedirect: true });
  });

  describe('reauthentication', () => {
    const confirm = (browser: Browser, body: object) =>
      browser.post(REAUTHENTICATE).send(body);

    it('reopens critical actions, with a code', async () => {
      const user = await app.createUser('PENTESTER');
      const { browser, totpURI } = await app.signInWithMfa(user);
      await app.ageSessions(user.id, 20);
      const critical = () =>
        native(browser, 'two-factor/generate-backup-codes', {
          password: PASSWORD,
        });
      const stale = await critical();
      expect(stale.status).toBe(403);
      expect(stale.body).toMatchObject({ code: 'SESSION_NOT_FRESH' });
      await browser
        .get(`${AUTH}/passkey/generate-register-options`)
        .expect(403);

      const nothing = await confirm(browser, {}).expect(400);
      expect(codeOf(nothing.body)).toBe('VALIDATION_ERROR');
      for (const body of [
        { code: '000000' },
        { password: PASSWORD, code: '000000' },
        { password: 'Wrong-Password-123', code: totpFrom(totpURI) },
      ]) {
        const res = await confirm(browser, body).expect(403);
        expect(codeOf(res.body)).toBe('REAUTHENTICATION_FAILED');
      }
      expect((await critical()).status).toBe(403);

      const code = totpFrom(totpURI, 1);
      const res = await confirm(browser, { code });
      expect(res.status).toBe(200);
      const { freshUntil } = dataOf<{ freshUntil: string }>(res.body);
      expect(new Date(freshUntil).getTime()).toBeGreaterThan(Date.now());
      expect((await critical()).status).toBe(200);
      await browser
        .get(`${AUTH}/passkey/generate-register-options`)
        .expect(200);

      const actions = await app.auditActions(user.id);
      expect(actions.filter((a) => a === 'MFA_ENABLED')).toHaveLength(1);
      expect(actions).toEqual(
        expect.arrayContaining(['REAUTHENTICATION_FAILED', 'REAUTHENTICATED']),
      );
    });

    it('reopens them with the password alone', async () => {
      const user = await app.createUser('PENTESTER');
      const { browser } = await app.signInWithMfa(user);
      await app.ageSessions(user.id, 20);
      await confirm(browser, { password: PASSWORD }).expect(200);
      await browser
        .get(`${AUTH}/passkey/generate-register-options`)
        .expect(200);
    });

    it('does not accept a code without an authenticator app', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      const res = await confirm(browser, { code: '123456' }).expect(403);
      expect(codeOf(res.body)).toBe('REAUTHENTICATION_FAILED');
    });

    it('counts wrong codes towards the lockout', async () => {
      const user = await app.createUser('VIEWER');
      const { browser } = await app.signInWithMfa(user);
      for (let i = 0; i < 5; i++) {
        await confirm(browser, { code: '000000' }).expect(403);
      }
      const res = await confirm(browser, { password: PASSWORD }).expect(429);
      expect(codeOf(res.body)).toBe('ACCOUNT_TEMPORARILY_LOCKED');
    });

    it('locks the account after five failures', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      for (let i = 0; i < 5; i++) {
        await confirm(browser, { password: 'Wrong-Password-123' }).expect(403);
      }
      const res = await confirm(browser, { password: PASSWORD }).expect(429);
      expect(codeOf(res.body)).toBe('ACCOUNT_TEMPORARILY_LOCKED');
      await app.signIn(app.browser(), user.email).expect(429);
      expect(await app.auditActions(user.id)).toContain('ACCOUNT_LOCKED');
    });

    it('does not accept a password in place of a passkey', async () => {
      const user = await app.createUser('VIEWER');
      const browser = await app.signedInBrowser(user);
      const device = new SoftAuthenticator();
      await addPasskey(browser, device);
      const res = await confirm(browser, { password: PASSWORD }).expect(409);
      expect(codeOf(res.body)).toBe('PASSKEY_REQUIRED');
    });

    it('leaves no uncounted way to guess a code', async () => {
      const user = await app.createUser('VIEWER');
      const { browser, totpURI } = await app.signInWithMfa(user);
      for (const path of ['verify-totp', 'verify-backup-code']) {
        const res = await native(browser, `two-factor/${path}`, {
          code: totpFrom(totpURI),
        });
        expect(res.status).toBe(409);
        expect(res.body).toMatchObject({ code: 'MFA_ALREADY_VERIFIED' });
      }
    });
  });

  describe('MFA reset by an ADMIN', () => {
    it('removes every factor, session and trusted device', async () => {
      const user = await app.createUser('PENTESTER');
      const { browser, totpURI } = await app.signInWithMfa(user);
      await addPasskey(browser, new SoftAuthenticator());
      const laptop = app.browser();
      await app.signIn(laptop, user.email).expect(200);
      await native(laptop, 'two-factor/verify-totp', {
        code: totpFrom(totpURI, 1),
        trustDevice: true,
      }).expect(200);

      await admin.post(`/api/v1/users/${user.id}/mfa/reset`).expect(200);
      await browser.get(ME).expect(401);
      const where = { userId: user.id };
      expect(await app.prisma.unscoped.passkey.count({ where })).toBe(0);
      expect(await app.prisma.unscoped.twoFactor.count({ where })).toBe(0);
      const log = await app.prisma.unscoped.auditLog.findFirstOrThrow({
        where: { action: 'MFA_RESET', targetUserId: user.id },
      });
      expect(log).toMatchObject({
        actorId: adminUser.id,
        metadata: { authenticatorApp: true, passkeys: 1 },
      });

      await app.signIn(laptop, user.email).expect(200);
      expect(await mfaStatus(laptop)).toBe('enrollment_required');
      // A new enrolment does not revive the old trusted device.
      await app.signInWithMfa(user);
      const res = await app.signIn(laptop, user.email).expect(200);
      expect(res.body).toMatchObject({ twoFactorRedirect: true });
    });

    it('is for ADMIN, and never for oneself', async () => {
      const self = await admin
        .post(`/api/v1/users/${adminUser.id}/mfa/reset`)
        .expect(409);
      expect(codeOf(self.body)).toBe('CANNOT_MODIFY_SELF');
      await admin.post(`/api/v1/users/${randomUUID()}/mfa/reset`).expect(404);
      const viewer = await app.signedInBrowser(await app.createUser('VIEWER'));
      await viewer.post(`/api/v1/users/${adminUser.id}/mfa/reset`).expect(403);
    });
  });

  it('refuses a breached password wherever one is chosen', async () => {
    const breached = jest
      .spyOn(app.nest.get(BreachedPasswordService), 'isBreached')
      .mockResolvedValue(true);
    const user = await app.createUser('VIEWER');
    const browser = await app.signedInBrowser(user);
    const newPassword = 'Password-123456';
    try {
      const change = await native(browser, 'change-password', {
        currentPassword: PASSWORD,
        newPassword,
      });
      const reset = await native(app.browser(), 'reset-password', {
        token: 'any',
        newPassword,
      });
      for (const res of [change, reset]) {
        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({ code: 'PASSWORD_COMPROMISED' });
      }

      const email = `${randomUUID()}@vunlera.test`;
      await admin
        .post('/api/v1/invitations')
        .send({ email, role: 'VIEWER' })
        .expect(201);
      const mail = app.mails.findLast(({ to }) => to === email)!;
      const token = /#token=(\S+)/.exec(mail.text)![1];
      const accept = () =>
        app.browser().post('/api/v1/invitations/accept').send({
          token,
          password: newPassword,
          firstName: 'Ada',
          lastName: 'Lovelace',
        });
      expect(codeOf((await accept().expect(400)).body)).toBe(
        'PASSWORD_COMPROMISED',
      );
      // The invitation is still there for a better password.
      breached.mockResolvedValue(false);
      await accept().expect(201);
    } finally {
      breached.mockRestore();
    }
    await app.signIn(app.browser(), user.email, PASSWORD).expect(200);
  });
});
