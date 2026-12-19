import { HttpStatus, Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  GlobalRole,
  type Project,
  ProjectRole,
  ProjectStatus,
  ProjectVisibility,
} from '../../generated/prisma/client';
import { projectArchived, projectNotFound } from '../projects/projects.errors';

export interface ProjectAccess {
  project: Project;
  /** Null when access comes from ownership or from the ADMIN role. */
  memberRole: ProjectRole | null;
}

/**
 * The single place that decides who can reach a project and its resources.
 *
 * Read:  ADMIN, the owner, or any active member.
 * Write: ADMIN, the owner, or an active member with the PENTESTER role. Never a
 *        global VIEWER, and never in an archived project.
 *
 * As in the legacy backend, INTERNAL visibility does not open a project to
 * non-members: it only lets them know that it exists. For a PRIVATE project
 * they get the same 404 as for an unknown identifier.
 */
@Injectable()
export class ProjectAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async assertCanRead(
    principal: Pick<Principal, 'userId' | 'role'>,
    projectId: string,
  ): Promise<ProjectAccess> {
    const { access, privileged } = await this.resolve(principal, projectId);
    if (privileged || access.memberRole) return access;
    throw this.denied(access.project);
  }

  async assertCanWrite(
    principal: Pick<Principal, 'userId' | 'role'>,
    projectId: string,
  ): Promise<ProjectAccess> {
    const { access, privileged } = await this.resolve(principal, projectId);
    const { project, memberRole } = access;
    if (!privileged && !memberRole) throw this.denied(project);
    if (
      principal.role === GlobalRole.VIEWER ||
      (!privileged && memberRole !== ProjectRole.PENTESTER)
    ) {
      throw this.forbidden();
    }
    if (project.status === ProjectStatus.ARCHIVED) throw projectArchived();
    return access;
  }

  private async resolve(
    { userId, role }: Pick<Principal, 'userId' | 'role'>,
    projectId: string,
  ): Promise<{ access: ProjectAccess; privileged: boolean }> {
    const found = await this.prisma.db.project.findUnique({
      where: { id: projectId },
      include: {
        members: { where: { userId, deletedAt: null }, select: { role: true } },
      },
    });
    if (!found) throw projectNotFound();
    const { members, ...project } = found;
    return {
      access: { project, memberRole: members[0]?.role ?? null },
      privileged: role === GlobalRole.ADMIN || project.ownerId === userId,
    };
  }

  private denied({ visibility }: Project): AppError {
    return visibility === ProjectVisibility.INTERNAL
      ? this.forbidden()
      : projectNotFound();
  }

  private forbidden(): AppError {
    return new AppError(
      ErrorCode.PROJECT_ACCESS_DENIED,
      'You do not have access to this project.',
      HttpStatus.FORBIDDEN,
    );
  }
}
