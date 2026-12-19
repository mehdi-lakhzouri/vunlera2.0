import { TestApp } from './support/test-app';

describe('Rate limiting (e2e)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await TestApp.start({
      RATE_LIMIT_ENABLED: 'true',
      RATE_LIMIT_MAX: '3',
    });
  });
  afterAll(() => app.stop());

  it('limits API requests through Redis, but not the probes', async () => {
    const browser = app.browser();
    for (let i = 0; i < 3; i++) {
      await browser.get('/api/v1/users/me').expect(401);
    }
    const res = await browser.get('/api/v1/users/me').expect(429);
    expect(res.body).toMatchObject({ error: { code: 'RATE_LIMIT_EXCEEDED' } });
    for (let i = 0; i < 5; i++) {
      await browser.get('/health/live').expect(200);
    }
  });

  it('counts sign-ins separately', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      const res = await app.signIn(app.browser(), 'nobody@vunlera.test');
      statuses.push(res.status);
    }
    expect(statuses).toEqual([401, 401, 401, 429]);
  });
});
