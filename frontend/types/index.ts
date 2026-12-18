export type Severity = "critical" | "high" | "medium" | "low" | "informational"
export type ScanStatus = "queued" | "running" | "completed" | "failed" | "blocked" | "pending_approval" | "paused"
export type FindingStatus = "new" | "triaged" | "false_positive" | "accepted_risk" | "confirmed" | "fixed" | "retest_required" | "closed"
export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired"
export type UserRole = "admin" | "pentester" | "viewer"
export type ProjectStatus = "active" | "completed" | "archived" | "on_hold"
export type TargetType = "web_app" | "api" | "spa"
export type Environment = "lab" | "staging" | "production"
export type AuthMode = "none" | "basic" | "bearer" | "cookie" | "api_key" | "form_login" | "manual"
export type AgentStatus = "running" | "completed" | "failed" | "waiting" | "blocked"
export type ReportFormat = "pdf" | "html" | "json"
export type ReportStatus = "draft" | "generating" | "ready" | "failed"
export type RiskLevel = "critical" | "high" | "medium" | "low" | "none"
export type AlertThreshold = "OFF" | "DEFAULT" | "LOW" | "MEDIUM" | "HIGH"

export interface PassiveScanConfigOverrides {
  maxAlertsPerRule?: number
  maxBodySizeInBytes?: number
  defaultAlertThreshold?: AlertThreshold
}

export interface SpiderConfigOverrides {
  maxChildren?: number
  maxDepth?: number
  maxDurationMinutes?: number
  threadCount?: number
  maxParseSizeBytes?: number
}

export interface ScanConfigOverrides {
  passiveScanConfig?: PassiveScanConfigOverrides
  spiderConfig?: SpiderConfigOverrides
}

export interface CreateScanExecutionRequest {
  targetId: string
  scopeId: string
  scanProfileId: string
  idempotencyKey?: string
  overrides?: ScanConfigOverrides
}

export interface User {
  id: string
  name: string
  email: string
  role: UserRole
  status: "active" | "inactive" | "locked" | "pending"
  mfa_enabled: boolean
  last_login: string
  created_at: string
  avatar?: string
  job_title?: string
}

export interface Project {
  id: string
  name: string
  client: string
  environment: Environment
  status: ProjectStatus
  owner: User
  members: User[]
  target_count: number
  last_scan?: string
  risk_level: RiskLevel
  created_at: string
  start_date: string
  end_date?: string
  description?: string
  tags: string[]
}

export interface Target {
  id: string
  project_id: string
  url: string
  type: TargetType
  environment: Environment
  auth_mode: AuthMode
  scope_status: "defined" | "undefined" | "partial"
  last_scan?: string
  risk_level: RiskLevel
  reachable: boolean | null
  active_scan_allowed: boolean
  production_safety: boolean
  description?: string
  created_at: string
}

export interface ScanProfile {
  id: string
  name: string
  description: string
  active_scan: boolean
  ajax_spider: boolean
  max_depth: number
  max_requests: number
  threads: number
  timeout: number
  require_approval: boolean
  production_allowed: boolean
}

export interface Scan {
  id: string
  project_id: string
  target_id: string
  profile_id: string
  status: ScanStatus
  phase: string
  started_at?: string
  completed_at?: string
  urls_discovered: number
  passive_alerts: number
  active_alerts: number
  findings_count: number
  created_by: User
  created_at: string
}

export interface Finding {
  id: string
  scan_id: string
  target_id: string
  project_id: string
  severity: Severity
  title: string
  endpoint: string
  parameter?: string
  cwe?: string
  owasp?: string
  confidence: "high" | "medium" | "low"
  status: FindingStatus
  validation_status: "unvalidated" | "validated" | "false_positive"
  assigned_to?: User
  first_seen: string
  last_seen: string
  description?: string
  evidence?: string
  false_positive_probability?: number
}

export interface AgentRun {
  id: string
  agent: string
  project_id: string
  target_id: string
  trigger: string
  status: AgentStatus
  started_at: string
  duration?: number
  decisions: number
  actions_required: number
}

export interface Approval {
  id: string
  action: string
  risk_level: RiskLevel
  target: string
  endpoint: string
  agent: string
  requested_at: string
  status: ApprovalStatus
  approver?: User
  comment?: string
  project_id: string
}


export interface AuditLog {
  id: string
  timestamp: string
  actor: User
  action: string
  resource: string
  ip_address: string
  user_agent: string
  result: "success" | "failure" | "blocked"
  risk_level: RiskLevel
  details?: string
}

export interface KnowledgeSource {
  id: string
  name: string
  type: "owasp" | "cwe" | "nvd" | "cisa" | "epss" | "internal"
  status: "active" | "syncing" | "error" | "disabled"
  documents: number
  last_sync: string
  embedding_model: string
  version: string
}

export interface SystemService {
  id: string
  name: string
  status: "healthy" | "degraded" | "down"
  latency: number
  last_check: string
  version: string
  error?: string
}

export interface Notification {
  id: string
  type: "scan_completed" | "approval_requested" | "critical_finding" | "report_ready" | "system_error"
  title: string
  message: string
  read: boolean
  created_at: string
  link?: string
}
