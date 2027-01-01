import type { components, operations } from "./schema";

type Schemas = components["schemas"];

export type ResponseMeta = Schemas["ResponseMeta"];

export type GlobalRole = Schemas["GlobalRole"];
export type CurrentUser = Schemas["CurrentUserDto"];

export type Profile = Schemas["ProfileDto"];
export type AccountSecurity = Schemas["AccountSecurityDto"];
export type Session = Schemas["SessionDto"];

export type UserStatus = Schemas["UserStatus"];
export type UserSummary = Schemas["UserSummaryDto"];
export type User = Schemas["UserDto"];

export type Invitation = Schemas["InvitationDto"];
export type InvitationStatus = Schemas["InvitationStatus"];
export type InvitationPreview = Schemas["InvitationPreviewDto"];
export type CreateInvitation = Schemas["CreateInvitationDto"];

export type ProjectRole = Schemas["ProjectRole"];
export type ProjectStatus = Schemas["ProjectStatus"];
export type ProjectVisibility = Schemas["ProjectVisibility"];
export type ProjectPriority = Schemas["ProjectPriority"];
export type ProjectSummary = Schemas["ProjectSummaryDto"];
export type Project = Schemas["ProjectDto"];
export type ProjectMember = Schemas["ProjectMemberDto"];
export type EngagementStatus = Schemas["EngagementStatus"];

export type TargetEnvironment = Schemas["TargetEnvironment"];
export type TargetStatus = Schemas["TargetStatus"];
export type TargetScopeStatus = Schemas["TargetScopeStatus"];
export type TargetSummary = Schemas["TargetSummaryDto"];
export type Target = Schemas["TargetDto"];
export type TargetScope = Schemas["TargetScopeDto"];

export type AuthMethod = Schemas["AuthMethod"];
export type AuthProfile = Schemas["AuthProfileDto"];
export type AuthProfileStatus = Schemas["AuthProfileStatus"];
export type AuthProfileState = Schemas["AuthProfileState"];
export type AuthCredentials = Schemas["AuthCredentialsDto"];
export type AuthCapabilities = Schemas["AuthCapabilitiesDto"];
export type AuthBlocker = Schemas["AuthBlocker"];
export type AuthTest = Schemas["AuthTestDto"];
export type AuthTestStep = Schemas["AuthTestStep"];
export type AuthTestReason = Schemas["AuthTestReason"];
export type AuthScriptStatus = Schemas["AuthScriptStatus"];

export type SecurityPolicy = Schemas["SecurityPolicyDto"];

export type AppNotification = Schemas["NotificationDto"];
export type NotificationSeverity = Schemas["NotificationSeverity"];

export type AuditLog = Schemas["AuditLogDto"];
export type AuditAction = Schemas["AuditAction"];
export type AuditOutcome = Schemas["AuditOutcome"];
export type AuditResource = Schemas["AuditResource"];

export type AiProviderType = Schemas["AiProviderType"];
export type AiProviderStatus = Schemas["AiProviderStatus"];
export type AiProvider = Schemas["AiProviderDto"];
export type AiProviderTest = Schemas["AiProviderTestDto"];
export type AiModelType = Schemas["AiModelType"];
export type AiCapabilities = Schemas["AiCapabilitiesDto"];
export type AiModel = Schemas["AiModelDto"];
export type AiProfileName = Schemas["AiProfileName"];
export type AiThinkingMode = Schemas["AiThinkingMode"];
export type AiProfile = Schemas["AiProfileDto"];
export type AiPolicy = Schemas["AiPolicyDto"];
export type AiUsage = Schemas["AiUsageDto"];
export type AiCallError = Schemas["AiCallError"];
export type AiSummary = Schemas["AiSummaryDto"];

export type ZapStatusCode = Schemas["ZapStatus"];
export type ZapStatus = Schemas["ZapStatusDto"];
export type ZapSettings = Schemas["ZapSettingsDto"];
export type ZapCapabilityName = Schemas["ZapCapabilityName"];
export type ZapCapability = Schemas["ZapCapabilityDto"];
export type ZapAddOn = Schemas["ZapAddOnDto"];
export type ZapManagedAddOn = Schemas["ZapManagedAddOnDto"];
export type ZapAddOnsChange = Schemas["ZapAddOnsChangeDto"];
export type ZapCallbackService = Schemas["ZapCallbackService"];
export type ZapCallbacks = Schemas["ZapCallbacksDto"];
export type ZapRuleType = Schemas["ZapRuleType"];
export type ZapRisk = Schemas["ZapRisk"];
export type ZapRuleItem = Schemas["ZapRuleListItemDto"];
export type ZapRule = Schemas["ZapRuleDto"];
export type ZapRuleStats = Schemas["ZapRuleStatsDto"];
export type ZapRulesSync = Schemas["ZapRulesSyncDto"];
export type ZapPolicySource = Schemas["ZapPolicySource"];
export type ZapPolicyStatus = Schemas["ZapPolicyStatus"];
export type ZapPolicyItem = Schemas["ZapPolicyListItemDto"];
export type ZapPolicy = Schemas["ZapPolicyDto"];
export type ZapPolicyRule = Schemas["ZapPolicyRuleDto"];
export type ZapPolicyCompatibility = Schemas["ZapPolicyCompatibilityDto"];
export type ZapPolicyStats = Schemas["ZapPolicyStatsDto"];
export type ZapPoliciesSync = Schemas["ZapPoliciesSyncDto"];

export type ScanType = Schemas["ScanType"];
export type ScanPreset = Schemas["ScanPreset"];
export type ScanStatus = Schemas["ScanStatus"];
export type ScanStep = Schemas["ScanStep"];
export type ScanError = Schemas["ScanError"];
export type ScanWarning = Schemas["ScanWarning"];
export type ScanAttackRule = Schemas["ScanAttackRuleDto"];
export type ScanRuleState = Schemas["ScanRuleState"];
export type ScanSummary = Schemas["ScanSummaryDto"];
export type ScanItem = Schemas["ScanListItemDto"];
/** With the names of what it belongs to: across the projects. */
export type ScanSearchItem = Schemas["ScanSearchItemDto"];
export type Scan = Schemas["ScanDto"];
export type ScanSettings = Schemas["ScanSettingsDto"];
export type ScanSettingsInput = Schemas["ScanSettingsInput"];
export type ScanConfiguration = Schemas["EffectiveScanConfigurationDto"];
export type ScanOptions = Schemas["ScanOptionsDto"];
export type ScanBlocker = Schemas["ScanBlocker"];
export type ScanLimit = Schemas["ScanLimitDto"];
export type ScanIssue = Schemas["ScanIssueDto"];
export type ScanPreview = Schemas["ScanPreviewDto"];
export type ApiFormat = Schemas["ApiFormat"];
/** What a file describes, and what a scan would call of it. */
export type ApiOperations = Schemas["ApiOperationsDto"];
export type ApiOperationLeftOut = Schemas["ApiOperationLeftOut"];
export type ScanResource = Schemas["ScanResourceDto"];
export type ScanResourceSource = Schemas["ScanResourceSource"];
export type ScanSiteNode = Schemas["ScanSiteNodeDto"];
export type ScanAlert = Schemas["ScanAlertDto"];
export type ScanAlertConfidence = Schemas["ScanAlertConfidence"];
export type PassiveRule = Schemas["PassiveRuleDto"];
export type ActiveScanSettings = Schemas["ActiveScanDto"];
export type ActiveRule = Schemas["ActiveRuleDto"];
export type EffectiveActiveRule = Schemas["EffectiveActiveRuleDto"];
export type ExcludedParameter = Schemas["ExcludedParameterDto"];
export type ScanAttackInput = Schemas["ScanAttackInput"];
export type ScanBodyFormat = Schemas["ScanBodyFormat"];
export type ScanParameterLocation = Schemas["ScanParameterLocation"];

export type FindingItem = Schemas["FindingListItemDto"];
/** With the documentation of its rule. */
export type Finding = Schemas["FindingDto"];
export type FindingStats = Schemas["FindingStatsDto"];
export type FindingTracking = Schemas["FindingTracking"];
export type FindingReviewState = Schemas["FindingReviewState"];
export type FindingOccurrence = Schemas["FindingOccurrenceDto"];
export type FindingEvidence = Schemas["FindingEvidenceDto"];
export type FindingExchange = Schemas["FindingExchangeDto"];
export type EvidenceAvailability = Schemas["EvidenceAvailability"];

/** Of the agent or of a person, never of ZAP. */
export type FindingVerdict = Schemas["FindingVerdict"];
export type Analyses = Schemas["AnalysesDto"];
export type Analysis = Schemas["AnalysisDto"];
export type AnalysisProposal = Schemas["AnalysisProposalDto"];
export type AnalysisEvidence = Schemas["AnalysisEvidenceDto"];
export type AnalysisReading = Schemas["AnalysisReadingDto"];
export type AnalysisBlocker = Schemas["AnalysisBlocker"];
export type AnalysisCategory = Schemas["AnalysisCategory"];
export type AnalysisLimitation = Schemas["AnalysisLimitation"];
export type AnalysisSource = Schemas["AnalysisSource"];
export type AnalysisTermination = Schemas["AnalysisTermination"];
export type AnalysisState = Schemas["AnalysisState"];
export type AnalysisSkipReason = Schemas["AnalysisSkipReason"];
export type AnalysisPreview = Schemas["AnalysisPreviewDto"];
export type StartedAnalyses = Schemas["StartedAnalysesDto"];
export type FindingReview = Schemas["FindingReviewDto"];

export type Knowledge = Schemas["KnowledgeDto"];
export type KnowledgeSource = Schemas["KnowledgeSourceDto"];
export type KnowledgePassage = Schemas["KnowledgePassageDto"];
export type KnowledgeMatch = Schemas["KnowledgeMatch"];
export type Guidance = Schemas["GuidanceDto"];

export type AgentRunStatus = Schemas["AgentRunStatus"];
export type AgentTraceStatus = Schemas["AgentTraceStatus"];
export type AgentSpanKind = Schemas["AgentSpanKind"];
export type AgentActivity = Schemas["AgentActivityDto"];
export type AgentActivityDetail = Schemas["AgentActivityDetailDto"];
export type AgentExecution = Schemas["AgentExecutionDto"];
export type AgentSpan = Schemas["AgentSpanDto"];
export type AgentCall = Schemas["AgentCallDto"];
export type AgentTracing = Schemas["AgentTracingDto"];
export type TraceExportError = Schemas["TraceExportError"];

/** Query string of an operation, by its Swagger id. */
export type QueryOf<Id extends keyof operations> = NonNullable<
  operations[Id]["parameters"]["query"]
>;

/** JSON body of an operation, by its Swagger id. */
export type BodyOf<Id extends keyof operations> = operations[Id] extends {
  requestBody: { content: { "application/json": infer Body } };
}
  ? Body
  : never;
