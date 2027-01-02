/** Of the agent, or of a person. Never of the scanner. */
export const FindingVerdict = {
  TRUE_POSITIVE: 'TRUE_POSITIVE',
  FALSE_POSITIVE: 'FALSE_POSITIVE',
  INCONCLUSIVE: 'INCONCLUSIVE',
} as const;
export type FindingVerdict = keyof typeof FindingVerdict;

/** The findings that the agent knows how to assess. */
export const AnalysisCategory = {
  SECURITY_HEADERS: 'SECURITY_HEADERS',
  COOKIES: 'COOKIES',
  INFORMATION_DISCLOSURE: 'INFORMATION_DISCLOSURE',
  MIXED_CONTENT: 'MIXED_CONTENT',
  CORS: 'CORS',
  SQL_INJECTION: 'SQL_INJECTION',
  CROSS_SITE_SCRIPTING: 'CROSS_SITE_SCRIPTING',
  BROKEN_ACCESS_CONTROL: 'BROKEN_ACCESS_CONTROL',
  SERVER_SIDE_REQUEST_FORGERY: 'SERVER_SIDE_REQUEST_FORGERY',
} as const;
export type AnalysisCategory = keyof typeof AnalysisCategory;

export const AnalysisBlocker = {
  NOT_SUPPORTED: 'NOT_SUPPORTED',
  NO_MODEL: 'NO_MODEL',
  AI_DISABLED: 'AI_DISABLED',
  BUDGET_EXCEEDED: 'BUDGET_EXCEEDED',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;
export type AnalysisBlocker = keyof typeof AnalysisBlocker;

/** Where a finding is with the agent: its latest analysis that nobody stopped. */
export const AnalysisState = {
  NOT_SUPPORTED: 'NOT_SUPPORTED',
  NOT_ANALYSED: 'NOT_ANALYSED',
  IN_PROGRESS: 'IN_PROGRESS',
  WAITING_FOR_REVIEW: 'WAITING_FOR_REVIEW',
  ANALYSED: 'ANALYSED',
  FAILED: 'FAILED',
} as const;
export type AnalysisState = keyof typeof AnalysisState;

/** Why a selected finding is left out. */
export const AnalysisSkipReason = {
  NOT_SUPPORTED: 'NOT_SUPPORTED',
  IN_PROGRESS: 'IN_PROGRESS',
  WAITING_FOR_REVIEW: 'WAITING_FOR_REVIEW',
  READ_ONLY: 'READ_ONLY',
  NOT_FOUND: 'NOT_FOUND',
  REFUSED: 'REFUSED',
} as const;
export type AnalysisSkipReason = keyof typeof AnalysisSkipReason;

/** Only the first two were decided by the model. */
export const AnalysisTermination = {
  CONCLUDED: 'CONCLUDED',
  ESCALATED: 'ESCALATED',
  UNSUPPORTED_CATEGORY: 'UNSUPPORTED_CATEGORY',
  INVALID_DECISIONS: 'INVALID_DECISIONS',
  ITERATION_LIMIT: 'ITERATION_LIMIT',
  MODEL_CALL_LIMIT: 'MODEL_CALL_LIMIT',
  TOOL_CALL_LIMIT: 'TOOL_CALL_LIMIT',
  TOKEN_LIMIT: 'TOKEN_LIMIT',
  TIME_LIMIT: 'TIME_LIMIT',
} as const;
export type AnalysisTermination = keyof typeof AnalysisTermination;

export const AnalysisLimitation = {
  NO_STORED_EXCHANGE: 'NO_STORED_EXCHANGE',
  MORE_ALERTS: 'MORE_ALERTS',
  SOURCE_UNAVAILABLE: 'SOURCE_UNAVAILABLE',
  ALTERED_EVIDENCE: 'ALTERED_EVIDENCE',
  CONTEXT_TOO_SMALL: 'CONTEXT_TOO_SMALL',
  QUOTE_IN_ANSWER: 'QUOTE_IN_ANSWER',
  NOTHING_QUOTED: 'NOTHING_QUOTED',
  UNSEEN_DETAIL: 'UNSEEN_DETAIL',
} as const;
export type AnalysisLimitation = keyof typeof AnalysisLimitation;

export const AnalysisSource = {
  EVIDENCE: 'EVIDENCE',
  EXCHANGE: 'EXCHANGE',
  OCCURRENCES: 'OCCURRENCES',
  RULE: 'RULE',
  KNOWLEDGE: 'KNOWLEDGE',
  HISTORY: 'HISTORY',
} as const;
export type AnalysisSource = keyof typeof AnalysisSource;

export const AnalysisReviewStatus = {
  NOT_REQUIRED: 'NOT_REQUIRED',
  PENDING: 'PENDING',
  REVIEWED: 'REVIEWED',
} as const;
export type AnalysisReviewStatus = keyof typeof AnalysisReviewStatus;
