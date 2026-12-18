import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import type { Severity, FindingStatus, ScanStatus, ApprovalStatus, RiskLevel, AgentStatus, ReportStatus } from "@/types"

const severityConfig: Record<Severity, { label: string; className: string }> = {
  critical: { label: "Critical", className: "bg-red-500/15 text-red-600 border-red-500/30 dark:text-red-400" },
  high: { label: "High", className: "bg-orange-500/15 text-orange-600 border-orange-500/30 dark:text-orange-400" },
  medium: { label: "Medium", className: "bg-yellow-500/15 text-yellow-600 border-yellow-500/30 dark:text-yellow-400" },
  low: { label: "Low", className: "bg-blue-500/15 text-blue-600 border-blue-500/30 dark:text-blue-400" },
  informational: { label: "Info", className: "bg-muted text-muted-foreground border-border" },
}

const riskConfig: Record<RiskLevel, { label: string; className: string }> = {
  critical: { label: "Critical", className: "bg-red-500/15 text-red-600 border-red-500/30 dark:text-red-400" },
  high: { label: "High", className: "bg-orange-500/15 text-orange-600 border-orange-500/30 dark:text-orange-400" },
  medium: { label: "Medium", className: "bg-yellow-500/15 text-yellow-600 border-yellow-500/30 dark:text-yellow-400" },
  low: { label: "Low", className: "bg-blue-500/15 text-blue-600 border-blue-500/30 dark:text-blue-400" },
  none: { label: "None", className: "bg-muted text-muted-foreground border-border" },
}

const findingStatusConfig: Record<FindingStatus, { label: string; className: string }> = {
  new: { label: "New", className: "bg-blue-500/15 text-blue-600 border-blue-500/30 dark:text-blue-400" },
  triaged: { label: "Triaged", className: "bg-purple-500/15 text-purple-600 border-purple-500/30 dark:text-purple-400" },
  false_positive: { label: "False Positive", className: "bg-muted text-muted-foreground border-border" },
  accepted_risk: { label: "Accepted Risk", className: "bg-yellow-500/15 text-yellow-600 border-yellow-500/30 dark:text-yellow-400" },
  confirmed: { label: "Confirmed", className: "bg-orange-500/15 text-orange-600 border-orange-500/30 dark:text-orange-400" },
  fixed: { label: "Fixed", className: "bg-green-500/15 text-green-600 border-green-500/30 dark:text-green-400" },
  retest_required: { label: "Retest Required", className: "bg-cyan-500/15 text-cyan-600 border-cyan-500/30 dark:text-cyan-400" },
  closed: { label: "Closed", className: "bg-muted text-muted-foreground border-border" },
}

const scanStatusConfig: Record<ScanStatus, { label: string; className: string }> = {
  queued: { label: "Queued", className: "bg-muted text-muted-foreground border-border" },
  running: { label: "Running", className: "bg-blue-500/15 text-blue-600 border-blue-500/30 dark:text-blue-400" },
  completed: { label: "Completed", className: "bg-green-500/15 text-green-600 border-green-500/30 dark:text-green-400" },
  failed: { label: "Failed", className: "bg-red-500/15 text-red-600 border-red-500/30 dark:text-red-400" },
  blocked: { label: "Blocked", className: "bg-red-500/15 text-red-600 border-red-500/30 dark:text-red-400" },
  pending_approval: { label: "Pending Approval", className: "bg-yellow-500/15 text-yellow-600 border-yellow-500/30 dark:text-yellow-400" },
  paused: { label: "Paused", className: "bg-muted text-muted-foreground border-border" },
}

const approvalStatusConfig: Record<ApprovalStatus, { label: string; className: string }> = {
  pending: { label: "Pending", className: "bg-yellow-500/15 text-yellow-600 border-yellow-500/30 dark:text-yellow-400" },
  approved: { label: "Approved", className: "bg-green-500/15 text-green-600 border-green-500/30 dark:text-green-400" },
  rejected: { label: "Rejected", className: "bg-red-500/15 text-red-600 border-red-500/30 dark:text-red-400" },
  expired: { label: "Expired", className: "bg-muted text-muted-foreground border-border" },
}

const agentStatusConfig: Record<AgentStatus, { label: string; className: string }> = {
  running: { label: "Running", className: "bg-blue-500/15 text-blue-600 border-blue-500/30 dark:text-blue-400" },
  completed: { label: "Completed", className: "bg-green-500/15 text-green-600 border-green-500/30 dark:text-green-400" },
  failed: { label: "Failed", className: "bg-red-500/15 text-red-600 border-red-500/30 dark:text-red-400" },
  waiting: { label: "Waiting", className: "bg-muted text-muted-foreground border-border" },
  blocked: { label: "Blocked", className: "bg-orange-500/15 text-orange-600 border-orange-500/30 dark:text-orange-400" },
}

const reportStatusConfig: Record<ReportStatus, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-muted text-muted-foreground border-border" },
  generating: { label: "Generating", className: "bg-blue-500/15 text-blue-600 border-blue-500/30 dark:text-blue-400" },
  ready: { label: "Ready", className: "bg-green-500/15 text-green-600 border-green-500/30 dark:text-green-400" },
  failed: { label: "Failed", className: "bg-red-500/15 text-red-600 border-red-500/30 dark:text-red-400" },
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const config = severityConfig[severity]
  return <Badge variant="outline" className={cn("font-semibold text-xs", config.className)}>{config.label}</Badge>
}

export function RiskBadge({ risk }: { risk: RiskLevel }) {
  const config = riskConfig[risk]
  return <Badge variant="outline" className={cn("font-semibold text-xs", config.className)}>{config.label}</Badge>
}

export function FindingStatusBadge({ status }: { status: FindingStatus }) {
  const config = findingStatusConfig[status]
  return <Badge variant="outline" className={cn("text-xs", config.className)}>{config.label}</Badge>
}

export function ScanStatusBadge({ status }: { status: ScanStatus }) {
  const config = scanStatusConfig[status]
  return <Badge variant="outline" className={cn("text-xs", config.className)}>{config.label}</Badge>
}

export function ApprovalStatusBadge({ status }: { status: ApprovalStatus }) {
  const config = approvalStatusConfig[status]
  return <Badge variant="outline" className={cn("text-xs", config.className)}>{config.label}</Badge>
}

export function AgentStatusBadge({ status }: { status: AgentStatus }) {
  const config = agentStatusConfig[status]
  return <Badge variant="outline" className={cn("text-xs", config.className)}>{config.label}</Badge>
}

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  const config = reportStatusConfig[status]
  return <Badge variant="outline" className={cn("text-xs", config.className)}>{config.label}</Badge>
}
