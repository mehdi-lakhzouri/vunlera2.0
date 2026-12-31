import { FindingVerdict } from './analysis.enums';

export const FindingSource = { ZAP: 'ZAP' } as const;
export type FindingSource = keyof typeof FindingSource;

export const FindingReviewState = {
  UNREVIEWED: 'UNREVIEWED',
  ...FindingVerdict,
} as const;
export type FindingReviewState = keyof typeof FindingReviewState;

export const FindingTracking = {
  NEW: 'NEW',
  RECURRING: 'RECURRING',
} as const;
export type FindingTracking = keyof typeof FindingTracking;

/** OBSERVED raised the alert. ORIGINAL is the same request, before the attack. */
export const FindingExchangeKind = {
  OBSERVED: 'OBSERVED',
  ORIGINAL: 'ORIGINAL',
} as const;
export type FindingExchangeKind = keyof typeof FindingExchangeKind;

export const EvidenceCompleteness = {
  COMPLETE: 'COMPLETE',
  PARTIAL: 'PARTIAL',
} as const;
export type EvidenceCompleteness = keyof typeof EvidenceCompleteness;

/** Of a finding: the best that one of its alerts has. */
export const EvidenceAvailability = {
  ...EvidenceCompleteness,
  NONE: 'NONE',
} as const;
export type EvidenceAvailability = keyof typeof EvidenceAvailability;
