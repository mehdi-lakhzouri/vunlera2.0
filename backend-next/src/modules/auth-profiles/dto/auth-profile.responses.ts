import { ApiProperty } from '@nestjs/swagger';
import {
  ApiAuthConfigurations,
  AUTH_CONFIGURATION,
  type AuthConfigurationDto,
  AuthVerificationDto,
} from './auth-profile.configuration';
import {
  AuthBlocker,
  AuthMethod,
  AuthProfileStatus,
  AuthScriptStatus,
  AuthTestReason,
  AuthTestStatus,
  AuthTestStep,
  AuthTestVerdict,
} from './auth-profile.enums';

/** Documentation of what the Python service answers: see zap.responses.ts. */
const ID = { format: 'uuid' } as const;
const NULLABLE_ID = { type: String, format: 'uuid', nullable: true } as const;
const NULLABLE_DATE = { type: Date, nullable: true } as const;
const NOT_CONFIGURED = {
  type: Boolean,
  nullable: true,
  description: 'Null: not configured.',
} as const;
const METHOD = { enum: AuthMethod, enumName: 'AuthMethod' } as const;
const BLOCKERS = {
  enum: AuthBlocker,
  enumName: 'AuthBlocker',
  isArray: true,
} as const;

export class AuthMethodDto {
  @ApiProperty(METHOD) method!: AuthMethod;
  @ApiProperty({ description: 'It can be tested now.' }) available!: boolean;
  @ApiProperty({
    type: [String],
    description: 'Of ZAP. Always empty except for ADMIN.',
  })
  missingAddOns!: string[];
  @ApiProperty(BLOCKERS) blockers!: AuthBlocker[];
}

export class AuthCapabilitiesDto {
  @ApiProperty({ ...BLOCKERS, description: 'Common to every method.' })
  blockers!: AuthBlocker[];
  @ApiProperty({ type: [AuthMethodDto] }) methods!: AuthMethodDto[];
}

export class AuthPageObservationDto {
  @ApiProperty({ type: 'integer', example: 200 }) status!: number;
  @ApiProperty() loggedInText!: boolean;
  @ApiProperty(NOT_CONFIGURED) loggedOutText!: boolean | null;
  @ApiProperty(NOT_CONFIGURED) identityText!: boolean | null;
}

export class AuthTestObservationsDto {
  @ApiProperty({ type: AuthPageObservationDto, nullable: true })
  anonymous!: AuthPageObservationDto | null;
  @ApiProperty({ type: AuthPageObservationDto, nullable: true })
  authenticated!: AuthPageObservationDto | null;
  @ApiProperty({
    type: [String],
    description: 'Reached by ZAP although they are outside the scope.',
  })
  outOfScopeOrigins!: string[];
  @ApiProperty() usedAi!: boolean;
  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      'Of the application. Null: no logout address, or not signed in.',
  })
  sessionClosed!: boolean | null;
  @ApiProperty({ description: 'False: the next test cleans ZAP.' })
  zapCleaned!: boolean;
}

export class AuthTestDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty(ID) profileId!: string;
  @ApiProperty({ type: 'integer' }) profileRevision!: number;
  @ApiProperty({ type: 'integer' }) scopeRevision!: number;
  @ApiProperty({
    enum: AuthTestStatus,
    enumName: 'AuthTestStatus',
    description: 'How the execution went. What it found is the verdict.',
  })
  status!: AuthTestStatus;
  @ApiProperty({
    enum: AuthTestStep,
    enumName: 'AuthTestStep',
    nullable: true,
  })
  step!: AuthTestStep | null;
  @ApiProperty({
    enum: AuthTestVerdict,
    enumName: 'AuthTestVerdict',
    nullable: true,
  })
  verdict!: AuthTestVerdict | null;
  @ApiProperty({
    enum: AuthTestReason,
    enumName: 'AuthTestReason',
    nullable: true,
    description: 'Why there is no verdict, or why it is not VERIFIED.',
  })
  reason!: AuthTestReason | null;
  @ApiProperty({ type: AuthTestObservationsDto, nullable: true })
  observations!: AuthTestObservationsDto | null;
  @ApiProperty(NULLABLE_DATE) cancelRequestedAt!: string | null;
  @ApiProperty(NULLABLE_ID) requestedBy!: string | null;
  @ApiProperty({ type: Date }) createdAt!: string;
  @ApiProperty(NULLABLE_DATE) startedAt!: string | null;
  @ApiProperty(NULLABLE_DATE) finishedAt!: string | null;
}

export class AuthScriptSummaryDto {
  @ApiProperty({ enum: AuthScriptStatus, enumName: 'AuthScriptStatus' })
  status!: AuthScriptStatus;
  @ApiProperty({ description: 'SHA-256.' }) hash!: string;
  @ApiProperty({ type: Date }) generatedAt!: string;
  @ApiProperty(NULLABLE_DATE) approvedAt!: string | null;
  @ApiProperty(NULLABLE_ID) approvedBy!: string | null;
}

export class AuthScriptDto extends AuthScriptSummaryDto {
  @ApiProperty({ description: 'Zest, a JSON format. It holds no credential.' })
  content!: string;
}

@ApiAuthConfigurations()
export class AuthProfileDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty(ID) projectId!: string;
  @ApiProperty(ID) targetId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() role!: string;
  @ApiProperty() testIdentity!: string;
  @ApiProperty(METHOD) method!: AuthMethod;
  @ApiProperty(AUTH_CONFIGURATION) configuration!: AuthConfigurationDto;
  @ApiProperty() verification!: AuthVerificationDto;
  @ApiProperty({
    type: 'integer',
    description: 'Raised by a new configuration, proof or credential.',
  })
  revision!: number;
  @ApiProperty({
    enum: AuthProfileStatus,
    enumName: 'AuthProfileStatus',
    description:
      'About the configuration: no session stays open. STALE: the profile, the scope or ZAP changed since the last test, or it is 30 days old.',
  })
  status!: AuthProfileStatus;
  @ApiProperty({
    ...NULLABLE_DATE,
    description: 'Of the last VERIFIED test, even if stale.',
  })
  verifiedAt!: string | null;
  @ApiProperty() hasCredentials!: boolean;
  @ApiProperty(NULLABLE_DATE) credentialsUpdatedAt!: string | null;
  @ApiProperty({
    type: AuthScriptSummaryDto,
    nullable: true,
    description: 'Written by the AI of ZAP. Only used again once approved.',
  })
  script!: AuthScriptSummaryDto | null;
  @ApiProperty({ type: AuthTestDto, nullable: true })
  lastTest!: AuthTestDto | null;
  @ApiProperty() enabled!: boolean;
  @ApiProperty(NULLABLE_DATE) archivedAt!: string | null;
  @ApiProperty(NULLABLE_DATE) deletedAt!: string | null;
  @ApiProperty(NULLABLE_ID) createdBy!: string | null;
  @ApiProperty(NULLABLE_ID) updatedBy!: string | null;
  @ApiProperty({ type: Date }) createdAt!: string;
  @ApiProperty({ type: Date }) updatedAt!: string;
}
