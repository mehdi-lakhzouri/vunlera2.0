import { ApiBody, ApiResponse } from '@nestjs/swagger';

/**
 * Examples for Swagger. The Python service owns these schemas and validates the
 * requests; a copy of them here would drift. Fields: docs/frontend-integration.md.
 */
const ID = '4b6f0f0e-6a1e-4a55-9a57-0d9b3f6f2c11';
const OTHER_ID = '9f0d2f3a-1f0c-4c57-8a43-6f2f0f7f5d22';
const TIMES = {
  createdAt: '2026-12-20T10:00:00Z',
  updatedAt: '2026-12-20T10:00:00Z',
};
const PROVIDER = {
  name: 'OpenAI',
  providerType: 'OPENAI',
  baseUrl: null,
  enabled: true,
};
const MODEL = {
  providerId: ID,
  modelIdentifier: 'gpt-5-mini',
  displayName: 'GPT-5 mini',
  description: null,
  modelType: 'CHAT',
  contextWindow: 272_000,
  maxOutputTokens: 128_000,
  capabilities: {
    structuredOutputs: true,
    toolCalling: true,
    vision: true,
    reasoning: true,
  },
  inputCostPerMillion: 0.25,
  outputCostPerMillion: 2,
  enabled: true,
};
const PROFILE = {
  description: null,
  primaryModelId: ID,
  fallbackModelId: OTHER_ID,
  temperature: null,
  maxOutputTokens: 2_000,
  timeoutSeconds: 60,
  maxRetries: 2,
  enabled: true,
};
const POLICY = {
  description: 'Applies to every LLM call.',
  dailyBudgetUsd: 5,
  monthlyBudgetUsd: 50,
  maxTokensPerRequest: 50_000,
  maxRequestsPerMinute: 30,
  maxConcurrentRequests: 4,
  allowedProviderIds: null,
  fallbackEnabled: true,
  sensitiveDataRedaction: true,
  enabled: true,
};
const TOTALS = {
  attempts: 12,
  failures: 1,
  inputTokens: 8_400,
  outputTokens: 2_100,
  costUsd: 0.0063,
  averageLatencyMs: 840,
};

export const EXAMPLES = {
  provider: {
    id: ID,
    ...PROVIDER,
    status: 'CONNECTED',
    lastTestedAt: '2026-12-20T10:00:00Z',
    lastError: null,
    createdBy: OTHER_ID,
    updatedBy: OTHER_ID,
    ...TIMES,
  },
  newProvider: { ...PROVIDER, apiKey: 'the key given by the provider' },
  providerChange: { apiKey: 'a new key', enabled: true },
  providerTest: { modelId: OTHER_ID },
  providerTestResult: {
    connected: false,
    latencyMs: null,
    errorCode: 'AUTHENTICATION',
    message: 'The provider refused the API key.',
  },
  model: { id: OTHER_ID, ...MODEL, ...TIMES },
  newModel: {
    providerId: ID,
    modelIdentifier: 'gpt-5-mini',
    displayName: 'GPT-5 mini',
  },
  modelChange: { inputCostPerMillion: 0.25, enabled: false },
  profile: { id: ID, name: 'FAST', ...PROFILE, version: 3, ...TIMES },
  profileChange: { ...PROFILE, version: 2 },
  policy: { name: 'global', ...POLICY, updatedAt: TIMES.updatedAt },
  policyChange: { dailyBudgetUsd: 10, allowedProviderIds: [ID] },
  usage: {
    since: '2026-11-21T00:00:00Z',
    spentTodayUsd: 0.0063,
    spentThisMonthUsd: 0.42,
    totals: TOTALS,
    byModel: [{ modelId: OTHER_ID, ...TOTALS }],
    byDay: [{ day: '2026-12-20', ...TOTALS }],
    errors: [{ errorCode: 'RATE_LIMITED', count: 1 }],
  },
};

/** The answer, inside the `{ data, meta, error }` envelope. */
export const AiReply = (example: object, status = 200) =>
  ApiResponse({
    status,
    description: '',
    schema: {
      required: ['data', 'meta', 'error'],
      properties: {
        data: Array.isArray(example)
          ? { type: 'array', items: { type: 'object' }, example }
          : { type: 'object', example },
        meta: { $ref: '#/components/schemas/ResponseMeta' },
        error: { type: 'object', nullable: true, example: null },
      },
    },
  });

export const AiRequest = (example: object) =>
  ApiBody({ schema: { type: 'object', example } });
