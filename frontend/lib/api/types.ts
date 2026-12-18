// Shared API contract types mirroring the backend envelopes (docs/sprint-01).

export type UserRole = "ADMIN" | "PENTESTER" | "VIEWER";
export type UserStatus =
  "PENDING" | "INVITED" | "ACTIVE" | "SUSPENDED" | "DELETED";
export type InvitationStatus = "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";

export interface ResponseMeta {
  requestId: string;
  timestamp: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  pagination?: PaginationMeta;
  meta: ResponseMeta;
}

export interface ErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details: { field: string; message: string }[] | null;
  };
  meta: ResponseMeta;
}

// ─── Domain shapes ───────────────────────────────────────────────────────────

export interface ProfileSummary {
  firstName: string;
  lastName: string;
  displayName: string | null;
}

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
  profileCompleted: boolean;
  profile:
    | (ProfileSummary & { phone?: string | null; avatarUrl?: string | null })
    | null;
}

export interface MyProfile {
  firstName: string;
  lastName: string;
  displayName: string | null;
  phone: string | null;
  avatarUrl: string | null;
}

export interface AdminUserListItem {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  profile: ProfileSummary | null;
  createdAt: string;
}

export interface AdminUserDetail {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: string | null;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  profile:
    | (ProfileSummary & { phone: string | null; avatarUrl: string | null })
    | null;
  createdAt: string;
  updatedAt: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: UserRole;
  status: InvitationStatus;
  expiresAt: string;
  createdAt?: string;
  /** Present only in local dev when the temp-password echo is enabled. */
  tempPassword?: string;
}

export interface BulkInviteEntry {
  email: string;
  role: UserRole;
}

export interface BulkInviteResultItem {
  email: string;
  status: "invited" | "skipped";
  reason?: string;
}

export interface BulkInviteResult {
  invited: number;
  skipped: number;
  results: BulkInviteResultItem[];
}

export interface AuditLogListItem {
  id: string;
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  targetUserId: string | null;
  ipAddress: string | null;
  metadata: unknown;
  createdAt: string;
}

export interface AuditLogDetail extends AuditLogListItem {
  userAgent: string | null;
}

// ─── Sprint 2: projects, members, activity, notifications ────────────────────

export type ProjectStatus = "DRAFT" | "ACTIVE" | "ARCHIVED" | "DELETED";
export type ProjectVisibility = "PRIVATE" | "INTERNAL";
export type ProjectPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type ProjectMemberRole = "PENTESTER" | "VIEWER";
export type ProjectMemberStatus = "ACTIVE" | "REMOVED";
export type NotificationSeverity = "INFO" | "SUCCESS" | "WARNING" | "ERROR";

export interface ProjectListItem {
  id: string;
  name: string;
  slug: string;
  status: ProjectStatus;
  visibility: ProjectVisibility;
  priority: ProjectPriority;
  isMember: boolean;
  projectRole: ProjectMemberRole | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  status: ProjectStatus;
  visibility: ProjectVisibility;
  priority: ProjectPriority;
  ownerId: string;
  createdBy: string;
  owner?: { id: string; email: string; displayName: string };
  createdByUser?: { id: string; email: string; displayName: string };
  isMember: boolean;
  projectRole: ProjectMemberRole | null;
  memberCount: number;
  archivedAt: string | null;
  restoredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMember {
  id: string;
  user: { id: string; email: string; displayName: string };
  role: ProjectMemberRole;
  status: ProjectMemberStatus;
  addedAt: string;
  removedAt: string | null;
}

export interface MyProjectRole {
  projectId: string;
  role: ProjectMemberRole | null;
  status: ProjectMemberStatus | null;
  addedAt: string | null;
}

export interface ProjectActivity {
  action: string;
  actor: { id: string; displayName: string; email: string };
  targetType: string | null;
  metadata: unknown;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  isRead: boolean;
  readAt: string | null;
  projectId: string | null;
  actor: { id: string; displayName: string } | null;
  payload: unknown;
  createdAt: string;
}

// ─── Dashboard analytics ────────────────────────────────────────────────────

export interface DashboardStats {
  generatedAt: string;
  summary: {
    activeProjects: number;
    runningScans: number;
    criticalFindings: number;
    findingsToReview: number;
    reviewedFindings: number;
    completedScans30d: number;
  };
  findingsBySeverity: { risk: FindingRisk; count: number }[];
  riskTrend: Array<
    { month: string; monthKey: string } & Record<FindingRisk, number>
  >;
  scanOutcomes: {
    completed: number;
    failed: number;
    cancelled: number;
    total: number;
    successRate: number;
  };
  coverage: {
    totalTargets: number;
    activeTargets: number;
    healthyTargets: number;
    scannedTargets30d: number;
    percentage: number;
  };
  recentScans: Array<{
    id: string;
    status: ScanExecutionStatus;
    progress: number;
    phase: string | null;
    findingsCount: number;
    queuedAt: string;
    startedAt: string | null;
    finishedAt: string | null;
    project: { id: string; name: string };
    target: { id: string; name: string };
    profileName: string;
  }>;
  activeProjects: Array<{
    id: string;
    name: string;
    priority: ProjectPriority;
    targetCount: number;
    findingsCount: number;
    riskLevel: FindingRisk | null;
    updatedAt: string;
  }>;
}

// ─── Sprint 3: targets, scopes, ZAP integration ──────────────────────────────

export type TargetType =
  "WEB_APP" | "API" | "MOBILE_BACKEND" | "MICROSERVICE" | "OTHER";
export type TargetEnvironment =
  "LOCAL" | "LAB" | "DEV" | "STAGING" | "PREPROD" | "PROD";
export type TargetStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";
export type TargetHealthStatus = "UP" | "DOWN" | "UNKNOWN";
export type ScopeStatus = "DRAFT" | "REVIEW" | "ACTIVE" | "ARCHIVED";
export type ScopeRuleType = "INCLUDE" | "EXCLUDE";
export type ScopeMatchType =
  "EXACT_URL" | "PREFIX" | "PATH_PREFIX" | "REGEX" | "DOMAIN" | "SUBDOMAIN";
export type ValidationStatus = "PASSED" | "FAILED" | "WARNING";
export type IntegrationCheckStatus = "UP" | "DOWN" | "DEGRADED";

export interface AllowedHost {
  id: string;
  scheme: string;
  host: string;
  port: number | null;
  baseUrl: string;
  isPrimary: boolean;
}

export interface AllowedHostInput {
  scheme: "http" | "https";
  host: string;
  port?: number;
  isPrimary?: boolean;
}

export interface Target {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  type: TargetType;
  environment: TargetEnvironment;
  status: TargetStatus;
  publicBaseUrl: string;
  zapTargetUrl: string | null;
  lastHealthStatus: TargetHealthStatus;
  lastHealthCheckedAt: string | null;
  allowedHosts: AllowedHost[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HealthCheckResult {
  id: string;
  targetId: string;
  status: TargetHealthStatus;
  checkedUrl: string;
  httpStatus: number | null;
  latencyMs: number;
  timeoutMs: number;
  checkedAt: string;
}

export interface ScopeRule {
  id: string;
  type: ScopeRuleType;
  matchType: ScopeMatchType;
  pattern: string;
  normalizedPattern: string;
  description: string | null;
  enabled: boolean;
  sortOrder: number;
}

export interface Scope {
  id: string;
  targetId: string;
  name: string;
  description: string | null;
  status: ScopeStatus;
  lastValidationStatus: ValidationStatus | null;
  lastValidatedAt: string | null;
  activatedAt: string | null;
  archivedAt: string | null;
  rules: ScopeRule[];
  createdAt: string;
  updatedAt: string;
}

export interface ValidationFinding {
  severity: "ERROR" | "WARNING" | "INFO";
  code: string;
  message: string;
  details?: unknown;
}

export interface ValidationRun {
  id: string;
  scopeId: string;
  status: ValidationStatus;
  summary: string;
  findings: ValidationFinding[];
  validatedAt: string;
}

export interface ZapDaemonQuarantine {
  quarantined: boolean;
  reason: string | null;
  since: string | null;
}

export interface ZapHealth {
  status: IntegrationCheckStatus;
  zapBaseUrl: string;
  latencyMs?: number;
  version?: string;
  mode?: string;
  checkedAt: string;
  errorCode?: string;
  errorMessage?: string;
  /** Active Scan daemon circuit-breaker state (health endpoint only). */
  activeScanQuarantine?: ZapDaemonQuarantine;
}

export interface ZapConnectivity {
  id: string;
  targetId: string;
  status: IntegrationCheckStatus;
  zapBaseUrl: string;
  targetUrl: string;
  latencyMs: number | null;
  timeoutMs: number;
  checkedAt: string;
}

// ─── Sprint 4: passive scan execution & findings ────────────────────────────

export type ScanExecutionStatus =
  | "QUEUED"
  | "PREPARING"
  | "VALIDATING_SCOPE"
  | "GENERATING_ZAP_PLAN"
  | "CONFIGURING_ZAP_CONTEXT"
  | "CONFIGURING_AUTHENTICATION"
  | "VERIFYING_AUTHENTICATION"
  | "CONFIGURING_PASSIVE_SCAN"
  | "CONFIGURING_SPIDER"
  | "RUNNING_SPIDER"
  | "COLLECTING_SPIDER_RESULTS"
  | "CONFIGURING_AJAX_SPIDER"
  | "RUNNING_AJAX_SPIDER"
  | "COLLECTING_AJAX_SPIDER_RESULTS"
  | "CONFIGURING_CLIENT_SPIDER"
  | "RUNNING_CLIENT_SPIDER"
  | "COLLECTING_CLIENT_SPIDER_RESULTS"
  | "CONFIGURING_ACTIVE_SCAN"
  | "RUNNING_ACTIVE_SCAN"
  | "PAUSING_ACTIVE_SCAN"
  | "PAUSED_ACTIVE_SCAN"
  | "RESUMING_ACTIVE_SCAN"
  | "WAITING_PASSIVE_SCAN"
  | "IMPORTING_ALERTS"
  | "NORMALIZING_FINDINGS"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED"
  | "TIMEOUT";

export type ActiveScanApprovalStatus =
  "PENDING" | "APPROVED" | "REJECTED" | "REVOKED" | "EXPIRED" | "CONSUMED";

export type AuthMethod = "BROWSER" | "FORM" | "JSON" | "HTTP" | "SCRIPT";
export type AuthProfileStatus = "ACTIVE" | "ARCHIVED";
export type AuthProfileVersionStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type AuthCredentialMode = "ENV" | "MANAGED" | null;

/** Never the raw stored value: MANAGED credentials return `ref: null`. */
export interface AuthCredentialSummary {
  mode: AuthCredentialMode;
  ref: string | null;
}

export interface AuthProfileVersion {
  id: string;
  revision: number;
  status: AuthProfileVersionStatus;
  authMethod: AuthMethod;
  sessionManagement: string;
  verificationStrategy: string;
  loginPageUrl: string | null;
  loginUrl: string | null;
  loginRequestData: string | null;
  browserId: string | null;
  loginPageWait: number | null;
  loggedInIndicator: string | null;
  loggedOutIndicator: string | null;
  pollUrl: string | null;
  pollFrequency: number | null;
  pollUnits: string | null;
  sessionHeaders: string | null;
  /** Never a secret value. MANAGED (encrypted) mode always has `ref: null`. */
  credentialUsername: AuthCredentialSummary;
  credentialSecret: AuthCredentialSummary;
  /** True when a credential is set, in either mode. */
  credentialConfigured: boolean;
  configFingerprint: string;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthProfile {
  id: string;
  targetId: string;
  name: string;
  status: AuthProfileStatus;
  versions: AuthProfileVersion[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthProfileSafeSummary {
  id: string;
  name: string;
  versionId: string;
  revision: number;
  authMethod: AuthMethod | string;
  sessionManagement: string;
  verificationStrategy: string;
}

export interface AuthProfileLiveVerifyResult {
  status: "PROVEN" | "FAILED";
  proven: boolean;
  failureCode?: string | null;
  failureMessage?: string | null;
  verificationUrl: string;
  identity: {
    zapUserId: string | null;
    zapUserName: string | null;
  };
  proof: unknown | null;
  profile: AuthProfileSafeSummary;
  checkedAt: string;
  expiresAt: string;
}

export type AuthSessionManagement =
  | "COOKIE"
  | "HEADER"
  | "HTTP_AUTH"
  | "AUTODETECT"
  | "SCRIPT";
export type AuthVerificationStrategy =
  | "RESPONSE"
  | "REQUEST"
  | "BOTH"
  | "POLL"
  | "AUTODETECT";

/**
 * Config a client submits when creating a profile, adding a version, or editing
 * a draft. Exactly one credential mode may be set (the backend enforces this):
 *  - "simple" (default): `username` + `password` plaintext, over HTTPS in this
 *    request only. The backend encrypts them (AES-256-GCM) before anything is
 *    persisted or returned — neither field is ever stored verbatim or echoed
 *    back.
 *  - "advanced": `credentialUsernameRef` + `credentialSecretRef`, each an
 *    `env:VAR_NAME` pointer to a variable already set on the backend.
 * When editing a draft, omitting BOTH modes keeps the version's existing
 * credential unchanged (no need to re-enter a password to fix an unrelated field).
 */
export interface AuthProfileConfigInput {
  authMethod: AuthMethod;
  sessionManagement: AuthSessionManagement;
  verificationStrategy: AuthVerificationStrategy;
  loginPageUrl?: string;
  loginUrl?: string;
  loginRequestData?: string;
  browserId?: string;
  loginPageWait?: number;
  loggedInIndicator?: string;
  loggedOutIndicator?: string;
  pollUrl?: string;
  pollFrequency?: number;
  pollUnits?: string;
  sessionHeaders?: string;
  /** Simple mode. Never returned by the API once saved. */
  username?: string;
  /** Simple mode. Never returned by the API once saved. */
  password?: string;
  /** Advanced mode: an `env:VAR_NAME` pointer — never a literal secret. */
  credentialUsernameRef?: string;
  /** Advanced mode: an `env:VAR_NAME` pointer — never a literal secret. */
  credentialSecretRef?: string;
}

export interface CreateAuthProfileRequest {
  targetId: string;
  name: string;
  config: AuthProfileConfigInput;
}

export interface AddAuthProfileVersionRequest {
  config: AuthProfileConfigInput;
}

export interface AuthenticatedScanReadModel {
  profileAttached: boolean;
  authenticated: boolean;
  authProven: boolean;
  profile: AuthProfileSafeSummary | null;
  zapUserId: string | null;
  coverage: unknown | null;
  proof: unknown | null;
}

export interface ActiveScanApproval {
  id: string;
  status: ActiveScanApprovalStatus;
  launchIntentId: string | null;
  intentHash: string | null;
  target: {
    id: string;
    name: string;
    environment: TargetEnvironment;
  } | null;
  scope: { id: string; name: string } | null;
  policyName: string | null;
  guardrailCode: string | null;
  authentication?: {
    mode: "NONE" | "PROFILE";
    profileName?: string | null;
    profileVersionId?: string | null;
    authMethod?: string | null;
  };
  riskLevel: string | null;
  candidateCount: number;
  candidateHash: string | null;
  configHash: string | null;
  requiresApproval: boolean;
  requestedAt: string;
  decidedAt: string | null;
  expiresAt: string | null;
  consumedAt: string | null;
  intentExpiresAt: string | null;
  justification?: string;
  decisionReason?: string | null;
  candidate?: {
    sourceExecutionId: string | null;
    count: number;
    cap: number | null;
    includePatterns: string[];
    excludePatterns: string[];
    preview: string[];
    truncated: boolean;
  };
  configSummary?: {
    policy: string | null;
    policyVersionId: string | null;
    guardrail: string | null;
    guardrailVersionId: string | null;
    attackStrength: string | null;
    alertThreshold: string | null;
    scanDurationMinutes: number | null;
    ruleDurationMinutes: number | null;
    threadsPerHost: number | null;
    requestsPerSecond: number | null;
    httpMethods: string[];
    inputVectors: string[];
    authentication?: {
      mode: "NONE" | "PROFILE";
      profileName?: string | null;
      profileVersionId?: string | null;
      authMethod?: string | null;
    };
  };
}

export interface CreateActiveScanApprovalRequest {
  launchIntentId: string;
  justification: string;
}

export interface DecideActiveScanApprovalRequest {
  decisionReason?: string;
  expiresInMinutes?: number;
}

export type ActiveScanPolicySource = "OFFICIAL" | "CUSTOM" | "ZAP_EXTERNAL";
export type ActiveScanPolicyStatus = "ACTIVE" | "ARCHIVED";
export type ActiveScanPolicyVersionStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type ActiveScanAttackStrength = "LOW" | "MEDIUM" | "HIGH";
export type ActiveScanAlertThreshold = "OFF" | "LOW" | "MEDIUM" | "HIGH";

export interface ActiveScanPolicyRule {
  id: string;
  name: string;
  category: string;
  enabled: boolean;
  attackStrength: ActiveScanAttackStrength;
  alertThreshold: ActiveScanAlertThreshold;
  policyId: string;
}

export interface ActiveScanPolicyVersionSummary {
  id: string;
  version: number;
  status: ActiveScanPolicyVersionStatus;
  baseZapPolicyName: string | null;
  defaultAttackStrength: ActiveScanAttackStrength;
  defaultAlertThreshold: ActiveScanAlertThreshold;
  ruleCount: number;
  runnableRuleCount: number;
  inventoryFingerprint: string;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveScanPolicyVersion extends ActiveScanPolicyVersionSummary {
  rules: ActiveScanPolicyRule[];
  sourceSnapshot: Record<string, unknown>;
}

interface ActiveScanRuleState {
  enabled: boolean;
  attackStrength: ActiveScanAttackStrength;
  alertThreshold: ActiveScanAlertThreshold;
}

export interface ActiveScanPolicyRuleChange {
  id: string;
  name: string;
  category: string;
  before: ActiveScanRuleState;
  after: ActiveScanRuleState;
}

export interface ActiveScanPolicyScalarChange {
  before: string;
  after: string;
  changed: boolean;
}

export interface ActiveScanPolicyVersionDiff {
  base: { versionPublicId: string; version: number; status: string };
  target: { versionPublicId: string; version: number; status: string };
  defaultAttackStrength: ActiveScanPolicyScalarChange;
  defaultAlertThreshold: ActiveScanPolicyScalarChange;
  ruleCountBefore: number;
  ruleCountAfter: number;
  added: ActiveScanPolicyRule[];
  removed: ActiveScanPolicyRule[];
  changed: ActiveScanPolicyRuleChange[];
  fingerprintChanged: boolean;
  identical: boolean;
}

export interface ActiveScanPolicy {
  id: string;
  catalogKey: string;
  familyKey: string;
  displayName: string;
  description: string | null;
  source: ActiveScanPolicySource;
  status: ActiveScanPolicyStatus;
  zapPolicyName: string | null;
  readOnly: boolean;
  lastSyncedAt: string | null;
  latestVersion: ActiveScanPolicyVersionSummary | null;
  publishedVersion: ActiveScanPolicyVersionSummary | null;
  draftVersion: ActiveScanPolicyVersionSummary | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveScanPolicyDetail extends ActiveScanPolicy {
  versions: ActiveScanPolicyVersion[];
}

export interface ActiveScanPolicyCatalogSyncResult {
  snapshotPublicId: string;
  zapVersion: string;
  daemonMode: string;
  policyCount: number;
  scannerCount: number;
  createdVersions: number;
  unchangedPolicies: number;
  archivedPolicies: number;
  inventoryFingerprint: string;
  checkedAt: string;
}

export interface ActiveScanPolicyRuleOverride {
  id: string;
  enabled?: boolean;
  attackStrength?: ActiveScanAttackStrength;
  alertThreshold?: ActiveScanAlertThreshold;
}

export interface UpdateActiveScanPolicyDraftRequest {
  defaultAttackStrength?: ActiveScanAttackStrength;
  defaultAlertThreshold?: ActiveScanAlertThreshold;
  ruleOverrides?: ActiveScanPolicyRuleOverride[];
}

export interface ActiveScanGuardrailVersion {
  id: string;
  revision: number;
  status: ActiveScanPolicyVersionStatus;
  compatiblePolicyFamilies: string[];
  permittedEnvironments: TargetEnvironment[];
  requiresApproval: boolean;
  defaultAttackStrength: ActiveScanAttackStrength;
  maxAttackStrength: ActiveScanAttackStrength;
  defaultAlertThreshold: ActiveScanAlertThreshold;
  candidateCap: number;
  defaultScanDurationMinutes: number;
  maxScanDurationMinutes: number;
  defaultRuleDurationMinutes: number;
  maxRuleDurationMinutes: number;
  maxAlertsPerRule: number;
  maxResultsToList: number;
  maxHosts: number;
  defaultThreadsPerHost: number;
  maxThreadsPerHost: number;
  defaultRequestsPerSecond: number;
  maxRequestsPerSecond: number;
  defaultHttpMethods: string[];
  allowedHttpMethods: string[];
  defaultContentTypes: string[];
  allowedContentTypes: string[];
  defaultInputVectors: string[];
  allowedInputVectors: string[];
  csrfStrategy: "DISABLED" | "AUTO_IF_SUPPORTED";
  authenticationMode: "NONE" | "OPTIONAL_PROFILE";
  allowedAuthMethods: AuthMethod[];
  bodyInjectionEnabled: boolean;
  maxBodyBytes: number;
  configFingerprint: string;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveScanGuardrail {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: "ACTIVE" | "ARCHIVED";
  latestVersion: ActiveScanGuardrailVersion | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveScanGuardrailDetail extends ActiveScanGuardrail {
  versions: ActiveScanGuardrailVersion[];
}

export interface ActiveScanLaunchOverridesRequest {
  attackStrength?: ActiveScanAttackStrength;
  alertThreshold?: ActiveScanAlertThreshold;
  candidateCap?: number;
  scanDurationMinutes?: number;
  ruleDurationMinutes?: number;
  maxAlertsPerRule?: number;
  maxResultsToList?: number;
  maxHosts?: number;
  threadsPerHost?: number;
  requestsPerSecond?: number;
  httpMethods?: string[];
  contentTypes?: string[];
  inputVectors?: string[];
}

export interface CreateActiveScanLaunchIntentRequest {
  targetId: string;
  scopeId: string;
  policyVersionId: string;
  guardrailVersionId: string;
  authProfileVersionId?: string;
  candidateMode?: "URL" | "REQUEST";
  candidateSourceExecutionId?: string;
  includePatterns?: string[];
  excludePatterns?: string[];
  overrides?: ActiveScanLaunchOverridesRequest;
  riskAcknowledged: true;
}

export interface ImportOpenApiRequest {
  targetId: string;
  scopeId: string;
  spec: Record<string, unknown>;
}

export interface ImportOpenApiResult {
  imported: number;
  totalOperations: number;
  redactionCount: number;
  skipped: {
    methodNotAllowed: number;
    contentTypeNotAllowed: number;
    outOfScope: number;
    duplicate: number;
    dangerousPath: number;
  };
}

export interface ActiveCandidateFilterSummary {
  considered: number;
  included: number;
  excluded: {
    unsupportedMethod: number;
    unsupportedContentType: number;
    disallowedHost: number;
    outOfScope: number;
    forbiddenAddress: number;
    dangerousPath: number;
    includePattern: number;
    excludePattern: number;
    duplicate: number;
    overCap: number;
  };
}

export interface ActiveScanRequestParam {
  name: string;
  value: string;
  injectable: boolean;
  sensitive: boolean;
}

export interface ActiveScanRequestCandidate {
  method: "GET" | "POST";
  url: string;
  pathParams: ActiveScanRequestParam[];
  queryParams: ActiveScanRequestParam[];
  headers: ActiveScanRequestParam[];
  cookies: ActiveScanRequestParam[];
  contentType:
    | "application/json"
    | "application/x-www-form-urlencoded"
    | null;
  body:
    | { kind: "json"; template: unknown; injectionPointers: string[] }
    | { kind: "form"; fields: ActiveScanRequestParam[] }
    | null;
  redactions: Array<{ location: string; pointer: string; reason: string }>;
}

export interface ActiveUrlCandidateSnapshot {
  shapeVersion?: never;
  sourceExecutionId: string;
  sourceExecutionPublicId: string;
  urls: string[];
  count: number;
  cap: number;
  includePatterns: string[];
  excludePatterns: string[];
  filterSummary?: ActiveCandidateFilterSummary;
  hash: string;
  resolvedAt: string;
}

export interface ActiveRequestCandidateSnapshot {
  shapeVersion: 2;
  sourceType: "OPENAPI_IMPORT" | "HAR_IMPORT" | "BROWSER_HISTORY" | "SPIDER_FORM" | "MANUAL";
  sourceExecutionId: string | null;
  sourceRef: string;
  requests: ActiveScanRequestCandidate[];
  count: number;
  cap: number;
  includePatterns: string[];
  excludePatterns: string[];
  filterSummary?: ActiveCandidateFilterSummary;
  hash: string;
  resolvedAt: string;
}

export interface ActiveScanDiscoverySource {
  id: string;
  finishedAt: string;
  inScopeUrlCount: number;
}

export interface ActiveScanLaunchIntent {
  id: string;
  snapshotVersion: number;
  projectId: string;
  target: {
    id: string;
    name: string;
    environment: TargetEnvironment;
    healthStatus: TargetHealthStatus;
  };
  scope: { id: string; name: string; status: ScopeStatus };
  policy: {
    policyId: string;
    policyVersionId: string;
    familyKey: string;
    displayName: string;
    source: ActiveScanPolicySource;
    version: number;
    baseZapPolicyName: string | null;
    inventoryFingerprint: string;
    enabledRuleCount: number;
    enabledRuleIds: string[];
    rules: ActiveScanPolicyRule[];
  };
  guardrail: {
    guardrailId: string;
    guardrailVersionId: string;
    code: string;
    revision: number;
    configFingerprint: string;
    compatiblePolicyFamilies: string[];
    permittedEnvironments: TargetEnvironment[];
    requiresApproval: boolean;
    candidateCapabilities: {
      sourceType: "DISCOVERY_URLS" | "REQUEST_TEMPLATES";
      httpMethods: string[];
      contentTypes: string[];
      inputVectors: string[];
      carriesRequestBodies: boolean;
    };
    limits: Record<string, number | string>;
    csrfStrategy: string;
    authenticationMode: string;
    allowedAuthMethods: string[];
    bodyInjectionEnabled: boolean;
    maxBodyBytes: number;
  };
  authentication: {
    mode: "NONE" | "PROFILE";
    profileId?: string;
    profileName?: string;
    profileVersionId?: string;
    revision?: number;
    authMethod?: AuthMethod | string;
    sessionManagement?: string;
    verificationStrategy?: string;
    configFingerprint?: string;
  };
  candidates: ActiveUrlCandidateSnapshot | ActiveRequestCandidateSnapshot;
  effectiveOverrides: Required<ActiveScanLaunchOverridesRequest> & {
    sourceRestrictionsApplied: string[];
  };
  riskDecision: {
    level: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    score: number;
    approvalRequired: boolean;
    approvalStatus: "NOT_REQUIRED" | "REQUIRED";
    acknowledged: true;
    acknowledgedBy: string;
    reasons: Array<{
      code: string;
      severity: "INFO" | "WARNING" | "CRITICAL";
      message: string;
    }>;
  };
  queueDecision: {
    allowed: false;
    status: "RUNTIME_GATE_REQUIRED";
    blockers: Array<{ code: string; message: string }>;
    releaseGate?: {
      executable: boolean;
      code: string | null;
      message: string | null;
    };
  };
  readiness?: {
    eligible: boolean;
    health: {
      ready: boolean;
      code: string;
      message: string;
    };
    releaseGate: {
      executable: boolean;
      code: string | null;
      message: string | null;
    };
    approval: {
      required: boolean;
      status: string | null;
      ready: boolean;
    };
    blockers: Array<{ code: string; message: string }>;
    warnings: Array<{ code: string; message: string }>;
  };
  integrity: {
    candidateHash: string;
    configHash: string;
    intentHash: string;
  };
  lifecycle: {
    immutable: true;
    expired: boolean;
    consumed: boolean;
    consumedAt: string | null;
    consumedByExecutionId: string | null;
    approval: {
      id: string;
      status: ActiveScanApprovalStatus;
      expiresAt: string | null;
    } | null;
    expiresAt: string;
    createdAt: string;
  };
}

export type ScanLogLevel = "INFO" | "WARN" | "ERROR";
export type ScanProfileStatus = "ACTIVE" | "ARCHIVED";
export type ScanProfileCode = "PASSIVE_SAFE_SCAN" | "VERSIONED_ACTIVE_SCAN";
export type AlertThreshold = "OFF" | "DEFAULT" | "LOW" | "MEDIUM" | "HIGH";
export type FindingRisk = "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type FindingConfidence = "LOW" | "MEDIUM" | "HIGH";
export type ZapFindingStatus = "NEEDS_REVIEW" | "VALIDATED" | "FALSE_POSITIVE";

export interface ScannerThresholdOverride {
  scannerId: string;
  alertThreshold: AlertThreshold;
}

export interface PassiveScanConfigOverrides {
  maxAlertsPerRule?: number;
  maxBodySizeInBytes?: number;
  defaultAlertThreshold?: AlertThreshold;
  enabledScannerIds?: string[];
  disabledScannerIds?: string[];
  scannerThresholdOverrides?: ScannerThresholdOverride[];
}

export interface SpiderConfigOverrides {
  maxChildren?: number;
  maxDepth?: number;
  maxDurationMinutes?: number;
  threadCount?: number;
  maxParseSizeBytes?: number;
  acceptCookies?: boolean;
  sendRefererHeader?: boolean;
}

/** Editable Browser Discovery (Ajax Spider) fields; locked safety fields are
 * never accepted (scopeCheck/subtreeOnly/logoutAvoidance). */
export interface AjaxSpiderConfigOverrides {
  enabled?: boolean;
  browser?: string;
  maxDurationMinutes?: number;
  maxCrawlDepth?: number;
  maxCrawlStates?: number;
  eventWaitTimeMs?: number;
  reloadWaitTimeMs?: number;
  clickElementsOnce?: boolean;
  randomInputs?: boolean;
  clickDefaultElements?: boolean;
}

/** Editable Client Spider fields; locked safety fields are never accepted. */
export interface ClientSpiderConfigOverrides {
  enabled?: boolean;
  browser?: string;
  maxDurationMinutes?: number;
  maxCrawlDepth?: number;
  maxChildren?: number;
  threadCount?: number;
  pageLoadTimeSecs?: number;
  initialLoadTimeSecs?: number;
  actionWaitTimeSecs?: number;
}

export interface ScanConfigOverrides {
  passiveScanConfig?: PassiveScanConfigOverrides;
  spiderConfig?: SpiderConfigOverrides;
  ajaxSpiderConfig?: AjaxSpiderConfigOverrides;
  clientSpiderConfig?: ClientSpiderConfigOverrides;
  passiveScanMaxWaitMinutes?: number;
}

// ─── Effective config contract (GET /scan-profiles/:id/config) ───────────────

export interface NumericBound {
  min: number;
  max: number;
  default: number;
}

export interface PassiveScanConfigDefaults {
  enabled: boolean;
  scanOnlyInScope: boolean;
  maxAlertsPerRule: number;
  maxBodySizeInBytes: number;
  defaultAlertThreshold: AlertThreshold;
  enabledScannerIds: string[];
  disabledScannerIds: string[];
  scannerThresholdOverrides: ScannerThresholdOverride[];
  clearQueueBeforeScan: boolean;
}

export interface SpiderConfigDefaults {
  recurse: boolean;
  subtreeOnly: boolean;
  maxChildren: number;
  maxDepth: number;
  maxDurationMinutes: number;
  threadCount: number;
  maxParseSizeBytes: number;
  acceptCookies: boolean;
  sendRefererHeader: boolean;
  processForms: boolean;
  postForms: boolean;
}

/** Non-overridable guarantees the backend forces last; surfaced as locked UI. */
export interface ScanSafetyInvariants {
  activeScanEnabled: false;
  ajaxSpiderEnabled: false;
  scanOnlyInScope: true;
  recurse: true;
  subtreeOnly: true;
  processForms: false;
  postForms: false;
}

/** Browser Discovery (Ajax Spider) defaults; disabled by default. Locked fields
 * (scopeCheck/subtreeOnly/logoutAvoidance) are surfaced as read-only. */
export interface AjaxSpiderConfigDefaults {
  enabled: boolean;
  browser: string;
  maxDurationMinutes: number;
  maxCrawlDepth: number;
  maxCrawlStates: number;
  eventWaitTimeMs: number;
  reloadWaitTimeMs: number;
  clickElementsOnce: boolean;
  randomInputs: boolean;
  clickDefaultElements: boolean;
  scopeCheck: "STRICT";
  subtreeOnly: true;
  logoutAvoidance: true;
}

/** Client Spider defaults; disabled by default. Locked fields read-only. */
export interface ClientSpiderConfigDefaults {
  enabled: boolean;
  browser: string;
  maxDurationMinutes: number;
  maxCrawlDepth: number;
  maxChildren: number;
  threadCount: number;
  pageLoadTimeSecs: number;
  initialLoadTimeSecs: number;
  actionWaitTimeSecs: number;
  scopeCheck: "STRICT";
  subtreeOnly: true;
  logoutAvoidance: true;
}

export interface ScanProfileConfig {
  scanProfileId: string;
  code: ScanProfileCode;
  defaults: {
    passiveScan: PassiveScanConfigDefaults;
    spider: SpiderConfigDefaults;
    ajaxSpider: AjaxSpiderConfigDefaults;
    clientSpider: ClientSpiderConfigDefaults;
    passiveScanMaxWaitMinutes: number;
  };
  safety: ScanSafetyInvariants;
  boundaries: Record<string, NumericBound>;
  ajaxBoundaries: Record<string, NumericBound>;
  clientBoundaries: Record<string, NumericBound>;
  ajaxBrowsers: string[];
}

/** One ZAP passive scanner rule (GET /scan-profiles/passive-scanners). */
export interface PassiveScanner {
  id: string;
  name: string;
  enabled: boolean;
  alertThreshold: string;
  quality: string | null;
}

export type DiscoveryPresetId = "DEFAULT" | "FAST" | "BALANCED" | "DEEP" | "CUSTOM";

export interface CreateScanExecutionRequest {
  targetId: string;
  scopeId: string;
  scanProfileId: string;
  authProfileVersionId?: string;
  idempotencyKey?: string;
  /**
   * Preset name sent to the server, which resolves it to a configuration and
   * stores it on the execution. Without it the run is recorded as CUSTOM, and a
   * report cannot say which profile produced the result.
   */
  discoveryPreset?: DiscoveryPresetId;
  overrides?: ScanConfigOverrides;
  /** Active-launch only. */
  approvalId?: string;
  riskAcknowledgement?: { statementVersion?: string; accepted: boolean };
}

/** Additive read model present on active scan executions. */
export interface ActiveScanReadModel {
  profile?: string;
  launchIntentId?: string | null;
  policyVersionId?: string | null;
  guardrailVersionId?: string | null;
  runtimeId?: string | null;
  candidateCount: number;
  completedCandidates: number;
  /** M-01 coverage telemetry: skipped/attempted counts + URL-free reason breakdown. */
  skippedCandidates?: number;
  attemptedCandidates?: number;
  skippedReasonCounts?: { reason: string; count: number }[];
  /** Public id of the frozen passive discovery scan the candidates came from (L-01). */
  discoverySourceScanId?: string | null;
  approval?: {
    required: boolean;
    publicId: string | null;
    status: ActiveScanApprovalStatus | null;
    expiresAt: string | null;
  } | null;
  pausedAt?: string | null;
  capabilityVersion?: string | null;
  maxRequestsPerSecond?: number | null;
  candidateMode?: "URL" | "REQUEST";
  httpMethods?: string[];
  contentTypes?: string[];
  inputVectors?: string[];
}

export interface ScanProfile {
  id: string;
  code: ScanProfileCode;
  name: string;
  description: string | null;
  status: ScanProfileStatus;
  launchable: boolean;
  activeScanEnabled: boolean;
  authenticatedScanEnabled: boolean;
  aiTriageEnabled: boolean;
  zapPolicyName: string | null;
  config: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface ScanExecution {
  id: string;
  projectId: string;
  target: { id: string; name: string };
  scope: { id: string; name: string };
  scanProfile: { id: string; code: string; name: string };
  status: ScanExecutionStatus;
  progress: number;
  currentPhase: string | null;
  statusMessage: string | null;
  requestedBy: { id: string; displayName: string } | null;
  totalAlertsImported: number;
  findingsCount: number;
  riskSummary: Partial<Record<FindingRisk, number>> | Record<string, unknown>;
  errorCode: string | null;
  errorMessage: string | null;
  cancelRequestedAt: string | null;
  /** ZAP Spider runtime id; present on all scan responses, null before the crawl. */
  zapSpiderScanId: string | null;
  /** Discovery evidence summary; only on the scan-detail response. */
  discovery?: ScanDiscoverySummary;
  /** Present only for ACTIVE executions. */
  activeScan?: ActiveScanReadModel | null;
  authenticatedScan?: AuthenticatedScanReadModel | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DiscoverySourceCount {
  source: string;
  count: number;
}

export interface ScanDiscoverySummary {
  regularSpider: { zapScanId: string | null; urlCount: number };
  ajaxSpider: { enabled: boolean; zapScanId: string | null; urlCount: number };
  clientSpider: { enabled: boolean; urlCount: number };
  totalDiscoveredUrls: number;
  sourceCounts: DiscoverySourceCount[];
}

export interface ScanProgress {
  id: string;
  status: ScanExecutionStatus;
  progress: number;
  currentPhase: string | null;
  statusMessage: string | null;
  findingsCount: number;
  cancelRequested: boolean;
  finishedAt: string | null;
}

export interface ScanLog {
  id: string;
  level: ScanLogLevel;
  phase: ScanExecutionStatus | null;
  message: string;
  details: unknown;
  createdAt: string;
}

export interface ZapPlanSnapshot {
  id: string;
  scanExecutionId: string;
  format: string;
  yaml: string;
  checksumSha256: string;
  createdAt: string;
}

export interface DiscoveredUrl {
  id: string;
  url: string;
  normalizedUrl: string | null;
  source: string;
  inScope: boolean;
  protectedRoute: boolean | null;
  createdAt: string;
}

export interface ZapFinding {
  id: string;
  projectId: string;
  target: { id: string; name: string };
  scanExecutionId: string;
  scanMode: "PASSIVE" | "ACTIVE";
  source: "ZAP";
  title: string;
  risk: FindingRisk;
  confidence: FindingConfidence;
  status: ZapFindingStatus;
  url: string;
  /** Operator-reachable URL on the target's public host; equals `url` when unmapped. */
  displayUrl: string;
  authContext: {
    profileAttached: boolean;
    authenticated: boolean;
    authProven: boolean;
  } | null;
  protectedRoute: boolean | null;
  method: string | null;
  parameter: string | null;
  evidence: string | null;
  description: string | null;
  solution: string | null;
  reference: string | null;
  cweId: number | null;
  wascId: number | null;
  zapPluginId: string | null;
  validatedAt: string | null;
  falsePositiveAt: string | null;
  reopenedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
  /** Advisory AI triage. Null when AI is disabled, queued, or unavailable. */
  ai: FindingAiAnalysis | null;
  /** Advisory TP/FP conclusion. Separate from the analyst-owned status above. */
  aiVerdict: FindingAiVerdictSummary | null;
}

export interface FindingAiVerdictSummary {
  verdict: AiAgentVerdictValue;
  confidence: AiAgentConfidence;
  provenance: "DETERMINISTIC_HTTP_RECIPE" | "AI_AGENT";
  evidenceStatus: string | null;
  evidenceHashMatches: boolean | null;
  recipeVersion: string | null;
  decidedAt: string;
}

export type AiPriorityTier = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
export type AiEvidenceGrade = "A" | "B" | "C" | "D" | "INSUFFICIENT";
export type AiAnalysisState =
  | "PENDING"
  | "RUNNING"
  | "PARTIAL"
  | "AVAILABLE"
  | "STALE"
  | "FAILED"
  | "PURGED";

/**
 * Advisory triage attached to a finding.
 *
 * There is no true/false-positive field, and `tpFpDetermined` is always false.
 * The deterministic likelihood formula was retired after it was measured
 * against ground truth and found to order findings backwards; the agentic
 * workflow replacing it is not validated yet. The UI must say so rather than
 * render an empty verdict that reads as "clean".
 */
export interface FindingAiAnalysis {
  revision: number;
  state: AiAnalysisState;
  /** 0..100 attention ranking. Not a probability and not a truth claim. */
  score: number;
  rawScore: number;
  sourceFloor: number;
  tier: AiPriorityTier;
  evidenceGrade: AiEvidenceGrade;
  limitations: string[];
  analysedAt: string;
  tpFpDetermined: false;
}

// ─── Sprint 7 Gate G11: the agentic plane an analyst can actually read ───────
//
// Three judgements travel together on this surface and must never be conflated
// (doc 16 §8). They are typed separately here for the same reason they are
// rendered differently:
//
//   * FindingAiAnalysis   — deterministic PRIORITY. Review order. Claims no truth.
//   * AiAgentVerdict      — agentic VERDICT. Advisory, abstainable, never authoritative.
//   * AnalystDecision     — the analyst LABEL. The only authoritative disposition.

export type AiAgentVerdictValue =
  | "TRUE_POSITIVE"
  | "FALSE_POSITIVE"
  /** The evidence available could not settle the question. A real answer. */
  | "INCONCLUSIVE"
  /**
   * Not a vulnerability claim at all — a deterministic recipe confirmed a
   * purely descriptive ZAP identification (e.g. "this looks like a login
   * request"). Never directional; never produced by the reasoning loop.
   */
  | "INFORMATIONAL";

export type AiAgentConfidence = "HIGH" | "MEDIUM" | "LOW";

/**
 * The DETECTION axis — is the scanner's observation real? Separate from the
 * verdict and from impact, because detection is not impact: a Content-Security-
 * Policy header can be genuinely absent (CONFIRMED) and carry no security impact
 * on a page with no attacker-influenced inline script. `null` on v1 verdicts,
 * which never split the two.
 */
export type AiDetectionVerdict = "CONFIRMED" | "REFUTED" | "UNKNOWN";

/**
 * The IMPACT axis — given a confirmed detection, is it a vulnerability? A
 * confirmed detection that is NOT_SECURITY_RELEVANT is a false positive AS A
 * SECURITY FINDING; one whose impact NEEDS_CONTEXT is a human's call, never an
 * automatic true positive. `null` on v1 verdicts.
 */
export type AiSecurityAssessment =
  | "SECURITY_RELEVANT"
  | "NOT_SECURITY_RELEVANT"
  | "NEEDS_CONTEXT";

/**
 * One action the agent took and what it observed.
 *
 * `cited` is computed server-side per step so the UI cannot mis-render which
 * steps actually supported the conclusion — a verdict without its citations is
 * an assertion; with them it is an argument a human can check.
 */
export interface AiVerdictStep {
  stepIndex: number;
  actionKind: "CALL_TOOL" | "CONCLUDE" | "ABSTAIN";
  tool: string | null;
  reasoning: string;
  observationOk: boolean;
  observationSummary: string;
  observationErrorCode: string | null;
  latencyMs: number;
  cited: boolean;
}

/**
 * How this verdict was reached. `DETERMINISTIC_HTTP_RECIPE` and `REUSED`
 * (which only ever borrows a recipe-backed verdict — see backend
 * `VerdictReuseService`) both trace back to a deterministic recipe;
 * `AI_AGENT` is the LLM reasoning loop, still gated by the same recipe
 * (`recipeBacks`) before it can publish anything directional.
 */
export type AiVerdictProvenance =
  | "DETERMINISTIC_HTTP_RECIPE"
  | "AI_AGENT"
  | "REUSED";

/** Advisory agentic verdict with the trace it was reasoned from. */
export interface AiAgentVerdict {
  publicId: string;
  verdict: AiAgentVerdictValue;
  confidence: AiAgentConfidence;
  rationale: string;
  supportingStepIndexes: number[];
  contradictingStepIndexes: number[];
  /**
   * The two axes behind `verdict`, surfaced separately so the UI can show WHY a
   * confirmed detection is not necessarily a true positive. Both `null` on
   * v1-legacy verdicts, which never split detection from impact.
   */
  detectionVerdict: AiDetectionVerdict | null;
  securityAssessment: AiSecurityAssessment | null;
  /** NULL on a reused verdict — nothing reviewed it for THIS finding. */
  criticAccepted: boolean | null;
  criticModelCalled: boolean | null;
  criticIssues: unknown;
  guardVetoed: boolean;
  provenance: AiVerdictProvenance;
  /** The deterministic recipe's own facts backing this verdict, if any. */
  evidence?: {
    status: string | null;
    recipeVersion: string | null;
    integrityVerified: boolean;
    decision: string | null;
    reasonCodes: string[];
  } | null;
  explanationStatus: "AVAILABLE" | "PENDING" | "FAILED" | "NOT_REQUIRED";
  reuse?: {
    isReused: boolean;
    sourceCriticAccepted: boolean | null;
    reuseValidated: boolean | null;
    derivedFromFindingPublicId: string | null;
    derivedFromVerdictPublicId: string | null;
  } | null;
  run?: {
    publicId: string;
    state: string;
    stopReason: string | null;
    stepCount: number;
    modelRevision: string;
    promptVersion: string;
    registryVersion: string | null;
    guardPolicyVersion: string | null;
    criticPolicyVersion: string | null;
    startedAt: string | null;
    completedAt: string | null;
  } | null;
  trace?: AiVerdictStep[] | null;
  createdAt: string;
}

/**
 * What the LAST AI run did, whether or not it produced a verdict.
 *
 * `technicalFailure` is the field that matters: it separates "we looked and
 * could not decide" (the policy gate declined — assign an analyst) from "we
 * never got to look" (the compute service was down — restart it). Both leave
 * `verdict` null and used to be indistinguishable.
 */
export interface AiRunSummary {
  publicId: string;
  state: string;
  stopReason: string | null;
  lastError: string | null;
  pipelineVersion: string | null;
  revision: number;
  startedAt: string | null;
  completedAt: string | null;
  technicalFailure: boolean;
}

/** Where a finding stands. The detail lives in `lastRun`. */
export type FindingAnalysisState =
  /** No run has ever been recorded. */
  | "NOT_ANALYSED"
  /** A run is in flight. */
  | "IN_PROGRESS"
  /** A current verdict exists. */
  | "SETTLED"
  /** A run finished and left no verdict. `lastRun` says why. */
  | "UNSETTLED";

/**
 * The envelope `GET /findings/:id/ai-verdict` returns.
 *
 * It used to return `AiAgentVerdict | null` directly, and `null` meant three
 * different things at once: never analysed, the gate sent it to review, and the
 * last run died on an unreachable model. Reading `.verdict` off the response
 * without unwrapping renders `[object Object]`.
 */
export interface FindingAiStatus {
  analysisState: FindingAnalysisState;
  verdict: AiAgentVerdict | null;
  lastRun: AiRunSummary | null;
}

// ─── HTTP evidence — the captured bytes a deterministic recipe reasoned from ─

/** Already redacted server-side before this ever reaches the client — see
 * `GET /findings/:findingId/http-evidence`. Cookies, tokens, passwords, API
 * keys and secrets are stripped at CAPTURE time, not filtered on the way
 * out; nothing here needs (or gets) a second redaction pass in the UI. */
export interface RedactedHttpRequest {
  method: string | null;
  url: string | null;
  httpVersion: string | null;
  contentType: string | null;
  headers: Record<string, string[]>;
  body: string;
  bodyByteLength: number;
  storedBodyByteLength: number;
  bodyTruncated: boolean;
  bodySha256: string;
}

export interface RedactedHttpResponse {
  statusCode: number | null;
  reasonPhrase: string | null;
  httpVersion: string | null;
  contentType: string | null;
  headers: Record<string, string[]>;
  body: string;
  bodyByteLength: number;
  storedBodyByteLength: number;
  bodyTruncated: boolean;
  bodySha256: string;
}

export interface HttpEvidenceExchange {
  request: RedactedHttpRequest | null;
  response: RedactedHttpResponse | null;
}

/**
 * The captured, redacted HTTP evidence for one finding — baseline, negative
 * control and attacked request/response, replays, structured diffs, and the
 * recipe's own decision/reason codes/facts. `null` when nothing was
 * captured (no recipe covers this plugin, or the capture window had already
 * closed before this finding was imported) — a normal state, not an error.
 */
export interface FindingHttpEvidence {
  publicId: string;
  captureStatus: "COMPLETE" | "PARTIAL";
  source: "ZAP_ACTIVE_ALERT" | "ZAP_PASSIVE_ALERT";
  schemaVersion: string;
  recipeVersion: string;
  integrityAlgorithm: string;
  integrityHash: string;
  /** Recomputed on every read — never trusted from the row alone. */
  integrityVerified: boolean;
  capturedAt: string;
  request: {
    method: string | null;
    url: string | null;
    contentType: string | null;
    parameter: string | null;
    payload: string | null;
  };
  baseline: HttpEvidenceExchange;
  control: HttpEvidenceExchange;
  attacked: HttpEvidenceExchange;
  replays: HttpEvidenceExchange[];
  httpStatus: {
    baseline: number | null;
    attack: number | null;
    control: number | null;
  };
  replayResult: string;
  diff: {
    baselineAttack: Record<string, unknown>;
    deterministic: Record<string, unknown>;
  };
  verification: {
    decision: string | null;
    recipeId: string | null;
    reasonCodes: string[];
    facts: Record<string, unknown> | null;
  };
  /** The scanner's own flagged value, for highlighting inside the bodies below. */
  matchedValue: string | null;
}

/**
 * One concrete thing an analyst can do to agree or disagree with the verdict.
 *
 * `payload` is INERT TEXT for a person to use at their own judgement. Nothing in
 * the product sends one: there is no endpoint that accepts a check payload and
 * no client method that transmits one, and every payload that reaches here was
 * vetted server-side by a deterministic guard before it was stored.
 */
export interface AiVerificationCheck {
  title: string;
  action: string;
  /** Null when the check needs no value — reading a header does not. */
  payload: string | null;
  confirmsTruePositive: string;
  confirmsFalsePositive: string;
}

/** What the server-side guard refused, and why. */
export interface AiExplanationGuardIssue {
  code: string;
  detail: string;
  checkIndex: number | null;
}

/**
 * A model-written explanation of a verdict that is already decided.
 *
 * It explains; it does not decide. The verdict, its confidence and its provenance
 * all come from `AiAgentVerdict` and are unaffected by anything here — an
 * explanation that contradicted them is refused server-side and never arrives.
 *
 * Generated on request rather than with the verdict, because generation is
 * serialized on one GPU and most findings are never opened.
 */
export interface AiVerdictExplanation {
  publicId: string;
  summary: string;
  impact: string;
  checks: AiVerificationCheck[];
  /** Questions whose answers would settle or overturn the verdict. */
  feedbackPrompts: string[];
  caveats: string[];
  /** How many model-proposed checks the guard refused. */
  rejectedChecks: number;
  guardIssues: AiExplanationGuardIssue[];
  modelRevision: string;
  promptVersion: string;
  guardPolicyVersion: string;
  /** False once the verdict, evidence or plan it was written from has moved. */
  current: boolean;
  createdAt: string;
}

/**
 * What an analyst concluded. Deliberately NOT the AI's vocabulary: an analyst
 * can also say "real, but does not apply to us" and "I cannot decide yet".
 */
export type AnalystDecisionValue =
  | "CONFIRMED_TRUE_POSITIVE"
  | "CONFIRMED_FALSE_POSITIVE"
  | "INCONCLUSIVE"
  | "NOT_APPLICABLE"
  /** A request, not a decision. */
  | "NEEDS_MORE_EVIDENCE";

export interface AnalystDecision {
  publicId: string;
  findingPublicId: string;
  decision: AnalystDecisionValue;
  rationale: string | null;
  overrideReason: string | null;
  revision: number;
  aiVerdictAtDecision: AiAgentVerdictValue | null;
  aiConfidenceAtDecision: AiAgentConfidence | null;
  aiVerdictPublicId: string | null;
  /** NULL means "there was nothing to agree with", never "disagreed". */
  agreedWithAi: boolean | null;
  isOverride: boolean;
  analyst: { publicId: string; displayName: string | null };
  supersedesDecisionPublicId: string | null;
  supersededAt: string | null;
  isSuperseded: boolean;
  createdAt: string;
}

/** How specific a verification plan is entitled to claim to be. */
export type VerificationPlanBasis = "CLAIM_PROFILE" | "RULE_TYPE" | "GENERIC";

/**
 * One thing a human does, and what they should see if they did it.
 *
 * FOUR FIELDS. There is no command, url or payload field anywhere in the chain
 * — invariant 6 holds that Vunlera has no execution path, and an executable
 * artifact is unrepresentable rather than filtered. The UI must never render a
 * run/send/replay affordance beside these.
 */
export interface VerificationPlanStep {
  ordinal: number;
  instruction: string;
  expectation: string;
  /** The SETTLED_BY code this step serves, or "NONE". */
  settles: string;
}

export interface VerificationPlan {
  publicId: string;
  artifactType: "MANUAL_STEPS";
  basis: VerificationPlanBasis;
  templateVersion: string;
  templateCode: string;
  claimClass: string;
  settledBy: string[];
  registryVersion: string | null;
  /** Templates or registry moved since this was built. Unknown counts as stale. */
  stale: boolean;
  /** Always present; states the basis and ends with the inertness sentence. */
  notice: string;
  steps: VerificationPlanStep[];
  redactionCount: number;
  planHash: string;
  supersededAt: string | null;
  createdAt: string;
}

// ─── Reports (PDF / Word exports) ───────────────────────────────────────────
//
// camelCase, matching every other backend-wired type here. The legacy
// snake_case `Report` in `types/index.ts` belonged to the mocked page and has
// been removed — nothing should import it.

export type ReportScope = "FINDING" | "SCAN" | "PROJECT";

export type ReportStatus =
  | "QUEUED"
  | "ASSEMBLING"
  | "EXPLAINING"
  | "RENDERING"
  | "READY"
  | "FAILED"
  /** Artifacts swept by retention. The record of the export survives. */
  | "EXPIRED";

export type ReportFormat = "PDF" | "DOCX";

/** Statuses at which polling should stop. */
export const TERMINAL_REPORT_STATUSES: readonly ReportStatus[] = [
  "READY",
  "FAILED",
  "EXPIRED",
];

export interface ReportArtifact {
  id: string;
  format: ReportFormat;
  filename: string;
  byteSize: number;
  contentType: string;
  renderedAt: string;
}

/**
 * What the bounded explanation phase actually did.
 *
 * Surfaced so a user can see WHY a report has fewer explanations than findings,
 * rather than assuming the missing ones had nothing to say.
 */
export interface ReportCoverage {
  findingsIncluded: number;
  explanationsReused: number;
  explanationsGenerated: number;
  explanationsSkipped: number;
  skipReasons: Record<string, number>;
}

export interface Report {
  id: string;
  scope: ReportScope;
  title: string;
  status: ReportStatus;
  progress: number;
  currentPhase: string | null;
  statusMessage: string | null;
  errorCode: string | null;
  project: { id: string; name: string };
  scanId: string | null;
  finding: { id: string; title: string } | null;
  options: {
    includeHttpEvidence: boolean;
    includeReasoningTrace: boolean;
    includeAnalystHistory: boolean;
    generateExplanations: boolean;
    explanationBudget: number;
  };
  coverage: ReportCoverage;
  /** Only formats that have finished rendering are listed here. */
  artifacts: ReportArtifact[];
  /** Everything that was asked for, rendered or not. */
  requestedFormats: ReportFormat[];
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  expiresAt: string | null;
}

export interface GenerateReportBody {
  formats?: ReportFormat[];
  title?: string;
  includeHttpEvidence?: boolean;
  includeReasoningTrace?: boolean;
  includeAnalystHistory?: boolean;
  generateExplanations?: boolean;
  /** Capped at 50 by the backend: generation is serialized on one GPU. */
  explanationBudget?: number;
}

export interface GenerateScanReportBody extends GenerateReportBody {
  riskAtLeast?: FindingRisk;
  statuses?: ZapFindingStatus[];
}

export interface GenerateProjectReportBody extends GenerateScanReportBody {
  scanIds?: string[];
  from?: string;
  to?: string;
}

export interface ListReportsParams {
  projectId?: string;
  scope?: ReportScope;
  status?: ReportStatus;
  page?: number;
  limit?: number;
}

// ─── System settings (admin) ─────────────────────────────────────────────────

/** Runtime, admin-editable platform settings. The ZAP API key is never returned
 * — only whether one is configured. */
export interface SystemSettings {
  ai: {
    /** Whether a completed scan automatically triggers AI analysis. */
    autoAnalysisAfterScan: boolean;
    /** True when the value is an explicit override rather than the env default. */
    overridden: boolean;
  };
  zap: {
    baseUrl: string | null;
    apiKeyConfigured: boolean;
    overrides: { baseUrl: boolean; apiKey: boolean };
  };
}

/** Result of a real ZAP reachability check. */
export interface ZapTestResult {
  connected: boolean;
  version?: string;
  message: string;
}
