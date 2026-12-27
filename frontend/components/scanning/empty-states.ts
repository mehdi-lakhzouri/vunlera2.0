import { FileText, type LucideIcon } from "lucide-react";

/** What a list on sample data says while it has nothing to show. */
export const SCANNING_EMPTY_STATES = {
  reports: {
    icon: FileText,
    title: "No reports generated",
    description: "Generate a security report from a finding or a scan.",
  },
} satisfies Record<
  string,
  { icon: LucideIcon; title: string; description: string }
>;
