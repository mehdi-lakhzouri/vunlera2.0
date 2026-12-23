export const ZapStatus = {
  NOT_CONFIGURED: 'NOT_CONFIGURED',
  DISABLED: 'DISABLED',
  CONNECTED: 'CONNECTED',
  DEGRADED: 'DEGRADED',
  UNREACHABLE: 'UNREACHABLE',
  AUTHENTICATION_FAILED: 'AUTHENTICATION_FAILED',
  TIMEOUT: 'TIMEOUT',
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
} as const;
export type ZapStatus = keyof typeof ZapStatus;

export const ZapRuleType = { ACTIVE: 'ACTIVE', PASSIVE: 'PASSIVE' } as const;
export type ZapRuleType = keyof typeof ZapRuleType;

export const ZapRisk = {
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW',
  INFORMATIONAL: 'INFORMATIONAL',
} as const;
export type ZapRisk = keyof typeof ZapRisk;

export const ZapSyncStatus = {
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
} as const;
export type ZapSyncStatus = keyof typeof ZapSyncStatus;

export const ZapCapabilityName = {
  TRADITIONAL_SPIDER: 'TRADITIONAL_SPIDER',
  AJAX_SPIDER: 'AJAX_SPIDER',
  CLIENT_SPIDER: 'CLIENT_SPIDER',
  PASSIVE_SCAN: 'PASSIVE_SCAN',
  ACTIVE_SCAN: 'ACTIVE_SCAN',
  AUTHENTICATION: 'AUTHENTICATION',
  OPENAPI_IMPORT: 'OPENAPI_IMPORT',
  GRAPHQL_IMPORT: 'GRAPHQL_IMPORT',
  SOAP_IMPORT: 'SOAP_IMPORT',
} as const;
export type ZapCapabilityName = keyof typeof ZapCapabilityName;
