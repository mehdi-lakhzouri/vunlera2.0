import { TestApp } from './support/test-app';

describe('CAPTCHA (e2e)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await TestApp.start({ TURNSTILE_SECRET_KEY: 'test-key' });
  });
  afterAll(() => app.stop());

  it('refuses a sign-in without a token when Turnstile is on', async () => {
    const res = await app.signIn(app.browser(), 'nobody@vunlera.test');
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: 'MISSING_RESPONSE' });
  });
});
