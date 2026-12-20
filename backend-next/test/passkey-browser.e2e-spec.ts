import type { AddressInfo } from 'node:net';
import type { User } from '../src/generated/prisma/client';
import { type Answer, BrowserPage } from './support/browser-page';
import { PASSWORD, TestApp } from './support/test-app';
import { ORIGIN } from './support/test-env';

describe('Passkeys in a real browser (e2e)', () => {
  let app: TestApp;
  let page: BrowserPage;
  let user: User;

  beforeAll(async () => {
    app = await TestApp.start();
    const { port } = (
      app.nest.getHttpServer() as { address(): AddressInfo }
    ).address();
    page = await BrowserPage.open(`http://localhost:${port}`);
  });
  afterAll(async () => {
    await page?.close();
    await app.stop();
  });

  beforeEach(async () => {
    user = await app.createUser('PENTESTER');
    await page.visit(ORIGIN);
    await page.forgetCookies();
    await page.verifiesUser(true);
    const credentials = { email: user.email, password: PASSWORD };
    const res = await page.run('call', '/auth/sign-in/email', credentials);
    expect(res.status).toBe(200);
  });

  const me = () => page.run('call', '/users/me');
  const countPasskeys = () =>
    app.prisma.unscoped.passkey.count({ where: { userId: user.id } });

  it('register, then sign in without a password', async () => {
    expect((await me()).body).toMatchObject({
      data: { mfaStatus: 'enrollment_required' },
    });
    expect((await page.run('createPasskey')).status).toBe(200);
    expect((await me()).body).toMatchObject({
      data: { mfaStatus: 'satisfied' },
    });

    await page.forgetCookies();
    expect((await me()).status).toBe(401);
    expect((await page.run('signInWithPasskey')).status).toBe(200);
    expect((await me()).body).toMatchObject({
      data: { email: user.email, mfaStatus: 'satisfied' },
    });
    const { counter } = await app.prisma.unscoped.passkey.findFirstOrThrow({
      where: { userId: user.id },
    });
    expect(counter).toBeGreaterThan(0);
  });

  it('need the PIN or the biometrics of the device', async () => {
    await page.verifiesUser(false);
    await expect(page.run('createPasskey')).rejects.toThrow('NotAllowedError');
    expect(await countPasskeys()).toBe(0);

    await page.verifiesUser(true);
    expect((await page.run('createPasskey')).status).toBe(200);
    await page.forgetCookies();
    await page.verifiesUser(false);
    await expect(page.run('signInWithPasskey')).rejects.toThrow(
      'NotAllowedError',
    );
    expect((await me()).status).toBe(401);
  });

  it('are useless to a phishing page', async () => {
    expect((await page.run('createPasskey')).status).toBe(200);
    await page.forgetCookies();
    const options = await page.run<object>('authenticationOptions');

    // Another domain: the browser does not even ask the authenticator.
    await page.visit('https://vunlera.evil.test');
    await expect(page.run('assertion', options)).rejects.toThrow(
      'SecurityError',
    );
    // Same host, other origin: signed, and refused by the server.
    await page.visit('http://localhost:3999');
    const stolen = await page.run<object>('assertion', options);
    await page.visit(ORIGIN);
    const res: Answer = await page.run('sendAssertion', stolen);
    expect(res.status).toBe(400);
    expect((await me()).status).toBe(401);
  });

  it('answer one challenge only', async () => {
    expect((await page.run('createPasskey')).status).toBe(200);
    await page.forgetCookies();
    const options = await page.run<object>('authenticationOptions');
    const response = await page.run<object>('assertion', options);
    expect((await page.run('sendAssertion', response)).status).toBe(200);
    await page.forgetCookies();
    expect((await page.run('sendAssertion', response)).status).toBe(400);
    expect((await me()).status).toBe(401);
  });
});
