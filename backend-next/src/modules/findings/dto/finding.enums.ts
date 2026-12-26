export const FindingSource = { ZAP: 'ZAP' } as const;
export type FindingSource = keyof typeof FindingSource;

export const FindingReviewState = { UNREVIEWED: 'UNREVIEWED' } as const;
export type FindingReviewState = keyof typeof FindingReviewState;

export const FindingTracking = {
  NEW: 'NEW',
  RECURRING: 'RECURRING',
} as const;
export type FindingTracking = keyof typeof FindingTracking;
