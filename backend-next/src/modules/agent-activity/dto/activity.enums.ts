export const AgentRunStatus = {
  QUEUED: 'QUEUED',
  RUNNING: 'RUNNING',
  WAITING_FOR_REVIEW: 'WAITING_FOR_REVIEW',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  TIMEOUT: 'TIMEOUT',
} as const;
export type AgentRunStatus = keyof typeof AgentRunStatus;

/** Of an execution, and of each of its operations. */
export const AgentTraceStatus = {
  RUNNING: 'RUNNING',
  SUCCEEDED: 'SUCCEEDED',
  INTERRUPTED: 'INTERRUPTED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
} as const;
export type AgentTraceStatus = keyof typeof AgentTraceStatus;

export const AgentSpanKind = {
  STEP: 'STEP',
  SKILL: 'SKILL',
  TOOL: 'TOOL',
  DOCUMENT: 'DOCUMENT',
  CONTEXT: 'CONTEXT',
  MODEL: 'MODEL',
  REVIEW: 'REVIEW',
} as const;
export type AgentSpanKind = keyof typeof AgentSpanKind;

export const AiUsageStatus = {
  PENDING: 'PENDING',
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
} as const;
export type AiUsageStatus = keyof typeof AiUsageStatus;

export const TraceExportStatus = {
  PENDING: 'PENDING',
  SENT: 'SENT',
  FAILED: 'FAILED',
} as const;
export type TraceExportStatus = keyof typeof TraceExportStatus;

export const TraceExportError = {
  UNREACHABLE: 'UNREACHABLE',
  TIMEOUT: 'TIMEOUT',
  RATE_LIMITED: 'RATE_LIMITED',
  UNAVAILABLE: 'UNAVAILABLE',
  KEY_REFUSED: 'KEY_REFUSED',
  REJECTED: 'REJECTED',
  ABANDONED: 'ABANDONED',
} as const;
export type TraceExportError = keyof typeof TraceExportError;
