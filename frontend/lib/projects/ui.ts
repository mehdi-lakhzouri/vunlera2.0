import type {
  NotificationSeverity,
  ProjectMemberRole,
  ProjectPriority,
  ProjectStatus,
  ProjectVisibility,
} from "@/lib/api/types";

export const PROJECT_STATUS_BADGE: Record<ProjectStatus, string> = {
  DRAFT: "bg-muted text-muted-foreground border-border",
  ACTIVE: "bg-green-500/10 text-green-600 border-green-500/30",
  ARCHIVED: "bg-orange-500/10 text-orange-600 border-orange-500/30",
  DELETED: "bg-destructive/10 text-destructive border-destructive/30",
};

export const PROJECT_PRIORITY_BADGE: Record<ProjectPriority, string> = {
  LOW: "bg-muted text-muted-foreground border-border",
  MEDIUM: "bg-blue-500/10 text-blue-600 border-blue-500/30",
  HIGH: "bg-yellow-500/10 text-yellow-600 border-yellow-500/30",
  CRITICAL: "bg-red-500/10 text-red-600 border-red-500/30",
};

export const PROJECT_VISIBILITY_BADGE: Record<ProjectVisibility, string> = {
  PRIVATE: "bg-purple-500/10 text-purple-600 border-purple-500/30",
  INTERNAL: "bg-sky-500/10 text-sky-600 border-sky-500/30",
};

export const PROJECT_ROLE_BADGE: Record<ProjectMemberRole, string> = {
  PENTESTER: "bg-blue-500/10 text-blue-600 border-blue-500/30",
  VIEWER: "bg-muted text-muted-foreground border-border",
};

export const NOTIFICATION_SEVERITY_DOT: Record<NotificationSeverity, string> = {
  INFO: "bg-sky-500",
  SUCCESS: "bg-green-500",
  WARNING: "bg-orange-500",
  ERROR: "bg-red-500",
};

/** Human label for a project activity/notification action code. */
export function humanizeActionCode(code: string): string {
  return code
    .toLowerCase()
    .replace(/^project_/, "")
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase());
}
