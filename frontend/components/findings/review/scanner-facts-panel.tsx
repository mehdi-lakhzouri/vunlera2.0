"use client";

import * as React from "react";
import { Radar } from "lucide-react";

import type { ZapFinding } from "@/lib/scanning/types";
import { Separator } from "@/components/ui/separator";
import { RiskBadge } from "@/components/findings/list/findings-badges";
import { PanelCard } from "./panel-card";

/**
 * What the scanner reported, kept visually separate from every judgement.
 *
 * This is the only panel on the page containing FACTS rather than opinions: ZAP
 * observed a response and recorded these fields. Everything else — priority,
 * verdict, decision — is somebody's reading of them. An analyst deciding needs
 * this in view while they do it, which is the main reason this gate is a page
 * rather than another tab in a 640px drawer.
 *
 * `evidence` is rendered as quoted, monospaced content. It is a fragment of an
 * attacker-influenced response, and it should look like something that was
 * found rather than something the product is saying.
 */
export function ScannerFactsPanel({ finding }: { finding: ZapFinding }) {
  return (
    <PanelCard
      accent="slate"
      icon={<Radar className="size-4" />}
      title="What the scanner reported"
      description="Recorded by ZAP. These are observations, not conclusions — the severity says how bad this would be if real, never whether it is."
      action={<RiskBadge risk={finding.risk} />}
    >
      <Separator className="mb-4" />

      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <Fact label="Location">
          <span className="break-all font-mono text-xs">
            {finding.method ? `${finding.method} ` : ""}
            {finding.displayUrl}
          </span>
        </Fact>
        <Fact label="Parameter">
          {finding.parameter ? (
            <span className="font-mono text-xs">{finding.parameter}</span>
          ) : (
            <span className="text-muted-foreground">None</span>
          )}
        </Fact>
        <Fact label="Rule">
          <span className="font-mono text-xs">
            {finding.zapPluginId ?? "unknown"}
          </span>
        </Fact>
        <Fact label="Scanner confidence">{finding.confidence}</Fact>
        <Fact label="CWE">
          {finding.cweId ? `CWE-${finding.cweId}` : "Not mapped"}
        </Fact>
        <Fact label="Scan mode">{finding.scanMode}</Fact>
      </dl>

      <div className="mt-4">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Evidence recorded
        </p>
        {finding.evidence?.trim() ? (
          <div className="mt-1 rounded-xl border bg-muted/30 p-3">
            <p className="whitespace-pre-wrap break-words font-mono text-xs text-foreground/90">
              {finding.evidence}
            </p>
          </div>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">
            None. Nothing in the stored record supports or contradicts the
            claim.
          </p>
        )}
      </div>
    </PanelCard>
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}
