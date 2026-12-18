"use client";

import * as React from "react";
import {
  AlertTriangle,
  Bug,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  ExternalLink,
  Info,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FindingScanBadges } from "../finding-scan-badges";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FindingActions,
  type ReviewSubmit,
} from "@/components/findings/finding-detail-sheet";
import type { ZapFinding } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import {
  FindingAiVerdictBadge,
  FindingStatusBadge,
  RISK_CLASS,
  RiskBadge,
} from "./findings-badges";

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function safeHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export function FindingCardsView({
  findings,
  loading,
  busy,
  onReview,
  onOpen,
}: {
  findings: ZapFinding[];
  loading: boolean;
  busy: string | null;
  onReview: ReviewSubmit;
  onOpen: (finding: ZapFinding) => void;
}) {
  const [page, setPage] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(9);

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Card key={index} className="animate-fade-in-up">
            <CardHeader>
              <Skeleton className="h-10 w-10 rounded-2xl" />
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-32" />
            </CardHeader>
            <CardContent className="space-y-4">
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-9 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (findings.length === 0) {
    return <EmptyState type="findings" />;
  }

  const pageCount = Math.max(1, Math.ceil(findings.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pagedFindings = findings.slice(
    safePage * pageSize,
    (safePage + 1) * pageSize,
  );

  return (
    <div className="space-y-4">
      <div className="stagger-pop grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {pagedFindings.map((finding) => (
          <FindingCard
            key={finding.id}
            finding={finding}
            busy={busy}
            onReview={onReview}
            onOpen={onOpen}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card px-3 py-2">
        <div className="text-sm text-muted-foreground">
          {findings.length} finding(s)
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <span>Rows:</span>
            <Select
              value={String(pageSize)}
              onValueChange={(value) => {
                setPageSize(Number(value));
                setPage(0);
              }}
            >
              <SelectTrigger className="h-8 w-16">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[6, 9, 12, 24].map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <span className="text-sm text-muted-foreground">
            Page {safePage + 1} of {pageCount}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(0)}
              disabled={safePage === 0}
              aria-label="First cards page"
            >
              <ChevronsLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(Math.max(0, safePage - 1))}
              disabled={safePage === 0}
              aria-label="Previous cards page"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
              disabled={safePage >= pageCount - 1}
              aria-label="Next cards page"
            >
              <ChevronRight className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(pageCount - 1)}
              disabled={safePage >= pageCount - 1}
              aria-label="Last cards page"
            >
              <ChevronsRight className="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function FindingCard({
  finding,
  busy,
  onReview,
  onOpen,
}: {
  finding: ZapFinding;
  busy: string | null;
  onReview: ReviewSubmit;
  onOpen: (finding: ZapFinding) => void;
}) {
  const safeUrl = safeHttpUrl(finding.displayUrl);

  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("[data-no-row-click]")) return;
        onOpen(finding);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(finding);
        }
      }}
      className="group/card h-full cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
    >
      <CardHeader className="gap-4">
        <div className="flex items-start justify-between gap-3">
          <span
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-2xl shadow-sm",
              RISK_CLASS[finding.risk],
            )}
          >
            {finding.risk === "LOW" ? (
              <Bug className="size-5" />
            ) : finding.risk === "INFO" ? (
              <Info className="size-5" />
            ) : (
              <AlertTriangle className="size-5" />
            )}
          </span>
          <div
            data-no-row-click
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <FindingActions
              finding={finding}
              busy={busy}
              onReview={onReview}
              variant="circular"
            />
          </div>
        </div>

        <div className="min-w-0">
          <CardTitle className="line-clamp-2 text-base leading-snug">
            {finding.title}
          </CardTitle>
          <CardDescription className="mt-1 truncate font-mono text-xs">
            {finding.method ?? "GET"} {finding.displayUrl}
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <RiskBadge risk={finding.risk} />
          <FindingAiVerdictBadge verdict={finding.aiVerdict?.verdict ?? null} />
          <FindingStatusBadge status={finding.status} />
          <FindingScanBadges
            scanMode={finding.scanMode}
            method={finding.method}
            authContext={finding.authContext}
            protectedRoute={finding.protectedRoute}
            className="text-xs"
          />
          <Badge variant="outline" className="text-xs capitalize">
            {finding.confidence.toLowerCase()} confidence
          </Badge>
        </div>

        <div className="rounded-2xl border bg-muted/25 p-3">
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <FindingCardField
              label="Target"
              value={finding.target.name}
              icon={<Bug className="size-4" />}
            />
            <FindingCardField
              label="Last seen"
              value={formatDate(finding.lastSeenAt)}
              icon={<CalendarClock className="size-4" />}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {finding.parameter ? (
              <Badge variant="outline" className="font-mono text-[11px]">
                param: {finding.parameter}
              </Badge>
            ) : null}
            {finding.cweId ? (
              <a
                data-no-row-click
                href={`https://cwe.mitre.org/data/definitions/${finding.cweId}.html`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                onClick={(event) => event.stopPropagation()}
              >
                CWE-{finding.cweId}
                <ExternalLink className="size-3" />
              </a>
            ) : null}
            {finding.zapPluginId ? (
              <span className="font-mono">ZAP {finding.zapPluginId}</span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2" data-no-row-click>
          <Button
            type="button"
            size="sm"
            className="flex-1"
            onClick={() => onOpen(finding)}
          >
            <Eye className="size-4" />
            Details
          </Button>
          {safeUrl ? (
            <Button type="button" variant="outline" size="sm" className="flex-1" asChild>
              <a href={safeUrl} target="_blank" rel="noreferrer">
                <ExternalLink className="size-4" />
                Open URL
              </a>
            </Button>
          ) : (
            <Button type="button" variant="outline" size="sm" className="flex-1" disabled>
              URL unavailable
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function FindingCardField({
  label,
  value,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  icon: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </p>
      <div className="mt-1 truncate text-sm font-medium">{value}</div>
    </div>
  );
}
