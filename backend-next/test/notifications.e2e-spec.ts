import { randomUUID } from 'node:crypto';
import type { Prisma, User } from '../src/generated/prisma/client';
import { codeOf, dataOf, PASSWORD, TestApp } from './support/test-app';

const URL_ = '/api/v1/notifications';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0) Chrome/143.0 Call https://evil.test';
const NEW_PASSWORD = 'Another-Horse-Battery-2';

interface Item {
  id: string;
  type: string;
  message: string;
  readAt: string | null;
  actor: { id: string } | null;
}

describe('Notifications (e2e)', () => {
  let app: TestApp;
  let admin: ReturnType<TestApp['browser']>;
  let adminUser: User;

  beforeAll(async () => {
    app = await TestApp.start();
    adminUser = await app.createUser('ADMIN');
    admin = await app.signedInBrowser(adminUser);
  });
  afterAll(() => app.stop());

  const viewer = async () => {
    const user = await app.createUser('VIEWER');
    return { user, browser: await app.signedInBrowser(user) };
  };

  const notify = (
    recipientId: string,
    data: Partial<Prisma.NotificationUncheckedCreateInput> = {},
  ) =>
    app.prisma.unscoped.notification.create({
      data: {
        recipientId,
        type: 'PROJECT_ARCHIVED',
        title: 'Project archived',
        message: 'Alpha was archived.',
        ...data,
      },
    });

  const unreadCount = async (browser: ReturnType<TestApp['browser']>) => {
    const res = await browser.get(`${URL_}/unread-count`).expect(200);
    return dataOf<{ count: number }>(res.body).count;
  };

  describe('reading', () => {
    it('lists only one’s own, newest first, in pages', async () => {
      const { user, browser } = await viewer();
      for (const [index, title] of ['one', 'two', 'three'].entries()) {
        await notify(user.id, {
          title,
          createdAt: new Date(Date.now() + index * 1_000),
        });
      }
      const res = await browser.get(URL_).query({ limit: 2 }).expect(200);
      expect(dataOf(res.body)).toMatchObject([
        { title: 'three', readAt: null },
        { title: 'two' },
      ]);
      expect(res.body).toMatchObject({
        meta: { pagination: { total: 3, totalPages: 2 } },
      });
      expect(dataOf<Item[]>(res.body)[0]).not.toHaveProperty('recipientId');

      const other = await admin.get(URL_).query({ limit: 100 }).expect(200);
      const mine = dataOf<Item[]>(other.body);
      expect(mine.some(({ type }) => type === 'PROJECT_ARCHIVED')).toBe(false);
    });

    it('filters by state, type and severity', async () => {
      const { user, browser } = await viewer();
      await notify(user.id, { readAt: new Date() });
      await notify(user.id, { severity: 'WARNING' });
      await notify(user.id, { type: 'PROJECT_UNARCHIVED' });
      for (const [query, expected] of [
        [{ unread: true }, 2],
        [{ unread: false }, 1],
        [{ type: 'PROJECT_ARCHIVED' }, 2],
        [{ severity: 'WARNING', unread: true }, 1],
      ] as const) {
        const res = await browser.get(URL_).query(query).expect(200);
        expect(dataOf<Item[]>(res.body)).toHaveLength(expected);
      }
      for (const query of [
        { unread: 'maybe' },
        { type: 'NOPE' },
        { severity: 'NOPE' },
        { recipientId: adminUser.id },
      ]) {
        await browser.get(URL_).query(query).expect(400);
      }
    });

    it('marks one, then all, as read', async () => {
      const { user, browser } = await viewer();
      const other = await viewer();
      const first = await notify(user.id);
      await notify(user.id);
      await notify(other.user.id);
      expect(await unreadCount(browser)).toBe(2);

      const read = () => browser.post(`${URL_}/${first.id}/read`).expect(200);
      const { readAt } = dataOf<Item>((await read()).body);
      expect(readAt).not.toBeNull();
      expect(dataOf<Item>((await read()).body).readAt).toBe(readAt);
      expect(await unreadCount(browser)).toBe(1);

      const all = await browser.post(`${URL_}/read-all`).expect(200);
      expect(dataOf(all.body)).toEqual({ count: 1 });
      expect(await unreadCount(browser)).toBe(0);
      expect(await unreadCount(other.browser)).toBe(1);
    });

    it('hides the notifications of others, even from ADMIN', async () => {
      const { user, browser } = await viewer();
      const { id } = await notify(user.id);
      const res = await admin.post(`${URL_}/${id}/read`).expect(404);
      expect(codeOf(res.body)).toBe('NOTIFICATION_NOT_FOUND');
      await admin.post(`${URL_}/${randomUUID()}/read`).expect(404);
      await admin.post(`${URL_}/not-a-uuid/read`).expect(400);
      expect(await unreadCount(browser)).toBe(1);
      await app.browser().get(URL_).expect(401);
    });
  });

  describe('security alerts', () => {
    const mailTo = (to: string, kind: string) =>
      app.eventually(() =>
        Promise.resolve(
          app.mails.findLast((mail) => mail.to === to && mail.kind === kind) ??
            null,
        ),
      );

    const inApp = (recipientId: string, type: string) =>
      app.eventually(() =>
        app.prisma.unscoped.notification.findFirst({
          where: { recipientId, type },
        }),
      );

    it('announces a password change with its origin', async () => {
      const { user, browser } = await viewer();
      await browser
        .post('/api/v1/auth/change-password')
        .set('User-Agent', USER_AGENT)
        .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })
        .expect(200);
      const mail = await mailTo(user.email, 'password-changed');
      for (const content of [mail.text, mail.html]) {
        expect(content).toContain('Chrome on Windows');
        // The caller writes this header: it must not reach the mailbox.
        expect(content).not.toContain('evil.test');
      }
      expect(mail.text).toContain('/forgot-password');
      expect(mail.text).not.toContain(NEW_PASSWORD);
      await inApp(user.id, 'PASSWORD_CHANGED');
    });

    it('announces a password reset', async () => {
      const user = await app.createUser('VIEWER');
      const browser = app.browser();
      await browser
        .post('/api/v1/auth/request-password-reset')
        .send({ email: user.email })
        .expect(200);
      const link = await mailTo(user.email, 'password-reset');
      const token = /reset-password\/([^?\s]+)/.exec(link.text)![1];
      await browser
        .post('/api/v1/auth/reset-password')
        .send({ token, newPassword: NEW_PASSWORD })
        .expect(200);
      const mail = await mailTo(user.email, 'password-changed');
      expect(mail.text).toContain('reset link');
      await inApp(user.id, 'PASSWORD_CHANGED');
    });

    it('announces changes of the second factors', async () => {
      const user = await app.createUser('VIEWER');
      const { browser } = await app.signInWithMfa(user);
      const added = await mailTo(user.email, 'security-alert');
      expect(added.subject).toContain('authenticator app added');
      await browser
        .post('/api/v1/auth/two-factor/disable')
        .send({ password: PASSWORD })
        .expect(200);
      const removed = await mailTo(user.email, 'security-alert');
      expect(removed.subject).toContain('authenticator app removed');
      await inApp(user.id, 'MFA_ENABLED');
      await inApp(user.id, 'MFA_DISABLED');
    });

    it('announces a lockout to a real account only', async () => {
      const user = await app.createUser('VIEWER');
      const unknown = `${randomUUID()}@vunlera.test`;
      for (const email of [unknown, user.email.toUpperCase()]) {
        for (let attempt = 0; attempt < 5; attempt++) {
          await app.signIn(app.browser(), email, 'Wrong-Password-123');
        }
      }
      const mail = await mailTo(user.email, 'account-locked');
      expect(mail.text).toContain('15 minutes after 5 failed attempts');
      await inApp(user.id, 'ACCOUNT_LOCKED');
      expect(app.mails.some(({ to }) => to === unknown)).toBe(false);
    });

    it('announces what an ADMIN did, without its private details', async () => {
      const user = await app.createUser('VIEWER');
      const path = `/api/v1/users/${user.id}`;
      const reason = 'Suspected leak of client data';
      const call = admin.post(`${path}/suspend`).set('User-Agent', 'Admin PC');
      await call.send({ reason }).expect(200);
      const suspended = await mailTo(user.email, 'account-suspended');
      expect(suspended.text).not.toContain(reason);
      expect(suspended.text).not.toContain('Admin PC');
      expect(suspended.text).not.toContain('IP address');

      await admin.post(`${path}/reactivate`).expect(200);
      await admin.put(`${path}/role`).send({ role: 'PENTESTER' }).expect(200);
      await admin.post(`${path}/mfa/reset`).expect(200);
      for (const type of [
        'ACCOUNT_SUSPENDED',
        'ACCOUNT_REACTIVATED',
        'ROLE_CHANGED',
        'MFA_RESET',
      ]) {
        expect(await inApp(user.id, type)).toMatchObject({
          actorId: adminUser.id,
        });
      }
      const subjects = app.mails
        .filter(({ to }) => to === user.email)
        .map(({ subject }) => subject);
      expect(subjects).toEqual([
        'Vunlera: your account was suspended',
        'Vunlera: account active again',
        'Vunlera: your role changed',
        'Vunlera: your second factors were reset',
      ]);
    });

    it('sends nothing when the change is refused', async () => {
      const user = await app.createUser('VIEWER');
      await admin.post(`/api/v1/users/${user.id}/reactivate`).expect(409);
      expect(app.mails.some(({ to }) => to === user.email)).toBe(false);
    });
  });
});
