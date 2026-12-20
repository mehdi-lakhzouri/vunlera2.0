"use client";

import * as React from "react";
import type {
  ActiveScanLaunchIntent,
  ActiveScanRequestCandidate,
} from "@/lib/scanning/types";
import {
  candidateDistributions,
  isRequestCandidateSnapshot,
  requestVectors,
  valueFreeUrl,
} from "@/lib/active-scan/openapi-import";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export function ActiveScanCandidatePreview({
  intent,
}: {
  intent: ActiveScanLaunchIntent;
}) {
  const [selected, setSelected] =
    React.useState<ActiveScanRequestCandidate | null>(null);
  const distributions = candidateDistributions(intent.candidates);
  const requests = isRequestCandidateSnapshot(intent.candidates)
    ? intent.candidates.requests
    : [];

  return (
    <>
      <div className="flex flex-wrap gap-2 text-xs">
        <Badge variant="outline">Mode: {distributions.candidateMode}</Badge>
        <DistributionBadge label="Methods" values={distributions.httpMethods} />
        <DistributionBadge label="Content types" values={distributions.contentTypes} />
        <DistributionBadge label="Vectors" values={distributions.inputVectors} />
      </div>
      {intent.candidates.filterSummary ? (
        <div className="rounded-xl border p-3 text-xs">
          <p className="font-medium">Candidate filter summary</p>
          <p className="mt-1 text-muted-foreground">
            {intent.candidates.filterSummary.included} included from{" "}
            {intent.candidates.filterSummary.considered}; dangerous path{" "}
            {intent.candidates.filterSummary.excluded.dangerousPath}, out of
            scope {intent.candidates.filterSummary.excluded.outOfScope}, duplicate{" "}
            {intent.candidates.filterSummary.excluded.duplicate}, over cap{" "}
            {intent.candidates.filterSummary.excluded.overCap}.
          </p>
        </div>
      ) : null}
      {requests.length > 0 ? (
        <RequestCandidateTable requests={requests} onSelect={setSelected} />
      ) : null}
      <Sheet open={selected != null} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="data-[side=right]:w-full overflow-y-auto data-[side=right]:sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Request candidate structure</SheetTitle>
            <SheetDescription>
              Parameter names and JSON pointers only. Stored example and secret
              values are never rendered.
            </SheetDescription>
          </SheetHeader>
          {selected ? <RequestCandidateStructure request={selected} /> : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

function RequestCandidateTable({
  requests,
  onSelect,
}: {
  requests: ActiveScanRequestCandidate[];
  onSelect: (request: ActiveScanRequestCandidate) => void;
}) {
  return (
    <div className="overflow-hidden rounded-xl border">
      <div className="border-b bg-muted/30 px-3 py-2 text-sm font-medium">
        Immutable request snapshot
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="p-3">Method</th>
              <th className="p-3">Value-free URL</th>
              <th className="p-3">Content type</th>
              <th className="p-3">Vectors</th>
              <th className="p-3">Injectable names</th>
              <th className="p-3">Redactions</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((request, index) => (
              <tr
                key={`${request.method}-${request.url}-${index}`}
                className="cursor-pointer border-b last:border-b-0 hover:bg-muted/20"
                onClick={() => onSelect(request)}
              >
                <td className="p-3 font-semibold">{request.method}</td>
                <td className="max-w-72 truncate p-3 font-mono" title={valueFreeUrl(request.url)}>
                  {valueFreeUrl(request.url)}
                </td>
                <td className="p-3">{request.contentType ?? "—"}</td>
                <td className="p-3">{requestVectors(request).join(", ") || "—"}</td>
                <td className="max-w-56 truncate p-3">
                  {injectableNames(request).join(", ") || "—"}
                </td>
                <td className="p-3">{request.redactions.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DistributionBadge({ label, values }: { label: string; values: Record<string, number> }) {
  const entries = Object.entries(values);
  if (entries.length === 0) return null;
  return (
    <Badge variant="secondary">
      {label}: {entries.map(([key, value]) => `${key} ${value}`).join(" · ")}
    </Badge>
  );
}

function injectableNames(request: ActiveScanRequestCandidate): string[] {
  const names = [
    ...request.pathParams,
    ...request.queryParams,
    ...(request.body?.kind === "form" ? request.body.fields : []),
  ]
    .filter((item) => item.injectable)
    .map((item) => item.name);
  if (request.body?.kind === "json") names.push(...request.body.injectionPointers);
  return [...new Set(names)].sort();
}

function RequestCandidateStructure({ request }: { request: ActiveScanRequestCandidate }) {
  const groups = [
    ["Path parameters", request.pathParams.map((item) => item.name)],
    ["Query parameters", request.queryParams.map((item) => item.name)],
    ["Header names (not injectable)", request.headers.map((item) => item.name)],
    ["Cookie names (not injectable)", request.cookies.map((item) => item.name)],
    [
      "Body injection points",
      request.body?.kind === "json"
        ? request.body.injectionPointers
        : request.body?.kind === "form"
          ? request.body.fields.map((item) => item.name)
          : [],
    ],
    ["Redaction pointers", request.redactions.map((item) => item.pointer)],
  ] as const;
  return (
    <div className="space-y-4 p-4">
      <div className="rounded-xl border bg-muted/20 p-3 text-xs">
        <div className="font-semibold">{request.method}</div>
        <div className="mt-1 break-all font-mono">{valueFreeUrl(request.url)}</div>
        <div className="mt-1 text-muted-foreground">{request.contentType ?? "No request body"}</div>
      </div>
      {groups.map(([label, names]) => (
        <div key={label}>
          <p className="text-sm font-medium">{label}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {names.length > 0 ? names.map((name) => (
              <Badge key={`${label}-${name}`} variant="outline">{name}</Badge>
            )) : <span className="text-xs text-muted-foreground">None</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
