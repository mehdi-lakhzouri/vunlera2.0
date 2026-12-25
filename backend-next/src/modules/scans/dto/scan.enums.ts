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

export const ScanStatus = { DRAFT: 'DRAFT', READY: 'READY' } as const;
export type ScanStatus = keyof typeof ScanStatus;
