import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  ScanAttackInput,
  ScanBodyFormat,
  ScanParameterLocation,
} from './scan.enums';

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
const LEVELS = ['LOW', 'MEDIUM', 'HIGH'];
const OF_EVERY_RULE = { type: String, enum: LEVELS, nullable: true } as const;
const AS_IN_THE_POLICY =
  'Of every rule that is not in rules. Null: as in the policy.';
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
  @ApiProperty({
    description: 'Off, except in a CUSTOM scan that asks for it.',
  })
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
    enum: ['OFF', ...LEVELS],
    description: 'OFF: the rule does not run.',
  })
  alertThreshold!: string;
}

export class PassiveScanDto {
  @ApiProperty({
    enum: LEVELS,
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

export class ExcludedParameterDto {
  @ApiProperty({ minLength: 1, maxLength: 100, description: 'Exact.' })
  name!: string;
  @ApiProperty({
    enum: ScanParameterLocation,
    enumName: 'ScanParameterLocation',
  })
  location!: ScanParameterLocation;
}

export class ActiveRuleDto {
  @ApiProperty(between(0, 2_147_483_647, 'In the policy.')) pluginId!: number;
  @ApiProperty({ enum: LEVELS, description: 'How many requests it sends.' })
  attackStrength!: string;
  @ApiProperty({
    enum: ['OFF', ...LEVELS],
    description: 'OFF: the rule does not run.',
  })
  alertThreshold!: string;
}

/** The rules come from the policy, which a change to one of them never touches. */
export class ActiveScanDto {
  @ApiProperty(between(1, 120)) maxDurationMinutes!: number;
  @ApiProperty(between(1, 60, 'Then ZAP goes on with the next rule.'))
  maxRuleDurationMinutes!: number;
  @ApiProperty(between(1, 20)) threadCount!: number;
  @ApiProperty(between(1, 100)) maxAlertsPerRule!: number;
  @ApiProperty({
    ...between(1, 200),
    nullable: true,
    description:
      'Of ZAP, spiders included. Null: as fast as the application answers.',
  })
  requestsPerSecond!: number | null;
  @ApiProperty({
    enum: ScanAttackInput,
    enumName: 'ScanAttackInput',
    isArray: true,
    minItems: 1,
    description:
      'Where ZAP writes its attacks. PLAIN_BODY: a body that it cannot take apart.',
  })
  inputs!: ScanAttackInput[];
  @ApiProperty({
    enum: ScanBodyFormat,
    enumName: 'ScanBodyFormat',
    isArray: true,
    description: 'Bodies whose values ZAP attacks one by one.',
  })
  bodyFormats!: ScanBodyFormat[];
  @ApiProperty({
    type: [ExcludedParameterDto],
    maxItems: 50,
    description: 'Never attacked.',
  })
  excludedParameters!: ExcludedParameterDto[];
  @ApiProperty({
    description:
      'Asks for a new token when a request needs one. ZAP then advises one thread.',
  })
  handleAntiCsrfTokens!: boolean;
  @ApiProperty({ description: 'Also for the requests without a parameter.' })
  scanAllHeaders!: boolean;
  @ApiProperty() scanNullJsonValues!: boolean;
  @ApiProperty({
    description: 'To the pages that have none, so that they are attacked.',
  })
  addQueryParameter!: boolean;
  @ApiProperty() encodeCookieValues!: boolean;
  @ApiProperty({
    description: 'Adds a header with the number of the rule to each request.',
  })
  identifyRequests!: boolean;
  @ApiProperty({ ...OF_EVERY_RULE, description: AS_IN_THE_POLICY })
  attackStrength!: string | null;
  @ApiProperty({ ...OF_EVERY_RULE, description: AS_IN_THE_POLICY })
  alertThreshold!: string | null;
  @ApiProperty({
    type: [ActiveRuleDto],
    maxItems: 300,
    description: 'The exceptions.',
  })
  rules!: ActiveRuleDto[];
}

export class ScanSettingsDto {
  @ApiProperty() traditionalSpider!: TraditionalSpiderDto;
  @ApiProperty() clientSpider!: ClientSpiderDto;
  @ApiProperty() ajaxSpider!: AjaxSpiderDto;
  @ApiProperty() passiveScan!: PassiveScanDto;
  @ApiProperty() activeScan!: ActiveScanDto;
}

export class TraditionalSpiderInput extends PartialType(TraditionalSpiderDto) {}
export class ClientSpiderInput extends PartialType(ClientSpiderDto) {}
export class AjaxSpiderInput extends PartialType(AjaxSpiderDto) {}
export class PassiveScanInput extends PartialType(PassiveScanDto) {}
export class ActiveScanInput extends PartialType(ActiveScanDto) {}

/** What is left out is as in the preset BALANCED. */
export class ScanSettingsInput {
  @ApiPropertyOptional() traditionalSpider?: TraditionalSpiderInput;
  @ApiPropertyOptional() clientSpider?: ClientSpiderInput;
  @ApiPropertyOptional() ajaxSpider?: AjaxSpiderInput;
  @ApiPropertyOptional() passiveScan?: PassiveScanInput;
  @ApiPropertyOptional() activeScan?: ActiveScanInput;
}
