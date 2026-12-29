export const AiProviderType = {
  OPENAI: 'OPENAI',
  ANTHROPIC: 'ANTHROPIC',
  GEMINI: 'GEMINI',
  XAI: 'XAI',
  OLLAMA: 'OLLAMA',
} as const;
export type AiProviderType = keyof typeof AiProviderType;

/** Result of the last connection test with the current API key. */
export const AiProviderStatus = {
  UNTESTED: 'UNTESTED',
  CONNECTED: 'CONNECTED',
  FAILED: 'FAILED',
} as const;
export type AiProviderStatus = keyof typeof AiProviderStatus;

export const AiModelType = { CHAT: 'CHAT', EMBEDDING: 'EMBEDDING' } as const;
export type AiModelType = keyof typeof AiModelType;

export const AiProfileName = {
  FAST: 'FAST',
  REASONING: 'REASONING',
  REPORTING: 'REPORTING',
  EMBEDDING: 'EMBEDDING',
} as const;
export type AiProfileName = keyof typeof AiProfileName;

/** Whether a model thinks before it answers. DEFAULT: the provider decides. */
export const AiThinkingMode = {
  DEFAULT: 'DEFAULT',
  ENABLED: 'ENABLED',
  DISABLED: 'DISABLED',
} as const;
export type AiThinkingMode = keyof typeof AiThinkingMode;

/** Why an LLM call failed. The last seven: refused before calling the provider. */
export const AiCallError = {
  AUTHENTICATION: 'AUTHENTICATION',
  MODEL_NOT_FOUND: 'MODEL_NOT_FOUND',
  RATE_LIMITED: 'RATE_LIMITED',
  TIMEOUT: 'TIMEOUT',
  UNAVAILABLE: 'UNAVAILABLE',
  INVALID_REQUEST: 'INVALID_REQUEST',
  CONTEXT_TOO_LONG: 'CONTEXT_TOO_LONG',
  CONTENT_FILTERED: 'CONTENT_FILTERED',
  OUTPUT_TRUNCATED: 'OUTPUT_TRUNCATED',
  INVALID_OUTPUT: 'INVALID_OUTPUT',
  THINKING_NOT_DISABLED: 'THINKING_NOT_DISABLED',
  CANCELLED: 'CANCELLED',
  UNKNOWN: 'UNKNOWN',
  NOT_CONFIGURED: 'NOT_CONFIGURED',
  DATA_NOT_ALLOWED: 'DATA_NOT_ALLOWED',
  AI_DISABLED: 'AI_DISABLED',
  TOO_MANY_TOKENS: 'TOO_MANY_TOKENS',
  BUDGET_EXCEEDED: 'BUDGET_EXCEEDED',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  TOO_MANY_CONCURRENT_REQUESTS: 'TOO_MANY_CONCURRENT_REQUESTS',
  CALL_LIMIT_REACHED: 'CALL_LIMIT_REACHED',
} as const;
export type AiCallError = keyof typeof AiCallError;
