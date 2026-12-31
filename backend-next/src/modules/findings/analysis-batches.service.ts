import { HttpStatus, Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  AnalysisBlocker,
  AnalysisSkipReason,
  AnalysisState,
} from './dto/analysis.enums';
import { MAX_SELECTED } from './dto/analysis.requests';
import type {
  AnalysisPreviewDto,
  StartedAnalysesDto,
  StoppedAnalysesDto,
} from './dto/analysis.responses';
import { ListFindingsQueryDto } from './dto/finding.query';
import type { FindingListItemDto } from './dto/finding.responses';
import { FindingAnalysesService } from './finding-analyses.service';
import { FindingsService } from './findings.service';

const LEFT_OUT: Partial<Record<AnalysisState, AnalysisSkipReason>> = {
  NOT_SUPPORTED: AnalysisSkipReason.NOT_SUPPORTED,
  IN_PROGRESS: AnalysisSkipReason.IN_PROGRESS,
  WAITING_FOR_REVIEW: AnalysisSkipReason.WAITING_FOR_REVIEW,
};

const isRefusal = (err: unknown): err is AppError =>
  err instanceof AppError && err.code !== ErrorCode.AI_SERVICE_UNAVAILABLE;

/**
 * The analyses of a selection. Each finding keeps its own analysis, its own check of the
 * project and its own audit entry: this only goes through them, and stores nothing.
 */
@Injectable()
export class AnalysisBatchesService {
  constructor(
    private readonly findings: FindingsService,
    private readonly analyses: FindingAnalysesService,
  ) {}

  async preview(
    principal: Principal,
    findingIds: string[],
  ): Promise<AnalysisPreviewDto> {
    const found = await this.selected(principal, findingIds);
    const editable = await this.analyses.editable(
      principal,
      [...found.values()].map(({ targetId }) => targetId),
    );
    const ready: string[] = [];
    const skipped: AnalysisPreviewDto['skipped'] = [];
    for (const findingId of findingIds) {
      const finding = found.get(findingId);
      const reason = !finding
        ? AnalysisSkipReason.NOT_FOUND
        : (LEFT_OUT[finding.analysisState] ??
          (editable.has(finding.targetId)
            ? undefined
            : AnalysisSkipReason.READ_ONLY));
      if (reason) skipped.push({ findingId, reason });
      else ready.push(findingId);
    }
    // The others would say the same: it depends on the AI settings, not on the finding.
    const blocker = ready[0]
      ? (await this.analyses.list(principal, ready[0])).blocker
      : null;
    return { blocker, ready, skipped };
  }

  async start(
    actor: Principal,
    findingIds: string[],
  ): Promise<StartedAnalysesDto> {
    const { blocker, ready, skipped } = await this.preview(actor, findingIds);
    if (blocker) {
      throw new AppError(
        ErrorCode.CONFLICT,
        blocker === AnalysisBlocker.BUDGET_EXCEEDED
          ? 'The AI budget is used up.'
          : 'The Validation Agent cannot start now.',
        HttpStatus.CONFLICT,
        { blocker },
      );
    }
    const started: string[] = [];
    for (const findingId of ready) {
      try {
        await this.analyses.start(actor, findingId, { last: true });
        started.push(findingId);
      } catch (err) {
        // Something changed since the preview. The others may still start.
        if (isRefusal(err)) {
          skipped.push({ findingId, reason: AnalysisSkipReason.REFUSED });
          continue;
        }
        if (started.length === 0) throw err;
        // Those that started go on: the user has to know which ones.
        skipped.push(
          ...ready.slice(ready.indexOf(findingId)).map((id) => ({
            findingId: id,
            reason: AnalysisSkipReason.REFUSED,
          })),
        );
        break;
      }
    }
    return { started, skipped };
  }

  async cancel(
    actor: Principal,
    findingIds: string[],
  ): Promise<StoppedAnalysesDto> {
    const found = await this.selected(actor, findingIds, {
      analysisState: AnalysisState.IN_PROGRESS,
    });
    const stopped: string[] = [];
    for (const { id, analysisId } of found.values()) {
      if (!analysisId) continue;
      try {
        await this.analyses.cancel(actor, id, analysisId);
        stopped.push(id);
      } catch (err) {
        // It has just ended, or its project is only readable.
        if (!isRefusal(err)) throw err;
      }
    }
    return { stopped };
  }

  /** Those that the user can read. */
  private async selected(
    principal: Principal,
    ids: string[],
    filters: Pick<ListFindingsQueryDto, 'analysisState'> = {},
  ): Promise<Map<string, FindingListItemDto>> {
    const query = Object.assign(new ListFindingsQueryDto(), filters, {
      ids,
      limit: MAX_SELECTED,
    });
    const { items } = await this.findings.list(principal, query);
    return new Map(items.map((finding) => [finding.id, finding]));
  }
}
