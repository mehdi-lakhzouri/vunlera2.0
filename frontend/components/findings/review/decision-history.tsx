"use client";

import * as React from "react";
import { History } from "lucide-react";

import type { AnalystDecision } from "@/lib/scanning/types";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemHeader,
} from "@/components/ui/item";
import { AnalystDecisionBadge } from "./judgement-badges";
import { PanelCard } from "./panel-card";

/**
 * Every decision this finding has had, newest first.
 *
 * Superseded rows are shown rather than hidden. The table is append-only
 * precisely so a revision can be read as a revision — "I said false positive,
 * then I found the payload and changed my mind" is a more useful record than a
 * single current value, and hiding the earlier one would throw away the part
 * that explains the later one.
 */
export function DecisionHistory({
  decisions,
}: {
  decisions: AnalystDecision[];
}) {
  if (decisions.length === 0) return null;

  // The live decision is already rendered at the top of the workspace; this is
  // the trail behind it.
  const previous = decisions.filter((decision) => decision.isSuperseded);
  if (previous.length === 0) return null;

  return (
    <PanelCard
      accent="teal"
      icon={<History className="size-4" />}
      title="Earlier decisions"
    >
      <ItemGroup>
        {previous.map((decision) => (
          <Item key={decision.publicId} role="listitem" variant="outline">
            <ItemContent>
              <ItemHeader>
                <AnalystDecisionBadge
                  decision={decision.decision}
                  analystName={decision.analyst.displayName}
                  superseded
                />
                <span className="text-xs text-muted-foreground">
                  revision {decision.revision} ·{" "}
                  {decision.analyst.displayName?.trim() || "unknown analyst"} ·{" "}
                  {new Date(decision.createdAt).toLocaleString()}
                </span>
              </ItemHeader>
              {decision.rationale ? (
                <ItemDescription className="line-clamp-none">
                  {decision.rationale}
                </ItemDescription>
              ) : null}
              {decision.overrideReason ? (
                <ItemDescription className="line-clamp-none">
                  <span className="font-medium text-foreground/80">
                    On the AI:
                  </span>{" "}
                  {decision.overrideReason}
                </ItemDescription>
              ) : null}
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
    </PanelCard>
  );
}
