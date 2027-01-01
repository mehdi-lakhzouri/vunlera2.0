import { ApiProperty } from '@nestjs/swagger';
import { AuthTestReason } from '../../auth-profiles/dto/auth-profile.enums';
import { AnalysisBlocker } from '../../findings/dto/analysis.enums';
import { ZapCallbackService, ZapRisk } from '../../zap/dto/zap.enums';
import {
  ScanAlertConfidence,
  ScanResourceSource,
  ScanRuleState,
  ScanWarning,
} from './scan.enums';

/** Documentation of what the Python service answers: see zap.responses.ts. */
const ID = { format: 'uuid' } as const;
const INTEGER = { type: 'integer' } as const;
const NULLABLE_INTEGER = { type: 'integer', nullable: true } as const;
const NULLABLE_TEXT = { type: String, nullable: true } as const;

export class ScanAlertCountsDto {
  @ApiProperty(INTEGER) high!: number;
  @ApiProperty(INTEGER) medium!: number;
  @ApiProperty(INTEGER) low!: number;
  @ApiProperty(INTEGER) informational!: number;
}

/** What started by itself after the scan. What it proposes is with each finding. */
export class ScanAnalysisDto {
  @ApiProperty(INTEGER) started!: number;
  @ApiProperty({
    ...INTEGER,
    description: 'Could be analysed too, and wait for somebody to ask.',
  })
  left!: number;
  @ApiProperty({
    enum: AnalysisBlocker,
    enumName: 'AnalysisBlocker',
    nullable: true,
    description: 'Why they are left. Null: the chosen maximum.',
  })
  blocker!: AnalysisBlocker | null;
}

/** The session of the scan in the application, for a scan with a profile. */
export class ScanSignInDto {
  @ApiProperty() signedIn!: boolean;
  @ApiProperty({
    enum: AuthTestReason,
    enumName: 'AuthTestReason',
    nullable: true,
    description: 'Why it is not signed in.',
  })
  reason!: AuthTestReason | null;
  @ApiProperty({ type: Date, description: 'Of the last check of the session.' })
  checkedAt!: string;
  @ApiProperty({ ...INTEGER, description: 'More than one: it had ended.' })
  signIns!: number;
}

export class ScanAttackDto {
  @ApiProperty({ ...INTEGER, description: 'Sent by the active scanner.' })
  requests!: number;
  @ApiProperty(INTEGER) rulesTotal!: number;
  @ApiProperty(INTEGER) rulesDone!: number;
  @ApiProperty({
    ...INTEGER,
    description: 'Too long, or not for this application.',
  })
  rulesSkipped!: number;
  @ApiProperty(NULLABLE_TEXT) currentRule!: string | null;
}

/** What ZAP called of the API that was described. */
export class ScanApiImportDto {
  @ApiProperty({
    ...NULLABLE_INTEGER,
    description: 'Given to ZAP. Null: it finds them by itself.',
  })
  operations!: number | null;
  @ApiProperty({
    ...NULLABLE_INTEGER,
    description: 'Of the description, and not called. Null: unknown.',
  })
  leftOut!: number | null;
  @ApiProperty({
    ...INTEGER,
    description: 'Made during the import, the redirections included.',
  })
  requests!: number;
  @ApiProperty({ ...NULLABLE_TEXT, description: 'Why nothing was imported.' })
  problem!: string | null;
}

/** The calls that the attack asked the application to make, as ZAP counts them. */
export class ScanCallbacksDto {
  @ApiProperty({ enum: ZapCallbackService, enumName: 'ZapCallbackService' })
  service!: ZapCallbackService;
  @ApiProperty({
    ...NULLABLE_INTEGER,
    description:
      'Attacks that asked for a call. Zero: no rule needed one, or ZAP could not use the service. Null: ZAP does not tell.',
  })
  sent!: number | null;
  @ApiProperty({
    ...NULLABLE_INTEGER,
    description:
      'Calls that arrived. None proves nothing: the application may be unable to reach the server.',
  })
  received!: number | null;
}

/** A rule of the attack, as ZAP left it. */
export class ScanAttackRuleDto {
  @ApiProperty(INTEGER) pluginId!: number;
  @ApiProperty() name!: string;
  @ApiProperty({
    description: 'ZAP runs every rule on each origin of the scope.',
  })
  host!: string;
  @ApiProperty({
    enum: ScanRuleState,
    enumName: 'ScanRuleState',
    description: 'INTERRUPTED: it was running when the attack stopped.',
  })
  state!: ScanRuleState;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Why it was skipped, in the words of ZAP.',
  })
  reason!: string | null;
  @ApiProperty({ ...INTEGER, description: 'Zero: it found nothing to try.' })
  requests!: number;
  @ApiProperty(INTEGER) alerts!: number;
  @ApiProperty(INTEGER) seconds!: number;
}

/** Counts of ZAP while the scan runs, then of what is stored. */
export class ScanSummaryDto {
  @ApiProperty({
    ...NULLABLE_INTEGER,
    description: 'Different addresses kept. Null until the end.',
  })
  resources!: number | null;
  @ApiProperty({
    ...NULLABLE_INTEGER,
    description: 'Requests made through ZAP.',
  })
  messages!: number | null;
  @ApiProperty({
    type: ScanAlertCountsDto,
    nullable: true,
    description: 'By severity. Null: nothing was analysed.',
  })
  alerts!: ScanAlertCountsDto | null;
  @ApiProperty({
    ...NULLABLE_INTEGER,
    description: 'Messages that ZAP has not analysed. Null: unknown.',
  })
  pendingAnalysis!: number | null;
  @ApiProperty({
    type: ScanSignInDto,
    nullable: true,
    description: 'Null: anonymous, or not signed in yet.',
  })
  signIn!: ScanSignInDto | null;
  @ApiProperty({
    type: ScanApiImportDto,
    nullable: true,
    description: 'Null: no API to call.',
  })
  apiImport!: ScanApiImportDto | null;
  @ApiProperty({
    type: ScanAttackDto,
    nullable: true,
    description: 'Null: nothing was attacked.',
  })
  attack!: ScanAttackDto | null;
  @ApiProperty({
    type: ScanCallbacksDto,
    nullable: true,
    description: 'Null: no service was ready, or nothing was attacked.',
  })
  callbacks!: ScanCallbacksDto | null;
  @ApiProperty({
    type: ScanAnalysisDto,
    nullable: true,
    description: 'Null: not asked for, or not started yet.',
  })
  analysis!: ScanAnalysisDto | null;
  @ApiProperty({
    ...INTEGER,
    description:
      'Times that ZAP or the application did not answer, and was asked again.',
  })
  retries!: number;
  @ApiProperty({
    description:
      'False: every step ended. It does not prove that the application was fully covered.',
  })
  partial!: boolean;
  @ApiProperty({ enum: ScanWarning, enumName: 'ScanWarning', isArray: true })
  warnings!: ScanWarning[];
}

export class ScanResourceDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty({
    enum: ScanResourceSource,
    enumName: 'ScanResourceSource',
    description: 'What found it first.',
  })
  source!: ScanResourceSource;
  @ApiProperty({ description: 'Its secrets are masked.' }) url!: string;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Null: found by a browser or an import.',
  })
  method!: string | null;
  @ApiProperty(NULLABLE_INTEGER) statusCode!: number | null;
}

export class ScanSiteNodeDto {
  @ApiProperty() name!: string;
  @ApiProperty({ description: 'To send back as `parent`.' }) path!: string;
  @ApiProperty({ ...INTEGER, description: 'Under it, itself included.' })
  resources!: number;
  @ApiProperty() hasChildren!: boolean;
}

export class ScanAlertDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty(INTEGER) pluginId!: number;
  @ApiProperty({ example: '10038-1', description: 'Of the catalog of rules.' })
  alertRef!: string;
  @ApiProperty() name!: string;
  @ApiProperty({
    enum: ZapRisk,
    enumName: 'ZapRisk',
    description: 'As ZAP gave it.',
  })
  risk!: ZapRisk;
  @ApiProperty({
    enum: ScanAlertConfidence,
    enumName: 'ScanAlertConfidence',
    description: 'As ZAP gave it.',
  })
  confidence!: ScanAlertConfidence;
  @ApiProperty(NULLABLE_INTEGER) cweId!: number | null;
  @ApiProperty(NULLABLE_INTEGER) wascId!: number | null;
  @ApiProperty() url!: string;
  @ApiProperty() method!: string;
  @ApiProperty(NULLABLE_TEXT) param!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'What an active rule sent.',
  })
  attack!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'A short extract, whose secrets are masked.',
  })
  evidence!: string | null;
  @ApiProperty(NULLABLE_TEXT) details!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Of the rule. Null: the catalog has no documentation.',
  })
  description!: string | null;
  @ApiProperty(NULLABLE_TEXT) remediation!: string | null;
  @ApiProperty({ type: [String] }) referenceUrls!: string[];
  @ApiProperty(NULLABLE_TEXT) documentationUrl!: string | null;
}
