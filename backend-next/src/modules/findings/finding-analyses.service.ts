import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { USER_REF, type UserRef } from '../../common/http/user-ref';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { hasPermission } from '../../core/auth/access-control';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  AuditedCallsService,
  type ForwardedBody,
} from '../ai/audited-calls.service';
import { AuditAction } from '../audit/audit.constants';
import type { AuditEvent } from '../audit/audit.service';
import { ProjectAccessService } from '../project-access/project-access.service';
import { lockOpenTarget } from '../targets/target-access';
import type { ReviewAnalysisDto } from './dto/analysis.requests';
import type {
  AnalysesDto,
  AnalysisDto,
  AnalysisProposalDto,
} from './dto/analysis.responses';
import type { FindingDto } from './dto/finding.responses';
import { FindingsService } from './findings.service';

/** The first call of the Python service loads its LLM library. */
const TIMEOUT_MS = 15_000;

/** As the Python service answers: it does not know the names of the users. */
type Named = 'requestedBy' | 'analysis';
interface StoredAnalysis extends Omit<AnalysisDto, Named> {
  requestedBy: string | null;
  analysis:
    | (Omit<AnalysisProposalDto, 'reviewedBy'> & { reviewedBy: string | null })
    | null;
}
type StoredAnalyses = Pick<AnalysesDto, 'category' | 'blocker'> & {
  items: StoredAnalysis[];
};

const addressOf = (findingId: string, path = ''): string =>
  `/findings/${findingId}/analyses${path}`;

/**
 * The analyses of a finding by the Validation Agent. Python runs the agent and keeps what
 * it proposes; here are who may ask for it, who may decide, and the audit.
 */
@Injectable()
export class FindingAnalysesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly findings: FindingsService,
    private readonly ai: AiServiceClient,
    private readonly calls: AuditedCallsService,
  ) {}

  async list(principal: Principal, findingId: string): Promise<AnalysesDto> {
    const finding = await this.findings.get(principal, findingId);
    const { items, ...rest } = await this.ai.call<StoredAnalyses>(
      'GET',
      addressOf(findingId),
      { projectId: finding.projectId },
    );
    return {
      ...rest,
      canEdit: await this.canEdit(principal, finding),
      items: await this.named(items),
    };
  }

  async get(
    principal: Principal,
    findingId: string,
    id: string,
  ): Promise<AnalysisDto> {
    const { projectId } = await this.findings.get(principal, findingId);
    const found = await this.ai.call<StoredAnalysis>(
      'GET',
      addressOf(findingId, `/${id}`),
      { projectId },
    );
    return this.one(found);
  }

  start(actor: Principal, findingId: string): Promise<AnalysisDto> {
    const id = randomUUID();
    return this.change(actor, findingId, id, {
      action: AuditAction.FINDING_ANALYSIS_STARTED,
      path: '',
      body: { id },
    });
  }

  /** What the person wrote stays with the finding: the audit trail only has the verdict. */
  review(
    actor: Principal,
    findingId: string,
    id: string,
    { verdict, comment }: ReviewAnalysisDto,
  ): Promise<AnalysisDto> {
    return this.change(actor, findingId, id, {
      action: AuditAction.FINDING_REVIEWED,
      path: `/${id}/review`,
      body: { verdict, comment },
      details: { verdict },
    });
  }

  /** Stopping needs no open target, as for a scan. */
  async cancel(
    actor: Principal,
    findingId: string,
    id: string,
  ): Promise<AnalysisDto> {
    const finding = await this.findings.get(actor, findingId);
    const { projectId } = finding;
    await this.access.assertCanWrite(actor, projectId);
    const stopped = await this.calls.audited(
      this.event(finding, AuditAction.FINDING_ANALYSIS_CANCELLED, id),
      () =>
        this.ai.call<StoredAnalysis>(
          'POST',
          addressOf(findingId, `/${id}/cancel`),
          { projectId },
        ),
    );
    return this.one(stopped);
  }

  private async change(
    actor: Principal,
    findingId: string,
    id: string,
    {
      action,
      path,
      body,
      details,
    }: {
      action: AuditAction;
      path: string;
      body: ForwardedBody;
      details?: ForwardedBody;
    },
  ): Promise<AnalysisDto> {
    const finding = await this.findings.get(actor, findingId);
    const { projectId, targetId } = finding;
    await this.access.assertCanWrite(actor, projectId);
    const changed = await this.calls.audited(
      this.event(finding, action, id, details),
      async (tx) => {
        await lockOpenTarget(tx, { projectId, targetId });
        return this.ai.call<StoredAnalysis>(
          'POST',
          addressOf(findingId, path),
          { projectId, body, timeoutMs: TIMEOUT_MS },
        );
      },
    );
    return this.one(changed);
  }

  /** For the buttons of the screen. Each change checks it again. */
  private async canEdit(
    principal: Principal,
    { projectId, targetId }: FindingDto,
  ): Promise<boolean> {
    const allowed = hasPermission(principal.role, {
      aiAgent: ['execute'],
      finding: ['validate'],
    });
    if (!allowed) return false;
    const target = await this.prisma.db.target.findUnique({
      where: { id: targetId, projectId },
      select: {
        archivedAt: true,
        project: {
          include: {
            members: {
              where: { userId: principal.userId, deletedAt: null },
              select: { role: true },
            },
          },
        },
      },
    });
    if (!target || target.archivedAt) return false;
    const { project } = target;
    return this.access.canWrite(principal, project, project.members[0]?.role);
  }

  private async one(stored: StoredAnalysis): Promise<AnalysisDto> {
    const [analysis] = await this.named([stored]);
    return analysis;
  }

  private async named(stored: StoredAnalysis[]): Promise<AnalysisDto[]> {
    const ids = stored.flatMap(({ requestedBy, analysis }) =>
      [requestedBy, analysis?.reviewedBy].filter((id) => id != null),
    );
    const users = await this.prisma.db.user.findMany({
      where: { id: { in: ids } },
      select: USER_REF,
    });
    const byId = new Map<string, UserRef>(users.map((user) => [user.id, user]));
    const userOf = (id: string | null) => byId.get(id ?? '') ?? null;
    return stored.map(({ requestedBy, analysis, ...run }) => ({
      ...run,
      requestedBy: userOf(requestedBy),
      analysis: analysis && {
        ...analysis,
        reviewedBy: userOf(analysis.reviewedBy),
      },
    }));
  }

  private event(
    { id, projectId, targetId }: FindingDto,
    action: AuditAction,
    analysisId: string,
    details?: ForwardedBody,
  ): AuditEvent {
    return {
      action,
      resourceType: 'finding',
      resourceId: id,
      projectId,
      metadata: { targetId, analysisId, ...details },
    };
  }
}
