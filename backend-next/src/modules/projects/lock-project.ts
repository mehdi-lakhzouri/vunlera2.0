import { lockRow } from '../../core/prisma/lock';
import {
  type Prisma,
  type Project,
  ProjectStatus,
} from '../../generated/prisma/client';
import { projectArchived, projectNotFound } from './projects.errors';

/**
 * Whatever a project holds changes under this lock, one change at a time. Reads the
 * project again: it may have been archived or deleted since the access check.
 */
export async function lockOpenProject(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<Project> {
  await lockRow(tx, 'projects', id);
  const project = await tx.project.findFirst({
    where: { id, deletedAt: null },
  });
  if (!project) throw projectNotFound();
  if (project.status === ProjectStatus.ARCHIVED) throw projectArchived();
  return project;
}
