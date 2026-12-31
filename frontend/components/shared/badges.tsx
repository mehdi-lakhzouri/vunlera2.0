import { ANALYSIS_STATES } from "@/components/findings/finding-meta"
import { Badge } from "@/components/ui/badge"
import type {
  AgentRunStatus,
  AgentTraceStatus,
  AnalysisState,
  AuditOutcome,
  AuthProfileStatus,
  AuthScriptStatus,
  EngagementStatus,
  EvidenceAvailability,
  FindingReviewState,
  FindingVerdict,
  GlobalRole,
  InvitationStatus,
  NotificationSeverity,
  ProjectPriority,
  ProjectStatus,
  ProjectVisibility,
  ScanAlertConfidence,
  ScanRuleState,
  ScanStatus,
  TargetEnvironment,
  TargetScopeStatus,
  TargetStatus,
  UserStatus,
  ZapPolicyStatus,
  ZapRisk,
  ZapRuleType,
} from "@/lib/api/models"
import { cn, humanize } from "@/lib/utils"

const TONES = {
  muted: "bg-muted text-muted-foreground border-border",
  green:
    "bg-green-500/10 text-green-700 border-green-500/30 dark:text-green-400",
  blue: "bg-blue-500/10 text-blue-700 border-blue-500/30 dark:text-blue-400",
  sky: "bg-sky-500/10 text-sky-700 border-sky-500/30 dark:text-sky-400",
  purple:
    "bg-purple-500/10 text-purple-700 border-purple-500/30 dark:text-purple-400",
  yellow:
    "bg-yellow-500/10 text-yellow-700 border-yellow-500/30 dark:text-yellow-400",
  orange:
    "bg-orange-500/10 text-orange-700 border-orange-500/30 dark:text-orange-400",
  red: "bg-red-500/10 text-red-700 border-red-500/30 dark:text-red-400",
} as const

type Tone = keyof typeof TONES

/** One badge per enumeration of the API: its tone says how much it matters. */
function badgeFor<Value extends string>(
  tones: Record<Value, Tone>,
  /** Where the name of the value would mislead. */
  labels: Partial<Record<Value, string>> = {},
) {
  return function ValueBadge({
    value,
    className,
  }: {
    value: Value
    className?: string
  }) {
    return (
      <Badge variant="outline" className={cn(TONES[tones[value]], className)}>
        {labels[value] ?? humanize(value)}
      </Badge>
    )
  }
}

const RoleValueBadge = badgeFor<GlobalRole>({
  ADMIN: "red",
  PENTESTER: "blue",
  VIEWER: "muted",
})

/** Global and project roles: the second is a subset of the first. */
export const RoleBadge = ({
  role,
  className,
}: {
  role: GlobalRole
  className?: string
}) => <RoleValueBadge value={role} className={className} />

export const UserStatusBadge = badgeFor<UserStatus>({
  ACTIVE: "green",
  SUSPENDED: "orange",
  DELETED: "red",
})

export const InvitationStatusBadge = badgeFor<InvitationStatus>({
  PENDING: "yellow",
  ACCEPTED: "green",
  EXPIRED: "muted",
  REVOKED: "red",
})

export const ProjectStatusBadge = badgeFor<ProjectStatus>({
  DRAFT: "muted",
  ACTIVE: "green",
  ARCHIVED: "orange",
})

export const ProjectPriorityBadge = badgeFor<ProjectPriority>({
  LOW: "muted",
  MEDIUM: "blue",
  HIGH: "yellow",
  CRITICAL: "red",
})

export const ProjectVisibilityBadge = badgeFor<ProjectVisibility>({
  PRIVATE: "purple",
  INTERNAL: "sky",
})

export const EngagementBadge = badgeFor<EngagementStatus>({
  NOT_SET: "muted",
  UPCOMING: "blue",
  OPEN: "green",
  CLOSED: "orange",
})

/** The closer to real users, the warmer. */
export const EnvironmentBadge = badgeFor<TargetEnvironment>({
  LOCAL: "muted",
  LAB: "muted",
  DEVELOPMENT: "sky",
  STAGING: "blue",
  PREPRODUCTION: "orange",
  PRODUCTION: "red",
})

export const TargetStatusBadge = badgeFor<TargetStatus>({
  ACTIVE: "green",
  ARCHIVED: "orange",
})

export const ScopeStatusBadge = badgeFor<TargetScopeStatus>({
  PENDING_APPROVAL: "yellow",
  APPROVED: "green",
})

/** About the configuration of a profile: no session stays open. */
export const AuthProfileStatusBadge = badgeFor<AuthProfileStatus>({
  NOT_TESTED: "muted",
  TESTING: "blue",
  VERIFIED: "green",
  FAILED: "red",
  INCONCLUSIVE: "orange",
  STALE: "yellow",
  DISABLED: "muted",
})

export const AuthScriptStatusBadge = badgeFor<AuthScriptStatus>({
  PENDING_APPROVAL: "yellow",
  APPROVED: "green",
})

const RatedRiskBadge = badgeFor<ZapRisk>({
  HIGH: "red",
  MEDIUM: "orange",
  LOW: "yellow",
  INFORMATIONAL: "sky",
})

/** Null: the documentation of the rule gives none. */
export const ZapRiskBadge = ({ value }: { value: ZapRisk | null }) =>
  value ? (
    <RatedRiskBadge value={value} />
  ) : (
    <Badge variant="outline" className={TONES.muted}>
      Not rated
    </Badge>
  )

export const ZapRuleTypeBadge = badgeFor<ZapRuleType>({
  ACTIVE: "purple",
  PASSIVE: "blue",
})

export const AvailabilityBadge = badgeFor<"AVAILABLE" | "UNAVAILABLE">({
  AVAILABLE: "green",
  UNAVAILABLE: "muted",
})

export const ZapPolicyStatusBadge = badgeFor<ZapPolicyStatus>({
  AVAILABLE: "green",
  STALE: "yellow",
  INCOMPATIBLE: "red",
  UNAVAILABLE: "muted",
})

/**
 * PARTIAL is not a status of the API: a completed scan that left something out
 * must not look like one that did everything.
 */
export const ScanStatusBadge = badgeFor<ScanStatus | "PARTIAL">(
  {
    DRAFT: "muted",
    READY: "sky",
    QUEUED: "blue",
    RUNNING: "blue",
    CANCEL_REQUESTED: "orange",
    COMPLETED: "green",
    PARTIAL: "yellow",
    FAILED: "red",
    CANCELLED: "muted",
    TIMEOUT: "orange",
  },
  {
    READY: "Ready to start",
    CANCEL_REQUESTED: "Stopping",
    PARTIAL: "Partly completed",
    CANCELLED: "Stopped",
    TIMEOUT: "Out of time",
  },
);

/** Of a rule of the attack. What was not tested must not look like what found nothing. */
export const ScanRuleStateBadge = badgeFor<ScanRuleState>({
  COMPLETED: "green",
  SKIPPED: "yellow",
  INTERRUPTED: "orange",
  NOT_STARTED: "muted",
})

/** How sure ZAP says it is. Nobody has confirmed anything. */
export const ConfidenceBadge = badgeFor<ScanAlertConfidence>(
  {
    FALSE_POSITIVE: "muted",
    LOW: "muted",
    MEDIUM: "sky",
    HIGH: "blue",
    CONFIRMED: "purple",
  },
  { CONFIRMED: "Confirmed by ZAP", FALSE_POSITIVE: "False positive in ZAP" },
)

/** What a person decided about a finding. ZAP and the scans never change it. */
export const ReviewStateBadge = badgeFor<FindingReviewState>(
  {
    UNREVIEWED: "muted",
    TRUE_POSITIVE: "red",
    FALSE_POSITIVE: "sky",
    INCONCLUSIVE: "yellow",
  },
  { UNREVIEWED: "Not reviewed" },
)

/** What the AI proposes. One tone for all: it must not look like a decision. */
export const ProposedVerdictBadge = badgeFor<FindingVerdict>({
  TRUE_POSITIVE: "purple",
  FALSE_POSITIVE: "purple",
  INCONCLUSIVE: "purple",
})

/** Where the agent is with a finding. It says nothing about whether it is true. */
export const AnalysisStateBadge = badgeFor<AnalysisState>(
  {
    NOT_SUPPORTED: "muted",
    NOT_ANALYSED: "muted",
    IN_PROGRESS: "blue",
    WAITING_FOR_REVIEW: "yellow",
    ANALYSED: "muted",
    FAILED: "orange",
  },
  ANALYSIS_STATES,
)

/** What was kept, which is not whether the finding is true: never green nor red. */
export const EvidenceBadge = badgeFor<EvidenceAvailability>(
  { COMPLETE: "sky", PARTIAL: "yellow", NONE: "muted" },
  {
    COMPLETE: "Complete evidence",
    PARTIAL: "Partial evidence",
    NONE: "No evidence",
  },
)

export const AgentRunStatusBadge = badgeFor<AgentRunStatus>(
  {
    QUEUED: "blue",
    RUNNING: "blue",
    WAITING_FOR_REVIEW: "yellow",
    COMPLETED: "green",
    FAILED: "red",
    CANCELLED: "muted",
    TIMEOUT: "orange",
  },
  { WAITING_FOR_REVIEW: "Waits for a person", TIMEOUT: "Out of time" },
)

/** Of an execution of a run, and of what it did. */
export const AgentTraceStatusBadge = badgeFor<AgentTraceStatus>(
  {
    RUNNING: "blue",
    SUCCEEDED: "green",
    INTERRUPTED: "yellow",
    FAILED: "red",
    CANCELLED: "muted",
  },
  { INTERRUPTED: "Stopped to ask" },
)

export const AuditOutcomeBadge = badgeFor<AuditOutcome>({
  SUCCESS: "green",
  FAILURE: "orange",
  DENIED: "red",
})

export const SEVERITY_DOT: Record<NotificationSeverity, string> = {
  INFO: "bg-sky-500",
  SUCCESS: "bg-green-500",
  WARNING: "bg-orange-500",
  ERROR: "bg-red-500",
}
