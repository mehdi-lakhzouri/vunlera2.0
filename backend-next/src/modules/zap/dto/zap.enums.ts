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

export const ZapAttackStrength = {
  DEFAULT: 'DEFAULT',
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  INSANE: 'INSANE',
} as const;
export type ZapAttackStrength = keyof typeof ZapAttackStrength;

export const ZapAlertThreshold = {
  OFF: 'OFF',
  DEFAULT: 'DEFAULT',
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
} as const;
export type ZapAlertThreshold = keyof typeof ZapAlertThreshold;

export const ZapPolicySource = {
  ADD_ON: 'ADD_ON',
  DOCKER_IMAGE: 'DOCKER_IMAGE',
  UNKNOWN: 'UNKNOWN',
} as const;
export type ZapPolicySource = keyof typeof ZapPolicySource;

export const ZapPolicyStatus = {
  AVAILABLE: 'AVAILABLE',
  UNAVAILABLE: 'UNAVAILABLE',
  STALE: 'STALE',
  INCOMPATIBLE: 'INCOMPATIBLE',
} as const;
export type ZapPolicyStatus = keyof typeof ZapPolicyStatus;

export const ZapStaleReason = {
  INSTANCE_CHANGED: 'INSTANCE_CHANGED',
  VERSION_CHANGED: 'VERSION_CHANGED',
  ADD_ONS_CHANGED: 'ADD_ONS_CHANGED',
  RULES_CHANGED: 'RULES_CHANGED',
} as const;
export type ZapStaleReason = keyof typeof ZapStaleReason;

export const ZapMissingReason = {
  NOT_IN_CATALOG: 'NOT_IN_CATALOG',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;
export type ZapMissingReason = keyof typeof ZapMissingReason;

export const ZapAddOnsChangeStatus = {
  RUNNING: 'RUNNING',
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
} as const;
export type ZapAddOnsChangeStatus = keyof typeof ZapAddOnsChangeStatus;

export const ZapCallbackService = {
  OFF: 'OFF',
  PRIVATE: 'PRIVATE',
  PUBLIC: 'PUBLIC',
} as const;
export type ZapCallbackService = keyof typeof ZapCallbackService;

export const ZapCallbackProblem = {
  ADD_ON_MISSING: 'ADD_ON_MISSING',
  ADDRESS_MISSING: 'ADDRESS_MISSING',
} as const;
export type ZapCallbackProblem = keyof typeof ZapCallbackProblem;

export const ZapCapabilityName = {
  TRADITIONAL_SPIDER: 'TRADITIONAL_SPIDER',
  AJAX_SPIDER: 'AJAX_SPIDER',
  CLIENT_SPIDER: 'CLIENT_SPIDER',
  PASSIVE_SCAN: 'PASSIVE_SCAN',
  ACTIVE_SCAN: 'ACTIVE_SCAN',
  AUTHENTICATION: 'AUTHENTICATION',
  AI_AUTHENTICATION: 'AI_AUTHENTICATION',
  OPENAPI_IMPORT: 'OPENAPI_IMPORT',
  GRAPHQL_IMPORT: 'GRAPHQL_IMPORT',
  SOAP_IMPORT: 'SOAP_IMPORT',
  CALLBACKS: 'CALLBACKS',
} as const;
export type ZapCapabilityName = keyof typeof ZapCapabilityName;
