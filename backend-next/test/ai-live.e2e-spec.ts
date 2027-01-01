import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describeSchema, type OpenApi } from './support/openapi-schema';
import { codeOf, dataOf, TestApp } from './support/test-app';

/**
 * The real Python service behind the real API: the stub of the other suite cannot
 * notice that the two no longer agree. The LLM provider is a local server.
 *
 * TEST_AI_SERVICE_URL and TEST_AI_SERVICE_SECRET point to a service on a disposable
 * database; see "Tests" in the README.
 */
const url = process.env.TEST_AI_SERVICE_URL ?? '';
const secret = process.env.TEST_AI_SERVICE_SECRET ?? '';

(url && secret ? describe : describe.skip)('AI service, live (e2e)', () => {
  const AI = '/api/v1/ai';
  const KEY = 'sk-live-contract-0123456789';
  let app: TestApp;
  let admin: ReturnType<TestApp['browser']>;
  let provider: Server;
  const received: (string | undefined)[] = [];

  beforeAll(async () => {
    provider = createServer((req, res) => {
      received.push(req.headers['x-api-key'] as string | undefined);
      req.resume();
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          id: 'local',
          type: 'message',
          role: 'assistant',
          model: 'claude-haiku-4-5',
          content: [{ type: 'text', text: 'OK' }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 10, output_tokens: 1 },
        }),
      );
    });
    await new Promise<void>((resolve) =>
      provider.listen(0, '127.0.0.1', resolve),
    );
    app = await TestApp.start({
      AI_SERVICE_URL: url,
      SERVICE_AUTH_SECRET: secret,
    });
    admin = await app.signedInBrowser(await app.createUser('ADMIN'));
  });
  afterAll(async () => {
    await app.stop();
    provider.closeAllConnections();
    provider.close();
  });

  it.each([
    ['response', 'AiProviderDto', 'ProviderOut'],
    ['response', 'OllamaDiscoveryDto', 'OllamaDiscovery'],
    ['response', 'OllamaConnectionDto', 'OllamaConnection'],
    ['request', 'OllamaAddressDto', 'OllamaAddress'],
    ['request', 'CreateOllamaDto', 'OllamaCreate'],
    ['response', 'AiProviderTestDto', 'ProviderTestResult'],
    ['response', 'AiModelDto', 'ModelOut'],
    ['response', 'AiProfileDto', 'ProfileOut'],
    ['response', 'AiPolicyDto', 'PolicyOut'],
    ['response', 'AiUsageDto', 'UsageOut'],
    ['request', 'CreateAiProviderDto', 'ProviderCreate'],
    ['request', 'UpdateAiProviderDto', 'ProviderPatch'],
    ['request', 'TestAiProviderDto', 'ProviderTest'],
    ['request', 'CreateAiModelDto', 'ModelCreate'],
    ['request', 'UpdateAiModelDto', 'ModelPatch'],
    ['request', 'PutAiProfileDto', 'ProfilePut'],
    ['request', 'UpdateAiPolicyDto', 'PolicyPatch'],
    ['response', 'ZapSettingsDto', 'ZapSettingsOut'],
    ['response', 'ZapStatusDto', 'ZapStatusOut'],
    ['response', 'ZapVersionDto', 'ZapVersionOut'],
    ['response', 'ZapAddOnsDto', 'ZapAddOnsOut'],
    ['response', 'ZapCallbacksDto', 'ZapCallbacksOut'],
    ['response', 'ZapCapabilitiesDto', 'ZapCapabilitiesOut'],
    ['response', 'ZapRuleListItemDto', 'ZapRuleListItemOut'],
    ['response', 'ZapRuleDto', 'ZapRuleOut'],
    ['response', 'ZapRuleStatsDto', 'ZapRuleStatsOut'],
    ['response', 'ZapRulesSyncDto', 'ZapRulesSyncOut'],
    ['response', 'ZapPolicyListItemDto', 'ZapPolicyListItemOut'],
    ['response', 'ZapPolicyDto', 'ZapPolicyOut'],
    ['response', 'ZapPolicyRuleDto', 'ZapPolicyRuleOut'],
    ['response', 'ZapPolicyCompatibilityDto', 'ZapPolicyCompatibilityOut'],
    ['response', 'ZapPolicyStatsDto', 'ZapPolicyStatsOut'],
    ['response', 'ZapPoliciesSyncDto', 'ZapPoliciesSyncOut'],
    ['response', 'AuthProfileDto', 'AuthProfileOut'],
    ['response', 'AuthTestDto', 'AuthTestOut'],
    ['response', 'AuthScriptDto', 'AuthScriptOut'],
    ['response', 'AuthCapabilitiesDto', 'AuthCapabilitiesOut'],
    ['request', 'CreateAuthProfileDto', 'AuthProfileIn'],
    ['request', 'UpdateAuthProfileDto', 'AuthProfilePatch'],
    ['request', 'AuthCredentialsDto', 'CredentialsIn'],
    ['request', 'DuplicateAuthProfileDto', 'DuplicateIn'],
    ['request', 'ApproveAuthScriptDto', 'ApproveScriptIn'],
    ['request', 'BrowserAuthConfigurationDto', 'BrowserConfiguration-Input'],
    ['request', 'HttpAuthConfigurationDto', 'HttpConfiguration-Input'],
    ['request', 'FormAuthConfigurationDto', 'FormConfiguration-Input'],
    ['request', 'JsonAuthConfigurationDto', 'JsonConfiguration-Input'],
    ['request', 'ManualAuthConfigurationDto', 'ManualConfiguration'],
    ['request', 'AiAuthConfigurationDto', 'AiConfiguration-Input'],
    ['response', 'ScanDto', 'ScanOut'],
    ['response', 'ScanListItemDto', 'ScanListItemOut'],
    ['response', 'ScanPreviewDto', 'ScanPreviewOut'],
    ['response', 'ApiDescriptionDto', 'ApiDescriptionOut'],
    ['response', 'ScanOptionsDto', 'ScanOptionsOut'],
    ['response', 'ScanResourceDto', 'ScanResourceOut'],
    ['response', 'ScanSiteNodeDto', 'SiteNodeOut'],
    ['response', 'ScanAlertDto', 'ScanAlertOut'],
    ['response', 'FindingStatsDto', 'FindingStatsOut'],
    ['response', 'FindingOccurrenceDto', 'OccurrenceOut'],
    ['response', 'FindingEvidenceDto', 'EvidenceOut'],
    ['response', 'KnowledgeDto', 'KnowledgeOut'],
    ['response', 'GuidanceDto', 'GuidanceOut'],
    ['response', 'AgentActivityDto', 'ActivityOut'],
    ['response', 'AgentActivityDetailDto', 'ActivityDetailOut'],
    ['response', 'AgentTracingDto', 'TracingOut'],
    ['response', 'FindingExchangeDto', 'ExchangeOut'],
    ['request', 'CreateScanDto', 'ScanIn'],
    ['request', 'UpdateScanDto', 'ScanPatch'],
    ['request', 'PutZapSettingsDto', 'ZapSettingsIn'],
    ['request', 'ReplaceZapApiKeyDto', 'ZapApiKeyIn'],
    ['request', 'PutZapCallbacksDto', 'ZapCallbacksIn'],
  ] as const)(
    'documents the %s %s as Python does',
    async (kind, dto, schema) => {
      const ours = await admin.get('/api/docs-json').expect(200);
      const theirs = await fetch(new URL('/api/openapi.json', url));
      // Ollama is saved with its first model: backend-next chooses both ids.
      const generated = dto === 'CreateOllamaDto' ? ['id', 'modelId'] : ['id'];
      expect(describeSchema(ours.body as OpenApi, dto, kind)).toEqual(
        describeSchema(
          (await theirs.json()) as OpenApi,
          schema,
          kind,
          generated,
        ),
      );
    },
  );

  it('configures and tests a provider, a model, a profile and the policy', async () => {
    const status = await admin.get(`${AI}/status`).expect(200);
    expect(dataOf(status.body)).toMatchObject({ status: 'ok' });

    const name = `Contract ${Date.now()}`;
    const created = await admin
      .post(`${AI}/providers`)
      .send({
        name,
        providerType: 'ANTHROPIC',
        apiKey: KEY,
        baseUrl: `http://127.0.0.1:${(provider.address() as AddressInfo).port}`,
      })
      .expect(201);
    const { id, status: initial } = dataOf<{ id: string; status: string }>(
      created.body,
    );
    expect(initial).toBe('UNTESTED');
    expect(JSON.stringify(created.body)).not.toContain(KEY);
    await admin
      .post(`${AI}/providers`)
      .send({ name, providerType: 'XAI', apiKey: KEY })
      .expect(409);

    const added = await admin
      .post(`${AI}/models`)
      .send({
        providerId: id,
        modelIdentifier: 'claude-haiku-4-5',
        displayName: 'Haiku',
      })
      .expect(201);
    const model = dataOf<{ id: string; contextWindow: number }>(added.body);
    expect(model.contextWindow).toBeGreaterThan(0);

    const test = await admin
      .post(`${AI}/providers/${id}/test`)
      .send({ modelId: model.id })
      .expect(200);
    expect(dataOf(test.body)).toMatchObject({ connected: true });
    expect(received).toEqual([KEY]);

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

  it('finds, adds, tests and moves a local Ollama', async () => {
    const answers: Record<string, object> = {
      '/api/tags': {
        models: [
          { name: 'chat:1b', capabilities: ['completion'] },
          { name: 'embed:1b', capabilities: ['embedding'] },
        ],
      },
      '/api/ps': { models: [{ name: 'chat:1b', context_length: 4096 }] },
      '/api/show': { capabilities: ['completion'] },
      '/v1/chat/completions': {
        id: 'local',
        object: 'chat.completion',
        created: 1,
        model: 'chat:1b',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: 'OK' },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 1, total_tokens: 11 },
      },
    };
    const ollama = createServer((req, res) => {
      const answer = answers[req.url ?? ''];
      req.resume();
      res.writeHead(answer ? 200 : 404, { 'content-type': 'application/json' });
      res.end(JSON.stringify(answer ?? {}));
    });
    await new Promise<void>((resolve) =>
      ollama.listen(0, '127.0.0.1', resolve),
    );
    try {
      const { port } = ollama.address() as AddressInfo;
      const server = { address: 'http://127.0.0.1', port };
      const found = await admin
        .post(`${AI}/ollama/discover`)
        .send(server)
        .expect(200);
      expect(dataOf(found.body)).toEqual({
        models: [{ identifier: 'chat:1b', contextWindow: 4096 }],
      });

      const added = await admin
        .post(`${AI}/ollama`)
        .send({
          ...server,
          name: `Ollama ${Date.now()}`,
          modelIdentifier: 'chat:1b',
          contextWindow: 4096,
          maxOutputTokens: 2048,
        })
        .expect(201);
      const { providerId, modelId } = dataOf<{
        providerId: string;
        modelId: string;
      }>(added.body);
      const tested = await admin
        .post(`${AI}/providers/${providerId}/test`)
        .send({ modelId })
        .expect(200);
      expect(dataOf(tested.body)).toMatchObject({ connected: true });

      // Without a key: Ollama has none. Another server has not proved anything.
      const moved = await admin
        .patch(`${AI}/providers/${providerId}`)
        .send({ baseUrl: `http://localhost:${port}` })
        .expect(200);
      expect(dataOf(moved.body)).toMatchObject({
        providerType: 'OLLAMA',
        baseUrl: `http://localhost:${port}/v1`,
        status: 'UNTESTED',
      });
    } finally {
      ollama.closeAllConnections();
      ollama.close();
    }
  });

  // A link-local address is always refused: the tests of the service cover the rest.
  it('reads the ZAP settings and has an address refused', async () => {
    const ZAP = '/api/v1/zap';
    const settings = await admin.get(`${ZAP}/settings`).expect(200);
    expect(dataOf(settings.body)).toMatchObject({ configured: false });
    const check = await admin.post(`${ZAP}/check`).expect(200);
    expect(dataOf(check.body)).toMatchObject({ status: 'NOT_CONFIGURED' });
    const summary = await admin.get(`${ZAP}/summary`).expect(200);
    expect(dataOf(summary.body)).toEqual({
      available: false,
      version: null,
      capabilities: [],
    });
    const refused = await admin
      .put(`${ZAP}/settings`)
      .send({ baseUrl: 'http://169.254.169.254', apiKey: KEY })
      .expect(400);
    expect(refused.body).toMatchObject({
      error: { details: [{ field: 'baseUrl' }] },
    });
    await admin.post(`${ZAP}/enable`).expect(404);

    const RULES = `${ZAP}/rules`;
    const page = await admin
      .get(`${RULES}?search=x&type=ACTIVE&risk=HIGH&cwe=79&available=true`)
      .expect(200);
    expect(page.body).toMatchObject({
      data: [],
      meta: { pagination: { total: 0 } },
    });
    const stats = await admin.get(`${RULES}/stats`).expect(200);
    expect(dataOf(stats.body)).toMatchObject({ total: 0, byType: [] });
    const state = await admin.get(`${RULES}/sync-status`).expect(200);
    expect(dataOf(state.body)).toMatchObject({ status: null });
    await admin.get(`${RULES}/${randomUUID()}`).expect(404);
    await admin.post(`${RULES}/sync`).expect(404);
  });

  it('prepares a scan, and does not run it without ZAP', async () => {
    const DAY = 86_400_000;
    const inDays = (days: number) =>
      new Date(Date.now() + days * DAY).toISOString();
    const project = await admin
      .post('/api/v1/projects')
      .send({
        name: `Live ${randomUUID()}`,
        authorizationReference: 'PO-1',
        engagementStartsAt: inDays(-1),
        engagementEndsAt: inDays(1),
      })
      .expect(201);
    const at = `/api/v1/projects/${dataOf<{ id: string }>(project.body).id}`;
    const created = await admin
      .post(`${at}/targets`)
      .send({
        name: 'Shop',
        baseUrl: 'https://shop.example.com',
        environment: 'LAB',
        scope: {
          allowedOrigins: ['https://shop.example.com'],
          includePaths: ['/'],
          excludePaths: ['/logout'],
        },
      })
      .expect(201);
    const target = `${at}/targets/${dataOf<{ id: string }>(created.body).id}`;
    await admin
      .post(`${target}/scope/approve`)
      .send({ scopeRevision: 1 })
      .expect(200);

    const options = await admin.get('/api/v1/scan-options').expect(200);
    expect(dataOf(options.body)).toMatchObject({
      presets: [
        { preset: 'FAST' },
        { preset: 'BALANCED' },
        { preset: 'CUSTOM' },
      ],
    });
    const body = {
      type: 'BASELINE',
      preset: 'CUSTOM',
      customization: { traditionalSpider: { maxDepth: 3 } },
    };
    const preview = await admin
      .post(`${target}/scans/preview`)
      .send(body)
      .expect(200);
    expect(dataOf(preview.body)).toMatchObject({
      configuration: {
        traditionalSpider: { maxDepth: 3 },
        scope: { revision: 1, excludePaths: ['/logout'] },
      },
      issues: [{ field: 'zap' }],
    });
    const draft = await admin
      .post(`${target}/scans`)
      .send({ ...body, name: 'Weekly' })
      .expect(201);
    const scan = `${target}/scans/${dataOf<{ id: string }>(draft.body).id}`;
    await admin.patch(scan).send({ name: 'Monthly' }).expect(200);
    await admin.patch(scan).send({ status: 'READY' }).expect(400);
    const refused = await admin.post(`${scan}/validate`).expect(400);
    expect(refused.body).toMatchObject({
      error: { details: [{ field: 'zap' }] },
    });
    const page = await admin.get(`${target}/scans?status=DRAFT`).expect(200);
    expect(page.body).toMatchObject({
      data: [{ name: 'Monthly', status: 'DRAFT' }],
    });
    const everywhere = await admin
      .get(
        '/api/v1/scans?status=DRAFT&status=READY&preset=CUSTOM&sortBy=startedAt',
      )
      .expect(200);
    expect(everywhere.body).toMatchObject({
      data: [{ name: 'Monthly', targetName: 'Shop', creator: {} }],
    });
    // Python understands these requests: it refuses the state of the scan.
    for (const step of ['start', 'cancel']) {
      const early = await admin.post(`${scan}/${step}`).expect(409);
      expect(codeOf(early.body)).toBe('CONFLICT');
    }
    const parent = encodeURIComponent('https://shop.example.com/a?b=c&d');
    for (const path of [
      'resources?source=CLIENT_SPIDER&search=a',
      'site-tree',
      `site-tree?parent=${parent}`,
      'alerts?risk=HIGH&confidence=MEDIUM&pluginId=10038',
    ]) {
      const found = await admin.get(`${scan}/${path}`).expect(200);
      expect(dataOf(found.body)).toEqual([]);
    }
    await admin.post(`${scan}/archive`).expect(200);

    const attack = await admin
      .post(`${target}/scans/preview`)
      .send({
        type: 'ACTIVE',
        preset: 'CUSTOM',
        customization: {
          activeScan: {
            threadCount: 2,
            excludedParameters: [{ name: 'lang', location: 'COOKIE' }],
            rules: [
              {
                pluginId: 40012,
                attackStrength: 'LOW',
                alertThreshold: 'HIGH',
              },
            ],
          },
        },
      })
      .expect(200);
    expect(dataOf(attack.body)).toMatchObject({
      configuration: { activeScan: { threadCount: 2 }, activeRules: [] },
      issues: [{ field: 'zap' }, { field: 'policyId' }],
      notices: [],
    });

    const described = await admin
      .post(`${target}/scans/api-descriptions`)
      .field('format', 'OPENAPI')
      .attach(
        'file',
        Buffer.from(
          'openapi: 3.0.0\npaths:\n  /items: {get: {}, post: {}}\n  /logout: {get: {}}\n',
        ),
        'shop.yaml',
      )
      .expect(201);
    const { id: descriptionId, contentHash } = dataOf<{
      id: string;
      contentHash: string;
    }>(described.body);
    const api = await admin
      .post(`${target}/scans/preview`)
      .send({
        type: 'BASELINE',
        apiImport: { format: 'OPENAPI', descriptionId },
      })
      .expect(200);
    expect(dataOf(api.body)).toMatchObject({
      configuration: {
        apiImport: {
          format: 'OPENAPI',
          address: null,
          file: { id: descriptionId, name: 'shop.yaml', contentHash },
          allowWrites: false,
        },
      },
      api: {
        kept: 1,
        total: 3,
        operations: [
          { method: 'GET', name: '/items', leftOut: null },
          { method: 'POST', name: '/items', leftOut: 'WRITES' },
          { method: 'GET', name: '/logout', leftOut: 'SIGNS_OUT' },
        ],
      },
    });
    const graphql = await admin
      .post(`${target}/scans`)
      .send({
        name: 'GraphQL',
        type: 'BASELINE',
        apiImport: {
          format: 'GRAPHQL',
          address: 'https://shop.example.com/graphql',
          allowWrites: true,
        },
      })
      .expect(201);
    expect(dataOf(graphql.body)).toMatchObject({
      apiImport: { format: 'GRAPHQL', descriptionId: null, allowWrites: true },
    });

    const report = {
      '@programName': 'ZAP',
      '@version': '2.17.0',
      site: [
        {
          '@name': 'https://shop.example.com',
          alerts: [
            {
              pluginid: '40012',
              alertRef: '40012-1',
              alert: 'Cross Site Scripting (Reflected)',
              riskcode: '3',
              confidence: '2',
              instances: [
                {
                  uri: 'https://shop.example.com/?q=x',
                  method: 'GET',
                  param: 'q',
                  attack: '<b>',
                  'request-header':
                    'GET https://shop.example.com/?q=%3Cb%3E HTTP/1.1\r\nCookie: sid=abc\r\n\r\n',
                  'request-body': '',
                  'response-header':
                    'HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n',
                  'response-body': 'You searched <b>',
                },
              ],
            },
          ],
        },
      ],
    };
    const imported = await admin
      .post(`${target}/scans/import`)
      .field('name', 'Elsewhere')
      .attach('report', Buffer.from(JSON.stringify(report)), 'zap.json')
      .expect(201);
    expect(dataOf(imported.body)).toMatchObject({
      type: 'ACTIVE',
      status: 'COMPLETED',
      summary: { alerts: { high: 1 } },
    });
    const { id: importId } = dataOf<{ id: string }>(imported.body);
    const alerts = await admin.get(`${target}/scans/${importId}/alerts`);
    expect(dataOf(alerts.body)).toMatchObject([
      { pluginId: 40012, param: 'q', attack: '<b>' },
    ]);

    const filter = `scanId=${importId}&severity=HIGH&firstSeenFrom=2026-01-01`;
    const findings = await admin.get(`/api/v1/findings?${filter}`).expect(200);
    expect(dataOf(findings.body)).toMatchObject([
      {
        alertRef: '40012-1',
        url: 'https://shop.example.com/',
        targetName: 'Shop',
        tracking: 'NEW',
        reviewState: 'UNREVIEWED',
      },
    ]);
    const stats = await admin.get(`/api/v1/findings/stats?${filter}`);
    expect(dataOf(stats.body)).toMatchObject({ total: 1, new: 1 });
    const [{ id: findingId }] = dataOf<{ id: string }[]>(findings.body);
    const finding = `/api/v1/findings/${findingId}`;
    await admin.get(finding).expect(200);
    const seen = await admin.get(`${finding}/occurrences`).expect(200);
    expect(dataOf(seen.body)).toMatchObject([
      { scan: { id: importId, imported: true }, param: 'q' },
    ]);
    const proofs = await admin.get(`${finding}/evidence`).expect(200);
    const [proof] = dataOf<{ exchanges: object[] }[]>(proofs.body);
    expect(proof).toMatchObject({
      scan: { id: importId },
      completeness: 'COMPLETE',
      attack: '<b>',
      exchanges: [
        {
          kind: 'OBSERVED',
          requestHead:
            'GET https://shop.example.com/?q=%3Cb%3E HTTP/1.1\nCookie: sid=***',
          statusCode: 200,
          responseBody: 'You searched <b>',
          sentAt: null,
          sha256: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
          intact: true,
        },
      ],
    });
    const ofScan = (id: string) =>
      admin.get(`${finding}/evidence?scanId=${id}`).expect(200);
    expect(dataOf((await ofScan(importId)).body)).toHaveLength(1);
    expect(dataOf((await ofScan(randomUUID())).body)).toEqual([]);

    await admin.delete(target).expect(200);
    await admin.delete(`${target}/permanent`).expect(200);
    await admin.get(finding).expect(404);
    await admin.get(`${finding}/evidence`).expect(404);

    // With all that the service keeps for the project, its agent runs included.
    await admin.delete(at).expect(200);
    await admin.delete(`${at}/permanent`).expect(200);
    await admin.get(at).expect(404);
  });
});
