import {
  Bug,
  CheckSquare,
  FileText,
  Link2,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Target,
  type LucideIcon,
} from "lucide-react";

/** What each scanning list says while it has nothing to show. */
export const SCANNING_EMPTY_STATES = {
  targets: {
    icon: Target,
    title: "No targets defined",
    description: "Add a target URL to begin security testing.",
  },
  scans: {
    icon: ScanLine,
    title: "No scans yet",
    description: "Start a scan to discover vulnerabilities in your targets.",
  },
  findings: {
    icon: Bug,
    title: "No findings",
    description: "No vulnerabilities have been discovered yet.",
  },
  discoveredUrls: {
    icon: Link2,
    title: "No URLs discovered",
    description: "The spiders have not recorded any URL for this scan yet.",
  },
  reports: {
    icon: FileText,
    title: "No reports generated",
    description: "Generate a security report from a finding or a scan.",
  },
  approvals: {
    icon: CheckSquare,
    title: "No approvals",
    description: "No active scan is waiting for a decision.",
  },
  policies: {
    icon: ShieldCheck,
    title: "No active scan policies",
    description: "No policy matches the current filters.",
  },
  guardrails: {
    icon: ShieldAlert,
    title: "No active scan guardrails",
    description: "No guardrail matches the current filters.",
  },
} satisfies Record<
  string,
  { icon: LucideIcon; title: string; description: string }
>;
