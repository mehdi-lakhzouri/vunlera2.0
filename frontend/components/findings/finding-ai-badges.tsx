"use client";

import * as React from "react";
import { Sparkles } from "lucide-react";

import type {
  AiAnalysisState,
  AiPriorityTier,
  FindingAiAnalysis,
} from "@/lib/scanning/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * AI priority uses a violet family throughout, deliberately unlike the
 * red/orange/yellow scale used for scanner risk. Two different judgements must
 * not look like one: scanner severity says how bad this would be, AI priority
 * says what to look at first, and neither says whether it is real.
 */
const TIER_CLASS: Record<AiPriorityTier, string> = {
  CRITICAL:
    "border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300",
  HIGH: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  MEDIUM:
    "border-violet-500/20 bg-violet-500/5 text-violet-600 dark:text-violet-400",
  LOW: "border-border bg-muted/50 text-muted-foreground",
};

const STATE_LABEL: Record<AiAnalysisState, string> = {
  PENDING: "Queued",
  RUNNING: "Analysing",
  PARTIAL: "Partial",
  AVAILABLE: "Analysed",
  STALE: "Stale",
  FAILED: "Failed",
  PURGED: "Purged",
};

/** Compact priority badge for list rows. */
export function AiPriorityBadge({
  ai,
  className,
}: {
  ai: FindingAiAnalysis | null;
  className?: string;
}) {
  if (!ai || ai.state !== "AVAILABLE") return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant="outline"
          className={cn("gap-1 rounded-xl", TIER_CLASS[ai.tier], className)}
        >
          <Sparkles className="size-3" />
          AI {ai.tier.toLowerCase()} · {ai.score}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        Suggested review order only. This is not an assessment of whether the
        finding is real.
      </TooltipContent>
    </Tooltip>
  );
}

export function AiStateBadge({ ai }: { ai: FindingAiAnalysis | null }) {
  if (!ai) {
    return (
      <Badge variant="outline" className="rounded-xl text-muted-foreground">
        No AI analysis
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="rounded-xl">
      {STATE_LABEL[ai.state]} · rev {ai.revision}
    </Badge>
  );
}
