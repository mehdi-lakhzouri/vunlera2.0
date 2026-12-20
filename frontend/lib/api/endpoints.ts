import { api } from "./client";
import type {
  AdminUserDetail,
  AdminUserListItem,
  AppNotification,
  AuditLogDetail,
  AuditLogListItem,
  AuthUser,
  BulkInviteEntry,
  BulkInviteResult,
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
  UserRole,
  UserStatus,
} from "./types";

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
