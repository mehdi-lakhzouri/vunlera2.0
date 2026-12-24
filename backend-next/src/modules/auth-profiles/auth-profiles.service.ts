import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import type { Paginated } from '../../common/http/pagination';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { hasPermission } from '../../core/auth/access-control';
import { redactText } from '../../core/logging/redaction';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  GlobalRole,
  type Prisma,
  type Project,
  type Target,
} from '../../generated/prisma/client';
import {
  AuditedCallsService,
  type ForwardedBody,
} from '../ai/audited-calls.service';
import { AuditAction } from '../audit/audit.constants';
import { ProjectAccessService } from '../project-access/project-access.service';
import { EngagementStatus, engagementStatus } from '../projects/engagement';
import { lockOpenProject } from '../projects/lock-project';
import { assertInScope } from '../targets/scope';
import { targetArchived, targetNotFound } from '../targets/targets.errors';
import { engagementNotOpen, scopeNotApproved } from './auth-profiles.errors';
import { AuthProfileState } from './dto/auth-profile.enums';
import type { ListAuthProfilesQueryDto } from './dto/auth-profile.query';
import type { PaginationQueryDto } from '../../common/http/pagination';
import type {
  AuthCapabilitiesDto,
  AuthProfileDto,
  AuthScriptDto,
  AuthTestDto,
} from './dto/auth-profile.responses';

const PROFILES = '/auth-profiles';
/** As for the other changes: see AuditedCallsService. */
const TIMEOUT_MS = 15_000;

export interface Place {
  projectId: string;
  targetId: string;
}

interface Request {
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
}

/** Fields where a real credential could be typed by mistake, and the credentials. */
const NOT_AUDITED = ['credentials', 'requestBody', 'hint'];

const auditable = (body: ForwardedBody): unknown =>
  JSON.parse(
    JSON.stringify(body, (key, value: unknown) => {
      if (NOT_AUDITED.includes(key)) return undefined;
      return typeof value === 'string' ? redactText(value) : value;
    }),
  );

/** The addresses of a profile. The Python service refuses what is not text. */
function assertAddressesInScope(body: ForwardedBody, target: Target): void {
  const addresses = [
    ['configuration', 'loginUrl'],
    ['verification', 'proofUrl'],
    ['verification', 'logoutUrl'],
  ] as const;
  for (const [part, name] of addresses) {
    const address = (body[part] as ForwardedBody | null | undefined)?.[name];
    if (typeof address !== 'string') continue;
    // A scope excludes the logout address so that a scan does not sign out.
    const anyPath = name === 'logoutUrl';
    assertInScope(`${part}.${name}`, address.trim(), target, { anyPath });
  }
}

/**
 * How ZAP signs in to a target. The Python service stores and tests the profiles;
 * here are the access, the scope, the engagement and the audit.
 */
@Injectable()
export class AuthProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly ai: AiServiceClient,
    private readonly calls: AuditedCallsService,
  ) {}

  async capabilities(
    principal: Principal,
    place: Place,
  ): Promise<AuthCapabilitiesDto> {
    await this.readable(principal, place);
    const { blockers, methods } = await this.ai.call<AuthCapabilitiesDto>(
      'GET',
      `${PROFILES}/capabilities`,
    );
    // The add-ons of ZAP are for those who manage it.
    if (hasPermission(principal.role, { zap: ['manage'] })) {
      return { blockers, methods };
    }
    return {
      blockers,
      methods: methods.map((method) => ({ ...method, missingAddOns: [] })),
    };
  }

  async list(
    principal: Principal,
    place: Place,
    query: ListAuthProfilesQueryDto,
  ): Promise<Paginated<AuthProfileDto>> {
    if (
      query.state === AuthProfileState.DELETED &&
      principal.role !== GlobalRole.ADMIN
    ) {
      throw new AppError(
        ErrorCode.FORBIDDEN,
        'Only an administrator can see deleted profiles.',
        HttpStatus.FORBIDDEN,
      );
    }
    return this.search(principal, place, '', query);
  }

  get(principal: Principal, place: Place, id: string): Promise<AuthProfileDto> {
    return this.read(principal, place, `/${id}`);
  }

  script(
    principal: Principal,
    place: Place,
    id: string,
  ): Promise<AuthScriptDto> {
    return this.read(principal, place, `/${id}/script`);
  }

  tests(
    principal: Principal,
    place: Place,
    id: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<AuthTestDto>> {
    return this.search(principal, place, `/${id}/tests`, query);
  }

  test(
    principal: Principal,
    place: Place,
    id: string,
    testId: string,
  ): Promise<AuthTestDto> {
    return this.read(principal, place, `/${id}/tests/${testId}`);
  }

  create(
    actor: Principal,
    place: Place,
    body: ForwardedBody,
  ): Promise<AuthProfileDto> {
    const id = randomUUID();
    return this.change(
      actor,
      place,
      { action: AuditAction.AUTH_PROFILE_CREATED, id, body },
      (target) => {
        assertAddressesInScope(body, target);
        return { method: 'POST', path: '', body: { ...body, id } };
      },
    );
  }

  duplicate(
    actor: Principal,
    place: Place,
    sourceId: string,
    body: ForwardedBody,
  ): Promise<AuthProfileDto> {
    const id = randomUUID();
    return this.change(
      actor,
      place,
      {
        action: AuditAction.AUTH_PROFILE_DUPLICATED,
        id,
        body: { ...body, sourceId },
      },
      () => ({
        method: 'POST',
        path: `/${sourceId}/duplicate`,
        body: { ...body, id },
      }),
    );
  }

  update(
    actor: Principal,
    place: Place,
    id: string,
    body: ForwardedBody,
  ): Promise<AuthProfileDto> {
    return this.change(
      actor,
      place,
      { action: AuditAction.AUTH_PROFILE_UPDATED, id, body },
      (target) => {
        assertAddressesInScope(body, target);
        return { method: 'PATCH', path: `/${id}`, body };
      },
    );
  }

  /** The entry says that they changed, and nothing about them. */
  replaceCredentials(
    actor: Principal,
    place: Place,
    id: string,
    body: ForwardedBody,
  ): Promise<AuthProfileDto> {
    return this.change(
      actor,
      place,
      { action: AuditAction.AUTH_PROFILE_CREDENTIALS_REPLACED, id },
      () => ({ method: 'PUT', path: `/${id}/credentials`, body }),
    );
  }

  /** A change that has nothing to check here but the access. */
  act<T = AuthProfileDto>(
    actor: Principal,
    place: Place,
    id: string,
    action: AuditAction,
    request: Request,
  ): Promise<T> {
    const body = request.body as ForwardedBody | undefined;
    return this.change(actor, place, { action, id, body }, () => ({
      ...request,
      path: `/${id}${request.path}`,
    }));
  }

  /**
   * Everything that allows a test is read under the lock of the project, which any
   * change of the target also takes. The worker checks what it is given again.
   */
  startTest(actor: Principal, place: Place, id: string): Promise<AuthTestDto> {
    return this.change(
      actor,
      place,
      { action: AuditAction.AUTH_TEST_STARTED, id },
      async (target, project) => {
        if (target.scopeApprovedRevision !== target.scopeRevision) {
          throw scopeNotApproved();
        }
        const engagement = engagementStatus(project);
        if (engagement !== EngagementStatus.OPEN) {
          throw engagementNotOpen(engagement);
        }
        // The scope may have changed since the profile was written.
        const profile = await this.ai.call<AuthProfileDto>(
          'GET',
          this.address(target, `/${id}`),
          { projectId: place.projectId },
        );
        assertAddressesInScope({ ...profile }, target);
        return {
          method: 'POST',
          path: `/${id}/tests`,
          body: {
            allowedOrigins: target.allowedOrigins,
            authorizedUntil: project.engagementEndsAt,
          },
        };
      },
    );
  }

  private async read<T>(
    principal: Principal,
    place: Place,
    path: string,
  ): Promise<T> {
    const target = await this.readable(principal, place);
    return this.ai.call('GET', this.address(target, path), {
      projectId: place.projectId,
    });
  }

  private async search<T>(
    principal: Principal,
    place: Place,
    path: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<T>> {
    const target = await this.readable(principal, place);
    return this.ai.search(this.address(target, path), query, {
      projectId: place.projectId,
    });
  }

  private async readable(
    principal: Principal,
    { projectId, targetId }: Place,
  ): Promise<Target> {
    await this.access.assertCanRead(principal, projectId);
    const target = await this.prisma.db.target.findUnique({
      where: { id: targetId, projectId },
    });
    if (!target) throw targetNotFound();
    return target;
  }

  /** `prepare` runs under the lock, and says what to ask the Python service. */
  private async change<T>(
    actor: Principal,
    { projectId, targetId }: Place,
    { action, id, body }: { action: AuditAction; id: string; body?: object },
    prepare: (target: Target, project: Project) => Request | Promise<Request>,
  ): Promise<T> {
    await this.access.assertCanWrite(actor, projectId);
    return this.calls.audited(
      {
        action,
        resourceType: 'auth_profile',
        resourceId: id,
        projectId,
        metadata: {
          targetId,
          ...(body && { changes: auditable(body as ForwardedBody) }),
        },
      },
      async (tx) => {
        const { target, project } = await this.locked(tx, projectId, targetId);
        const request = await prepare(target, project);
        return this.ai.call<T>(
          request.method,
          this.address(target, request.path),
          { body: request.body, projectId, timeoutMs: TIMEOUT_MS },
        );
      },
    );
  }

  private async locked(
    tx: Prisma.TransactionClient,
    projectId: string,
    id: string,
  ): Promise<{ target: Target; project: Project }> {
    const project = await lockOpenProject(tx, projectId);
    const target = await tx.target.findFirst({
      where: { id, projectId, deletedAt: null },
    });
    if (!target) throw targetNotFound();
    if (target.archivedAt) throw targetArchived();
    return { target, project };
  }

  private address({ id, scopeRevision }: Target, path: string): string {
    return `${PROFILES}${path}?targetId=${id}&scopeRevision=${scopeRevision}`;
  }
}
