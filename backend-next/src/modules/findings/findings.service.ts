import { HttpStatus, Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  Paginated,
  type PaginationQueryDto,
} from '../../common/http/pagination';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { ProjectAccessService } from '../project-access/project-access.service';
import type { GuidanceDto } from '../knowledge/dto/knowledge.responses';
import type {
  FindingFiltersDto,
  ListFindingsQueryDto,
} from './dto/finding.query';
import type {
  FindingDto,
  FindingEvidenceDto,
  FindingListItemDto,
  FindingOccurrenceDto,
  FindingRecordDto,
  FindingStatsDto,
} from './dto/finding.responses';

const FINDINGS = '/findings';

interface ReadableTarget {
  id: string;
  names: { projectName: string; targetName: string };
}

/** As the Python service names them. */
const forwarded = (
  { severity, confidence, ...filters }: FindingFiltersDto,
  targets: ReadableTarget[],
) => ({
  ...filters,
  severities: severity,
  confidences: confidence,
  // The targets that the user can open stand for both.
  projectId: undefined,
  targetId: undefined,
  targetIds: targets.map(({ id }) => id),
});

/**
 * What the scans observed. The Python service holds and counts it; here is who can read
 * it: the targets of the projects that `ProjectAccessService` opens, and nothing else.
 */
@Injectable()
export class FindingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly ai: AiServiceClient,
  ) {}

  async list(
    principal: Principal,
    query: ListFindingsQueryDto,
  ): Promise<Paginated<FindingListItemDto>> {
    const targets = await this.readable(principal, query);
    if (targets.length === 0) return new Paginated([], 0, query);
    const { items, total } = await this.ai.call<{
      items: FindingRecordDto[];
      total: number;
    }>('POST', `${FINDINGS}/search`, { body: forwarded(query, targets) });
    const namesOf = new Map(targets.map(({ id, names }) => [id, names]));
    return new Paginated(
      items.flatMap((finding) => {
        const names = namesOf.get(finding.targetId);
        return names ? [{ ...finding, ...names }] : [];
      }),
      total,
      query,
    );
  }

  /** Without any target too: the service answers the zeros. */
  async stats(
    principal: Principal,
    query: FindingFiltersDto,
  ): Promise<FindingStatsDto> {
    const targets = await this.readable(principal, query);
    const body = forwarded(query, targets);
    return this.ai.call('POST', `${FINDINGS}/stats`, { body });
  }

  /** The finding of a project that the user cannot open does not exist. */
  async get(principal: Principal, id: string): Promise<FindingDto> {
    const finding = await this.ai.call<
      Omit<FindingDto, 'projectName' | 'targetName'>
    >('GET', `${FINDINGS}/${id}`);
    const [target] = await this.readable(principal, finding);
    if (!target) {
      throw new AppError(
        ErrorCode.NOT_FOUND,
        'Finding not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return { ...finding, ...target.names };
  }

  occurrences(
    principal: Principal,
    id: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<FindingOccurrenceDto>> {
    return this.behind(principal, id, 'occurrences', query);
  }

  evidence(
    principal: Principal,
    id: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<FindingEvidenceDto>> {
    return this.behind(principal, id, 'evidence', query);
  }

  async guidance(principal: Principal, id: string): Promise<GuidanceDto> {
    const { projectId } = await this.get(principal, id);
    return this.ai.call('GET', `${FINDINGS}/${id}/guidance`, { projectId });
  }

  /** Nothing is asked about a finding before its project is known to be open. */
  private async behind<T>(
    principal: Principal,
    id: string,
    what: 'occurrences' | 'evidence',
    query: PaginationQueryDto,
  ): Promise<Paginated<T>> {
    const { projectId } = await this.get(principal, id);
    return this.ai.search(`${FINDINGS}/${id}/${what}`, query, { projectId });
  }

  /** Those of `projectId` and `targetId`, or all, that the user can open. */
  private async readable(
    principal: Principal,
    { projectId, targetId }: { projectId?: string; targetId?: string },
  ): Promise<ReadableTarget[]> {
    const where: Prisma.TargetWhereInput = {
      id: targetId,
      projectId,
      project: this.access.readable(principal),
    };
    const targets = await this.prisma.db.target.findMany({
      where,
      select: { id: true, name: true, project: { select: { name: true } } },
    });
    return targets.map(({ id, name, project }) => ({
      id,
      names: { projectName: project.name, targetName: name },
    }));
  }
}
