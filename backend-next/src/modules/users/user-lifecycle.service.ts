import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { AuthService } from '../../core/auth/auth.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { restore, softDelete } from '../../core/prisma/soft-delete';
import { Prisma } from '../../generated/prisma/client';
import { AuditAction } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';

const userNotFound = () =>
  new AppError(
    ErrorCode.USER_NOT_FOUND,
    'User not found.',
    HttpStatus.NOT_FOUND,
  );

/** Turns database refusals into the API errors they stand for. */
function translate(error: unknown): unknown {
  if (
    error instanceof Error &&
    error.message.includes(ErrorCode.LAST_ADMIN_PROTECTED)
  ) {
    return new AppError(
      ErrorCode.LAST_ADMIN_PROTECTED,
      'At least one active administrator is required.',
      HttpStatus.CONFLICT,
    );
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2025') return userNotFound();
    if (error.code === 'P2003') {
      return new AppError(
        ErrorCode.RESOURCE_IN_USE,
        'This user still owns projects. Transfer them first.',
        HttpStatus.CONFLICT,
      );
    }
  }
  return error;
}

/**
 * Two-step deletion. Soft delete is reversible; permanent delete only applies
 * to accounts that are already soft-deleted. Each step and its audit entry
 * share one transaction.
 */
@Injectable()
export class UserLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
  ) {}

  async softDelete(actorId: string, userId: string): Promise<void> {
    if (actorId === userId) {
      throw new AppError(
        ErrorCode.CANNOT_DELETE_SELF,
        'You cannot delete your own account.',
        HttpStatus.CONFLICT,
      );
    }
    await this.inTransaction(async (tx) => {
      await tx.user.update({
        where: { id: userId, deletedAt: null },
        data: softDelete(actorId),
        select: { id: true },
      });
      await this.record(tx, AuditAction.ACCOUNT_DELETED, userId);
    });
    await this.auth.revokeUserSessions(userId);
  }

  async restore(userId: string): Promise<void> {
    await this.inTransaction(async (tx) => {
      await tx.user.update({
        where: { id: userId, deletedAt: { not: null } },
        data: restore(),
        select: { id: true },
      });
      await this.record(tx, AuditAction.ACCOUNT_RESTORED, userId);
    });
  }

  async deletePermanently(userId: string): Promise<void> {
    await this.inTransaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { deletedAt: true, email: true, role: true },
      });
      if (!user) throw userNotFound();
      if (!user.deletedAt) {
        throw new AppError(
          ErrorCode.NOT_SOFT_DELETED,
          'Only a deleted account can be permanently removed.',
          HttpStatus.CONFLICT,
        );
      }
      // Accounts, sessions, factors, memberships and notifications cascade.
      // Project ownership does not: the foreign key refuses the deletion.
      await tx.user.delete({
        where: { id: userId, deletedAt: { not: null } },
        select: { id: true },
      });
      await this.record(tx, AuditAction.ACCOUNT_PERMANENTLY_DELETED, userId, {
        email: user.email,
        role: user.role,
      });
    });
    await this.auth.revokeUserSessions(userId);
  }

  private record(
    tx: Prisma.TransactionClient,
    action: AuditAction,
    userId: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    return this.audit.record(
      {
        action,
        resourceType: 'user',
        resourceId: userId,
        targetUserId: userId,
        metadata,
      },
      tx,
    );
  }

  private async inTransaction(
    work: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<void> {
    try {
      await this.prisma.unscoped.$transaction(work);
    } catch (error) {
      throw translate(error);
    }
  }
}
