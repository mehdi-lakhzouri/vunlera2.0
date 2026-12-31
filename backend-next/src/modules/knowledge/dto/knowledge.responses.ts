import { ApiProperty } from '@nestjs/swagger';
import { KnowledgeMatch, KnowledgeSource } from './knowledge.enums';

/** Documentation of what the Python service answers: see zap.responses.ts. */
const INTEGER = { type: 'integer' } as const;
const NULLABLE_TEXT = { type: String, nullable: true } as const;
const NULLABLE_DATE = { type: Date, nullable: true } as const;
const SOURCE = { enum: KnowledgeSource, enumName: 'KnowledgeSource' } as const;

export class KnowledgeSourceDto {
  @ApiProperty(SOURCE) source!: KnowledgeSource;
  @ApiProperty({ example: 'OWASP Cheat Sheet Series' }) name!: string;
  @ApiProperty() homeUrl!: string;
  @ApiProperty({ example: 'CC BY-SA 4.0' }) license!: string;
  @ApiProperty() licenseUrl!: string;
  @ApiProperty({ description: 'To be shown with every extract.' })
  notice!: string;
  @ApiProperty({ ...NULLABLE_TEXT, description: 'Null: never read.' })
  version!: string | null;
  @ApiProperty(NULLABLE_DATE) syncedAt!: string | null;
  @ApiProperty(INTEGER) passages!: number;
  @ApiProperty({ ...INTEGER, description: 'By the last update.' })
  added!: number;
  @ApiProperty({ ...INTEGER, description: 'By the last update.' })
  removed!: number;
}

export class KnowledgeDto {
  @ApiProperty({
    ...NULLABLE_DATE,
    description: 'Null: there is nothing to search yet.',
  })
  builtAt!: string | null;
  @ApiProperty({
    description: 'The embedding model is not the one that built the index.',
  })
  rebuildNeeded!: boolean;
  @ApiProperty({ description: 'An update waits for a worker.' })
  waiting!: boolean;
  @ApiProperty() running!: boolean;
  @ApiProperty({
    ...INTEGER,
    description: 'Passages of the update that runs, or of the last one.',
  })
  done!: number;
  @ApiProperty(INTEGER) total!: number;
  @ApiProperty(NULLABLE_DATE) requestedAt!: string | null;
  @ApiProperty(NULLABLE_DATE) finishedAt!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Of the last update. What was there still answers.',
  })
  error!: string | null;
  @ApiProperty({ type: [KnowledgeSourceDto] }) sources!: KnowledgeSourceDto[];
}

export class KnowledgePassageDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty(SOURCE) source!: KnowledgeSource;
  @ApiProperty() title!: string;
  @ApiProperty({ type: [String] }) headings!: string[];
  @ApiProperty({
    description: 'Text with a few marks of Markdown. Never HTML.',
  })
  content!: string;
  @ApiProperty() url!: string;
  @ApiProperty({
    enum: KnowledgeMatch,
    enumName: 'KnowledgeMatch',
    description: 'Why it is here. RELATED is a computation: nobody checked it.',
  })
  match!: KnowledgeMatch;
}

export class GuidanceDto {
  @ApiProperty({
    ...NULLABLE_DATE,
    description: 'Null: an administrator has to update the knowledge first.',
  })
  builtAt!: string | null;
  @ApiProperty({
    description: 'False: only the exact links could be read.',
  })
  complete!: boolean;
  @ApiProperty({ type: [KnowledgePassageDto] }) fix!: KnowledgePassageDto[];
  @ApiProperty({ type: [KnowledgePassageDto] })
  weakness!: KnowledgePassageDto[];
  @ApiProperty({ type: [KnowledgePassageDto] }) risk!: KnowledgePassageDto[];
  @ApiProperty({
    type: [KnowledgeSourceDto],
    description: 'Of these extracts.',
  })
  sources!: KnowledgeSourceDto[];
}
