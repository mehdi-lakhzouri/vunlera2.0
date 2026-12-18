import type {
  User, Project, Target, Scan, Finding, AgentRun, Approval,
  AuditLog, KnowledgeSource, SystemService, Notification, ScanProfile
} from "@/types"

export const mockUsers: User[] = [
  { id: "u1", name: "Alex Carter", email: "alex.carter@corp.com", role: "admin", status: "active", mfa_enabled: true, last_login: "2024-01-15T09:23:00Z", created_at: "2023-06-01T00:00:00Z", job_title: "Security Lead" },
  { id: "u2", name: "Jordan Lee", email: "jordan.lee@corp.com", role: "pentester", status: "active", mfa_enabled: true, last_login: "2024-01-15T08:00:00Z", created_at: "2023-07-15T00:00:00Z", job_title: "Senior Pentester" },
  { id: "u3", name: "Sam Rivera", email: "sam.rivera@corp.com", role: "pentester", status: "active", mfa_enabled: false, last_login: "2024-01-14T16:45:00Z", created_at: "2023-09-01T00:00:00Z", job_title: "Pentester" },
  { id: "u4", name: "Casey Morgan", email: "casey.morgan@corp.com", role: "viewer", status: "active", mfa_enabled: false, last_login: "2024-01-13T11:00:00Z", created_at: "2023-11-01T00:00:00Z", job_title: "Security Analyst" },
  { id: "u5", name: "Taylor Kim", email: "taylor.kim@corp.com", role: "pentester", status: "pending", mfa_enabled: false, last_login: "2024-01-10T00:00:00Z", created_at: "2024-01-10T00:00:00Z", job_title: "Junior Pentester" },
  { id: "u6", name: "Morgan Chen", email: "morgan.chen@corp.com", role: "viewer", status: "inactive", mfa_enabled: false, last_login: "2023-12-01T00:00:00Z", created_at: "2023-05-01T00:00:00Z", job_title: "Developer" },
]

export const mockProjects: Project[] = [
  {
    id: "p1", name: "E-Commerce Platform Pentest", client: "RetailCorp", environment: "staging",
    status: "active", owner: mockUsers[1], members: [mockUsers[1], mockUsers[2], mockUsers[3]],
    target_count: 4, last_scan: "2024-01-14T23:00:00Z", risk_level: "high",
    created_at: "2023-12-01T00:00:00Z", start_date: "2023-12-01", end_date: "2024-02-01",
    description: "Full pentest of the RetailCorp e-commerce platform.", tags: ["web", "api", "auth"]
  },
  {
    id: "p2", name: "Banking App Security Assessment", client: "FinBank", environment: "lab",
    status: "active", owner: mockUsers[0], members: [mockUsers[0], mockUsers[1]],
    target_count: 2, last_scan: "2024-01-13T18:00:00Z", risk_level: "critical",
    created_at: "2023-11-15T00:00:00Z", start_date: "2023-11-15", end_date: "2024-03-01",
    description: "Security assessment of FinBank mobile and web banking.", tags: ["banking", "auth", "api"]
  },
  {
    id: "p3", name: "SaaS Platform Baseline", client: "TechStartup", environment: "lab",
    status: "active", owner: mockUsers[1], members: [mockUsers[1], mockUsers[2]],
    target_count: 3, last_scan: "2024-01-12T10:00:00Z", risk_level: "medium",
    created_at: "2024-01-05T00:00:00Z", start_date: "2024-01-05",
    description: "Baseline security scan for new SaaS product.", tags: ["saas", "api"]
  },
  {
    id: "p4", name: "Healthcare Portal Review", client: "MediCare Ltd", environment: "staging",
    status: "on_hold", owner: mockUsers[2], members: [mockUsers[2]],
    target_count: 1, risk_level: "high",
    created_at: "2023-10-01T00:00:00Z", start_date: "2023-10-01", end_date: "2024-01-31",
    description: "Security review of patient portal.", tags: ["healthcare", "pii"]
  },
  {
    id: "p5", name: "Legacy API Audit", client: "OldCorp", environment: "staging",
    status: "completed", owner: mockUsers[0], members: [mockUsers[0], mockUsers[3]],
    target_count: 2, last_scan: "2023-12-20T08:00:00Z", risk_level: "medium",
    created_at: "2023-09-01T00:00:00Z", start_date: "2023-09-01", end_date: "2023-12-31",
    description: "Audit of legacy REST APIs.", tags: ["legacy", "api"]
  },
]

export const mockTargets: Target[] = [
  { id: "t1", project_id: "p1", url: "https://shop.retailcorp.com", type: "web_app", environment: "staging", auth_mode: "form_login", scope_status: "defined", last_scan: "2024-01-14T23:00:00Z", risk_level: "high", reachable: true, active_scan_allowed: true, production_safety: false, description: "Main storefront", created_at: "2023-12-01T00:00:00Z" },
  { id: "t2", project_id: "p1", url: "https://api.retailcorp.com", type: "api", environment: "staging", auth_mode: "bearer", scope_status: "defined", last_scan: "2024-01-14T22:00:00Z", risk_level: "medium", reachable: true, active_scan_allowed: true, production_safety: false, description: "REST API backend", created_at: "2023-12-02T00:00:00Z" },
  { id: "t3", project_id: "p2", url: "https://app.finbank.lab", type: "spa", environment: "lab", auth_mode: "form_login", scope_status: "defined", last_scan: "2024-01-13T18:00:00Z", risk_level: "critical", reachable: true, active_scan_allowed: true, production_safety: false, description: "Banking SPA", created_at: "2023-11-15T00:00:00Z" },
  { id: "t4", project_id: "p3", url: "https://app.techstartup.lab", type: "web_app", environment: "lab", auth_mode: "bearer", scope_status: "partial", risk_level: "medium", reachable: null, active_scan_allowed: false, production_safety: false, description: "Main application", created_at: "2024-01-05T00:00:00Z" },
  { id: "t5", project_id: "p4", url: "https://portal.medicare.staging", type: "web_app", environment: "staging", auth_mode: "cookie", scope_status: "undefined", risk_level: "high", reachable: true, active_scan_allowed: false, production_safety: true, description: "Patient portal", created_at: "2023-10-01T00:00:00Z" },
]

export const mockScanProfiles: ScanProfile[] = [
  { id: "sp1", name: "Passive Only", description: "Spider and passive analysis only. No active testing.", active_scan: false, ajax_spider: false, max_depth: 5, max_requests: 1000, threads: 2, timeout: 120, require_approval: false, production_allowed: true },
  { id: "sp2", name: "Safe Baseline", description: "Spider + passive scan with minimal active rules.", active_scan: false, ajax_spider: true, max_depth: 10, max_requests: 5000, threads: 3, timeout: 180, require_approval: false, production_allowed: true },
  { id: "sp3", name: "Authenticated Baseline", description: "Full authenticated passive scan.", active_scan: false, ajax_spider: true, max_depth: 15, max_requests: 10000, threads: 4, timeout: 300, require_approval: false, production_allowed: true },
  { id: "sp4", name: "Controlled Active", description: "Active scanning with approval gates.", active_scan: true, ajax_spider: true, max_depth: 20, max_requests: 50000, threads: 5, timeout: 600, require_approval: true, production_allowed: false },
  { id: "sp5", name: "Full Active", description: "Full DAST scan with all active rules.", active_scan: true, ajax_spider: true, max_depth: 30, max_requests: 100000, threads: 10, timeout: 3600, require_approval: true, production_allowed: false },
  { id: "sp6", name: "API Scan", description: "OpenAPI/REST API focused scan.", active_scan: true, ajax_spider: false, max_depth: 10, max_requests: 20000, threads: 5, timeout: 600, require_approval: true, production_allowed: false },
]

export const mockScans: Scan[] = [
  { id: "sc1", project_id: "p1", target_id: "t1", profile_id: "sp3", status: "running", phase: "ZAP Active Scan", started_at: "2024-01-15T08:00:00Z", urls_discovered: 342, passive_alerts: 18, active_alerts: 7, findings_count: 12, created_by: mockUsers[1], created_at: "2024-01-15T08:00:00Z" },
  { id: "sc2", project_id: "p1", target_id: "t2", profile_id: "sp6", status: "completed", phase: "Completed", started_at: "2024-01-14T22:00:00Z", completed_at: "2024-01-15T00:30:00Z", urls_discovered: 89, passive_alerts: 5, active_alerts: 3, findings_count: 6, created_by: mockUsers[1], created_at: "2024-01-14T22:00:00Z" },
  { id: "sc3", project_id: "p2", target_id: "t3", profile_id: "sp4", status: "pending_approval", phase: "Awaiting Active Scan Approval", started_at: "2024-01-13T16:00:00Z", urls_discovered: 156, passive_alerts: 23, active_alerts: 0, findings_count: 15, created_by: mockUsers[0], created_at: "2024-01-13T16:00:00Z" },
  { id: "sc4", project_id: "p3", target_id: "t4", profile_id: "sp2", status: "failed", phase: "Target Unreachable", urls_discovered: 0, passive_alerts: 0, active_alerts: 0, findings_count: 0, created_by: mockUsers[1], created_at: "2024-01-12T10:00:00Z" },
  { id: "sc5", project_id: "p5", target_id: "t5", profile_id: "sp1", status: "completed", phase: "Completed", started_at: "2023-12-20T06:00:00Z", completed_at: "2023-12-20T08:00:00Z", urls_discovered: 45, passive_alerts: 3, active_alerts: 0, findings_count: 3, created_by: mockUsers[0], created_at: "2023-12-20T06:00:00Z" },
]

export const mockFindings: Finding[] = [
  { id: "f1", scan_id: "sc1", target_id: "t1", project_id: "p1", severity: "critical", title: "SQL Injection in Product Search", endpoint: "/api/products/search", parameter: "q", cwe: "CWE-89", owasp: "A03:2021", confidence: "high", status: "confirmed", validation_status: "validated", assigned_to: mockUsers[1], first_seen: "2024-01-15T09:00:00Z", last_seen: "2024-01-15T09:00:00Z", description: "Blind SQL injection detected in search parameter.", evidence: "' OR 1=1--", false_positive_probability: 0.02 },
  { id: "f2", scan_id: "sc1", target_id: "t1", project_id: "p1", severity: "high", title: "Reflected XSS in Search Results", endpoint: "/search", parameter: "query", cwe: "CWE-79", owasp: "A03:2021", confidence: "high", status: "new", validation_status: "unvalidated", first_seen: "2024-01-15T09:30:00Z", last_seen: "2024-01-15T09:30:00Z", false_positive_probability: 0.05 },
  { id: "f3", scan_id: "sc1", target_id: "t1", project_id: "p1", severity: "high", title: "Missing CSRF Protection", endpoint: "/account/settings", cwe: "CWE-352", owasp: "A01:2021", confidence: "medium", status: "triaged", validation_status: "unvalidated", assigned_to: mockUsers[2], first_seen: "2024-01-15T10:00:00Z", last_seen: "2024-01-15T10:00:00Z", false_positive_probability: 0.10 },
  { id: "f4", scan_id: "sc2", target_id: "t2", project_id: "p1", severity: "medium", title: "Sensitive Data in JWT Claims", endpoint: "/api/auth/token", cwe: "CWE-200", owasp: "A02:2021", confidence: "high", status: "confirmed", validation_status: "validated", first_seen: "2024-01-14T23:00:00Z", last_seen: "2024-01-14T23:00:00Z", false_positive_probability: 0.03 },
  { id: "f5", scan_id: "sc2", target_id: "t2", project_id: "p1", severity: "medium", title: "API Rate Limiting Not Enforced", endpoint: "/api/login", cwe: "CWE-307", owasp: "A07:2021", confidence: "high", status: "new", validation_status: "unvalidated", first_seen: "2024-01-14T23:30:00Z", last_seen: "2024-01-14T23:30:00Z", false_positive_probability: 0.08 },
  { id: "f6", scan_id: "sc3", target_id: "t3", project_id: "p2", severity: "critical", title: "IDOR in Account Endpoints", endpoint: "/api/accounts/{id}", parameter: "id", cwe: "CWE-639", owasp: "A01:2021", confidence: "high", status: "confirmed", validation_status: "validated", assigned_to: mockUsers[0], first_seen: "2024-01-13T17:00:00Z", last_seen: "2024-01-13T17:00:00Z", false_positive_probability: 0.01 },
  { id: "f7", scan_id: "sc3", target_id: "t3", project_id: "p2", severity: "low", title: "Missing Security Headers", endpoint: "/", cwe: "CWE-693", owasp: "A05:2021", confidence: "high", status: "triaged", validation_status: "unvalidated", first_seen: "2024-01-13T16:30:00Z", last_seen: "2024-01-13T16:30:00Z", false_positive_probability: 0.15 },
  { id: "f8", scan_id: "sc1", target_id: "t1", project_id: "p1", severity: "informational", title: "Server Version Disclosure", endpoint: "/", cwe: "CWE-200", owasp: "A05:2021", confidence: "medium", status: "false_positive", validation_status: "false_positive", first_seen: "2024-01-15T08:30:00Z", last_seen: "2024-01-15T08:30:00Z", false_positive_probability: 0.85 },
]

export const mockAgentRuns: AgentRun[] = [
  { id: "ar1", agent: "Scope & Safety Agent", project_id: "p1", target_id: "t1", trigger: "Scan Start", status: "completed", started_at: "2024-01-15T07:55:00Z", duration: 12, decisions: 8, actions_required: 0 },
  { id: "ar2", agent: "Playwright Browser Agent", project_id: "p1", target_id: "t1", trigger: "Auth Profile Test", status: "completed", started_at: "2024-01-15T08:00:00Z", duration: 45, decisions: 3, actions_required: 0 },
  { id: "ar3", agent: "ZAP Tool Agent", project_id: "p1", target_id: "t1", trigger: "Active Scan Request", status: "running", started_at: "2024-01-15T08:05:00Z", decisions: 24, actions_required: 2 },
  { id: "ar4", agent: "Finding Triage Agent", project_id: "p1", target_id: "t1", trigger: "Passive Scan Complete", status: "completed", started_at: "2024-01-15T09:00:00Z", duration: 78, decisions: 18, actions_required: 0 },
  { id: "ar5", agent: "RAG Knowledge Agent", project_id: "p1", target_id: "t1", trigger: "Finding Triage Complete", status: "completed", started_at: "2024-01-15T10:20:00Z", duration: 35, decisions: 12, actions_required: 0 },
  { id: "ar6", agent: "Validation Agent", project_id: "p2", target_id: "t3", trigger: "Triage Complete", status: "blocked", started_at: "2024-01-13T17:30:00Z", decisions: 5, actions_required: 3 },
]

export const mockApprovals: Approval[] = [
  { id: "ap1", action: "Active SQL Injection Validation", risk_level: "high", target: "https://shop.retailcorp.com", endpoint: "/api/products/search", agent: "Validation Agent", requested_at: "2024-01-15T10:00:00Z", status: "pending", project_id: "p1" },
  { id: "ap2", action: "Controlled XSS Payload Test", risk_level: "medium", target: "https://shop.retailcorp.com", endpoint: "/search", agent: "ZAP Tool Agent", requested_at: "2024-01-15T09:45:00Z", status: "pending", project_id: "p1" },
  { id: "ap3", action: "Active Scan - Full Coverage", risk_level: "high", target: "https://app.finbank.lab", endpoint: "/*", agent: "Scan Orchestrator Agent", requested_at: "2024-01-13T16:30:00Z", status: "pending", project_id: "p2" },
  { id: "ap4", action: "API Fuzzing - Auth Endpoints", risk_level: "medium", target: "https://api.retailcorp.com", endpoint: "/api/auth/*", agent: "ZAP Tool Agent", requested_at: "2024-01-14T20:00:00Z", status: "approved", approver: mockUsers[0], comment: "Approved. Auth endpoints are in scope.", project_id: "p1" },
  { id: "ap5", action: "Directory Traversal Probe", risk_level: "high", target: "https://portal.medicare.staging", endpoint: "/files/", agent: "ZAP Tool Agent", requested_at: "2024-01-14T14:00:00Z", status: "rejected", approver: mockUsers[0], comment: "Rejected. Production-adjacent data risk.", project_id: "p4" },
]


export const mockAuditLogs: AuditLog[] = [
  { id: "al1", timestamp: "2024-01-15T10:00:00Z", actor: mockUsers[1], action: "scan.start", resource: "Scan #sc1", ip_address: "192.168.1.10", user_agent: "Mozilla/5.0", result: "success", risk_level: "low" },
  { id: "al2", timestamp: "2024-01-15T09:55:00Z", actor: mockUsers[0], action: "approval.approve", resource: "Approval #ap4", ip_address: "192.168.1.5", user_agent: "Mozilla/5.0", result: "success", risk_level: "medium", details: "Active scan approved for API endpoints" },
  { id: "al3", timestamp: "2024-01-15T09:30:00Z", actor: mockUsers[1], action: "target.create", resource: "Target t1", ip_address: "192.168.1.10", user_agent: "Mozilla/5.0", result: "success", risk_level: "low" },
  { id: "al4", timestamp: "2024-01-14T22:00:00Z", actor: mockUsers[1], action: "scan.start", resource: "Scan #sc2", ip_address: "192.168.1.10", user_agent: "Mozilla/5.0", result: "success", risk_level: "low" },
  { id: "al5", timestamp: "2024-01-14T18:00:00Z", actor: mockUsers[3], action: "report.export", resource: "Report #r2", ip_address: "10.0.0.20", user_agent: "Mozilla/5.0", result: "success", risk_level: "low" },
  { id: "al6", timestamp: "2024-01-14T15:00:00Z", actor: mockUsers[4], action: "auth.login", resource: "System", ip_address: "192.168.2.50", user_agent: "Mozilla/5.0", result: "failure", risk_level: "medium", details: "Invalid credentials" },
  { id: "al7", timestamp: "2024-01-14T14:00:00Z", actor: mockUsers[0], action: "approval.reject", resource: "Approval #ap5", ip_address: "192.168.1.5", user_agent: "Mozilla/5.0", result: "success", risk_level: "high", details: "Production-adjacent risk" },
]

export const mockKnowledgeSources: KnowledgeSource[] = [
  { id: "k1", name: "OWASP Top 10 2021", type: "owasp", status: "active", documents: 10, last_sync: "2024-01-10T00:00:00Z", embedding_model: "all-minilm-l6-v2", version: "2021" },
  { id: "k2", name: "OWASP WSTG", type: "owasp", status: "active", documents: 66, last_sync: "2024-01-10T00:00:00Z", embedding_model: "all-minilm-l6-v2", version: "4.2" },
  { id: "k3", name: "MITRE CWE", type: "cwe", status: "active", documents: 924, last_sync: "2024-01-08T00:00:00Z", embedding_model: "all-minilm-l6-v2", version: "4.12" },
  { id: "k4", name: "NVD Vulnerability Feed", type: "nvd", status: "syncing", documents: 15420, last_sync: "2024-01-15T06:00:00Z", embedding_model: "all-minilm-l6-v2", version: "2.0" },
  { id: "k5", name: "CISA KEV Catalog", type: "cisa", status: "active", documents: 1058, last_sync: "2024-01-14T00:00:00Z", embedding_model: "all-minilm-l6-v2", version: "2024-01" },
  { id: "k6", name: "FIRST EPSS Scores", type: "epss", status: "active", documents: 5000, last_sync: "2024-01-15T00:00:00Z", embedding_model: "all-minilm-l6-v2", version: "3.0" },
  { id: "k7", name: "Internal Remediation Notes", type: "internal", status: "error", documents: 234, last_sync: "2024-01-05T00:00:00Z", embedding_model: "all-minilm-l6-v2", version: "local" },
]

export const mockSystemServices: SystemService[] = [
  { id: "svc1", name: "Backend API", status: "healthy", latency: 23, last_check: "2024-01-15T10:05:00Z", version: "1.8.2" },
  { id: "svc2", name: "PostgreSQL", status: "healthy", latency: 5, last_check: "2024-01-15T10:05:00Z", version: "15.2" },
  { id: "svc3", name: "Redis Cache", status: "healthy", latency: 2, last_check: "2024-01-15T10:05:00Z", version: "7.2.4" },
  { id: "svc4", name: "Qdrant Vector DB", status: "healthy", latency: 18, last_check: "2024-01-15T10:05:00Z", version: "1.7.4" },
  { id: "svc5", name: "Python AI Service", status: "healthy", latency: 145, last_check: "2024-01-15T10:05:00Z", version: "0.9.1" },
  { id: "svc6", name: "OWASP ZAP", status: "healthy", latency: 67, last_check: "2024-01-15T10:05:00Z", version: "2.14.0" },
  { id: "svc7", name: "Playwright Browser", status: "degraded", latency: 890, last_check: "2024-01-15T10:05:00Z", version: "1.40.0", error: "High latency detected. Container memory at 87%." },
  { id: "svc8", name: "Ollama LLM", status: "down", latency: 0, last_check: "2024-01-15T09:55:00Z", version: "0.1.24", error: "Connection refused. Service not responding." },
]

export const mockNotifications: Notification[] = [
  { id: "n1", type: "approval_requested", title: "Approval Required", message: "Active SQL Injection validation requires approval for RetailCorp scan.", read: false, created_at: "2024-01-15T10:00:00Z", link: "/approvals" },
  { id: "n2", type: "critical_finding", title: "Critical Finding Detected", message: "SQL Injection found in /api/products/search (E-Commerce Platform)", read: false, created_at: "2024-01-15T09:00:00Z", link: "/findings" },
  { id: "n3", type: "scan_completed", title: "Scan Completed", message: "API scan on api.retailcorp.com completed. 6 findings.", read: true, created_at: "2024-01-15T00:30:00Z", link: "/scans" },
  { id: "n4", type: "system_error", title: "Ollama LLM Unavailable", message: "The local LLM service is not responding. AI enrichment paused.", read: false, created_at: "2024-01-15T09:55:00Z" },
  { id: "n5", type: "report_ready", title: "Report Ready", message: "E-Commerce Platform Sprint 1 Report is ready for download.", read: true, created_at: "2024-01-15T12:00:00Z", link: "/reports" },
]

export const riskTrendData = [
  { month: "Aug", critical: 0, high: 2, medium: 5, low: 8 },
  { month: "Sep", critical: 1, high: 3, medium: 7, low: 6 },
  { month: "Oct", critical: 0, high: 4, medium: 6, low: 9 },
  { month: "Nov", critical: 2, high: 5, medium: 8, low: 7 },
  { month: "Dec", critical: 1, high: 3, medium: 4, low: 5 },
  { month: "Jan", critical: 2, high: 4, medium: 6, low: 4 },
]

export const findingsBySeverityData = [
  { severity: "Critical", count: 2, fill: "var(--color-critical)" },
  { severity: "High", count: 6, fill: "var(--color-high)" },
  { severity: "Medium", count: 8, fill: "var(--color-medium)" },
  { severity: "Low", count: 4, fill: "var(--color-low)" },
  { severity: "Info", count: 3, fill: "var(--color-info)" },
]
