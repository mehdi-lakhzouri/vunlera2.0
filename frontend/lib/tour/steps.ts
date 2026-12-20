import {
  LayoutDashboard,
  FolderOpen,
  Settings,
  Users,
  UserPlus,
  ScrollText,
  Activity,
  PartyPopper,
  type LucideIcon,
} from "lucide-react";

/**
 * Where the step navigator sits on screen.
 *
 * Deliberately only right and centre anchors: the app sidebar owns the left
 * edge (and its footer holds the account menu), so a `*-left` card would sit on
 * top of navigation the tour is actively telling the user to look at.
 */
export type TourPosition =
  | "bottom-right"
  | "top-right"
  | "bottom-center"
  | "top-center";

/**
 * The rotation applied when a step does not name its own position.
 *
 * Moving the card between steps is the point: a navigator pinned to one corner
 * hides that corner for the whole tour, and the eye stops registering an
 * element that never moves. Four anchors mean consecutive steps always differ
 * while the card still returns to familiar places.
 */
const POSITION_CYCLE: TourPosition[] = [
  "bottom-right",
  "top-right",
  "bottom-center",
  "top-center",
];

export interface TourStep {
  id: string;
  title: string;
  /** One short, concrete line — no filler. */
  description: string;
  /** The route this step is about. `null` only for the closing step. */
  path: string | null;
  icon: LucideIcon;
  /** Shown only to ADMIN. */
  adminOnly?: boolean;
  /** Overrides the rotation for steps whose page needs a specific corner kept clear. */
  position?: TourPosition;
}

/**
 * The guided tour's fixed route through the app. Notifications and
 * Admin > Roles are deliberately excluded — secondary pages, not core
 * orientation.
 */
export const TOUR_STEPS: TourStep[] = [
  {
    id: "overview",
    title: "Welcome to your dashboard",
    description:
      "This is home base — recent activity and program health at a glance.",
    path: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    id: "projects",
    title: "Projects",
    description:
      "Every engagement lives in a project — its team, dates and authorization.",
    path: "/projects",
    icon: FolderOpen,
  },
  {
    id: "settings",
    title: "Settings",
    description:
      "Your account, notification, and workspace preferences live here.",
    path: "/settings",
    icon: Settings,
  },
  {
    id: "admin-users",
    title: "Users",
    description: "Manage every account, its role, and its status.",
    path: "/admin/users",
    icon: Users,
    adminOnly: true,
  },
  {
    id: "admin-invitations",
    title: "Invitations",
    description: "Invite new teammates and track pending invites.",
    path: "/admin/invitations",
    icon: UserPlus,
    adminOnly: true,
  },
  {
    id: "admin-audit-logs",
    title: "Audit Logs",
    description:
      "A tamper-evident trail of every sensitive action taken in the platform.",
    path: "/admin/audit-logs",
    icon: ScrollText,
    adminOnly: true,
  },
  {
    id: "admin-system-health",
    title: "System Health",
    description: "Live status of the platform services.",
    path: "/admin/system-health",
    icon: Activity,
    adminOnly: true,
  },
  {
    id: "finish",
    title: "You're all set",
    description: "Replay this anytime from the compass icon in the top bar.",
    path: null,
    icon: PartyPopper,
    // Pinned beside the control it names, so the eye lands on the compass icon
    // while the sentence is still on screen.
    position: "top-right",
  },
];

/** Filters out ADMIN-only steps for a non-admin (PENTESTER) tour. */
export function resolveTourSteps(isAdmin: boolean): TourStep[] {
  return TOUR_STEPS.filter((step) => isAdmin || !step.adminOnly);
}

/**
 * Where a given step's card should sit.
 *
 * Keyed off the step's index in the RESOLVED list rather than its index in
 * `TOUR_STEPS`, so a PENTESTER — whose list omits the admin steps — still gets
 * a card that moves on every step instead of repeating a position wherever a
 * filtered step used to be.
 */
export function tourPositionFor(step: TourStep, index: number): TourPosition {
  return step.position ?? POSITION_CYCLE[index % POSITION_CYCLE.length];
}
