import { Button } from "@/components/ui/button"
import type { LucideIcon } from "lucide-react"
import { FolderOpen, Target, ScanLine, Bug, FileText, CheckSquare, BookOpen, ScrollText, Link2, ShieldCheck, ShieldAlert } from "lucide-react"

interface EmptyStateProps {
  type: keyof typeof configs
  onAction?: () => void
  actionLabel?: string
}

const configs = {
  projects: {
    icon: FolderOpen,
    title: "No projects yet",
    description: "Create your first security testing project to get started.",
    action: "Create Project",
  },
  targets: {
    icon: Target,
    title: "No targets defined",
    description: "Add a target URL to begin security testing.",
    action: "Add Target",
  },
  scans: {
    icon: ScanLine,
    title: "No scans yet",
    description: "Start a scan to discover vulnerabilities in your targets.",
    action: "Start Scan",
  },
  findings: {
    icon: Bug,
    title: "No findings",
    description: "No vulnerabilities have been discovered yet.",
    action: "Run Scan",
  },
  discoveredUrls: {
    icon: Link2,
    title: "No URLs discovered",
    description: "The ZAP Spider has not recorded any URLs for this scan yet.",
    action: "",
  },
  reports: {
    icon: FileText,
    title: "No reports generated",
    description: "Generate a professional security report from your findings.",
    action: "Generate Report",
  },
  approvals: {
    icon: CheckSquare,
    title: "No pending approvals",
    description: "All agent actions are either approved or no active scan is running.",
    action: "",
  },
  knowledge: {
    icon: BookOpen,
    title: "No knowledge sources",
    description: "Configure RAG knowledge sources for AI-powered analysis.",
    action: "Add Source",
  },
  auditLogs: {
    icon: ScrollText,
    title: "No audit events",
    description: "Audit events will appear here as users perform actions.",
    action: "",
  },
  policies: {
    icon: ShieldCheck,
    title: "No Active Scan policies",
    description: "Synchronize ZAP or adjust the catalogue filters to display policies.",
    action: "",
  },
  guardrails: {
    icon: ShieldAlert,
    title: "No Active Scan guardrails",
    description: "No guardrails match the current filters. Adjust the status, environment, or policy family.",
    action: "",
  },
} satisfies Record<string, { icon: LucideIcon; title: string; description: string; action: string }>

export function EmptyState({ type, onAction, actionLabel }: EmptyStateProps) {
  const config = configs[type]
  const Icon = config.icon
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center border border-dashed rounded-lg">
      <div className="flex size-12 items-center justify-center rounded-full bg-muted mb-4">
        <Icon className="size-6 text-muted-foreground" />
      </div>
      <h3 className="text-sm font-semibold mb-1">{config.title}</h3>
      <p className="text-sm text-muted-foreground max-w-xs">{config.description}</p>
      {onAction && config.action && (
        <Button onClick={onAction} size="sm" className="mt-4">
          {actionLabel ?? config.action}
        </Button>
      )}
    </div>
  )
}
