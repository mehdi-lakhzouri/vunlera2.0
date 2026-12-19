import { HttpStatus, Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  GlobalRole,
  type Project,
  ProjectRole,
} from '../../generated/prisma/client';

export interface ProjectAccess {
  project: Project;
  /** Null when access comes from ownership or from the ADMIN role. */
  memberRole: ProjectRole | null;
}

/**
 * The single place that decides who can reach a project and its resources.
 *
 * Read:  ADMIN, the owner, or any active member.
 * Write: ADMIN, the owner, or an active member with the PENTESTER role.
 *
 * As in the legacy backend, INTERNAL visibility does not open a project to
 * non-members. The caller's global permissions are checked separately.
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
    throw this.denied();
  }

  async assertCanWrite(
    principal: Pick<Principal, 'userId' | 'role'>,
    projectId: string,
  ): Promise<ProjectAccess> {
    const { access, privileged } = await this.resolve(principal, projectId);
    if (privileged || access.memberRole === ProjectRole.PENTESTER) {
      return access;
    }
    throw this.denied();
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
    if (!found) {
      throw new AppError(
        ErrorCode.PROJECT_NOT_FOUND,
        'Project not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    const { members, ...project } = found;
    return {
      access: { project, memberRole: members[0]?.role ?? null },
      privileged: role === GlobalRole.ADMIN || project.ownerId === userId,
    };
  }

  private denied(): AppError {
    return new AppError(
      ErrorCode.PROJECT_ACCESS_DENIED,
      'You do not have access to this project.',
      HttpStatus.FORBIDDEN,
    );
  }
}
