import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

/** Documentation only, for requests and responses: the Python service validates. */
const between = (minimum: number, maximum: number, description?: string) => ({
  type: 'integer' as const,
  minimum,
  maximum,
  ...(description && { description }),
});
const MINUTES = between(1, 30);
const DEPTH = between(1, 10);
const CHILDREN = between(1, 100, 'Pages below one page.');
const BROWSERS = between(1, 4, 'Windows opened together.');
const SIZE = between(65_536, 10_485_760);
const BROWSER = { type: String, enum: ['firefox-headless'] };

export class TraditionalSpiderDto {
  @ApiProperty() enabled!: boolean;
  @ApiProperty(MINUTES) maxDurationMinutes!: number;
  @ApiProperty(DEPTH) maxDepth!: number;
  @ApiProperty(CHILDREN) maxChildren!: number;
  @ApiProperty(between(1, 8)) threadCount!: number;
  @ApiProperty({ ...SIZE, description: 'Larger pages are skipped.' })
  maxParseSizeBytes!: number;
}

export class ClientSpiderDto {
  @ApiProperty() enabled!: boolean;
  @ApiProperty(BROWSER) browser!: string;
  @ApiProperty(MINUTES) maxDurationMinutes!: number;
  @ApiProperty(DEPTH) maxDepth!: number;
  @ApiProperty(CHILDREN) maxChildren!: number;
  @ApiProperty(BROWSERS) browserCount!: number;
}

export class AjaxSpiderDto {
  @ApiProperty({ description: 'Kept for compatibility: off by default.' })
  enabled!: boolean;
  @ApiProperty(BROWSER) browser!: string;
  @ApiProperty(MINUTES) maxDurationMinutes!: number;
  @ApiProperty(DEPTH) maxDepth!: number;
  @ApiProperty(between(1, 500, 'Different pages to reach.'))
  maxStates!: number;
  @ApiProperty(BROWSERS) browserCount!: number;
}

export class PassiveRuleDto {
  @ApiProperty(between(0, 2_147_483_647, 'In the catalog of rules.'))
  pluginId!: number;
  @ApiProperty({
    enum: ['OFF', 'LOW', 'MEDIUM', 'HIGH'],
    description: 'OFF: the rule does not run.',
  })
  alertThreshold!: string;
}

export class PassiveScanDto {
  @ApiProperty({
    enum: ['LOW', 'MEDIUM', 'HIGH'],
    description: 'Of every rule that is not in rules. LOW reports more.',
  })
  alertThreshold!: string;
  @ApiProperty(between(1, 100)) maxAlertsPerRule!: number;
  @ApiProperty(SIZE) maxBodySizeBytes!: number;
  @ApiProperty({
    ...MINUTES,
    description: 'For the analysis to end, once the spiders have.',
  })
  maxWaitMinutes!: number;
  @ApiProperty({
    type: [PassiveRuleDto],
    maxItems: 200,
    description: 'The exceptions.',
  })
  rules!: PassiveRuleDto[];
}

export class ScanSettingsDto {
  @ApiProperty() traditionalSpider!: TraditionalSpiderDto;
  @ApiProperty() clientSpider!: ClientSpiderDto;
  @ApiProperty() ajaxSpider!: AjaxSpiderDto;
  @ApiProperty() passiveScan!: PassiveScanDto;
}

export class TraditionalSpiderInput extends PartialType(TraditionalSpiderDto) {}
export class ClientSpiderInput extends PartialType(ClientSpiderDto) {}
export class AjaxSpiderInput extends PartialType(AjaxSpiderDto) {}
export class PassiveScanInput extends PartialType(PassiveScanDto) {}

/** What is left out is as in the preset BALANCED. */
export class ScanSettingsInput {
  @ApiPropertyOptional() traditionalSpider?: TraditionalSpiderInput;
  @ApiPropertyOptional() clientSpider?: ClientSpiderInput;
  @ApiPropertyOptional() ajaxSpider?: AjaxSpiderInput;
  @ApiPropertyOptional() passiveScan?: PassiveScanInput;
}
