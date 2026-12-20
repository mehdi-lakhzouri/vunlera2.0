import { dataOf, TestApp } from './support/test-app';

/**
 * The real Python service behind the real API: the stub of the other suite cannot
 * notice that the two no longer agree. No LLM provider is called.
 *
 * TEST_AI_SERVICE_URL and TEST_AI_SERVICE_SECRET point to a service on a disposable
 * database; see "Tests" in the README.
 */
const url = process.env.TEST_AI_SERVICE_URL ?? '';
const secret = process.env.TEST_AI_SERVICE_SECRET ?? '';

(url && secret ? describe : describe.skip)('AI settings, live (e2e)', () => {
  const AI = '/api/v1/ai';
  const KEY = 'sk-live-contract-0123456789';
  let app: TestApp;
  let admin: ReturnType<TestApp['browser']>;

  beforeAll(async () => {
    app = await TestApp.start({
      AI_SERVICE_URL: url,
      SERVICE_AUTH_SECRET: secret,
    });
    admin = await app.signedInBrowser(await app.createUser('ADMIN'));
  });
  afterAll(() => app.stop());

  it('configures a provider, a model, a profile and the policy', async () => {
    const status = await admin.get(`${AI}/status`).expect(200);
    expect(dataOf(status.body)).toMatchObject({ status: 'ok' });

    const name = `Contract ${Date.now()}`;
    const created = await admin
      .post(`${AI}/providers`)
      .send({ name, providerType: 'ANTHROPIC', apiKey: KEY })
      .expect(201);
    const provider = dataOf<{ id: string; status: string }>(created.body);
    expect(provider.status).toBe('UNTESTED');
    expect(JSON.stringify(created.body)).not.toContain(KEY);
    await admin
      .post(`${AI}/providers`)
      .send({ name, providerType: 'XAI', apiKey: KEY })
      .expect(409);

    const added = await admin
      .post(`${AI}/models`)
      .send({
        providerId: provider.id,
        modelIdentifier: 'claude-haiku-4-5',
        displayName: 'Haiku',
      })
      .expect(201);
    const model = dataOf<{ id: string; contextWindow: number }>(added.body);
    expect(model.contextWindow).toBeGreaterThan(0);

    const profiles = await admin.get(`${AI}/profiles`).expect(200);
    const fast = dataOf<{ name: string; version: number }[]>(
      profiles.body,
    ).find((profile) => profile.name === 'FAST');
    const profile = {
      version: fast?.version ?? 0,
      primaryModelId: model.id,
      maxOutputTokens: 500,
    };
    await admin.put(`${AI}/profiles/FAST`).send(profile).expect(200);
    await admin.put(`${AI}/profiles/FAST`).send(profile).expect(409);

    const refused = await admin
      .patch(`${AI}/policy`)
      .send({ dailyBudgetUsd: -1 })
      .expect(400);
    expect(refused.body).toMatchObject({
      error: { details: [{ field: 'dailyBudgetUsd' }] },
    });
    await admin.patch(`${AI}/policy`).send({ dailyBudgetUsd: 5 }).expect(200);
    await admin.get(`${AI}/usage`).expect(200);
    await admin.get(`${AI}/usage?days=x`).expect(400);
  });
});
