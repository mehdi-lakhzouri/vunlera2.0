export const ScanType = {
  DISCOVERY: 'DISCOVERY',
  BASELINE: 'BASELINE',
  ACTIVE: 'ACTIVE',
  FULL: 'FULL',
} as const;
export type ScanType = keyof typeof ScanType;

export const ScanPreset = {
  FAST: 'FAST',
  BALANCED: 'BALANCED',
  CUSTOM: 'CUSTOM',
} as const;
export type ScanPreset = keyof typeof ScanPreset;

export const ScanBlocker = {
  ZAP_NOT_CONFIGURED: 'ZAP_NOT_CONFIGURED',
  ZAP_DISABLED: 'ZAP_DISABLED',
  ZAP_NOT_CONNECTED: 'ZAP_NOT_CONNECTED',
  ADD_ONS_MISSING: 'ADD_ONS_MISSING',
  RULES_NOT_SYNCHRONIZED: 'RULES_NOT_SYNCHRONIZED',
  POLICIES_NOT_SYNCHRONIZED: 'POLICIES_NOT_SYNCHRONIZED',
  POLICIES_STALE: 'POLICIES_STALE',
  POLICIES_INCOMPATIBLE: 'POLICIES_INCOMPATIBLE',
  NO_POLICY: 'NO_POLICY',
} as const;
export type ScanBlocker = keyof typeof ScanBlocker;

export const ScanStatus = {
  DRAFT: 'DRAFT',
  READY: 'READY',
  QUEUED: 'QUEUED',
  RUNNING: 'RUNNING',
  CANCEL_REQUESTED: 'CANCEL_REQUESTED',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  TIMEOUT: 'TIMEOUT',
} as const;
export type ScanStatus = keyof typeof ScanStatus;

export const ScanStep = {
  PREPARING: 'PREPARING',
  SIGNING_IN: 'SIGNING_IN',
  TRADITIONAL_SPIDER: 'TRADITIONAL_SPIDER',
  CLIENT_SPIDER: 'CLIENT_SPIDER',
  AJAX_SPIDER: 'AJAX_SPIDER',
  API_IMPORT: 'API_IMPORT',
  PASSIVE_SCAN: 'PASSIVE_SCAN',
  ACTIVE_SCAN: 'ACTIVE_SCAN',
  COLLECTING: 'COLLECTING',
  CLEANING: 'CLEANING',
} as const;
export type ScanStep = keyof typeof ScanStep;

export const ScanRuleState = {
  COMPLETED: 'COMPLETED',
  SKIPPED: 'SKIPPED',
  INTERRUPTED: 'INTERRUPTED',
  NOT_STARTED: 'NOT_STARTED',
} as const;
export type ScanRuleState = keyof typeof ScanRuleState;

export const ScanError = {
  CONFIGURATION_ALTERED: 'CONFIGURATION_ALTERED',
  NOT_ALLOWED: 'NOT_ALLOWED',
  ZAP_BUSY: 'ZAP_BUSY',
  ZAP_IN_USE: 'ZAP_IN_USE',
  ZAP_NOT_CLEAN: 'ZAP_NOT_CLEAN',
  TARGET_UNREACHABLE: 'TARGET_UNREACHABLE',
  POLICY_CHANGED: 'POLICY_CHANGED',
  POLICY_NOT_WRITTEN: 'POLICY_NOT_WRITTEN',
  SIGN_IN_FAILED: 'SIGN_IN_FAILED',
  SESSION_LOST: 'SESSION_LOST',
  AUTHORIZATION_EXPIRED: 'AUTHORIZATION_EXPIRED',
  BROWSER_UNAVAILABLE: 'BROWSER_UNAVAILABLE',
  API_IMPORT_FAILED: 'API_IMPORT_FAILED',
  OUT_OF_SCOPE: 'OUT_OF_SCOPE',
  ANALYSIS_UNFINISHED: 'ANALYSIS_UNFINISHED',
  STOP_NOT_CONFIRMED: 'STOP_NOT_CONFIRMED',
  ZAP_ERROR: 'ZAP_ERROR',
  WORKER_LOST: 'WORKER_LOST',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;
export type ScanError = keyof typeof ScanError;

export const ScanWarning = {
  TRADITIONAL_SPIDER_TIME_LIMIT: 'TRADITIONAL_SPIDER_TIME_LIMIT',
  CLIENT_SPIDER_TIME_LIMIT: 'CLIENT_SPIDER_TIME_LIMIT',
  AJAX_SPIDER_TIME_LIMIT: 'AJAX_SPIDER_TIME_LIMIT',
  API_PARTLY_IMPORTED: 'API_PARTLY_IMPORTED',
  ACTIVE_SCAN_TIME_LIMIT: 'ACTIVE_SCAN_TIME_LIMIT',
  ACTIVE_RULES_SKIPPED: 'ACTIVE_RULES_SKIPPED',
  NOTHING_ATTACKED: 'NOTHING_ATTACKED',
  SIGNED_IN_AGAIN: 'SIGNED_IN_AGAIN',
  OUT_OF_SCOPE_IGNORED: 'OUT_OF_SCOPE_IGNORED',
  EXCLUDED_PATH_REACHED: 'EXCLUDED_PATH_REACHED',
  RESULTS_TRUNCATED: 'RESULTS_TRUNCATED',
  RESULTS_NOT_COLLECTED: 'RESULTS_NOT_COLLECTED',
  ZAP_NOT_CLEANED: 'ZAP_NOT_CLEANED',
} as const;
export type ScanWarning = keyof typeof ScanWarning;

/** Where ZAP writes its attacks. PLAIN_BODY: a body that it cannot take apart. */
export const ScanAttackInput = {
  QUERY: 'QUERY',
  POST_DATA: 'POST_DATA',
  PLAIN_BODY: 'PLAIN_BODY',
  COOKIES: 'COOKIES',
  HEADERS: 'HEADERS',
  URL_PATH: 'URL_PATH',
} as const;
export type ScanAttackInput = keyof typeof ScanAttackInput;

export const ScanBodyFormat = {
  MULTIPART: 'MULTIPART',
  XML: 'XML',
  JSON: 'JSON',
  GWT: 'GWT',
  ODATA: 'ODATA',
  DWR: 'DWR',
} as const;
export type ScanBodyFormat = keyof typeof ScanBodyFormat;

export const ScanParameterLocation = {
  ANY: 'ANY',
  QUERY: 'QUERY',
  POST_DATA: 'POST_DATA',
  JSON: 'JSON',
  COOKIE: 'COOKIE',
  HEADER: 'HEADER',
  URL_PATH: 'URL_PATH',
} as const;
export type ScanParameterLocation = keyof typeof ScanParameterLocation;

export const ScanResourceSource = {
  TRADITIONAL_SPIDER: 'TRADITIONAL_SPIDER',
  CLIENT_SPIDER: 'CLIENT_SPIDER',
  AJAX_SPIDER: 'AJAX_SPIDER',
  API_IMPORT: 'API_IMPORT',
} as const;
export type ScanResourceSource = keyof typeof ScanResourceSource;

export const ApiFormat = {
  OPENAPI: 'OPENAPI',
  GRAPHQL: 'GRAPHQL',
  SOAP: 'SOAP',
} as const;
export type ApiFormat = keyof typeof ApiFormat;

/** Why a scan does not call an operation of an API. */
export const ApiOperationLeftOut = {
  OUT_OF_SCOPE: 'OUT_OF_SCOPE',
  WRITES: 'WRITES',
  SIGNS_OUT: 'SIGNS_OUT',
  UNREADABLE: 'UNREADABLE',
  TOO_MANY: 'TOO_MANY',
} as const;
export type ApiOperationLeftOut = keyof typeof ApiOperationLeftOut;

export const ScanAlertConfidence = {
  FALSE_POSITIVE: 'FALSE_POSITIVE',
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CONFIRMED: 'CONFIRMED',
} as const;
export type ScanAlertConfidence = keyof typeof ScanAlertConfidence;
