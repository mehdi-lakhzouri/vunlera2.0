import { PASSWORD, TestApp } from './support/test-app';

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const SECRET = 'turnstile-secret';

/** Cloudflare's public test secrets: each always gives the same answer. */
const CLOUDFLARE_TEST_SECRETS = {
  valid: '1x0000000000000000000000000000000AA',
  invalid: '2x0000000000000000000000000000000AA',
  spent: '3x0000000000000000000000000000000AA',
};
/** Opt-in: needs internet access. */
const describeLive =
  process.env.TEST_TURNSTILE_LIVE === 'true' ? describe : describe.skip;

describe('CAPTCHA (e2e)', () => {
  let app: TestApp;
  const realFetch = globalThis.fetch;
  /** Plays Cloudflare. Every other request goes out as usual. */
  let siteverify: jest.Mock<
    Promise<Response>,
    [{ secret: string; response: string; remoteip?: string }]
  >;

  beforeAll(async () => {
    app = await TestApp.start({ TURNSTILE_SECRET_KEY: SECRET });
    jest.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url !== SITEVERIFY) return realFetch(input, init);
      return siteverify(
        JSON.parse(init?.body as string) as Parameters<typeof siteverify>[0],
      );
    });
  });
  beforeEach(() => {
    // As Cloudflare: a token is good once, then 'timeout-or-duplicate'.
    const spent = new Set<string>();
    siteverify = jest.fn(({ response }) => {
      const error = !response.startsWith('valid')
        ? 'invalid-input-response'
        : spent.has(response) || response.endsWith('expired')
          ? 'timeout-or-duplicate'
          : null;
      spent.add(response);
      return Promise.resolve(
        Response.json({
          success: !error,
          'error-codes': error ? [error] : [],
        }),
      );
    });
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    await app.stop();
  });

  const signIn = (email: string, token?: string, password = PASSWORD) => {
    const req = app.signIn(app.browser(), email, password);
    return token ? req.set('x-captcha-response', token) : req;
  };

  it('accepts a valid token, checked with Cloudflare', async () => {
    const user = await app.createUser('VIEWER');
    const res = await signIn(user.email, 'valid').expect(200);
    expect(res.headers['set-cookie']).toBeDefined();
    expect(siteverify).toHaveBeenCalledTimes(1);
    expect(siteverify.mock.calls[0][0]).toMatchObject({
      secret: SECRET,
      response: 'valid',
      remoteip: expect.stringContaining('127.0.0.1') as string,
    });
    // It only proves a human: the password still has to be right.
    await signIn(user.email, 'valid-2', 'Wrong-Password-1').expect(401);
  });

  it('refuses a missing token without asking Cloudflare', async () => {
    const res = await signIn('nobody@vunlera.test').expect(400);
    expect(res.body).toMatchObject({ code: 'MISSING_RESPONSE' });
    expect(siteverify).not.toHaveBeenCalled();
  });

  it('refuses expired, spent and invalid tokens', async () => {
    const user = await app.createUser('VIEWER');
    await signIn(user.email, 'valid-once').expect(200);
    for (const token of ['valid-expired', 'valid-once', 'forged']) {
      const res = await signIn(user.email, token).expect(403);
      expect(res.body).toMatchObject({ code: 'VERIFICATION_FAILED' });
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('stops a robot before the password, so it cannot lock anyone', async () => {
    const user = await app.createUser('VIEWER');
    for (let attempt = 0; attempt < 6; attempt++) {
      await signIn(user.email, 'forged', 'Wrong-Password-1').expect(403);
    }
    await signIn(user.email, 'valid').expect(200);
  });

  it('refuses when Cloudflare cannot be reached', async () => {
    const user = await app.createUser('VIEWER');
    for (const outage of [
      () => Promise.reject(new TypeError('fetch failed')),
      () => Promise.resolve(new Response('Bad gateway', { status: 502 })),
    ]) {
      siteverify.mockImplementationOnce(outage);
      const res = await signIn(user.email, 'valid').expect(500);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('also protects password reset requests', async () => {
    const user = await app.createUser('VIEWER');
    const ask = (token: string) =>
      app
        .browser()
        .post('/api/v1/auth/request-password-reset')
        .set('x-captcha-response', token)
        .send({ email: user.email });
    const received = () =>
      app.mails.filter(({ to }) => to === user.email).length;
    await ask('forged').expect(403);
    expect(received()).toBe(0);
    await ask('valid').expect(200);
    expect(received()).toBe(1);
  });

  describeLive('with the real Cloudflare service', () => {
    it.each([
      ['valid', 200],
      ['invalid', 403],
      ['spent', 403],
    ] as const)('%s token: %i', async (secret, status) => {
      const user = await app.createUser('VIEWER');
      siteverify.mockImplementation((body) =>
        realFetch(SITEVERIFY, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...body,
            secret: CLOUDFLARE_TEST_SECRETS[secret],
          }),
        }),
      );
      await signIn(user.email, 'XXXX.DUMMY.TOKEN.XXXX').expect(status);
      expect(siteverify).toHaveBeenCalledTimes(1);
    });
  });
});
