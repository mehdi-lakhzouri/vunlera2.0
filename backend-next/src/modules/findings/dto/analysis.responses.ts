import { ApiProperty } from '@nestjs/swagger';
import { UserRef } from '../../../common/http/user-ref';
import { AgentRunStatus } from '../../agent-activity/dto/activity.enums';
import {
  AnalysisBlocker,
  AnalysisCategory,
  AnalysisLimitation,
  AnalysisReviewStatus,
  AnalysisSkipReason,
  AnalysisSource,
  AnalysisTermination,
  FindingVerdict,
} from './analysis.enums';

/** Documentation of what the Python service answers: see zap.responses.ts. */
const INTEGER = { type: 'integer' } as const;
const ID = { format: 'uuid' } as const;
const NULLABLE_TEXT = { type: String, nullable: true } as const;
const NULLABLE_DATE = { type: Date, nullable: true } as const;
const NULLABLE_USER = { type: UserRef, nullable: true } as const;
const VERDICT = { enum: FindingVerdict, enumName: 'FindingVerdict' } as const;
const CATEGORY = {
  enum: AnalysisCategory,
  enumName: 'AnalysisCategory',
  nullable: true,
  description: 'Null: the agent does not support it.',
} as const;

export class AnalysisEvidenceDto {
  @ApiProperty({
    ...NULLABLE_TEXT,
    example: 'E1',
    description: 'As the justification names it.',
  })
  reference!: string | null;
  @ApiProperty({ ...ID, description: 'Among the evidence of the finding.' })
  alertId!: string;
  @ApiProperty({
    description:
      'The agent read the stored request and answer, and not only the alert.',
  })
  exchangeRead!: boolean;
}

export class AnalysisKnowledgeDto {
  @ApiProperty({ ...NULLABLE_TEXT, example: 'R1' }) reference!: string | null;
  @ApiProperty({ enum: ['RULE', 'PASSAGE'] }) kind!: 'RULE' | 'PASSAGE';
  @ApiProperty() title!: string;
  @ApiProperty(NULLABLE_TEXT) url!: string | null;
}

export class AnalysisReadingDto {
  @ApiProperty({ enum: AnalysisSource, enumName: 'AnalysisSource' })
  source!: AnalysisSource;
  @ApiProperty({ ...NULLABLE_TEXT, description: 'Of an exchange.' })
  reference!: string | null;
  @ApiProperty(INTEGER) found!: number;
  @ApiProperty({ ...INTEGER, description: 'Of what exists.' }) total!: number;
  @ApiProperty() failed!: boolean;
}

export class AnalysisSkillDto {
  @ApiProperty() name!: string;
  @ApiProperty() version!: string;
}

export class AnalysisVersionsDto {
  @ApiProperty(INTEGER) workflowVersion!: number;
  @ApiProperty(INTEGER) promptVersion!: number;
  @ApiProperty({ type: AnalysisSkillDto, nullable: true })
  skill!: AnalysisSkillDto | null;
  @ApiProperty({ type: [String], example: ['OLLAMA/qwen3.5:4b'] })
  models!: string[];
}

/** What the agent proposes, then what a person decides. They never replace each other. */
export class AnalysisProposalDto {
  @ApiProperty(CATEGORY) category!: AnalysisCategory | null;
  @ApiProperty({
    ...VERDICT,
    description: 'Of the agent. Nobody confirmed it.',
  })
  proposedVerdict!: FindingVerdict;
  @ApiProperty({
    enum: AnalysisTermination,
    enumName: 'AnalysisTermination',
    description: 'Why the agent stopped.',
  })
  termination!: AnalysisTermination;
  @ApiProperty({ description: 'Written by the agent: to show as text.' })
  justification!: string;
  @ApiProperty({
    type: [String],
    description:
      'Chosen by the agent, and found word for word in the stored evidence.',
  })
  excerpts!: string[];
  @ApiProperty({ type: [AnalysisEvidenceDto] })
  supporting!: AnalysisEvidenceDto[];
  @ApiProperty({
    type: [AnalysisEvidenceDto],
    description: 'Given by the agent, or found by the code.',
  })
  contradicting!: AnalysisEvidenceDto[];
  @ApiProperty({ type: [AnalysisKnowledgeDto] })
  knowledge!: AnalysisKnowledgeDto[];
  @ApiProperty({ type: [String] }) openQuestions!: string[];
  @ApiProperty({ type: [AnalysisReadingDto] }) consulted!: AnalysisReadingDto[];
  @ApiProperty({
    enum: AnalysisLimitation,
    enumName: 'AnalysisLimitation',
    isArray: true,
  })
  limitations!: AnalysisLimitation[];
  @ApiProperty() versions!: AnalysisVersionsDto;
  @ApiProperty({
    enum: AnalysisReviewStatus,
    enumName: 'AnalysisReviewStatus',
  })
  reviewStatus!: AnalysisReviewStatus;
  @ApiProperty({ ...VERDICT, nullable: true, description: 'Of a person.' })
  reviewedVerdict!: FindingVerdict | null;
  @ApiProperty(NULLABLE_TEXT) reviewComment!: string | null;
  @ApiProperty(NULLABLE_USER) reviewedBy!: UserRef | null;
  @ApiProperty(NULLABLE_DATE) reviewedAt!: string | null;
  @ApiProperty({ type: Date }) createdAt!: string;
}

export class AnalysisDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty(ID) findingId!: string;
  @ApiProperty({
    enum: AgentRunStatus,
    enumName: 'AgentRunStatus',
    description: 'WAITING_FOR_REVIEW: the agent asks a person.',
  })
  status!: AgentRunStatus;
  @ApiProperty(NULLABLE_TEXT) errorCode!: string | null;
  @ApiProperty(NULLABLE_USER) requestedBy!: UserRef | null;
  @ApiProperty({ type: Date }) createdAt!: string;
  @ApiProperty(NULLABLE_DATE) startedAt!: string | null;
  @ApiProperty(NULLABLE_DATE) finishedAt!: string | null;
  @ApiProperty({
    type: AnalysisProposalDto,
    nullable: true,
    description: 'Null: nothing was proposed, or not yet.',
  })
  analysis!: AnalysisProposalDto | null;
}

export class AnalysesDto {
  @ApiProperty(CATEGORY) category!: AnalysisCategory | null;
  @ApiProperty({
    enum: AnalysisBlocker,
    enumName: 'AnalysisBlocker',
    nullable: true,
    description: 'Why another analysis cannot start. Null: it can.',
  })
  blocker!: AnalysisBlocker | null;
  @ApiProperty({
    description: 'The user may start, stop and review an analysis here.',
  })
  canEdit!: boolean;
  @ApiProperty({
    type: [AnalysisDto],
    description: 'Newest first, 20 at most.',
  })
  items!: AnalysisDto[];
}

export class SkippedFindingDto {
  @ApiProperty(ID) findingId!: string;
  @ApiProperty({
    enum: AnalysisSkipReason,
    enumName: 'AnalysisSkipReason',
    description:
      'READ_ONLY: the user may not change its project, or its target is archived.',
  })
  reason!: AnalysisSkipReason;
}

export class AnalysisPreviewDto {
  @ApiProperty({
    enum: AnalysisBlocker,
    enumName: 'AnalysisBlocker',
    nullable: true,
    description: 'Why none of them can start now. Null: they can.',
  })
  blocker!: AnalysisBlocker | null;
  @ApiProperty({ type: [String], format: 'uuid' }) ready!: string[];
  @ApiProperty({ type: [SkippedFindingDto] }) skipped!: SkippedFindingDto[];
}

export class StartedAnalysesDto {
  @ApiProperty({ type: [String], format: 'uuid', description: 'Findings.' })
  started!: string[];
  @ApiProperty({ type: [SkippedFindingDto] }) skipped!: SkippedFindingDto[];
}

export class StoppedAnalysesDto {
  @ApiProperty({ type: [String], format: 'uuid', description: 'Findings.' })
  stopped!: string[];
}

/** What a person decided. It never replaces what the agent proposed. */
export class FindingReviewDto {
  @ApiProperty(VERDICT) verdict!: FindingVerdict;
  @ApiProperty(NULLABLE_TEXT) comment!: string | null;
  @ApiProperty(NULLABLE_USER) reviewedBy!: UserRef | null;
  @ApiProperty({ type: Date }) reviewedAt!: string;
  @ApiProperty({
    ...NULLABLE_TEXT,
    format: 'uuid',
    description: 'Null: decided without any proposal of the agent.',
  })
  analysisId!: string | null;
}

export class FindingReviewsDto {
  @ApiProperty({
    type: [FindingReviewDto],
    description: 'Newest first, 20 at most. The first one is the state.',
  })
  items!: FindingReviewDto[];
}
