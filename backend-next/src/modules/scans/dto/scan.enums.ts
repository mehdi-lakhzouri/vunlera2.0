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
  TRADITIONAL_SPIDER: 'TRADITIONAL_SPIDER',
  CLIENT_SPIDER: 'CLIENT_SPIDER',
  PASSIVE_SCAN: 'PASSIVE_SCAN',
  COLLECTING: 'COLLECTING',
  CLEANING: 'CLEANING',
} as const;
export type ScanStep = keyof typeof ScanStep;

export const ScanError = {
  CONFIGURATION_ALTERED: 'CONFIGURATION_ALTERED',
  NOT_ALLOWED: 'NOT_ALLOWED',
  ZAP_BUSY: 'ZAP_BUSY',
  ZAP_IN_USE: 'ZAP_IN_USE',
  ZAP_NOT_CLEAN: 'ZAP_NOT_CLEAN',
  TARGET_UNREACHABLE: 'TARGET_UNREACHABLE',
  AUTHORIZATION_EXPIRED: 'AUTHORIZATION_EXPIRED',
  BROWSER_UNAVAILABLE: 'BROWSER_UNAVAILABLE',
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
  EXCLUDED_PATH_REACHED: 'EXCLUDED_PATH_REACHED',
  RESULTS_TRUNCATED: 'RESULTS_TRUNCATED',
  RESULTS_NOT_COLLECTED: 'RESULTS_NOT_COLLECTED',
  ZAP_NOT_CLEANED: 'ZAP_NOT_CLEANED',
} as const;
export type ScanWarning = keyof typeof ScanWarning;

export const ScanResourceSource = {
  TRADITIONAL_SPIDER: 'TRADITIONAL_SPIDER',
  CLIENT_SPIDER: 'CLIENT_SPIDER',
} as const;
export type ScanResourceSource = keyof typeof ScanResourceSource;

export const ScanAlertConfidence = {
  FALSE_POSITIVE: 'FALSE_POSITIVE',
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CONFIRMED: 'CONFIRMED',
} as const;
export type ScanAlertConfidence = keyof typeof ScanAlertConfidence;
