import {
  Bug,
  FileText,
  Link2,
  ScanLine,
  type LucideIcon,
} from "lucide-react";

/** What each scanning list says while it has nothing to show. */
export const SCANNING_EMPTY_STATES = {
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
} satisfies Record<
  string,
  { icon: LucideIcon; title: string; description: string }
>;
