import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import type { PrismaService } from '../../core/prisma/prisma.service';
import {
  type Prisma,
  type Project,
  type Target,
  TargetEnvironment,
} from '../../generated/prisma/client';
import { EngagementStatus, engagementStatus } from '../projects/engagement';
import { lockOpenProject } from '../projects/lock-project';
import { targetArchived, targetNotFound } from './targets.errors';

export interface Place {
  projectId: string;
  targetId: string;
}

/** To read. The access to the project is checked before. */
export async function findTarget(
  prisma: PrismaService,
  { projectId, targetId }: Place,
): Promise<Target> {
  const target = await prisma.db.target.findUnique({
    where: { id: targetId, projectId },
  });
  if (!target) throw targetNotFound();
  return target;
}

/** To change something: neither the target nor its project can change meanwhile. */
export async function lockOpenTarget(
  tx: Prisma.TransactionClient,
  { projectId, targetId }: Place,
): Promise<{ target: Target; project: Project }> {
  const project = await lockOpenProject(tx, projectId);
  const target = await tx.target.findFirst({
    where: { id: targetId, projectId, deletedAt: null },
  });
  if (!target) throw targetNotFound();
  if (target.archivedAt) throw targetArchived();
  return { target, project };
}

/** Scans are for laboratories only. Null: the target is one, says its owner. */
export function laboratoryRefusal({
  environment,
}: Pick<Target, 'environment'>): AppError | null {
  if (
    environment === TargetEnvironment.LOCAL ||
    environment === TargetEnvironment.LAB
  ) {
    return null;
  }
  return new AppError(
    ErrorCode.TARGET_NOT_A_LAB,
    'Scans only run on LOCAL and LAB targets.',
    HttpStatus.CONFLICT,
    { environment },
  );
}

/** Why ZAP may not be used on a target now. Null: it may. */
export function testingRefusal(
  target: Pick<Target, 'scopeRevision' | 'scopeApprovedRevision'>,
  project: Pick<Project, 'engagementStartsAt' | 'engagementEndsAt'>,
): AppError | null {
  if (target.scopeApprovedRevision !== target.scopeRevision) {
    return new AppError(
      ErrorCode.TARGET_SCOPE_NOT_APPROVED,
      'The scope of the target must be approved first.',
      HttpStatus.CONFLICT,
    );
  }
  const status = engagementStatus(project);
  if (status !== EngagementStatus.OPEN) {
    return new AppError(
      ErrorCode.ENGAGEMENT_NOT_OPEN,
      'This is only allowed during the testing period of the project.',
      HttpStatus.CONFLICT,
      { engagementStatus: status },
    );
  }
  return null;
}
