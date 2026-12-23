/** Both are deduced from dates: the database holds no status to keep in step. */
export const TargetStatus = { ACTIVE: 'ACTIVE', ARCHIVED: 'ARCHIVED' } as const;
export type TargetStatus = keyof typeof TargetStatus;

export const TargetScopeStatus = {
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  APPROVED: 'APPROVED',
} as const;
export type TargetScopeStatus = keyof typeof TargetScopeStatus;
