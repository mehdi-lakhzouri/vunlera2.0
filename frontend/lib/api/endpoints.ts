import { api, apiBlob } from "./client";
import type {
  GenerateProjectReportBody,
  GenerateReportBody,
  GenerateScanReportBody,
  ListReportsParams,
  Report,
  ReportFormat,
  AllowedHostInput,
  HealthCheckResult,
  Scope,
  ScopeMatchType,
  ScopeRule,
  ScopeRuleType,
  ScopeStatus,
  ScanExecution,
  ScanExecutionStatus,
  ScanLog,
  ScanLogLevel,
  ScanProfile,
  Target,
  TargetEnvironment,
  TargetHealthStatus,
  TargetStatus,
  TargetType,
  ValidationRun,
  ValidationStatus,
  ZapFinding,
  ZapFindingStatus,
  ZapConnectivity,
  ZapPlanSnapshot,
  FindingAiStatus,
  AiVerdictExplanation,
  FindingHttpEvidence,
  AnalystDecision,
  AnalystDecisionValue,
  VerificationPlan,
  ScanProgress,
  ZapHealth,
  DiscoveredUrl,
  FindingConfidence,
  FindingRisk,
  AdminUserDetail,
  AdminUserListItem,
  AppNotification,
  AuditLogDetail,
  AuditLogListItem,
  ActiveScanApproval,
  ActiveScanDiscoverySource,
  ActiveScanGuardrail,
  ActiveScanGuardrailDetail,
  ActiveScanLaunchIntent,
  ActiveScanPolicy,
  ActiveScanPolicyCatalogSyncResult,
  ActiveScanPolicyDetail,
  ActiveScanPolicySource,
  ActiveScanPolicyStatus,
  ActiveScanPolicyVersion,
  ActiveScanPolicyVersionDiff,
  AddAuthProfileVersionRequest,
  AuthProfile,
  AuthProfileLiveVerifyResult,
  CreateAuthProfileRequest,
  AuthUser,
  BulkInviteEntry,
  BulkInviteResult,
  CreateActiveScanApprovalRequest,
  CreateActiveScanLaunchIntentRequest,
  ImportOpenApiRequest,
  ImportOpenApiResult,
  CreateScanExecutionRequest,
  DecideActiveScanApprovalRequest,
  DashboardStats,
  Invitation,
  InvitationStatus,
  MyProfile,
  MyProjectRole,
  PaginationMeta,
  ProjectActivity,
  ProjectDetail,
  ProjectListItem,
  ProjectMember,
  ProjectMemberRole,
  ProjectMemberStatus,
  ProjectPriority,
  ProjectStatus,
  ProjectVisibility,
  ScanProfileConfig,
  PassiveScanner,
  UserRole,
  UserStatus,
  UpdateActiveScanPolicyDraftRequest,
  SystemSettings,
  ZapTestResult,
} from "./types";

// ─── Dashboard ───────────────────────────────────────────────────────────────
export const dashboardApi = {
  stats: () => api<DashboardStats>("/dashboard/stats"),
};

// ─── Auth ────────────────────────────────────────────────────────────────────
export const authApi = {
  login: (email: string, password: string) =>
    api<{ accessToken: string; user: AuthUser }>("/auth/login", {
      method: "POST",
      body: { email, password },
      skipRefresh: true,
    }),
  me: () => api<AuthUser>("/auth/me"),
  logout: () => api<{ message: string }>("/auth/logout", { method: "POST" }),
  forgotPassword: (email: string) =>
    api<{ message: string }>("/auth/forgot-password", {
      method: "POST",
      body: { email },
      skipRefresh: true,
    }),
  verifyResetToken: (token: string) =>
    api<{ email: string; expiresAt: string }>(
      `/auth/reset-password/verify?token=${encodeURIComponent(token)}`,
      { skipRefresh: true },
    ),
  resetPassword: (token: string, newPassword: string) =>
    api<{ message: string }>("/auth/reset-password", {
      method: "POST",
      body: { token, newPassword },
      skipRefresh: true,
    }),
  changePassword: (body: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) =>
    api<{ accessToken: string; user: AuthUser }>("/auth/change-password", {
      method: "POST",
      body,
    }),
};

// ─── Profile ──────────────────────────────────────────────────────────────────
export const profileApi = {
  get: () => api<MyProfile>("/profile/me"),
  update: (body: Partial<MyProfile>) =>
    api<MyProfile & { profileCompleted: boolean; updatedAt: string }>(
      "/profile/me",
      {
        method: "PATCH",
        body,
      },
    ),
  uploadAvatar: (file: File) => {
    const fd = new FormData();
    fd.append("avatar", file);
    return api<{ avatarUrl: string; updatedAt: string }>("/profile/me/avatar", {
      method: "POST",
      formData: fd,
    });
  },
  requestEmailChange: (newEmail: string, currentPassword: string) =>
    api<{ message: string }>("/profile/email-change/request", {
      method: "POST",
      body: { newEmail, currentPassword },
    }),
  confirmEmailChange: (token: string) =>
    api<{ message: string }>("/profile/email-change/confirm", {
      method: "POST",
      body: { token },
      skipRefresh: true,
    }),
};

// ─── Invitations ──────────────────────────────────────────────────────────────
export interface ListInvitationsParams {
  search?: string;
  role?: UserRole;
  status?: InvitationStatus;
  page?: number;
  limit?: number;
  sortBy?: "createdAt" | "email" | "role" | "status";
  sortOrder?: "asc" | "desc";
}

export const invitationsApi = {
  list: (params: ListInvitationsParams = {}) =>
    api<Invitation[]>(`/invitations${toQuery(params)}`) as Promise<{
      data: Invitation[];
      pagination?: PaginationMeta;
    }>,
  create: (email: string, role: UserRole) =>
    api<Invitation>("/invitations", { method: "POST", body: { email, role } }),
  bulkCreate: (entries: BulkInviteEntry[]) =>
    api<BulkInviteResult>("/invitations/bulk", {
      method: "POST",
      body: { entries },
    }),
  revoke: (publicId: string, reason?: string) =>
    api<{ id: string; status: InvitationStatus; revokedAt: string }>(
      `/invitations/${publicId}/revoke`,
      { method: "POST", body: { reason } },
    ),
  resend: (publicId: string) =>
    api<{ resent: true }>(`/invitations/${publicId}/resend`, {
      method: "POST",
    }),
};

// ─── Admin users ──────────────────────────────────────────────────────────────
export interface ListUsersParams {
  search?: string;
  role?: UserRole;
  status?: UserStatus;
  page?: number;
  limit?: number;
  sortBy?: "createdAt" | "email" | "role" | "status";
  sortOrder?: "asc" | "desc";
}

function toQuery(params: object): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export const adminUsersApi = {
  list: (params: ListUsersParams = {}) =>
    api<AdminUserListItem[]>(`/users${toQuery(params)}`) as Promise<{
      data: AdminUserListItem[];
      pagination?: PaginationMeta;
    }>,
  detail: (id: string) => api<AdminUserDetail>(`/users/${id}`),
  setStatus: (id: string, status: UserStatus, reason?: string) =>
    api<{ id: string; status: UserStatus; updatedAt: string }>(
      `/users/${id}/status`,
      { method: "PATCH", body: { status, reason } },
    ),
  remove: (id: string) =>
    api<{ id: string; status: UserStatus; deletedAt: string }>(`/users/${id}`, {
      method: "DELETE",
    }),
  hardDelete: (id: string) =>
    api<{ id: string; email: string; deleted: true }>(`/users/${id}/forever`, {
      method: "DELETE",
    }),
};

// ─── Audit logs ───────────────────────────────────────────────────────────────
export interface ListAuditLogsParams {
  action?: string;
  resourceType?: string;
  actorUserId?: string;
  targetUserId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
  sortBy?: "createdAt" | "action" | "resourceType";
  sortOrder?: "asc" | "desc";
}

export const auditLogsApi = {
  list: (params: ListAuditLogsParams = {}) =>
    api<AuditLogListItem[]>(`/audit-logs${toQuery(params)}`) as Promise<{
      data: AuditLogListItem[];
      pagination?: PaginationMeta;
    }>,
  detail: (id: string) => api<AuditLogDetail>(`/audit-logs/${id}`),
};

// ─── Projects ─────────────────────────────────────────────────────────────────
export interface ListProjectsParams {
  search?: string;
  status?: ProjectStatus;
  visibility?: ProjectVisibility;
  priority?: ProjectPriority;
  page?: number;
  limit?: number;
  sortBy?: "createdAt" | "updatedAt" | "name" | "priority" | "status";
  sortOrder?: "asc" | "desc";
}

export interface CreateProjectBody {
  name: string;
  description?: string;
  visibility: ProjectVisibility;
  priority: ProjectPriority;
  status?: "DRAFT" | "ACTIVE";
}

export interface UpdateProjectBody {
  name?: string;
  description?: string;
  priority?: ProjectPriority;
  visibility?: ProjectVisibility;
}

export interface ListMembersParams {
  status?: ProjectMemberStatus;
  role?: ProjectMemberRole;
  page?: number;
  limit?: number;
}

export const projectsApi = {
  list: (params: ListProjectsParams = {}) =>
    api<ProjectListItem[]>(`/projects${toQuery(params)}`) as Promise<{
      data: ProjectListItem[];
      pagination?: PaginationMeta;
    }>,
  detail: (id: string) => api<ProjectDetail>(`/projects/${id}`),
  create: (body: CreateProjectBody) =>
    api<ProjectDetail>("/projects", { method: "POST", body }),
  update: (id: string, body: UpdateProjectBody) =>
    api<ProjectDetail>(`/projects/${id}`, { method: "PATCH", body }),
  remove: (id: string) =>
    api<{ id: string; status: ProjectStatus; deletedAt: string }>(
      `/projects/${id}`,
      { method: "DELETE" },
    ),
  archive: (id: string) =>
    api<{ id: string; status: ProjectStatus; archivedAt: string }>(
      `/projects/${id}/archive`,
      { method: "POST" },
    ),
  restore: (id: string) =>
    api<{ id: string; status: ProjectStatus; restoredAt: string }>(
      `/projects/${id}/restore`,
      { method: "POST" },
    ),
  setVisibility: (id: string, visibility: ProjectVisibility) =>
    api<{ id: string; visibility: ProjectVisibility; updatedAt: string }>(
      `/projects/${id}/visibility`,
      { method: "PATCH", body: { visibility } },
    ),
  activity: (
    id: string,
    params: { action?: string; page?: number; limit?: number } = {},
  ) =>
    api<ProjectActivity[]>(
      `/projects/${id}/activity${toQuery(params)}`,
    ) as Promise<{
      data: ProjectActivity[];
      pagination?: PaginationMeta;
    }>,
  members: {
    list: (id: string, params: ListMembersParams = {}) =>
      api<ProjectMember[]>(
        `/projects/${id}/members${toQuery(params)}`,
      ) as Promise<{
        data: ProjectMember[];
        pagination?: PaginationMeta;
      }>,
    myRole: (id: string) => api<MyProjectRole>(`/projects/${id}/members/me`),
    add: (id: string, userId: string, role: ProjectMemberRole) =>
      api<ProjectMember>(`/projects/${id}/members`, {
        method: "POST",
        body: { userId, role },
      }),
    bulkAdd: (
      id: string,
      members: { userId: string; role: ProjectMemberRole }[],
    ) =>
      api<{ count: number; members: ProjectMember[] }>(
        `/projects/${id}/members/bulk`,
        { method: "POST", body: { members } },
      ),
    updateRole: (id: string, memberId: string, role: ProjectMemberRole) =>
      api<ProjectMember>(`/projects/${id}/members/${memberId}/role`, {
        method: "PATCH",
        body: { role },
      }),
    remove: (id: string, memberId: string) =>
      api<{ id: string; status: ProjectMemberStatus; removedAt: string }>(
        `/projects/${id}/members/${memberId}`,
        { method: "DELETE" },
      ),
  },
};

// ─── Notifications ────────────────────────────────────────────────────────────
export interface ListNotificationsParams {
  isRead?: boolean;
  type?: string;
  page?: number;
  limit?: number;
}

export const notificationsApi = {
  list: (params: ListNotificationsParams = {}) =>
    api<AppNotification[]>(`/notifications${toQuery(params)}`) as Promise<{
      data: AppNotification[];
      pagination?: PaginationMeta;
    }>,
  unreadCount: () => api<{ count: number }>("/notifications/unread-count"),
  markRead: (id: string) =>
    api<{ id: string; isRead: boolean; readAt: string }>(
      `/notifications/${id}/read`,
      { method: "PATCH" },
    ),
  markAllRead: () =>
    api<{ updatedCount: number }>("/notifications/read-all", {
      method: "PATCH",
    }),
  remove: (id: string) =>
    api<{ id: string; deleted: true }>(`/notifications/${id}`, {
      method: "DELETE",
    }),
};

// ─── Targets ──────────────────────────────────────────────────────────────────
export interface ListTargetsParams {
  search?: string;
  status?: TargetStatus;
  type?: TargetType;
  environment?: TargetEnvironment;
  healthStatus?: TargetHealthStatus;
  page?: number;
  limit?: number;
  sortBy?:
    | "createdAt"
    | "updatedAt"
    | "name"
    | "status"
    | "environment"
    | "lastHealthCheckedAt";
  sortOrder?: "asc" | "desc";
}

export interface CreateTargetBody {
  name: string;
  description?: string;
  type: TargetType;
  environment?: TargetEnvironment;
  publicBaseUrl: string;
  zapTargetUrl?: string;
  allowedHosts: AllowedHostInput[];
}

export type UpdateTargetBody = Partial<Omit<CreateTargetBody, "type">>;

export const targetsApi = {
  list: (projectId: string, params: ListTargetsParams = {}) =>
    api<Target[]>(
      `/projects/${projectId}/targets${toQuery(params)}`,
    ) as Promise<{ data: Target[]; pagination?: PaginationMeta }>,
  detail: (id: string) => api<Target>(`/targets/${id}`),
  create: (projectId: string, body: CreateTargetBody) =>
    api<Target>(`/projects/${projectId}/targets`, { method: "POST", body }),
  update: (id: string, body: UpdateTargetBody) =>
    api<Target>(`/targets/${id}`, { method: "PATCH", body }),
  archive: (id: string) =>
    api<{ id: string; status: TargetStatus; archivedAt: string }>(
      `/targets/${id}/archive`,
      { method: "POST" },
    ),
  restore: (id: string) =>
    api<{ id: string; status: TargetStatus; archivedAt: null }>(
      `/targets/${id}/restore`,
      { method: "POST" },
    ),
  remove: (id: string) =>
    api<{ id: string; status: TargetStatus; deletedAt: string }>(
      `/targets/${id}`,
      { method: "DELETE" },
    ),
  healthCheck: (id: string) =>
    api<HealthCheckResult>(`/targets/${id}/health-check`, { method: "POST" }),
  zapConnectivityCheck: (id: string) =>
    api<ZapConnectivity>(`/targets/${id}/zap-connectivity-check`, {
      method: "POST",
    }),
};

// ─── Scopes ───────────────────────────────────────────────────────────────────
export interface ListScopesParams {
  search?: string;
  status?: ScopeStatus;
  validationStatus?: ValidationStatus;
  page?: number;
  limit?: number;
  sortBy?: "createdAt" | "updatedAt" | "name" | "status" | "lastValidatedAt";
  sortOrder?: "asc" | "desc";
}

export interface ScopeRuleInput {
  type: ScopeRuleType;
  matchType: ScopeMatchType;
  pattern: string;
  description?: string;
  enabled?: boolean;
  sortOrder?: number;
}

export const scopesApi = {
  list: (targetId: string, params: ListScopesParams = {}) =>
    api<Scope[]>(`/targets/${targetId}/scopes${toQuery(params)}`) as Promise<{
      data: Scope[];
      pagination?: PaginationMeta;
    }>,
  detail: (id: string) => api<Scope>(`/scopes/${id}`),
  create: (
    targetId: string,
    body: { name: string; description?: string; rules?: ScopeRuleInput[] },
  ) => api<Scope>(`/targets/${targetId}/scopes`, { method: "POST", body }),
  update: (id: string, body: { name?: string; description?: string }) =>
    api<Scope>(`/scopes/${id}`, { method: "PATCH", body }),
  archive: (id: string) =>
    api<{ id: string; status: ScopeStatus; archivedAt: string }>(
      `/scopes/${id}/archive`,
      { method: "POST" },
    ),
  validate: (id: string) =>
    api<ValidationRun>(`/scopes/${id}/validate`, { method: "POST" }),
  activate: (id: string, acceptWarnings: boolean) =>
    api<{
      id: string;
      status: ScopeStatus;
      activatedAt: string;
      warningsAccepted: boolean;
    }>(`/scopes/${id}/activate`, {
      method: "POST",
      body: { acceptWarnings },
    }),
  addRule: (scopeId: string, body: ScopeRuleInput) =>
    api<ScopeRule>(`/scopes/${scopeId}/rules`, { method: "POST", body }),
  updateRule: (
    scopeId: string,
    ruleId: string,
    body: Partial<ScopeRuleInput>,
  ) =>
    api<ScopeRule>(`/scopes/${scopeId}/rules/${ruleId}`, {
      method: "PATCH",
      body,
    }),
  removeRule: (scopeId: string, ruleId: string) =>
    api<{ id: string; deletedAt: string }>(
      `/scopes/${scopeId}/rules/${ruleId}`,
      { method: "DELETE" },
    ),
};

// ─── ZAP integration ──────────────────────────────────────────────────────────
export const zapApi = {
  health: () => api<ZapHealth>("/integrations/zap/health"),
  version: () => api<ZapHealth>("/integrations/zap/version"),
  status: () => api<ZapHealth>("/integrations/zap/status"),
};

// ─── Auth profiles ───────────────────────────────────────────────────────────
export const authProfilesApi = {
  list: (params: { targetId?: string; status?: string } = {}) =>
    api<AuthProfile[]>(`/auth-profiles${toQuery(params)}`) as Promise<{
      data: AuthProfile[];
      pagination?: PaginationMeta;
    }>,
  detail: (profileId: string) =>
    api<AuthProfile>(`/auth-profiles/${profileId}`),
  create: (body: CreateAuthProfileRequest) =>
    api<AuthProfile>("/auth-profiles", { method: "POST", body }),
  addVersion: (profileId: string, body: AddAuthProfileVersionRequest) =>
    api<AuthProfile>(`/auth-profiles/${profileId}/versions`, {
      method: "POST",
      body,
    }),
  /** Overwrites a DRAFT version's config in place (409 if not a draft). */
  updateDraft: (versionId: string, body: AddAuthProfileVersionRequest) =>
    api<AuthProfile>(`/auth-profiles/versions/${versionId}`, {
      method: "PATCH",
      body,
    }),
  publish: (versionId: string) =>
    api<AuthProfile>(`/auth-profiles/versions/${versionId}/publish`, {
      method: "POST",
    }),
  /** Soft delete / deactivate — the profile stops being selectable for new scans. */
  archive: (profileId: string) =>
    api<AuthProfile>(`/auth-profiles/${profileId}/archive`, {
      method: "POST",
    }),
  liveVerify: (
    versionId: string,
    body: { targetId: string; scopeId: string },
  ) =>
    api<AuthProfileLiveVerifyResult>(
      `/auth-profiles/versions/${versionId}/live-verify`,
      { method: "POST", body },
    ),
};

// ─── Sprint 4: scan profiles, executions & findings ─────────────────────────
export interface ListScanProfilesParams {
  status?: "ACTIVE" | "ARCHIVED";
  /** Backend query param name; only ACTIVE PASSIVE_SAFE_SCAN profiles when true. */
  launchable?: boolean;
}

export const scanProfilesApi = {
  list: (params: ListScanProfilesParams = {}) =>
    api<ScanProfile[]>(`/scan-profiles${toQuery(params)}`),
  detail: (id: string) => api<ScanProfile>(`/scan-profiles/${id}`),
  /** Effective default config + override boundaries + locked safety invariants. */
  config: (id: string) => api<ScanProfileConfig>(`/scan-profiles/${id}/config`),
  /** Live ZAP passive scanner rules for the override picker. */
  passiveScanners: () =>
    api<PassiveScanner[]>(`/scan-profiles/passive-scanners`),
};

export interface ListScanExecutionsParams {
  projectId?: string;
  targetId?: string;
  status?: ScanExecutionStatus;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
  sortBy?: "queuedAt" | "startedAt" | "finishedAt" | "status" | "progress";
  sortOrder?: "asc" | "desc";
}

export interface ListScanLogsParams {
  level?: ScanLogLevel;
  phase?: ScanExecutionStatus;
  page?: number;
  limit?: number;
  sortOrder?: "asc" | "desc";
}

export interface ListDiscoveredUrlsParams {
  inScope?: boolean;
  source?: string;
  search?: string;
  page?: number;
  limit?: number;
  sortOrder?: "asc" | "desc";
}

export const scanExecutionsApi = {
  list: (params: ListScanExecutionsParams = {}) =>
    api<ScanExecution[]>(`/scan-executions${toQuery(params)}`) as Promise<{
      data: ScanExecution[];
      pagination?: PaginationMeta;
    }>,
  listForTarget: (targetId: string, params: ListScanExecutionsParams = {}) =>
    api<ScanExecution[]>(
      `/targets/${targetId}/scan-executions${toQuery(params)}`,
    ) as Promise<{ data: ScanExecution[]; pagination?: PaginationMeta }>,
  detail: (id: string) => api<ScanExecution>(`/scan-executions/${id}`),
  create: (body: CreateScanExecutionRequest) =>
    api<ScanExecution>("/scan-executions", { method: "POST", body }),
  progress: (id: string) =>
    api<ScanProgress>(`/scan-executions/${id}/progress`),
  logs: (id: string, params: ListScanLogsParams = {}) =>
    api<ScanLog[]>(
      `/scan-executions/${id}/logs${toQuery(params)}`,
    ) as Promise<{ data: ScanLog[]; pagination?: PaginationMeta }>,
  discoveredUrls: (id: string, params: ListDiscoveredUrlsParams = {}) =>
    api<DiscoveredUrl[]>(
      `/scan-executions/${id}/discovered-urls${toQuery(params)}`,
    ) as Promise<{ data: DiscoveredUrl[]; pagination?: PaginationMeta }>,
  cancel: (id: string) =>
    api<{ id: string; status: ScanExecutionStatus; cancelRequestedAt: string }>(
      `/scan-executions/${id}/cancel`,
      { method: "POST" },
    ),
  pause: (id: string) =>
    api<{ id: string; status: ScanExecutionStatus; pauseRequestedAt: string }>(
      `/scan-executions/${id}/pause`,
      { method: "POST" },
    ),
  resume: (id: string) =>
    api<{ id: string; status: ScanExecutionStatus; resumeRequestedAt: string }>(
      `/scan-executions/${id}/resume`,
      { method: "POST" },
    ),
  zapPlan: (id: string) =>
    api<ZapPlanSnapshot>(`/scan-executions/${id}/zap-plan`),
  findings: (id: string, params: ListFindingsParams = {}) =>
    api<ZapFinding[]>(
      `/scan-executions/${id}/findings${toQuery(params)}`,
    ) as Promise<{ data: ZapFinding[]; pagination?: PaginationMeta }>,
};

export const activeScanApprovalsApi = {
  list: (params: { status?: string; targetId?: string } = {}) =>
    api<ActiveScanApproval[]>(
      `/active-scan-approvals${toQuery(params)}`,
    ) as Promise<{ data: ActiveScanApproval[]; pagination?: PaginationMeta }>,
  detail: (id: string) =>
    api<ActiveScanApproval>(`/active-scan-approvals/${id}`),
  create: (body: CreateActiveScanApprovalRequest) =>
    api<ActiveScanApproval>("/active-scan-approvals", {
      method: "POST",
      body,
    }),
  approve: (id: string, body: DecideActiveScanApprovalRequest = {}) =>
    api<ActiveScanApproval>(`/active-scan-approvals/${id}/approve`, {
      method: "POST",
      body,
    }),
  reject: (id: string, body: DecideActiveScanApprovalRequest = {}) =>
    api<ActiveScanApproval>(`/active-scan-approvals/${id}/reject`, {
      method: "POST",
      body,
    }),
  revoke: (id: string, body: DecideActiveScanApprovalRequest = {}) =>
    api<ActiveScanApproval>(`/active-scan-approvals/${id}/revoke`, {
      method: "POST",
      body,
    }),
};

export const activeScanPoliciesApi = {
  list: (
    params: {
      source?: ActiveScanPolicySource;
      status?: ActiveScanPolicyStatus;
    } = {},
  ) =>
    api<ActiveScanPolicy[]>(
      `/active-scan/policies${toQuery(params)}`,
    ) as Promise<{
      data: ActiveScanPolicy[];
      pagination?: PaginationMeta;
    }>,
  detail: (id: string) =>
    api<ActiveScanPolicyDetail>(`/active-scan/policies/${id}`),
  sync: () =>
    api<ActiveScanPolicyCatalogSyncResult>("/active-scan/policies/sync", {
      method: "POST",
    }),
  clone: (id: string, body: { displayName: string; description?: string }) =>
    api<ActiveScanPolicyDetail>(`/active-scan/policies/${id}/clone`, {
      method: "POST",
      body,
    }),
  createDraft: (id: string) =>
    api<ActiveScanPolicyDetail>(`/active-scan/policies/${id}/drafts`, {
      method: "POST",
    }),
  updateMetadata: (
    id: string,
    body: { displayName?: string; description?: string },
  ) =>
    api<ActiveScanPolicyDetail>(`/active-scan/policies/${id}`, {
      method: "PATCH",
      body,
    }),
  updateDraft: (id: string, body: UpdateActiveScanPolicyDraftRequest) =>
    api<ActiveScanPolicyVersion>(`/active-scan/policies/versions/${id}`, {
      method: "PATCH",
      body,
    }),
  publish: (id: string) =>
    api<ActiveScanPolicyDetail>(
      `/active-scan/policies/versions/${id}/publish`,
      { method: "POST" },
    ),
  /** Diff a version against the current published version (or an explicit one). */
  diff: (versionId: string, against?: string) =>
    api<ActiveScanPolicyVersionDiff>(
      `/active-scan/policies/versions/${versionId}/diff${
        against ? `?against=${encodeURIComponent(against)}` : ""
      }`,
    ),
  /** Restore a prior version as a new immutable published version. */
  rollback: (versionId: string) =>
    api<ActiveScanPolicyDetail>(
      `/active-scan/policies/versions/${versionId}/rollback`,
      { method: "POST" },
    ),
  archive: (id: string) =>
    api<ActiveScanPolicyDetail>(`/active-scan/policies/${id}/archive`, {
      method: "POST",
    }),
};

export const activeScanGuardrailsApi = {
  list: (
    params: {
      status?: "ACTIVE" | "ARCHIVED";
      policyFamily?: string;
      environment?: TargetEnvironment;
    } = {},
  ) =>
    api<ActiveScanGuardrail[]>(
      `/active-scan/guardrails${toQuery(params)}`,
    ) as Promise<{
      data: ActiveScanGuardrail[];
      pagination?: PaginationMeta;
    }>,
  detail: (id: string) =>
    api<ActiveScanGuardrailDetail>(`/active-scan/guardrails/${id}`),
};

export const activeScanImportsApi = {
  importOpenApi: (body: ImportOpenApiRequest) =>
    api<ImportOpenApiResult>("/active-scan/imports/openapi", {
      method: "POST",
      body,
    }),
};

/** Immutable preview plus release-gated one-time execution. */
export const activeScanLaunchIntentsApi = {
  discoverySources: (params: { targetId: string; scopeId: string }) =>
    api<ActiveScanDiscoverySource[]>(
      `/active-scan/launch-intents/discovery-sources${toQuery(params)}`,
    ),
  create: (body: CreateActiveScanLaunchIntentRequest) =>
    api<ActiveScanLaunchIntent>("/active-scan/launch-intents", {
      method: "POST",
      body,
    }),
  detail: (id: string) =>
    api<ActiveScanLaunchIntent>(`/active-scan/launch-intents/${id}`),
  execute: (id: string, body: { approvalId?: string } = {}) =>
    api<ScanExecution>(`/active-scan/launch-intents/${id}/execute`, {
      method: "POST",
      body,
    }),
};

export interface ListFindingsParams {
  search?: string;
  projectId?: string;
  targetId?: string;
  scanId?: string;
  risk?: FindingRisk;
  confidence?: FindingConfidence;
  status?: ZapFindingStatus;
  aiVerdict?:
    | "TRUE_POSITIVE"
    | "FALSE_POSITIVE"
    | "INCONCLUSIVE"
    | "NO_VERDICT";
  page?: number;
  limit?: number;
  sortBy?: "createdAt" | "risk" | "status" | "title";
  sortOrder?: "asc" | "desc";
}

export const findingsApi = {
  list: (params: ListFindingsParams = {}) =>
    api<ZapFinding[]>(`/findings${toQuery(params)}`) as Promise<{
      data: ZapFinding[];
      pagination?: PaginationMeta;
    }>,
  detail: (id: string) => api<ZapFinding>(`/findings/${id}`),
  validate: (projectId: string, id: string, reason: string) =>
    api<ZapFinding>(`/projects/${projectId}/findings/${id}/validate`, {
      method: "POST",
      body: { reason },
    }),
  markFalsePositive: (projectId: string, id: string, reason: string) =>
    api<ZapFinding>(
      `/projects/${projectId}/findings/${id}/mark-false-positive`,
      { method: "POST", body: { reason } },
    ),
  reopen: (projectId: string, id: string, reason: string) =>
    api<ZapFinding>(`/projects/${projectId}/findings/${id}/reopen`, {
      method: "POST",
      body: { reason },
    }),
};

// ─── Sprint 7 Gate G11: the agentic plane, read by an analyst ────────────────
//
// Reads are flat; the two writes are nested under /projects/:projectId, exactly
// as the backend controllers define them. Nothing here talks to FastAPI, Ollama
// or Qdrant — the browser only ever talks to NestJS.

export interface SubmitAnalystDecisionBody {
  decision: AnalystDecisionValue;
  rationale?: string | null;
  overrideReason?: string | null;
  /**
   * The decision this one replaces. Required once a live decision exists: it is
   * optimistic concurrency, so two analysts who both loaded the same finding
   * cannot silently overwrite each other.
   */
  supersedesDecisionId?: string | null;
  idempotencyKey?: string | null;
}

export const aiVerdictApi = {
  /**
   * The finding's AI status: the current verdict (null while the queue has not
   * reached it, or when the pipeline declined to settle it) PLUS the last run.
   *
   * An envelope, not a bare verdict. `analysisState` and `lastRun` are what
   * distinguish "not analysed yet" from "analysed, needs a human" from "the last
   * attempt failed technically" — three states the previous bare-`null`
   * response collapsed into one.
   */
  get: (findingId: string) =>
    api<FindingAiStatus>(`/findings/${findingId}/ai-verdict`),

  /**
   * The stored explanation, or null when none has been written yet.
   *
   * A pure read: it never calls the model, so loading the page cannot queue GPU
   * work. Loaded alongside the verdict for the same reason the plan is.
   */
  explanation: (findingId: string) =>
    api<AiVerdictExplanation | null>(
      `/findings/${findingId}/ai-verdict/explanation`,
    ),

  /**
   * Asks for the explanation to be written, and returns it.
   *
   * Idempotent while the verdict, evidence, plan, prompt and guard versions all
   * hold: an existing current explanation is returned unchanged rather than
   * regenerated. Returns null when the AI plane is off, the compute service is
   * unreachable, or the model declined because the recorded facts were too thin
   * to build a check from — all normal states, none of them errors.
   */
  explain: (findingId: string) =>
    api<AiVerdictExplanation | null>(
      `/findings/${findingId}/ai-verdict/explanation`,
      { method: "POST" },
    ),

  /**
   * The captured, redacted HTTP evidence a deterministic recipe reasoned
   * from. Null when nothing was captured for this finding — a normal state,
   * not an error (no recipe covers the plugin, or the capture window had
   * already closed). Every byte in the response was already redacted
   * server-side before it left the backend.
   */
  httpEvidence: (findingId: string) =>
    api<FindingHttpEvidence | null>(`/findings/${findingId}/http-evidence`),
};

export const analystDecisionsApi = {
  history: (findingId: string) =>
    api<AnalystDecision[]>(`/findings/${findingId}/ai-decisions`),
  latest: (findingId: string) =>
    api<AnalystDecision | null>(`/findings/${findingId}/ai-decisions/latest`),
  /** Create AND supersede: one endpoint, because the rationale rules are one rule. */
  submit: (
    projectId: string,
    findingId: string,
    body: SubmitAnalystDecisionBody,
  ) =>
    api<AnalystDecision>(
      `/projects/${projectId}/findings/${findingId}/ai-decisions`,
      { method: "POST", body },
    ),
};

export const verificationPlanApi = {
  get: (findingId: string) =>
    api<VerificationPlan | null>(`/findings/${findingId}/verification-plan`),
  history: (findingId: string) =>
    api<VerificationPlan[]>(`/findings/${findingId}/verification-plans`),
  /**
   * Rebuilds from today's templates and registry. A WRITE: it supersedes a plan
   * a colleague may already be following, which is why it needs review access
   * and why a stale plan is never regenerated silently on read.
   */
  regenerate: (projectId: string, findingId: string) =>
    api<VerificationPlan>(
      `/projects/${projectId}/findings/${findingId}/verification-plan`,
      { method: "POST" },
    ),
};

// ─── Reports (PDF / Word exports) ───────────────────────────────────────────

export const reportsApi = {
  /**
   * All three return 202 with a QUEUED report. The file does not exist yet —
   * poll `detail` until the status is terminal.
   */
  generateForFinding: (
    projectId: string,
    findingId: string,
    body: GenerateReportBody = {},
  ) =>
    api<Report>(`/projects/${projectId}/findings/${findingId}/reports`, {
      method: "POST",
      body,
    }),

  generateForScan: (
    projectId: string,
    scanId: string,
    body: GenerateScanReportBody = {},
  ) =>
    api<Report>(`/projects/${projectId}/scan-executions/${scanId}/reports`, {
      method: "POST",
      body,
    }),

  generateForProject: (
    projectId: string,
    body: GenerateProjectReportBody = {},
  ) =>
    api<Report>(`/projects/${projectId}/reports`, { method: "POST", body }),

  list: (params: ListReportsParams = {}) =>
    api<Report[]>(`/reports${toQuery(params)}`) as Promise<{
      data: Report[];
      pagination?: PaginationMeta;
    }>,

  /** Also the polling endpoint: a report row carries status and progress. */
  detail: (id: string) => api<Report>(`/reports/${id}`),

  /**
   * Binary. Uses `apiBlob`, not `api` — and cannot be a plain link, because the
   * access token lives in memory rather than in a cookie, so an ordinary
   * navigation would arrive unauthenticated.
   */
  download: (id: string, format: ReportFormat) =>
    apiBlob(`/reports/${id}/download/${format}`),

  remove: (id: string) => api<void>(`/reports/${id}`, { method: "DELETE" }),
};

// ─── System settings (admin) ─────────────────────────────────────────────────

export const systemSettingsApi = {
  get: () => api<SystemSettings>("/system-settings"),
  updateAi: (autoAnalysisAfterScan: boolean) =>
    api<SystemSettings>("/system-settings/ai", {
      method: "PUT",
      body: { autoAnalysisAfterScan },
    }),
  /** Omit a field to leave it unchanged; send apiKey:"" to clear the override. */
  updateZap: (body: { baseUrl?: string; apiKey?: string }) =>
    api<SystemSettings>("/system-settings/zap", { method: "PUT", body }),
  /** Omit fields to test the stored config, or pass values to probe before saving. */
  testZap: (body: { baseUrl?: string; apiKey?: string }) =>
    api<ZapTestResult>("/system-settings/zap/test-connection", {
      method: "POST",
      body,
    }),
};
