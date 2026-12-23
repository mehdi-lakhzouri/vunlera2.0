import {
  Activity,
  BadgeCheck,
  Bell,
  BookOpenCheck,
  Bug,
  Crosshair,
  FileText,
  FolderOpen,
  LayoutDashboard,
  ListChecks,
  Radar,
  ScanLine,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";

import type { AppNotification } from "@/lib/api/models";
import type { Permission } from "@/lib/auth/permissions";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Needed to open the page. The entry is hidden without it. */
  permission?: Permission;
  /** One short, concrete line for the guided tour. Without it, no step. */
  tour?: string;
}

export const MAIN_NAV: readonly NavItem[] = [
  {
    href: "/dashboard",
    label: "Overview",
    icon: LayoutDashboard,
    tour: "This is home base: your projects, alerts and account security at a glance.",
  },
  {
    href: "/projects",
    label: "Projects",
    icon: FolderOpen,
    tour: "Every engagement lives in a project: its team, its dates and its authorization.",
  },
  {
    href: "/targets",
    label: "Targets",
    icon: Crosshair,
    tour: "The applications to test, and how far each test may go.",
  },
  {
    href: "/ai",
    label: "AI Settings",
    icon: Sparkles,
    tour: "Which model serves each AI task of the platform.",
  },
  {
    href: "/zap",
    label: "OWASP ZAP",
    icon: Radar,
    tour: "The scanner that explores and tests your targets, and what it can do.",
  },
  {
    href: "/zap-rules",
    label: "ZAP Rules",
    icon: BookOpenCheck,
    tour: "Every weakness the scanner looks for, with its risk and how to fix it.",
  },
  {
    href: "/active-scan-policies",
    label: "ZAP Policies",
    icon: ListChecks,
    tour: "The ready-made sets of attacks of the scanner, from a quick check to a full test.",
  },
  {
    href: "/notifications",
    label: "Notifications",
    icon: Bell,
  },
  {
    href: "/settings",
    label: "Settings",
    icon: Settings,
    tour: "Your theme, your second factors and the devices signed in to your account.",
  },
];

/** Screens on sample data: their API does not exist yet. Left out of the menus. */
export const SCANNING_NAV: readonly NavItem[] = [
  { href: "/scans", label: "Scans", icon: ScanLine },
  { href: "/findings", label: "Findings", icon: Bug },
  { href: "/reports", label: "Reports", icon: FileText },
  { href: "/active-scan-guardrails", label: "Guardrails", icon: ShieldAlert },
  { href: "/active-scan-approvals", label: "Approvals", icon: BadgeCheck },
];

export const ADMIN_NAV: readonly NavItem[] = [
  {
    href: "/admin/users",
    label: "Users",
    icon: Users,
    permission: "user:manage",
    tour: "Manage every account, its role and its status.",
  },
  {
    href: "/admin/invitations",
    label: "Invitations",
    icon: UserPlus,
    permission: "invitation:manage",
    tour: "Invite new teammates and track pending invitations.",
  },
  {
    href: "/admin/security-policies",
    label: "Security Policies",
    icon: ShieldCheck,
    permission: "security-policy:manage",
    tour: "Decide for each role how long a session lasts and whether it needs a second factor.",
  },
  {
    href: "/admin/audit-logs",
    label: "Audit Logs",
    icon: ScrollText,
    permission: "audit-log:read",
    tour: "The trail of every sensitive action taken in the platform.",
  },
  {
    href: "/admin/system-health",
    label: "System Health",
    icon: Activity,
    permission: "system-health:read",
    tour: "Live status of the API, its database and its cache.",
  },
];

/** What the sidebar, the command menu and the tour offer. */
export const MENU_NAV = [...MAIN_NAV, ...ADMIN_NAV];

/** Every page, to name the one that is open. */
export const ALL_NAV = [...MENU_NAV, ...SCANNING_NAV];

export const isCurrent = ({ href }: NavItem, pathname: string): boolean =>
  pathname === href || pathname.startsWith(`${href}/`);

/** The page a notification is about, or null when it has none. */
export const notificationHref = ({
  entityType,
  entityId,
  projectId,
}: Pick<AppNotification, "entityType" | "entityId" | "projectId">) => {
  if (!projectId) return null;
  return entityType === "target"
    ? `/projects/${projectId}/targets/${entityId}`
    : `/projects/${projectId}`;
};

export const visibleItems = (
  items: readonly NavItem[],
  can: (permission: Permission) => boolean,
) => items.filter(({ permission }) => !permission || can(permission));
