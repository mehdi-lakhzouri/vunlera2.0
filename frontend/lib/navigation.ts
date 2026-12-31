import {
  Activity,
  Bell,
  Blocks,
  BookOpenCheck,
  Boxes,
  Bug,
  Crosshair,
  FileText,
  FolderOpen,
  Gauge,
  Laptop,
  Layers,
  LibraryBig,
  LayoutDashboard,
  ListChecks,
  Lock,
  Palette,
  Puzzle,
  Radar,
  Scale,
  ScanLine,
  ScrollText,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";

import type { AppNotification } from "@/lib/api/models";
import type { Permission } from "@/lib/auth/permissions";

interface Restricted {
  /** Needed to open it. It is hidden without. */
  permission?: Permission;
}

export interface NavTab extends Restricted {
  id: string;
  label: string;
  icon: LucideIcon;
}

export interface NavItem extends Restricted {
  href: string;
  label: string;
  icon: LucideIcon;
  /** The parts of the page. The first one opens by default. */
  tabs?: readonly NavTab[];
  /**
   * One short, concrete line, for the guided tour and the menus of the top bar.
   * Without it, no step.
   */
  tour?: string;
}

export interface NavGroup {
  label: string;
  items: readonly NavItem[];
  /** Across the top, its pages are in a menu: they are opened less often. */
  folded?: boolean;
}

export const SCANS_PAGE: NavItem = {
  href: "/scans",
  label: "Scans",
  icon: ScanLine,
  tour: "Every scan of your projects: what runs now, and what the others found.",
};

export const FINDINGS_PAGE: NavItem = {
  href: "/findings",
  label: "Findings",
  icon: Bug,
  tour: "What the scans observed, grouped: one line for each thing to check.",
};

export const ZAP_PAGE: NavItem = {
  href: "/zap",
  label: "OWASP ZAP",
  icon: Radar,
  tour: "The scanner that tests your targets: its connection, its rules and its attack policies.",
  tabs: [
    { id: "overview", label: "Overview", icon: Gauge },
    { id: "rules", label: "Rules", icon: BookOpenCheck },
    { id: "policies", label: "Policies", icon: ListChecks },
    { id: "capabilities", label: "Capabilities", icon: Blocks },
    { id: "add-ons", label: "Add-ons", icon: Puzzle, permission: "zap:manage" },
  ],
};

export const AI_PAGE: NavItem = {
  href: "/ai",
  label: "AI Settings",
  icon: Sparkles,
  tour: "Which model serves each AI task of the platform.",
  tabs: [
    { id: "overview", label: "Overview", icon: Gauge },
    { id: "providers", label: "Providers", icon: Server },
    { id: "models", label: "Models", icon: Boxes },
    { id: "profiles", label: "Profiles", icon: Layers },
    { id: "policy", label: "Policy", icon: Scale },
    { id: "knowledge", label: "Knowledge", icon: LibraryBig },
    { id: "activity", label: "Activity", icon: Activity },
  ].map((tab) => ({ ...tab, permission: "ai-settings:manage" as const })),
};

export const USERS_PAGE: NavItem = {
  href: "/admin/users",
  label: "Users",
  icon: Users,
  permission: "user:manage",
  tour: "Manage every account, invite new teammates and follow their answer.",
  tabs: [
    { id: "accounts", label: "Accounts", icon: Users },
    {
      id: "invitations",
      label: "Invitations",
      icon: UserPlus,
      permission: "invitation:manage",
    },
  ],
};

export const SETTINGS_PAGE: NavItem = {
  href: "/settings",
  label: "Settings",
  icon: Settings,
  tour: "Your theme, your second factors and the devices signed in to your account.",
  tabs: [
    { id: "appearance", label: "Appearance", icon: Palette },
    { id: "security", label: "Security", icon: Lock },
    { id: "sessions", label: "Sessions", icon: Laptop },
  ],
};

export const ADMIN_NAV: readonly NavItem[] = [
  USERS_PAGE,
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

/** The sidebar, or the bar across the top. */
export const MAIN_NAV: readonly NavGroup[] = [
  {
    label: "Workspace",
    items: [
      {
        href: "/dashboard",
        label: "Overview",
        icon: LayoutDashboard,
        tour: "This is home base: your projects, the scanner and the latest activity at a glance.",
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
      SCANS_PAGE,
      FINDINGS_PAGE,
    ],
  },
  { label: "Engines", items: [ZAP_PAGE, AI_PAGE] },
  { label: "Administration", items: ADMIN_NAV, folded: true },
];

/** Reached from the top bar: the bell and the account menu. */
const ACCOUNT_NAV: NavGroup = {
  label: "Account",
  items: [
    { href: "/notifications", label: "Notifications", icon: Bell },
    SETTINGS_PAGE,
  ],
};

/** A screen on sample data: its API does not exist yet. Left out of the menus. */
export const SCANNING_NAV: readonly NavItem[] = [
  { href: "/reports", label: "Reports", icon: FileText },
];

/** What the command menu offers. */
export const MENU_GROUPS: readonly NavGroup[] = [...MAIN_NAV, ACCOUNT_NAV];

/** Every page, to name the one that is open. */
export const ALL_GROUPS: readonly NavGroup[] = [
  ...MENU_GROUPS,
  { label: "Scanning", items: SCANNING_NAV },
];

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

type Can = (permission: Permission) => boolean;

export const visibleItems = <Item extends Restricted>(
  items: readonly Item[],
  can: Can,
) => items.filter(({ permission }) => !permission || can(permission));

/** Without the groups that this user cannot open at all. */
export const visibleGroups = (groups: readonly NavGroup[], can: Can) =>
  groups
    .map((group) => ({ ...group, items: visibleItems(group.items, can) }))
    .filter(({ items }) => items.length > 0);

export const tabHref = ({ href }: NavItem, tab: string) => `${href}?tab=${tab}`;

/**
 * Changes the query of the page that is open. The router of Next is not used: it
 * keeps the former address when a static page was opened with a query.
 */
export const replaceAddress = (href: string) =>
  window.history.replaceState(null, "", href);

export const openTab = (page: NavItem, tab: string) =>
  replaceAddress(tabHref(page, tab));

/** The tab that an address asks for, or the first one the user may open. */
export const currentTab = (
  { tabs = [] }: NavItem,
  requested: string | null,
  can: Can,
): NavTab | undefined => {
  const visible = visibleItems(tabs, can);
  return visible.find(({ id }) => id === requested) ?? visible[0];
};
