"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Copy,
  FileCode2,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import type { ScanExecution, ZapPlanSnapshot } from "@/lib/scanning/types";
import { InfoRow } from "./scan-info-row";
import { formatDate } from "./scan-risk-meta";

async function copyText(value: string, message: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(message);
  } catch {
    toast.error("Could not copy to clipboard.");
  }
}

function BadgeList({ values }: { values: string[] | undefined }) {
  if (!values || values.length === 0) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map((value) => (
        <Badge key={value} variant="outline" className="font-mono text-[11px]">
          {value}
        </Badge>
      ))}
    </div>
  );
}

/**
 * Effective execution configuration. Everything shown here is what the backend
 * actually enforced: the scan profile, the Active Scan runtime read model
 * (guardrail-restricted surface, approval state, integrity references) and the
 * audit-only ZAP plan snapshot generated before worker execution.
 */
export function ScanConfigurationPanel({
  scan,
  plan,
}: {
  scan: ScanExecution;
  plan: ZapPlanSnapshot | null;
}) {
  const active = scan.activeScan;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <SlidersHorizontal className="size-4 text-primary" aria-hidden="true" />
            Scan profile
          </CardTitle>
          <CardDescription>
            The launch profile this execution ran under.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <InfoRow label="Profile" value={scan.scanProfile.name} />
          <InfoRow label="Code" value={scan.scanProfile.code} />
          <InfoRow label="Mode" value={active ? "Active scan" : "Passive scan"} />
          <InfoRow label="Scope" value={scan.scope.name} />
        </CardContent>
      </Card>

      {active && (
        <Card className="border-red-500/20">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4 text-red-600" aria-hidden="true" />
              Active Scan enforcement
            </CardTitle>
            <CardDescription>
              Guardrail-enforced restrictions and the approval trail. These
              values were frozen at launch and cannot be changed on a running
              execution.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Accordion
              type="multiple"
              defaultValue={["surface", "approval"]}
              className="w-full"
            >
              <AccordionItem value="surface">
                <AccordionTrigger className="text-sm">
                  Permitted attack surface
                </AccordionTrigger>
                <AccordionContent className="space-y-3">
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">
                      HTTP methods (guardrail-enforced)
                    </p>
                    <BadgeList values={active.httpMethods} />
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">
                      Content types (guardrail-enforced)
                    </p>
                    <BadgeList values={active.contentTypes} />
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">
                      Input vectors (guardrail-enforced)
                    </p>
                    <BadgeList values={active.inputVectors} />
                  </div>
                  <Separator />
                  <div className="grid gap-3 text-sm sm:grid-cols-2">
                    <InfoRow
                      label="Candidate mode"
                      value={
                        active.candidateMode === "REQUEST"
                          ? "Request snapshot"
                          : "GET URLs"
                      }
                    />
                    <InfoRow
                      label="Rate limit"
                      value={
                        active.maxRequestsPerSecond != null
                          ? `${active.maxRequestsPerSecond} req/s`
                          : "—"
                      }
                    />
                    <InfoRow
                      label="Candidates"
                      value={`${active.completedCandidates}/${active.candidateCount}`}
                    />
                    <InfoRow
                      label="ZAP capability"
                      value={active.capabilityVersion ?? "—"}
                    />
                  </div>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="approval">
                <AccordionTrigger className="text-sm">
                  Approval & policy references
                </AccordionTrigger>
                <AccordionContent className="space-y-3">
                  <div className="grid gap-3 text-sm sm:grid-cols-2">
                    <InfoRow
                      label="Approval required"
                      value={
                        active.approval
                          ? active.approval.required
                            ? "Yes"
                            : "No"
                          : "—"
                      }
                    />
                    <InfoRow
                      label="Approval status"
                      value={active.approval?.status ?? "—"}
                    />
                    <InfoRow
                      label="Approval expires"
                      value={formatDate(active.approval?.expiresAt ?? null)}
                    />
                    <InfoRow
                      label="Approval id"
                      value={active.approval?.publicId ?? "—"}
                    />
                  </div>
                  <Separator />
                  <div className="space-y-2 text-sm">
                    <InfoRow
                      label="Launch intent"
                      value={active.launchIntentId ?? "—"}
                    />
                    <InfoRow
                      label="Policy version"
                      value={active.policyVersionId ?? "—"}
                    />
                    <InfoRow
                      label="Guardrail version"
                      value={active.guardrailVersionId ?? "—"}
                    />
                    <InfoRow label="Runtime id" value={active.runtimeId ?? "—"} />
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileCode2 className="size-4 text-primary" aria-hidden="true" />
                ZAP plan snapshot
              </CardTitle>
              <CardDescription className="mt-1">
                Audit-only YAML generated by the backend before worker
                execution — the effective, enforced plan.
              </CardDescription>
            </div>
            {plan && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void copyText(plan.yaml, "Plan YAML copied.")}
              >
                <Copy className="size-4" />
                Copy YAML
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {plan ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 px-3 py-2">
                <span className="truncate font-mono text-xs">
                  sha256:{plan.checksumSha256}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Copy plan checksum"
                  onClick={() =>
                    void copyText(plan.checksumSha256, "Checksum copied.")
                  }
                >
                  <Copy className="size-3.5" />
                </Button>
              </div>
              <ScrollArea className="h-[420px] rounded-xl border bg-muted/20">
                <pre className="p-4 text-xs">{plan.yaml}</pre>
              </ScrollArea>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              The plan snapshot is not available yet. It is generated during the
              preparation phase.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
