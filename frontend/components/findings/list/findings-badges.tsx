import { Badge } from "@/components/ui/badge";
import type {
  AiAgentVerdictValue,
  FindingRisk,
  ZapFindingStatus,
} from "@/lib/api/types";
import { cn } from "@/lib/utils";

export const RISK_CLASS: Record<FindingRisk, string> = {
  CRITICAL: "border-red-500/30 bg-red-500/10 text-red-600",
  HIGH: "border-orange-500/30 bg-orange-500/10 text-orange-600",
  MEDIUM: "border-yellow-500/30 bg-yellow-500/10 text-yellow-700 dark:text-yellow-500",
  LOW: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  INFO: "bg-muted text-muted-foreground",
};

export const STATUS_CLASS: Record<ZapFindingStatus, string> = {
  NEEDS_REVIEW: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  VALIDATED: "border-green-500/30 bg-green-500/10 text-green-600",
  FALSE_POSITIVE: "bg-muted text-muted-foreground",
};

export function shortLabel(value: string) {
  return value.replaceAll("_", " ").toLowerCase();
}

export function RiskBadge({ risk }: { risk: FindingRisk }) {
  return (
    <Badge variant="outline" className={cn("text-xs", RISK_CLASS[risk])}>
      {risk}
    </Badge>
  );
}

export function FindingStatusBadge({ status }: { status: ZapFindingStatus }) {
  return (
    <Badge variant="outline" className={cn("text-xs", STATUS_CLASS[status])}>
      {shortLabel(status)}
    </Badge>
  );
}

// Compact list-view labels. "AI TP"/"AI FP" are already literal abbreviations
// of the demonstrated verdict, never a probability word — kept consistent
// with the unhedged wording in judgement-badges.tsx's VERDICT_LABEL.
const AI_VERDICT_LABEL: Record<AiAgentVerdictValue, string> = {
  TRUE_POSITIVE: "AI TP",
  FALSE_POSITIVE: "AI FP",
  // A processing status, not a third verdict value — same treatment as the
  // detail-page panel gives it.
  INCONCLUSIVE: "AI: needs evidence",
  INFORMATIONAL: "AI: informational",
};

export function FindingAiVerdictBadge({
  verdict,
}: {
  verdict: AiAgentVerdictValue | null;
}) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "border-dashed text-xs",
        verdict === null && "text-muted-foreground",
      )}
    >
      {verdict ? AI_VERDICT_LABEL[verdict] : "No AI verdict"}
    </Badge>
  );
}
