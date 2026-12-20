import {
  Activity,
  Bell,
  FolderOpen,
  LayoutDashboard,
  ScrollText,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";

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

export const ALL_NAV = [...MAIN_NAV, ...ADMIN_NAV];

export const isCurrent = ({ href }: NavItem, pathname: string): boolean =>
  pathname === href || pathname.startsWith(`${href}/`);

export const visibleItems = (
  items: readonly NavItem[],
  can: (permission: Permission) => boolean,
) => items.filter(({ permission }) => !permission || can(permission));
