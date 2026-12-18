"use client";

import * as React from "react";
import { AlertTriangle, Fingerprint, Lock, ShieldCheck, ShieldX } from "lucide-react";

import type {
  FindingHttpEvidence,
  HttpEvidenceExchange,
} from "@/lib/api/types";
import { ApiError } from "@/lib/api/client";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { animations } from "@/lib/ui/animations";
import { cn } from "@/lib/utils";
import { PanelCard } from "./panel-card";

/**
 * The captured HTTP evidence a deterministic recipe reasoned from.
 *
 * ## Why this exists
 *
 * The bytes behind every recipe verdict were captured, redacted and
 * integrity-hashed from the moment ZAP produced them, but nothing ever
 * exposed them: not the API, not this page. A "TRUE POSITIVE" badge with no
 * evidence panel asks an analyst to trust a machine sentence on faith, which
 * is exactly the gap this closes.
 *
 * ## What is deliberately NOT here
 *
 * `matchedValue` and every request/response body arrive already redacted —
 * `GET /findings/:findingId/http-evidence` strips cookies, tokens, passwords,
 * API keys and secrets at capture time, server-side. This component performs
 * no second redaction pass and must never be given a route to raw bytes; if
 * a future field needs one, it belongs in the backend DTO, not here.
 */
export function HttpEvidencePanel({
  evidence,
  loading,
  error,
}: {
  evidence: FindingHttpEvidence | null;
  loading: boolean;
  error: unknown;
}) {
  if (loading) {
    return (
      <PanelCard
        accent="slate"
        icon={<Fingerprint className="size-4" />}
        title="HTTP evidence"
      >
        <div className="space-y-3">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      </PanelCard>
    );
  }

  if (error) {
    const denied = error instanceof ApiError && error.status === 403;
    return (
      <PanelCard
        accent="slate"
        icon={<Fingerprint className="size-4" />}
        title="HTTP evidence"
      >
        <Empty className="border-0 p-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              {denied ? <Lock /> : <AlertTriangle />}
            </EmptyMedia>
            <EmptyTitle>
              {denied
                ? "You do not have access to this evidence"
                : "Could not load HTTP evidence"}
            </EmptyTitle>
            <EmptyDescription>
              {denied
                ? "Your role does not permit viewing captured HTTP evidence for this project."
                : error instanceof ApiError
                  ? error.message
                  : "Something went wrong loading the captured evidence. Try refreshing the page."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </PanelCard>
    );
  }

  if (!evidence) {
    return (
      <PanelCard
        accent="slate"
        icon={<Fingerprint className="size-4" />}
        title="HTTP evidence"
      >
        <Empty className="border-0 p-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Fingerprint />
            </EmptyMedia>
            <EmptyTitle>No HTTP evidence captured</EmptyTitle>
            <EmptyDescription>
              Either no deterministic recipe covers this scan rule, or the
              capture window had already closed before this finding was
              imported. This is a normal state, not an error.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </PanelCard>
    );
  }

  return (
    <PanelCard
      accent="slate"
      icon={<Fingerprint className="size-4" />}
      title="HTTP evidence"
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className={cn(
              "text-xs",
              evidence.captureStatus === "COMPLETE"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"
                : "border-amber-500/30 bg-amber-500/10 text-amber-600",
            )}
          >
            {evidence.captureStatus === "COMPLETE"
              ? "Capture complete"
              : "Partial capture"}
          </Badge>
          <IntegrityBadge
            verified={evidence.integrityVerified}
            hash={evidence.integrityHash}
            algorithm={evidence.integrityAlgorithm}
          />
        </div>
      }
    >
      <div className="space-y-4">
        {!evidence.integrityVerified ? (
          <Alert variant="destructive" className={animations.alertEnter}>
            <ShieldX className="size-4" />
            <AlertTitle>Integrity check failed</AlertTitle>
            <AlertDescription>
              The recomputed {evidence.integrityAlgorithm} hash no longer
              matches the one stored with this evidence. Treat everything
              below as unverified — it may not reflect what was actually
              captured.
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-3 rounded-2xl border p-4">
          <dl className="grid gap-3 sm:grid-cols-2">
            <Fact label="Method" value={evidence.request.method} mono />
            <Fact label="URL" value={evidence.request.url} mono />
            <Fact label="Parameter" value={evidence.request.parameter} mono />
            <Fact label="Payload" value={evidence.request.payload} mono />
            <Fact label="Recipe version" value={evidence.recipeVersion} />
            <Fact label="Evidence schema" value={evidence.schemaVersion} />
          </dl>

          <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
            <span>
              Baseline status:{" "}
              <span className="font-medium text-foreground">
                {evidence.httpStatus.baseline ?? "—"}
              </span>
            </span>
            <span>
              Control status:{" "}
              <span className="font-medium text-foreground">
                {evidence.httpStatus.control ?? "—"}
              </span>
            </span>
            <span>
              Attack status:{" "}
              <span className="font-medium text-foreground">
                {evidence.httpStatus.attack ?? "—"}
              </span>
            </span>
          </div>

          {evidence.matchedValue ? (
            <div className="rounded-xl border p-3">
              <p className="text-xs font-medium">
                Value that triggered the recipe
              </p>
              <code className="mt-1 block break-all rounded bg-amber-400/20 px-2 py-1 text-xs">
                {evidence.matchedValue}
              </code>
              <p className="mt-1 text-xs text-muted-foreground">
                Highlighted below wherever it appears in a captured body.
              </p>
            </div>
          ) : null}
        </div>

        <Tabs defaultValue="baseline">
          <TabsList>
            <TabsTrigger value="baseline">Baseline</TabsTrigger>
            <TabsTrigger value="control">Control</TabsTrigger>
            <TabsTrigger value="attack">Attack</TabsTrigger>
            <TabsTrigger value="diff">Diff</TabsTrigger>
          </TabsList>

          <TabsContent value="baseline" className={animations.tabEnter}>
            <ExchangeView
              exchange={evidence.baseline}
              matchedValue={evidence.matchedValue}
              emptyLabel="No baseline exchange captured."
            />
          </TabsContent>
          <TabsContent value="control" className={animations.tabEnter}>
            <ExchangeView
              exchange={evidence.control}
              matchedValue={evidence.matchedValue}
              emptyLabel="No negative-control exchange captured."
            />
          </TabsContent>
          <TabsContent value="attack" className={animations.tabEnter}>
            <ExchangeView
              exchange={evidence.attacked}
              matchedValue={evidence.matchedValue}
              emptyLabel="No attacked exchange captured."
            />
          </TabsContent>
          <TabsContent value="diff" className={animations.tabEnter}>
            <DiffView evidence={evidence} />
          </TabsContent>
        </Tabs>
      </div>
    </PanelCard>
  );
}

/** SHA-256 over the captured bytes, recomputed on every read — never trusted from the stored row alone. */
function IntegrityBadge({
  verified,
  hash,
  algorithm,
}: {
  verified: boolean;
  hash: string;
  algorithm: string;
}) {
  const short = hash.length > 14 ? `${hash.slice(0, 8)}…${hash.slice(-4)}` : hash;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium",
            verified
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"
              : "border-red-500/30 bg-red-500/10 text-red-600",
          )}
        >
          {verified ? (
            <ShieldCheck className="size-3.5 shrink-0" />
          ) : (
            <ShieldX className="size-3.5 shrink-0" />
          )}
          <span>{verified ? "Integrity verified" : "Integrity check failed"}</span>
          <span className="font-mono text-muted-foreground">{short}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        <p>
          {algorithm} over the captured bytes, recomputed on every read
          {verified
            ? "."
            : " — the stored hash no longer matches. Treat this evidence as unverified."}
        </p>
        <p className="mt-1 break-all font-mono text-[10px]">{hash}</p>
      </TooltipContent>
    </Tooltip>
  );
}

function Fact({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string | null;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium text-muted-foreground">
        {label}
      </dt>
      <dd className={cn("mt-0.5 break-all text-xs", mono && "font-mono")}>
        {value ?? "—"}
      </dd>
    </div>
  );
}

function ExchangeView({
  exchange,
  matchedValue,
  emptyLabel,
}: {
  exchange: HttpEvidenceExchange;
  matchedValue: string | null;
  emptyLabel: string;
}) {
  if (!exchange.request && !exchange.response) {
    return (
      <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <HttpMessageCard title="Request">
        {exchange.request ? (
          <>
            <p className="break-all font-mono text-xs">
              {exchange.request.method} {exchange.request.url}
            </p>
            <HeaderList headers={exchange.request.headers} />
            <BodyBlock
              body={exchange.request.body}
              matchedValue={matchedValue}
              truncated={exchange.request.bodyTruncated}
              byteLength={exchange.request.bodyByteLength}
            />
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Not captured.</p>
        )}
      </HttpMessageCard>

      <HttpMessageCard title="Response">
        {exchange.response ? (
          <>
            <p className="font-mono text-xs">
              {exchange.response.statusCode} {exchange.response.reasonPhrase}
            </p>
            <HeaderList headers={exchange.response.headers} />
            <BodyBlock
              body={exchange.response.body}
              matchedValue={matchedValue}
              truncated={exchange.response.bodyTruncated}
              byteLength={exchange.response.bodyByteLength}
            />
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Not captured.</p>
        )}
      </HttpMessageCard>
    </div>
  );
}

function HttpMessageCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2 rounded-xl border p-3">
      <p className="text-xs font-semibold text-muted-foreground">{title}</p>
      {children}
    </div>
  );
}

function HeaderList({ headers }: { headers: Record<string, string[]> }) {
  const entries = Object.entries(headers ?? {});
  if (entries.length === 0) return null;

  return (
    <Accordion type="single" collapsible className="text-xs">
      <AccordionItem value="headers" className="border-b-0">
        <AccordionTrigger className="p-2 text-xs font-medium text-muted-foreground hover:no-underline">
          Headers ({entries.length})
        </AccordionTrigger>
        <AccordionContent className="px-2">
          <dl className="space-y-1">
            {entries.map(([name, values]) => (
              <div key={name} className="flex gap-2">
                <dt className="shrink-0 font-medium">{name}:</dt>
                <dd className="min-w-0 break-all text-muted-foreground">
                  {values.join(", ")}
                </dd>
              </div>
            ))}
          </dl>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

/** Wraps every occurrence of the matched value in a highlight — the exact bytes that supposedly proved the recipe's claim, not a paraphrase. */
function highlightBody(
  body: string,
  matchedValue: string | null,
): React.ReactNode {
  if (!matchedValue || !body.includes(matchedValue)) return body;

  const parts = body.split(matchedValue);
  const nodes: React.ReactNode[] = [];
  parts.forEach((part, index) => {
    if (index > 0) {
      nodes.push(
        <mark
          key={`match-${index}`}
          className="rounded bg-amber-400/50 px-0.5 text-inherit"
        >
          {matchedValue}
        </mark>,
      );
    }
    nodes.push(part);
  });
  return nodes;
}

function BodyBlock({
  body,
  matchedValue,
  truncated,
  byteLength,
}: {
  body: string;
  matchedValue: string | null;
  truncated: boolean;
  byteLength: number;
}) {
  if (!body) {
    return <p className="text-xs text-muted-foreground">Empty body.</p>;
  }

  return (
    <div className="space-y-1">
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg border bg-muted/30 p-2 text-xs">
        {highlightBody(body, matchedValue)}
      </pre>
      <p className="text-[11px] text-muted-foreground">
        {byteLength} byte{byteLength === 1 ? "" : "s"}
        {truncated ? " · truncated for storage" : ""}
      </p>
    </div>
  );
}

function DiffView({ evidence }: { evidence: FindingHttpEvidence }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border p-3 text-xs">
          <p className="font-medium">Recipe decision</p>
          <p className="mt-1">{evidence.verification.decision ?? "—"}</p>
          {evidence.verification.reasonCodes.length > 0 ? (
            <ul className="mt-2 list-disc space-y-0.5 pl-4 text-muted-foreground">
              {evidence.verification.reasonCodes.map((code) => (
                <li key={code}>{code}</li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="rounded-xl border p-3 text-xs">
          <p className="font-medium">Replay</p>
          <p className="mt-1">{evidence.replayResult}</p>
          {evidence.replays.length > 0 ? (
            <p className="mt-1 text-muted-foreground">
              {evidence.replays.length} replay exchange
              {evidence.replays.length === 1 ? "" : "s"} captured.
            </p>
          ) : null}
        </div>
      </div>

      <JsonBlock
        title="Detected differences (baseline vs. attack)"
        value={evidence.diff.baselineAttack}
      />
      <JsonBlock
        title="Deterministic differences"
        value={evidence.diff.deterministic}
      />
      {evidence.verification.facts ? (
        <JsonBlock title="Recipe facts" value={evidence.verification.facts} />
      ) : null}
    </div>
  );
}

function JsonBlock({
  title,
  value,
}: {
  title: string;
  value: Record<string, unknown> | null;
}) {
  const entries = Object.entries(value ?? {});
  if (entries.length === 0) return null;

  return (
    <div className="rounded-xl border p-3">
      <p className="text-xs font-medium">{title}</p>
      <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted/30 p-2 text-[11px]">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}
