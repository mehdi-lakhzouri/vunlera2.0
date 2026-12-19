import type { Project } from '../../generated/prisma/client';

export const EngagementStatus = {
  NOT_SET: 'NOT_SET',
  UPCOMING: 'UPCOMING',
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
} as const;

export type EngagementStatus =
  (typeof EngagementStatus)[keyof typeof EngagementStatus];

/** Where `now` falls in the period during which testing is authorised. */
export function engagementStatus(
  {
    engagementStartsAt: start,
    engagementEndsAt: end,
  }: Pick<Project, 'engagementStartsAt' | 'engagementEndsAt'>,
  now = new Date(),
): EngagementStatus {
  if (!start || !end) return EngagementStatus.NOT_SET;
  if (now < start) return EngagementStatus.UPCOMING;
  return now < end ? EngagementStatus.OPEN : EngagementStatus.CLOSED;
}
